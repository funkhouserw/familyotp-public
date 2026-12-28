/**
 * Family OTP — Non-URL QR Payloads, Update MAC, 10-Min Ephemeral X25519 Swap & Chunked Move
 * Pure TypeScript — zero React Native imports.
 *
 * Security hardening:
 *   - ZERO custom URL schemes (never familyotp://)
 *   - All UUIDs canonicalized to lowercase (catches upper/lower duplicate memberId attacks)
 *   - `decodePairingPayload` NEVER returns `secretB64` inside `payload`, and validates `claimMemberId`
 *   - Remote swap strictly 1-on-1 Pairs in v1 (ECDH produces a fresh pair key, not a group seed)
 *   - Remote swap rejects equal creator/joiner memberIds in BOTH accept & finalize
 *   - Remote swap enforces strict integer timestamps, exact 600s TTL, and bounded future skew
 *   - Remote swap derives **6 safety words (2^60)** from the exact decoded bytes of QR #1 & QR #2
 *   - Ephemeral private keys are wiped immediately on completion or expiry
 *   - Photo/Image QR imports ONLY accept remote-swap payloads (FOTP1R1. / FOTP1R2.)
 *   - `encodeMoveBundle` refuses > 80 parts upfront (before showing any QR or wiping a phone)
 */

import { hmac } from "@noble/hashes/hmac.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { x25519 } from "@noble/curves/ed25519.js";
import {
  base64UrlDecode,
  base64UrlEncode,
  bytesToHex,
  concatBytes,
  lenPrefix,
  normalizeUuid,
  randomBytes,
  sanitizeDisplayName,
  timingSafeEqual,
  uint32BE,
  utf8Decode,
  utf8Encode,
  uuidToBytes,
  wipeBytes
} from "./encoding";
import {
  assertApprovedLivePreset,
  assertValidPeriod,
  assertValidSecret,
  sampleIndicesUnbiased,
  type LivePresetId,
  type RefreshPeriod
} from "./otp";
import { WORDLIST_V1 } from "./wordlist";

export const MAX_CIRCLE_MEMBERS = 12;
export const MAX_PAIRING_QR_BYTES = 2048;
export const MAX_MOVE_PARTS = 80;
export const EPHEMERAL_SWAP_TTL_SECONDS = 600; // 10 minutes
export const MAX_FUTURE_CREATED_SKEW_SECONDS = 120;

export const QR_PREFIX_PAIR = "FOTP1.";
export const QR_PREFIX_UPDATE = "FOTP1U.";
export const QR_PREFIX_REMOTE_OFFER = "FOTP1R1.";
export const QR_PREFIX_REMOTE_REPLY = "FOTP1R2.";
export const QR_PREFIX_MOVE = "FOTP1M.";

export const QR_PREFIX_SWAP_V2 = "FOTP2.";
export const QR_PREFIX_MOVE_INIT_V2 = "FOTP2M0.";
export const QR_PREFIX_MOVE_PART_V2 = "FOTP2M.";

export type QrKind =
  | "swap-v2"
  | "move-init-v2"
  | "move-part-v2"
  | "pair"
  | "update"
  | "remote-offer"
  | "remote-reply"
  | "move"
  | "unknown";

export function classifyQrPayload(raw: string): QrKind {
  const s = raw.trim();
  if (s.startsWith(QR_PREFIX_SWAP_V2)) return "swap-v2";
  if (s.startsWith(QR_PREFIX_MOVE_INIT_V2)) return "move-init-v2";
  if (s.startsWith(QR_PREFIX_MOVE_PART_V2)) return "move-part-v2";
  if (s.startsWith(QR_PREFIX_PAIR)) return "pair";
  if (s.startsWith(QR_PREFIX_UPDATE)) return "update";
  if (s.startsWith(QR_PREFIX_REMOTE_OFFER)) return "remote-offer";
  if (s.startsWith(QR_PREFIX_REMOTE_REPLY)) return "remote-reply";
  if (s.startsWith(QR_PREFIX_MOVE)) return "move";
  return "unknown";
}

/**
 * Photo/Image QR imports ONLY accept temporary ephemeral-swap QRs (`FOTP2.`, `FOTP1R1.`, `FOTP1R2.`) —
 * NEVER legacy plaintext secrets (`FOTP1.`), updates (`FOTP1U.`), or Move bundles (`FOTP1M.` / `FOTP2M.`).
 */
export function isAllowedForPhotoImport(raw: string): boolean {
  const kind = classifyQrPayload(raw);
  return kind === "swap-v2" || kind === "remote-offer" || kind === "remote-reply";
}

export interface RosterMember {
  memberId: string;
  name: string;
  presetId: LivePresetId;
}

interface WirePairingPayload {
  v: 1;
  kind: "group" | "pair";
  scopeId: string;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  revision: number;
  secretB64: string;
  members: RosterMember[];
  claimMemberId?: string;
  backupEpoch?: number;
  backupFormat?: "words4" | "digits6";
}

/** Public metadata returned by `decodePairingPayload` — explicitly omits `secretB64`! */
export interface DecodedPairingMetadata {
  v: 1;
  kind: "group" | "pair";
  scopeId: string;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  revision: number;
  members: RosterMember[];
  claimMemberId?: string;
  backupEpoch: number;
  backupFormat: "words4" | "digits6";
}

function validateRoster(members: RosterMember[], kind: "group" | "pair"): RosterMember[] {
  if (!Array.isArray(members) || members.length < 2) {
    throw new Error("Roster must include at least 2 members");
  }
  if (kind === "pair" && members.length !== 2) {
    throw new Error("1-on-1 Pair must have exactly 2 members");
  }
  if (members.length > MAX_CIRCLE_MEMBERS) {
    throw new Error(`Groups are capped at ${MAX_CIRCLE_MEMBERS} members in v1`);
  }
  const seen = new Set<string>();
  return members.map((m) => {
    const memberId = normalizeUuid(m.memberId);
    if (seen.has(memberId)) {
      throw new Error(`Duplicate memberId in roster: ${memberId}`);
    }
    seen.add(memberId);
    assertApprovedLivePreset(m.presetId);
    return {
      memberId,
      name: sanitizeDisplayName(m.name, 40),
      presetId: m.presetId
    };
  });
}

export function encodePairingPayload(input: {
  kind: "group" | "pair";
  scopeId: string;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  revision: number;
  secret: Uint8Array;
  members: RosterMember[];
  claimMemberId?: string;
  backupEpoch?: number;
  backupFormat?: "words4" | "digits6";
}): string {
  const scopeId = normalizeUuid(input.scopeId);
  assertValidPeriod(input.periodSeconds);
  assertValidSecret(input.secret);
  if (!Number.isInteger(input.revision) || input.revision < 1) {
    throw new Error("Revision must be a positive integer");
  }
  const cleanMembers = validateRoster(input.members, input.kind);
  let claimMemberId: string | undefined;
  if (input.claimMemberId !== undefined) {
    claimMemberId = normalizeUuid(input.claimMemberId);
    if (!cleanMembers.some((m) => m.memberId === claimMemberId)) {
      throw new Error("claimMemberId is not present in roster");
    }
  }

  const payload: WirePairingPayload = {
    v: 1,
    kind: input.kind,
    scopeId,
    sharedName: sanitizeDisplayName(input.sharedName, 48),
    periodSeconds: input.periodSeconds,
    revision: input.revision,
    secretB64: base64UrlEncode(input.secret),
    members: cleanMembers,
    ...(claimMemberId ? { claimMemberId } : {}),
    ...(input.backupEpoch ? { backupEpoch: input.backupEpoch } : {}),
    ...(input.backupFormat ? { backupFormat: input.backupFormat } : {})
  };
  const bytes = utf8Encode(JSON.stringify(payload));
  if (bytes.length > MAX_PAIRING_QR_BYTES) {
    throw new Error(`Pairing payload exceeds ${MAX_PAIRING_QR_BYTES} bytes`);
  }
  return `${QR_PREFIX_PAIR}${base64UrlEncode(bytes)}`;
}

export function decodePairingPayload(
  raw: string
): { payload: DecodedPairingMetadata; secret: Uint8Array } {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_PAIR)) {
    throw new Error("Not a valid in-person Family OTP pairing code");
  }
  const body = base64UrlDecode(s.slice(QR_PREFIX_PAIR.length));
  if (body.length > MAX_PAIRING_QR_BYTES) {
    throw new Error("Pairing payload too large");
  }
  const parsed = JSON.parse(utf8Decode(body)) as WirePairingPayload;
  if (parsed.v !== 1 || (parsed.kind !== "group" && parsed.kind !== "pair")) {
    throw new Error("Unsupported pairing version or kind");
  }
  const scopeId = normalizeUuid(parsed.scopeId);
  assertValidPeriod(parsed.periodSeconds);
  const secret = base64UrlDecode(parsed.secretB64);
  assertValidSecret(secret);
  const members = validateRoster(parsed.members, parsed.kind);
  const sharedName = sanitizeDisplayName(parsed.sharedName, 48);
  if (!Number.isInteger(parsed.revision) || parsed.revision < 1) {
    throw new Error("Invalid revision");
  }
  let claimMemberId: string | undefined;
  if (parsed.claimMemberId !== undefined) {
    claimMemberId = normalizeUuid(parsed.claimMemberId);
    if (!members.some((m) => m.memberId === claimMemberId)) {
      throw new Error("Invalid claimMemberId in pairing payload");
    }
  }

  // Return an explicit metadata object WITHOUT secretB64!
  const safePayload: DecodedPairingMetadata = {
    v: 1,
    kind: parsed.kind,
    scopeId,
    sharedName,
    periodSeconds: parsed.periodSeconds,
    revision: parsed.revision,
    members,
    ...(claimMemberId ? { claimMemberId } : {}),
    backupEpoch: Number.isInteger(parsed.backupEpoch) && (parsed.backupEpoch ?? 0) >= 1 ? parsed.backupEpoch! : 1,
    backupFormat: parsed.backupFormat === "digits6" ? "digits6" : "words4"
  };
  return { payload: safePayload, secret };
}

/* -------------------------------------------------------------------------- */
/* MAC-Authenticated Full-Snapshot Update QR (FOTP1U., NO secret inside!)     */
/* -------------------------------------------------------------------------- */

export interface UpdateSnapshot {
  v: 1;
  scopeId: string;
  kind: "group" | "pair";
  sharedName: string;
  periodSeconds: RefreshPeriod;
  revision: number;
  members: RosterMember[];
  backupEpoch?: number;
  backupFormat?: "words4" | "digits6";
}

function canonicalUpdateBytes(snapshot: UpdateSnapshot): Uint8Array {
  const canonical = JSON.stringify({
    v: snapshot.v,
    scopeId: normalizeUuid(snapshot.scopeId),
    kind: snapshot.kind,
    sharedName: snapshot.sharedName,
    periodSeconds: snapshot.periodSeconds,
    revision: snapshot.revision,
    members: snapshot.members.map((m) => ({
      memberId: normalizeUuid(m.memberId),
      name: m.name,
      presetId: m.presetId
    })),
    ...(snapshot.backupEpoch ? { backupEpoch: snapshot.backupEpoch } : {}),
    ...(snapshot.backupFormat ? { backupFormat: snapshot.backupFormat } : {})
  });
  return utf8Encode(canonical);
}

export function computeUpdateMac(secret: Uint8Array, snapshot: UpdateSnapshot): Uint8Array {
  assertValidSecret(secret);
  const normScopeId = normalizeUuid(snapshot.scopeId);
  return hmac(
    sha256,
    secret,
    concatBytes(
      lenPrefix("familyotp:v1:upd"),
      uuidToBytes(normScopeId),
      uint32BE(snapshot.revision),
      canonicalUpdateBytes({ ...snapshot, scopeId: normScopeId })
    )
  );
}

export function encodeUpdatePayload(
  secret: Uint8Array,
  snapshotInput: Omit<UpdateSnapshot, "v">
): string {
  const scopeId = normalizeUuid(snapshotInput.scopeId);
  assertValidPeriod(snapshotInput.periodSeconds);
  const snapshot: UpdateSnapshot = {
    v: 1,
    scopeId,
    kind: snapshotInput.kind,
    sharedName: sanitizeDisplayName(snapshotInput.sharedName, 48),
    periodSeconds: snapshotInput.periodSeconds,
    revision: snapshotInput.revision,
    members: validateRoster(snapshotInput.members, snapshotInput.kind),
    ...(snapshotInput.backupEpoch ? { backupEpoch: snapshotInput.backupEpoch } : {}),
    ...(snapshotInput.backupFormat ? { backupFormat: snapshotInput.backupFormat } : {})
  };
  const mac = computeUpdateMac(secret, snapshot);
  const envelope = { snap: snapshot, mac: base64UrlEncode(mac) };
  return `${QR_PREFIX_UPDATE}${base64UrlEncode(utf8Encode(JSON.stringify(envelope)))}`;
}

export function decodeAndVerifyUpdatePayload(
  raw: string,
  secret: Uint8Array,
  expectedScopeId: string,
  localRevision: number
): UpdateSnapshot {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_UPDATE)) {
    throw new Error("Not a valid Update QR code");
  }
  const envelope = JSON.parse(utf8Decode(base64UrlDecode(s.slice(QR_PREFIX_UPDATE.length)))) as {
    snap: UpdateSnapshot;
    mac: string;
  };
  const snap = envelope?.snap;
  const normExpected = normalizeUuid(expectedScopeId);
  if (!snap || snap.v !== 1 || normalizeUuid(snap.scopeId) !== normExpected) {
    throw new Error("Update QR does not match this group or pair");
  }
  if (!Number.isInteger(snap.revision) || snap.revision <= localRevision) {
    throw new Error(`Update QR revision (${snap.revision}) is not newer than local (${localRevision})`);
  }
  assertValidPeriod(snap.periodSeconds);
  const cleanSnap: UpdateSnapshot = {
    v: 1,
    scopeId: normExpected,
    kind: snap.kind,
    sharedName: sanitizeDisplayName(snap.sharedName, 48),
    periodSeconds: snap.periodSeconds,
    revision: snap.revision,
    members: validateRoster(snap.members, snap.kind),
    ...(Number.isInteger(snap.backupEpoch) && (snap.backupEpoch ?? 0) >= 1 ? { backupEpoch: snap.backupEpoch } : {}),
    ...(snap.backupFormat === "digits6" || snap.backupFormat === "words4" ? { backupFormat: snap.backupFormat } : {})
  };
  const providedMac = base64UrlDecode(envelope.mac);
  const expectedMac = computeUpdateMac(secret, cleanSnap);
  if (!timingSafeEqual(providedMac, expectedMac)) {
    throw new Error("Update QR signature is invalid");
  }
  return cleanSnap;
}

/* -------------------------------------------------------------------------- */
/* 2-Way 10-Min Ephemeral X25519 Remote QR Swap (1-on-1 Pairs ONLY in v1)     */
/* -------------------------------------------------------------------------- */

export interface EphemeralSwapSession {
  scopeId: string;
  creatorMemberId: string;
  creatorName: string;
  creatorPresetId: LivePresetId;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  createdAtSec: number;
  expiresAtSec: number;
  ephemeralPrivateKey: Uint8Array;
  ephemeralPublicKey: Uint8Array;
  qr1RawBytes: Uint8Array;
  finalized: boolean;
}

export interface RemoteOfferData {
  v: 1;
  scopeId: string;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  creatorMemberId: string;
  creatorName: string;
  creatorPresetId: LivePresetId;
  creatorPubB64: string;
  createdAtSec: number;
  expiresAtSec: number;
}

export interface RemoteReplyData {
  v: 1;
  scopeId: string;
  joinerMemberId: string;
  joinerName: string;
  joinerPresetId: LivePresetId;
  joinerPubB64: string;
}

function deriveRemoteSharedSecret(
  myPrivateKey: Uint8Array,
  theirPublicKey: Uint8Array,
  scopeId: string,
  creatorPub: Uint8Array,
  joinerPub: Uint8Array
): Uint8Array {
  const shared = x25519.getSharedSecret(myPrivateKey, theirPublicKey);
  let acc = 0;
  for (let i = 0; i < shared.length; i++) acc |= shared[i];
  if (acc === 0) {
    wipeBytes(shared);
    throw new Error("Rejected weak ephemeral key");
  }
  const salt = sha256(concatBytes(uuidToBytes(normalizeUuid(scopeId)), creatorPub, joinerPub));
  const derived = hkdf(sha256, shared, salt, utf8Encode("familyotp:v1:remote-swap"), 32);
  wipeBytes(shared);
  return derived;
}

/**
 * 6-word safety check (2^60 space) derived from the EXACT raw decoded bytes of QR #1 and QR #2!
 * Covers every field: scopeId, period, presets, expiry, names, memberIds, and both public keys.
 */
export function deriveSwapSafetyWords(
  qr1RawBytes: Uint8Array,
  qr2RawBytes: Uint8Array
): string[] {
  const digest = sha256(
    concatBytes(
      lenPrefix("familyotp:v1:remote-sas"),
      uint32BE(qr1RawBytes.length),
      qr1RawBytes,
      uint32BE(qr2RawBytes.length),
      qr2RawBytes
    )
  );
  const { indices } = sampleIndicesUnbiased(digest, WORDLIST_V1.length, 6);
  return indices.map((i) => WORDLIST_V1[i]);
}

function buildOfferFromKeypair(params: {
  scopeId: string;
  creatorMemberId: string;
  creatorName: string;
  creatorPresetId: LivePresetId;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  nowSec: number;
  priv: Uint8Array;
}): { session: EphemeralSwapSession; qr1: string; offer: RemoteOfferData; qr1RawBytes: Uint8Array } {
  const scopeId = normalizeUuid(params.scopeId);
  const creatorMemberId = normalizeUuid(params.creatorMemberId);
  assertApprovedLivePreset(params.creatorPresetId);
  assertValidPeriod(params.periodSeconds);
  const creatorName = sanitizeDisplayName(params.creatorName, 40);
  const sharedName = sanitizeDisplayName(params.sharedName, 48);
  const pub = x25519.getPublicKey(params.priv);
  const createdAtSec = Math.floor(params.nowSec);
  const expiresAtSec = createdAtSec + EPHEMERAL_SWAP_TTL_SECONDS;

  const offer: RemoteOfferData = {
    v: 1,
    scopeId,
    sharedName,
    periodSeconds: params.periodSeconds,
    creatorMemberId,
    creatorName,
    creatorPresetId: params.creatorPresetId,
    creatorPubB64: base64UrlEncode(pub),
    createdAtSec,
    expiresAtSec
  };
  const qr1RawBytes = utf8Encode(JSON.stringify(offer));
  const qr1 = `${QR_PREFIX_REMOTE_OFFER}${base64UrlEncode(qr1RawBytes)}`;

  const session: EphemeralSwapSession = {
    scopeId,
    creatorMemberId,
    creatorName,
    creatorPresetId: params.creatorPresetId,
    sharedName,
    periodSeconds: params.periodSeconds,
    createdAtSec,
    expiresAtSec,
    ephemeralPrivateKey: params.priv,
    ephemeralPublicKey: pub,
    qr1RawBytes,
    finalized: false
  };

  return { session, qr1, offer, qr1RawBytes };
}

export function createEphemeralSwapOffer(params: {
  scopeId: string;
  creatorMemberId: string;
  creatorName: string;
  creatorPresetId: LivePresetId;
  sharedName?: string;
  periodSeconds?: RefreshPeriod;
  nowSec: number;
}): { session: EphemeralSwapSession; qr1: string; offer: RemoteOfferData } {
  const res = buildOfferFromKeypair({
    scopeId: params.scopeId,
    creatorMemberId: params.creatorMemberId,
    creatorName: params.creatorName,
    creatorPresetId: params.creatorPresetId,
    sharedName: params.sharedName ?? "Just us two",
    periodSeconds: params.periodSeconds ?? 60,
    nowSec: params.nowSec,
    priv: randomBytes(32)
  });
  return { session: res.session, qr1: res.qr1, offer: res.offer };
}

export function decodeRemoteOffer(
  raw: string,
  nowSec: number
): { offer: RemoteOfferData; qr1RawBytes: Uint8Array } {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_REMOTE_OFFER)) {
    throw new Error("Not a valid remote connect QR #1");
  }
  const qr1RawBytes = base64UrlDecode(s.slice(QR_PREFIX_REMOTE_OFFER.length));
  const offer = JSON.parse(utf8Decode(qr1RawBytes)) as RemoteOfferData;
  if (offer.v !== 1) throw new Error("Unsupported remote swap version");
  const scopeId = normalizeUuid(offer.scopeId);
  const creatorMemberId = normalizeUuid(offer.creatorMemberId);
  assertValidPeriod(offer.periodSeconds);
  assertApprovedLivePreset(offer.creatorPresetId);
  const creatorPub = base64UrlDecode(offer.creatorPubB64);
  if (creatorPub.length !== 32) throw new Error("Invalid ephemeral public key length");

  // Strict expiry validation
  if (!Number.isInteger(offer.createdAtSec) || !Number.isInteger(offer.expiresAtSec)) {
    throw new Error("Temporary QR code is missing valid timestamps");
  }
  if (offer.expiresAtSec - offer.createdAtSec !== EPHEMERAL_SWAP_TTL_SECONDS) {
    throw new Error("Temporary QR code has an invalid expiry window");
  }
  if (offer.createdAtSec > nowSec + MAX_FUTURE_CREATED_SKEW_SECONDS) {
    throw new Error("Temporary QR code timestamp is in the future — check your phone's clock");
  }
  if (nowSec > offer.expiresAtSec) {
    throw new Error("This temporary QR code has expired (10-minute limit). Ask for a fresh one.");
  }

  return {
    offer: {
      ...offer,
      scopeId,
      creatorMemberId,
      sharedName: sanitizeDisplayName(offer.sharedName, 48),
      creatorName: sanitizeDisplayName(offer.creatorName, 40)
    },
    qr1RawBytes
  };
}

function acceptOfferWithKeypair(params: {
  qr1: string;
  joinerMemberId: string;
  joinerName: string;
  joinerPresetId: LivePresetId;
  nowSec: number;
  joinerPriv: Uint8Array;
}): {
  qr2: string;
  secret: Uint8Array;
  safetyWords: string[];
  offer: RemoteOfferData;
  reply: RemoteReplyData;
  qr2RawBytes: Uint8Array;
} {
  const { offer, qr1RawBytes } = decodeRemoteOffer(params.qr1, params.nowSec);
  const joinerMemberId = normalizeUuid(params.joinerMemberId);
  if (joinerMemberId === offer.creatorMemberId) {
    throw new Error("Joiner memberId cannot match creator memberId");
  }
  assertApprovedLivePreset(params.joinerPresetId);
  const joinerName = sanitizeDisplayName(params.joinerName, 40);

  const creatorPub = base64UrlDecode(offer.creatorPubB64);
  const joinerPub = x25519.getPublicKey(params.joinerPriv);

  const secret = deriveRemoteSharedSecret(
    params.joinerPriv,
    creatorPub,
    offer.scopeId,
    creatorPub,
    joinerPub
  );
  wipeBytes(params.joinerPriv);

  const reply: RemoteReplyData = {
    v: 1,
    scopeId: offer.scopeId,
    joinerMemberId,
    joinerName,
    joinerPresetId: params.joinerPresetId,
    joinerPubB64: base64UrlEncode(joinerPub)
  };
  const qr2RawBytes = utf8Encode(JSON.stringify(reply));
  const qr2 = `${QR_PREFIX_REMOTE_REPLY}${base64UrlEncode(qr2RawBytes)}`;
  const safetyWords = deriveSwapSafetyWords(qr1RawBytes, qr2RawBytes);

  return { qr2, secret, safetyWords, offer, reply, qr2RawBytes };
}

export function acceptEphemeralSwapOffer(params: {
  qr1: string;
  joinerMemberId: string;
  joinerName: string;
  joinerPresetId: LivePresetId;
  nowSec: number;
}): {
  qr2: string;
  secret: Uint8Array;
  safetyWords: string[];
  offer: RemoteOfferData;
  reply: RemoteReplyData;
} {
  const res = acceptOfferWithKeypair({ ...params, joinerPriv: randomBytes(32) });
  return {
    qr2: res.qr2,
    secret: res.secret,
    safetyWords: res.safetyWords,
    offer: res.offer,
    reply: res.reply
  };
}

export function finalizeEphemeralSwap(params: {
  session: EphemeralSwapSession;
  qr2: string;
  nowSec: number;
}): {
  secret: Uint8Array;
  safetyWords: string[];
  reply: RemoteReplyData;
} {
  const { session } = params;
  if (session.finalized) {
    throw new Error("This temporary pairing session was already used and wiped.");
  }
  if (params.nowSec > session.expiresAtSec) {
    wipeBytes(session.ephemeralPrivateKey);
    session.finalized = true;
    throw new Error("This temporary pairing session expired (10-minute limit). Start a new one.");
  }

  const s = params.qr2.trim();
  if (!s.startsWith(QR_PREFIX_REMOTE_REPLY)) {
    throw new Error("Not a valid remote connect reply QR #2");
  }
  const qr2RawBytes = base64UrlDecode(s.slice(QR_PREFIX_REMOTE_REPLY.length));
  const reply = JSON.parse(utf8Decode(qr2RawBytes)) as RemoteReplyData;
  if (reply.v !== 1 || normalizeUuid(reply.scopeId) !== session.scopeId) {
    throw new Error("Reply QR #2 does not match this temporary pairing session");
  }
  const joinerMemberId = normalizeUuid(reply.joinerMemberId);
  if (joinerMemberId === session.creatorMemberId) {
    throw new Error("Joiner memberId cannot match creator memberId");
  }
  assertApprovedLivePreset(reply.joinerPresetId);
  const joinerName = sanitizeDisplayName(reply.joinerName, 40);
  const joinerPub = base64UrlDecode(reply.joinerPubB64);
  if (joinerPub.length !== 32) throw new Error("Invalid reply public key length");

  const secret = deriveRemoteSharedSecret(
    session.ephemeralPrivateKey,
    joinerPub,
    session.scopeId,
    session.ephemeralPublicKey,
    joinerPub
  );

  // Permanently wipe creator temporary private key immediately!
  wipeBytes(session.ephemeralPrivateKey);
  session.finalized = true;

  const safetyWords = deriveSwapSafetyWords(session.qr1RawBytes, qr2RawBytes);
  return {
    secret,
    safetyWords,
    reply: { ...reply, scopeId: session.scopeId, joinerMemberId, joinerName }
  };
}

/**
 * Deterministic helper for cross-platform remote-swap test vectors only.
 * Not used in production flows (production always generates fresh CSPRNG keys).
 */
export function computeDeterministicRemoteSwapVector(params: {
  scopeId: string;
  creatorMemberId: string;
  creatorName: string;
  creatorPresetId: LivePresetId;
  creatorPriv: Uint8Array;
  joinerMemberId: string;
  joinerName: string;
  joinerPresetId: LivePresetId;
  joinerPriv: Uint8Array;
  sharedName: string;
  periodSeconds: RefreshPeriod;
  nowSec: number;
}): { qr1: string; qr2: string; sharedSecret: Uint8Array; safetyWords: string[] } {
  const offerRes = buildOfferFromKeypair({
    scopeId: params.scopeId,
    creatorMemberId: params.creatorMemberId,
    creatorName: params.creatorName,
    creatorPresetId: params.creatorPresetId,
    sharedName: params.sharedName,
    periodSeconds: params.periodSeconds,
    nowSec: params.nowSec,
    priv: params.creatorPriv.slice()
  });
  const acceptRes = acceptOfferWithKeypair({
    qr1: offerRes.qr1,
    joinerMemberId: params.joinerMemberId,
    joinerName: params.joinerName,
    joinerPresetId: params.joinerPresetId,
    nowSec: params.nowSec,
    joinerPriv: params.joinerPriv.slice()
  });
  const finRes = finalizeEphemeralSwap({
    session: offerRes.session,
    qr2: acceptRes.qr2,
    nowSec: params.nowSec
  });
  if (!timingSafeEqual(finRes.secret, acceptRes.secret)) {
    throw new Error("Remote swap vector secret mismatch");
  }
  return {
    qr1: offerRes.qr1,
    qr2: acceptRes.qr2,
    sharedSecret: finRes.secret,
    safetyWords: finRes.safetyWords
  };
}

/* -------------------------------------------------------------------------- */
/* Move to New Phone — Chunked Multi-Part QR Bundle (FOTP1M.)                 */
/* -------------------------------------------------------------------------- */

export interface MoveBundlePart {
  v: 1;
  bundleId: string;
  part: number; // 1..total
  total: number;
  sha256: string;
  dataB64: string;
}

export function deriveMoveConfirmCode(sha256Hex: string): string {
  const num = parseInt(sha256Hex.slice(0, 8), 16) % 1_000_000;
  return String(num).padStart(6, "0");
}

export function encodeMoveBundle(
  bundleJson: string,
  maxChunkBytes = 350
): { parts: string[]; bundleId: string; sha256Hex: string } {
  const bytes = utf8Encode(bundleJson);
  const sha256Hex = bytesToHex(sha256(bytes));
  const bundleId = bytesToHex(randomBytes(6));
  const total = Math.max(1, Math.ceil(bytes.length / maxChunkBytes));
  if (total > MAX_MOVE_PARTS) {
    throw new Error(
      `Transfer bundle is too large (${total} QR parts; max is ${MAX_MOVE_PARTS}). Remove unused groups or re-pair on the new phone.`
    );
  }
  const parts: string[] = [];

  for (let i = 0; i < total; i++) {
    const chunk = bytes.slice(i * maxChunkBytes, (i + 1) * maxChunkBytes);
    const partObj: MoveBundlePart = {
      v: 1,
      bundleId,
      part: i + 1,
      total,
      sha256: sha256Hex,
      dataB64: base64UrlEncode(chunk)
    };
    parts.push(`${QR_PREFIX_MOVE}${base64UrlEncode(utf8Encode(JSON.stringify(partObj)))}`);
  }

  return { parts, bundleId, sha256Hex };
}

export function decodeMoveBundlePart(raw: string): MoveBundlePart {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_MOVE)) {
    throw new Error("Not a valid Move to New Phone QR code");
  }
  const part = JSON.parse(utf8Decode(base64UrlDecode(s.slice(QR_PREFIX_MOVE.length)))) as MoveBundlePart;
  if (part.v !== 1 || !Number.isInteger(part.part) || !Number.isInteger(part.total)) {
    throw new Error("Invalid Move bundle part");
  }
  if (part.part < 1 || part.part > part.total || part.total > MAX_MOVE_PARTS) {
    throw new Error("Move bundle part index out of bounds");
  }
  return part;
}

export function assembleMoveBundle(rawParts: string[]): string {
  if (rawParts.length === 0) throw new Error("No Move QR parts provided");
  const decoded = rawParts.map(decodeMoveBundlePart);
  const { bundleId, total, sha256: expectedHash } = decoded[0];
  const byPart = new Map<number, MoveBundlePart>();

  for (const p of decoded) {
    if (p.bundleId !== bundleId || p.total !== total || p.sha256 !== expectedHash) {
      throw new Error("Move QR parts belong to different transfers");
    }
    byPart.set(p.part, p);
  }
  if (byPart.size !== total) {
    throw new Error(`Missing Move QR parts (${byPart.size} of ${total} scanned)`);
  }

  const orderedChunks: Uint8Array[] = [];
  for (let i = 1; i <= total; i++) {
    orderedChunks.push(base64UrlDecode(byPart.get(i)!.dataB64));
  }
  const combined = concatBytes(...orderedChunks);
  const actualHash = bytesToHex(sha256(combined));
  if (actualHash !== expectedHash) {
    throw new Error("Move bundle checksum failed — please scan again");
  }
  return utf8Decode(combined);
}
