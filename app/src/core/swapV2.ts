/**
 * Family OTP — Symmetric 2-Way Ephemeral X25519 Swap Protocol (v2, C5/C6/C9/C13/C14/C15)
 * Pure TypeScript — zero React Native imports.
 *
 * Security invariants:
 *   - ZERO plaintext secrets ever appear in any QR code OR sentence string.
 *   - Exact 38-byte binary payload (fits cleanly in a compact QR code AND 4 silly sentences).
 *   - Single-use ephemeral X25519 keypair, 10-minute TTL (600s), bounded future clock skew (120s).
 *   - Symmetric: BOTH phones show their own offer and scan the other's offer in ANY order,
 *     deriving identical `secret`, `pairId`, and 6 `safetyWords` (2^60).
 *   - Rejects self-scans and all-zero ECDH outputs (low-order curve points).
 *   - Wipes raw ECDH secret and ephemeral private key immediately upon completion or expiry.
 */

import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  base64UrlDecode,
  base64UrlEncode,
  bytesToUuid,
  concatBytes,
  lenPrefix,
  randomBytes,
  timingSafeEqual,
  utf8Encode,
  wipeBytes
} from "./encoding";
import {
  ALLOWED_PERIODS,
  APPROVED_LIVE_PRESETS,
  assertApprovedLivePreset,
  assertValidPeriod,
  sampleIndicesUnbiased,
  type LivePresetId,
  type RefreshPeriod
} from "./otp";
import { decodeSentencesToBytes, encodeBytesToSentences, looksLikeSentencePayload } from "./sentences";
import { WORDLIST_V1 } from "./wordlist";

export const QR_PREFIX_SWAP_V2 = "FOTP2.";
export const SWAP_V2_BYTES = 38;
export const SWAP_V2_TTL_SECONDS = 600; // 10 minutes
export const SWAP_V2_FUTURE_SKEW_SECONDS = 120; // 2 minutes
/** Custom epoch: 2025-01-01T00:00:00Z (fits 31+ years in 24-bit unsigned minutes). */
export const SWAP_V2_EPOCH_SEC = 1_735_689_600;
const MAX_UINT24 = 0x00ff_ffff;

export type SwapV2ErrorCode = "expired" | "future-clock" | "typo" | "legacy-qr" | "self-scan" | "replayed" | "invalid";

export class SwapV2Error extends Error {
  readonly code: SwapV2ErrorCode;
  readonly badWord?: string;
  readonly badPosition?: number;
  readonly suggestions?: string[];

  constructor(
    code: SwapV2ErrorCode,
    message: string,
    extra?: { badWord?: string; badPosition?: number; suggestions?: string[] }
  ) {
    super(message);
    this.name = "SwapV2Error";
    this.code = code;
    this.badWord = extra?.badWord;
    this.badPosition = extra?.badPosition;
    this.suggestions = extra?.suggestions;
  }
}

export interface SwapSessionV2 {
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  createdAtSec: number;
  expiresAtSec: number;
  ephemeralPrivateKey: Uint8Array;
  ephemeralPublicKey: Uint8Array;
  rawPayloadBytes: Uint8Array;
  qrPayload: string;
  sentencePayload: string;
  finalized: boolean;
}

export interface DecodedSwapOfferV2 {
  version: 2;
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  createdAtSec: number;
  expiresAtSec: number;
  publicKey: Uint8Array;
  rawBytes: Uint8Array;
  source: "qr" | "sentences";
}

export interface CompletedSwapV2 {
  secret: Uint8Array;
  pairId: string;
  mySpeakerId: string;
  theirSpeakerId: string;
  safetyWords: string[];
  myPresetId: LivePresetId;
  myPeriodSeconds: RefreshPeriod;
  theirPresetId: LivePresetId;
  theirPeriodSeconds: RefreshPeriod;
}

function computeChecksum16(body36: Uint8Array): Uint8Array {
  return sha256(concatBytes(lenPrefix("familyotp:v2:chk"), body36)).slice(0, 2);
}

function isAllZero(bytes: Uint8Array): boolean {
  let acc = 0;
  for (let i = 0; i < bytes.length; i++) acc |= bytes[i];
  return acc === 0;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function packOfferBytes(params: {
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  createdAtSec: number;
  publicKey: Uint8Array;
}): Uint8Array {
  assertApprovedLivePreset(params.presetId);
  assertValidPeriod(params.periodSeconds);
  if (params.publicKey.length !== 32 || isAllZero(params.publicKey)) {
    throw new SwapV2Error("invalid", "Invalid ephemeral public key");
  }
  const presetIdx = APPROVED_LIVE_PRESETS.indexOf(params.presetId);
  const periodIdx = ALLOWED_PERIODS.indexOf(params.periodSeconds);
  const minutesSinceEpoch = Math.floor((params.createdAtSec - SWAP_V2_EPOCH_SEC) / 60);
  if (!Number.isInteger(minutesSinceEpoch) || minutesSinceEpoch < 0 || minutesSinceEpoch > MAX_UINT24) {
    throw new SwapV2Error("invalid", "Timestamp out of supported range — check your phone’s clock.");
  }

  const body = new Uint8Array(36);
  body[0] = (2 << 6) | (presetIdx << 3) | (periodIdx << 1); // reserved bit 0 = 0
  body[1] = (minutesSinceEpoch >>> 16) & 0xff;
  body[2] = (minutesSinceEpoch >>> 8) & 0xff;
  body[3] = minutesSinceEpoch & 0xff;
  body.set(params.publicKey, 4);

  const chk = computeChecksum16(body);
  return concatBytes(body, chk);
}

function buildSessionFromPrivateKey(params: {
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  nowSec: number;
  priv: Uint8Array;
}): SwapSessionV2 {
  const pub = x25519.getPublicKey(params.priv);
  // Align createdAtSec down to the exact minute encoded in the payload so expiresAtSec matches on both phones!
  const minutesSinceEpoch = Math.floor((Math.floor(params.nowSec) - SWAP_V2_EPOCH_SEC) / 60);
  const createdAtSec = SWAP_V2_EPOCH_SEC + minutesSinceEpoch * 60;
  const expiresAtSec = createdAtSec + SWAP_V2_TTL_SECONDS;
  const rawPayloadBytes = packOfferBytes({
    presetId: params.presetId,
    periodSeconds: params.periodSeconds,
    createdAtSec,
    publicKey: pub
  });
  const qrPayload = `${QR_PREFIX_SWAP_V2}${base64UrlEncode(rawPayloadBytes)}`;
  const sentencePayload = encodeBytesToSentences(rawPayloadBytes);

  return {
    presetId: params.presetId,
    periodSeconds: params.periodSeconds,
    createdAtSec,
    expiresAtSec,
    ephemeralPrivateKey: params.priv,
    ephemeralPublicKey: pub,
    rawPayloadBytes,
    qrPayload,
    sentencePayload,
    finalized: false
  };
}

export function createSwapOfferV2(params: {
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  nowSec: number;
}): SwapSessionV2 {
  return buildSessionFromPrivateKey({
    presetId: params.presetId,
    periodSeconds: params.periodSeconds,
    nowSec: params.nowSec,
    priv: randomBytes(32)
  });
}

export function wipeSwapSessionV2(session: SwapSessionV2): void {
  wipeBytes(session.ephemeralPrivateKey);
  session.finalized = true;
}

export function decodeSwapOfferV2(rawInput: string, nowSec: number): DecodedSwapOfferV2 {
  if (!Number.isFinite(nowSec) || nowSec < 0) {
    throw new SwapV2Error("invalid", "Phone clock looks wrong. Check date and time.");
  }
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new SwapV2Error("invalid", "Paste a code or scan a QR code first.");
  }

  if (
    trimmed.startsWith("FOTP1.") ||
    trimmed.startsWith("FOTP1U.") ||
    trimmed.startsWith("FOTP1R1.") ||
    trimmed.startsWith("FOTP1R2.") ||
    trimmed.startsWith("FOTP1M.")
  ) {
    throw new SwapV2Error(
      "legacy-qr",
      "That’s an older code format. Both phones need to update and share a fresh code from Add someone."
    );
  }

  let bytes: Uint8Array;
  let source: "qr" | "sentences";

  if (trimmed.startsWith(QR_PREFIX_SWAP_V2) && !/\s/.test(trimmed)) {
    source = "qr";
    const b64 = trimmed.slice(QR_PREFIX_SWAP_V2.length);
    if (b64.length !== 51) {
      throw new SwapV2Error("invalid", "That QR code is unreadable. Ask them to show a fresh one.");
    }
    try {
      bytes = base64UrlDecode(b64);
    } catch {
      throw new SwapV2Error("invalid", "That QR code is unreadable. Ask them to show a fresh one.");
    }
  } else {
    // Extract bounded FOTP2. tokens from multi-line shared text; reject ambiguity or malformed length.
    const qrMatches = [...trimmed.matchAll(/(?:^|[\s"'(])(FOTP2\.[A-Za-z0-9\-_]+)(?=$|[\s"').,!?;:])/g)];
    if (qrMatches.length > 1) {
      throw new SwapV2Error("invalid", "Found more than one Family OTP code in that text. Paste just one.");
    }
    if (qrMatches.length === 1) {
      const b64 = qrMatches[0][1].slice(QR_PREFIX_SWAP_V2.length);
      if (b64.length !== 51) {
        throw new SwapV2Error("invalid", "That QR code is unreadable. Ask them to show a fresh one.");
      }
      source = "qr";
      try {
        bytes = base64UrlDecode(b64);
      } catch {
        throw new SwapV2Error("invalid", "That QR code is unreadable. Ask them to show a fresh one.");
      }
    } else {
      // Strip optional leading helper line (e.g., "Or paste these 4 sentences inside Family OTP:")
      const candidateLines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const cleaned =
        candidateLines.length > 1 && candidateLines[0].endsWith(":")
          ? candidateLines.slice(1).join(" ")
          : trimmed;
      if (looksLikeSentencePayload(cleaned)) {
        source = "sentences";
        const res = decodeSentencesToBytes(cleaned);
        if (!res.ok) {
          throw new SwapV2Error("typo", res.error, {
            badWord: res.badWord,
            badPosition: res.badPosition,
            suggestions: res.suggestions
          });
        }
        bytes = res.bytes;
      } else {
        throw new SwapV2Error(
          "invalid",
          "That doesn’t look like a Family OTP code. Scan it inside Family OTP or paste the 4 sentences."
        );
      }
    }
  }

  if (bytes.length !== SWAP_V2_BYTES) {
    throw new SwapV2Error("invalid", "That code has the wrong length. Ask for a fresh one.");
  }

  const body = bytes.slice(0, 36);
  const providedChk = bytes.slice(36, 38);
  const expectedChk = computeChecksum16(body);
  if (!timingSafeEqual(providedChk, expectedChk)) {
    throw new SwapV2Error(
      source === "sentences" ? "typo" : "invalid",
      source === "sentences"
        ? "One of the words may be swapped or mistyped. Double-check all 4 sentences or ask them to resend."
        : "That QR code failed its safety check. Ask for a fresh one."
    );
  }

  const header = body[0];
  const version = (header >>> 6) & 0x03;
  const presetIdx = (header >>> 3) & 0x07;
  const periodIdx = (header >>> 1) & 0x03;
  const reserved = header & 0x01;

  if (version !== 2 || reserved !== 0) {
    throw new SwapV2Error("invalid", "Unsupported code version.");
  }
  const presetId = APPROVED_LIVE_PRESETS[presetIdx] as LivePresetId | undefined;
  const periodSeconds = ALLOWED_PERIODS[periodIdx];
  if (!presetId || !periodSeconds) {
    throw new SwapV2Error("invalid", "That code has an unknown format or refresh rate.");
  }

  const minutesSinceEpoch = (body[1] << 16) | (body[2] << 8) | body[3];
  const createdAtSec = SWAP_V2_EPOCH_SEC + minutesSinceEpoch * 60;
  const expiresAtSec = createdAtSec + SWAP_V2_TTL_SECONDS;

  if (createdAtSec > nowSec + SWAP_V2_FUTURE_SKEW_SECONDS) {
    throw new SwapV2Error(
      "future-clock",
      "That code looks like it’s from the future. Check the date and time on both phones."
    );
  }
  if (nowSec > expiresAtSec) {
    throw new SwapV2Error(
      "expired",
      "That code expired after 10 minutes. Ask them to open Add someone for a fresh one."
    );
  }

  const publicKey = body.slice(4, 36);
  if (isAllZero(publicKey)) {
    throw new SwapV2Error("invalid", "Invalid key inside that code.");
  }

  return {
    version: 2,
    presetId,
    periodSeconds,
    createdAtSec,
    expiresAtSec,
    publicKey,
    rawBytes: bytes,
    source
  };
}

export function deriveSwapV2SafetyWords(rawA: Uint8Array, rawB: Uint8Array, pkA: Uint8Array, pkB: Uint8Array): string[] {
  const ordered = compareBytes(pkA, pkB) <= 0 ? [rawA, rawB] : [rawB, rawA];
  const digest = sha256(
    concatBytes(lenPrefix("familyotp:v2:sas"), ordered[0], ordered[1])
  );
  const { indices } = sampleIndicesUnbiased(digest, WORDLIST_V1.length, 6);
  return indices.map((i) => WORDLIST_V1[i]);
}

export function completeSymmetricSwapV2(params: {
  session: SwapSessionV2;
  theirRaw: string;
  nowSec: number;
}): CompletedSwapV2 {
  const { session } = params;
  if (session.finalized) {
    throw new SwapV2Error("replayed", "This code was already used once. Make a fresh one to add someone else.");
  }
  if (!Number.isFinite(params.nowSec) || params.nowSec < 0) {
    throw new SwapV2Error("invalid", "Phone clock looks wrong. Check date and time.");
  }
  if (params.nowSec > session.expiresAtSec) {
    wipeSwapSessionV2(session);
    throw new SwapV2Error("expired", "Your code expired after 10 minutes. Make a fresh one and try again.");
  }

  const their = decodeSwapOfferV2(params.theirRaw, params.nowSec);

  if (timingSafeEqual(session.ephemeralPublicKey, their.publicKey)) {
    throw new SwapV2Error("self-scan", "That’s your own code. Scan the other person’s phone instead.");
  }

  let ecdh: Uint8Array;
  try {
    ecdh = x25519.getSharedSecret(session.ephemeralPrivateKey, their.publicKey);
  } catch {
    throw new SwapV2Error("invalid", "Could not complete the key exchange with that code.");
  }
  if (isAllZero(ecdh)) {
    wipeBytes(ecdh);
    throw new SwapV2Error("invalid", "Rejected weak key inside that code.");
  }

  const [pkLo, pkHi, rawLo, rawHi] =
    compareBytes(session.ephemeralPublicKey, their.publicKey) <= 0
      ? [session.ephemeralPublicKey, their.publicKey, session.rawPayloadBytes, their.rawBytes]
      : [their.publicKey, session.ephemeralPublicKey, their.rawBytes, session.rawPayloadBytes];

  let secret: Uint8Array;
  try {
    // Bind both complete 38-byte offers (version, presets, periods, timestamps, pubkeys) into HKDF salt (Pass 4 M4).
    const salt = sha256(concatBytes(rawLo, rawHi));
    secret = hkdf(sha256, ecdh, salt, utf8Encode("familyotp:v2:secret"), 32);
  } finally {
    wipeBytes(ecdh);
  }

  const pairId = bytesToUuid(
    sha256(concatBytes(lenPrefix("familyotp:v2:pairid"), pkLo, pkHi)).slice(0, 16)
  );
  const mySpeakerId = bytesToUuid(
    sha256(concatBytes(lenPrefix("familyotp:v2:speaker"), session.ephemeralPublicKey)).slice(0, 16)
  );
  const theirSpeakerId = bytesToUuid(
    sha256(concatBytes(lenPrefix("familyotp:v2:speaker"), their.publicKey)).slice(0, 16)
  );
  const safetyWords = deriveSwapV2SafetyWords(
    session.rawPayloadBytes,
    their.rawBytes,
    session.ephemeralPublicKey,
    their.publicKey
  );

  // Immediately wipe our single-use ephemeral private key!
  wipeSwapSessionV2(session);

  return {
    secret,
    pairId,
    mySpeakerId,
    theirSpeakerId,
    safetyWords,
    myPresetId: session.presetId,
    myPeriodSeconds: session.periodSeconds,
    theirPresetId: their.presetId,
    theirPeriodSeconds: their.periodSeconds
  };
}

/** Deterministic helper for cross-platform test vectors ONLY. */
export function computeDeterministicSwapV2Vector(params: {
  presetA: LivePresetId;
  periodA: RefreshPeriod;
  privA: Uint8Array;
  presetB: LivePresetId;
  periodB: RefreshPeriod;
  privB: Uint8Array;
  nowSec: number;
}): {
  qrA: string;
  sentencesA: string;
  qrB: string;
  sentencesB: string;
  fromA: CompletedSwapV2;
  fromB: CompletedSwapV2;
} {
  const sA = buildSessionFromPrivateKey({
    presetId: params.presetA,
    periodSeconds: params.periodA,
    nowSec: params.nowSec,
    priv: params.privA.slice()
  });
  const sB = buildSessionFromPrivateKey({
    presetId: params.presetB,
    periodSeconds: params.periodB,
    nowSec: params.nowSec,
    priv: params.privB.slice()
  });
  const qrA = sA.qrPayload;
  const sentencesA = sA.sentencePayload;
  const qrB = sB.qrPayload;
  const sentencesB = sB.sentencePayload;
  const fromA = completeSymmetricSwapV2({ session: sA, theirRaw: sentencesB, nowSec: params.nowSec });
  const fromB = completeSymmetricSwapV2({ session: sB, theirRaw: qrA, nowSec: params.nowSec });
  return { qrA, sentencesA, qrB, sentencesB, fromA, fromB };
}
