/**
 * Family OTP — Encrypted Move to New Phone Protocol (v2, C6 / Q5 / Decision #2)
 * Pure TypeScript — zero React Native imports.
 *
 * ZERO plaintext secrets ever appear in any Move QR code:
 *   1. New phone creates an ephemeral X25519 keypair (10-min TTL) and shows `FOTP2M0.<base64url(pk_new || chk16)>`.
 *   2. Old phone scans `FOTP2M0.`, creates an ephemeral `(sk_old, pk_old)`, derives `(encKey, macKey)`
 *      via HKDF-SHA256 from `X25519(sk_old, pk_new)`, encrypts the JSON bundle with HMAC-SHA256
 *      counter-mode stream cipher, authenticates `(bundleId, total, pkOld, pkNew, ciphertext)` with
 *      Encrypt-then-MAC (`familyotp:v2:move`), wipes all ephemeral keys in `finally` blocks,
 *      and emits chunked `FOTP2M.` QR parts (max 80).
 *   3. New phone checks session expiry, reassembles parts, verifies the MAC in constant time
 *      BEFORE decrypting or trusting ciphertext, wipes keys + plaintext buffer, and returns the
 *      bundle JSON + 6-digit confirm code.
 */

import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  base64UrlDecode,
  base64UrlEncode,
  bytesToHex,
  concatBytes,
  hexToBytes,
  lenPrefix,
  randomBytes,
  timingSafeEqual,
  timingSafeEqualStr,
  uint32BE,
  utf8Decode,
  utf8Encode,
  wipeBytes
} from "./encoding";
import { deriveMoveConfirmCode, MAX_MOVE_PARTS } from "./pairing";

export const QR_PREFIX_MOVE_INIT_V2 = "FOTP2M0.";
export const QR_PREFIX_MOVE_PART_V2 = "FOTP2M.";
export const MOVE_SESSION_TTL_SECONDS = 600;

export interface MoveReceiverSessionV2 {
  ephemeralPrivateKey: Uint8Array;
  ephemeralPublicKey: Uint8Array;
  initQr: string;
  createdAtSec: number;
  expiresAtSec: number;
  finalized: boolean;
}

export interface MoveBundlePartV2 {
  v: 2;
  bundleId: string;
  part: number; // 1..total
  total: number;
  pkOldB64: string;
  tagB64: string;
  sha256: string;
  dataB64: string;
}

function initChecksum(pk: Uint8Array): Uint8Array {
  return sha256(concatBytes(lenPrefix("familyotp:v2:move-init"), pk)).slice(0, 2);
}

function isAllZero(bytes: Uint8Array): boolean {
  let acc = 0;
  for (let i = 0; i < bytes.length; i++) acc |= bytes[i];
  return acc === 0;
}

function xorCtrStream(key: Uint8Array, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  let offset = 0;
  let block = 0;
  while (offset < data.length) {
    const ks = hmac(sha256, key, uint32BE(block));
    const take = Math.min(ks.length, data.length - offset);
    for (let i = 0; i < take; i++) {
      out[offset + i] = data[offset + i] ^ ks[i];
    }
    offset += take;
    block += 1;
  }
  return out;
}

function deriveMoveKeys(
  myPriv: Uint8Array,
  theirPub: Uint8Array,
  pkOld: Uint8Array,
  pkNew: Uint8Array
): { encKey: Uint8Array; macKey: Uint8Array } {
  const shared = x25519.getSharedSecret(myPriv, theirPub);
  if (isAllZero(shared)) {
    wipeBytes(shared);
    throw new Error("Rejected weak key during transfer");
  }
  const salt = sha256(concatBytes(pkOld, pkNew));
  const okm = hkdf(sha256, shared, salt, utf8Encode("familyotp:v2:move-keys"), 64);
  wipeBytes(shared);
  try {
    return { encKey: okm.slice(0, 32), macKey: okm.slice(32, 64) };
  } finally {
    wipeBytes(okm);
  }
}

function deriveAuthenticatedConfirmCode(macKey: Uint8Array, sha256Hex: string): string {
  // Bind confirmCode strictly to macKey so an observer seeing a plaintext QR part cannot forge it (Pass 4 H2).
  const macHex = bytesToHex(
    hmac(sha256, macKey, concatBytes(lenPrefix("familyotp:v2:confirm"), utf8Encode(sha256Hex)))
  );
  return deriveMoveConfirmCode(macHex);
}

function computeMoveTag(
  macKey: Uint8Array,
  bundleId: string,
  total: number,
  pkOld: Uint8Array,
  pkNew: Uint8Array,
  ciphertext: Uint8Array
): Uint8Array {
  return hmac(
    sha256,
    macKey,
    concatBytes(
      lenPrefix("familyotp:v2:move"),
      lenPrefix(bundleId),
      uint32BE(total),
      pkOld,
      pkNew,
      ciphertext
    )
  );
}

export function createMoveReceiverSessionV2(nowSec = Math.floor(Date.now() / 1000)): MoveReceiverSessionV2 {
  const priv = randomBytes(32);
  const pub = x25519.getPublicKey(priv);
  const initQr = `${QR_PREFIX_MOVE_INIT_V2}${base64UrlEncode(concatBytes(pub, initChecksum(pub)))}`;
  return {
    ephemeralPrivateKey: priv,
    ephemeralPublicKey: pub,
    initQr,
    createdAtSec: nowSec,
    expiresAtSec: nowSec + MOVE_SESSION_TTL_SECONDS,
    finalized: false
  };
}

export function wipeMoveReceiverSessionV2(session: MoveReceiverSessionV2): void {
  wipeBytes(session.ephemeralPrivateKey);
  session.finalized = true;
}

export function decodeMoveInitQrV2(raw: string): Uint8Array {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_MOVE_INIT_V2)) {
    throw new Error("Scan the Move code shown on your new phone first.");
  }
  const bytes = base64UrlDecode(s.slice(QR_PREFIX_MOVE_INIT_V2.length));
  if (bytes.length !== 34) {
    throw new Error("Invalid new-phone transfer QR code.");
  }
  const pkNew = bytes.slice(0, 32);
  const providedChk = bytes.slice(32, 34);
  if (isAllZero(pkNew) || !timingSafeEqual(providedChk, initChecksum(pkNew))) {
    throw new Error("New-phone transfer QR code failed its safety check.");
  }
  return pkNew;
}

export function encryptMoveBundleV2(
  bundleJson: string,
  newPhoneInitQr: string,
  maxChunkBytes = 750
): { parts: string[]; bundleId: string; sha256Hex: string; confirmCode: string } {
  const pkNew = decodeMoveInitQrV2(newPhoneInitQr);
  const skOld = randomBytes(32);
  let pkOld: Uint8Array;
  let encKey: Uint8Array | undefined;
  let macKey: Uint8Array | undefined;
  let plaintext: Uint8Array | undefined;

  try {
    pkOld = x25519.getPublicKey(skOld);
    const keys = deriveMoveKeys(skOld, pkNew, pkOld, pkNew);
    encKey = keys.encKey;
    macKey = keys.macKey;

    plaintext = utf8Encode(bundleJson);
    const ciphertext = xorCtrStream(encKey, plaintext);
    const sha256Bytes = sha256(ciphertext);
    const sha256Hex = bytesToHex(sha256Bytes);
    const bundleIdBytes = randomBytes(6);
    const bundleId = bytesToHex(bundleIdBytes);
    const total = Math.max(1, Math.ceil(ciphertext.length / maxChunkBytes));
    if (total > MAX_MOVE_PARTS) {
      throw new Error(
        `Transfer bundle is too large (${total} QR parts; max is ${MAX_MOVE_PARTS}). Remove unused entries or add them again on the new phone.`
      );
    }

    const tag = computeMoveTag(macKey, bundleId, total, pkOld, pkNew, ciphertext);
    const parts: string[] = [];
    // Single-pass binary framing (no double-base64url JSON bloat — Pass 5 C2):
    // Part 1:    [v=2(1) | part=1(1) | total(1) | bundleId(6) | pkOld(32) | tag(32) | sha256(32) | chunk]
    // Parts 2..: [v=2(1) | part(1)   | total(1) | bundleId(6) | chunk]
    for (let i = 0; i < total; i++) {
      const chunk = ciphertext.slice(i * maxChunkBytes, (i + 1) * maxChunkBytes);
      const partNum = i + 1;
      const frame =
        partNum === 1
          ? concatBytes(new Uint8Array([2, partNum, total]), bundleIdBytes, pkOld, tag, sha256Bytes, chunk)
          : concatBytes(new Uint8Array([2, partNum, total]), bundleIdBytes, chunk);
      parts.push(`${QR_PREFIX_MOVE_PART_V2}${base64UrlEncode(frame)}`);
    }

    return {
      parts,
      bundleId,
      sha256Hex,
      confirmCode: deriveAuthenticatedConfirmCode(macKey, sha256Hex)
    };
  } finally {
    wipeBytes(skOld);
    if (encKey) wipeBytes(encKey);
    if (macKey) wipeBytes(macKey);
    if (plaintext) wipeBytes(plaintext);
  }
}

export function decodeMoveBundlePartV2(raw: string): MoveBundlePartV2 {
  const s = raw.trim();
  if (!s.startsWith(QR_PREFIX_MOVE_PART_V2) || s.length > 4096) {
    throw new Error("Not a valid encrypted Move QR code.");
  }
  let rawBytes: Uint8Array;
  try {
    rawBytes = base64UrlDecode(s.slice(QR_PREFIX_MOVE_PART_V2.length));
  } catch {
    throw new Error("Invalid encrypted Move QR part.");
  }
  if (rawBytes.length >= 10 && rawBytes[0] === 2) {
    const part = rawBytes[1];
    const total = rawBytes[2];
    if (!Number.isInteger(part) || !Number.isInteger(total) || part < 1 || part > total || total > MAX_MOVE_PARTS) {
      throw new Error("Move QR part index is out of range.");
    }
    const bundleId = bytesToHex(rawBytes.slice(3, 9));
    if (part === 1) {
      if (rawBytes.length < 105) {
        throw new Error("Invalid encrypted Move QR header part.");
      }
      const pkOldB64 = base64UrlEncode(rawBytes.slice(9, 41));
      const tagB64 = base64UrlEncode(rawBytes.slice(41, 73));
      const sha256Hex = bytesToHex(rawBytes.slice(73, 105));
      const dataB64 = base64UrlEncode(rawBytes.slice(105));
      return { v: 2, bundleId, part, total, pkOldB64, tagB64, sha256: sha256Hex, dataB64 };
    }
    const dataB64 = base64UrlEncode(rawBytes.slice(9));
    return { v: 2, bundleId, part, total, pkOldB64: "", tagB64: "", sha256: "", dataB64 };
  }
  // Backwards-compatible fallback for JSON-framed v2 parts
  let parsed: unknown;
  try {
    parsed = JSON.parse(utf8Decode(rawBytes));
  } catch {
    throw new Error("Invalid encrypted Move QR part.");
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid encrypted Move QR part.");
  }
  const part = parsed as MoveBundlePartV2;
  if (part.v !== 2 || !Number.isInteger(part.part) || !Number.isInteger(part.total)) {
    throw new Error("Invalid encrypted Move QR part.");
  }
  if (part.part < 1 || part.part > part.total || part.total > MAX_MOVE_PARTS) {
    throw new Error("Move QR part index is out of range.");
  }
  if (
    typeof part.bundleId !== "string" ||
    part.bundleId.length === 0 ||
    part.bundleId.length > 64 ||
    typeof part.sha256 !== "string" ||
    !/^[0-9a-f]{64}$/i.test(part.sha256) ||
    typeof part.pkOldB64 !== "string" ||
    part.pkOldB64.length > 64 ||
    typeof part.tagB64 !== "string" ||
    part.tagB64.length > 64 ||
    typeof part.dataB64 !== "string" ||
    part.dataB64.length > 2048
  ) {
    throw new Error("Invalid encrypted Move QR part fields.");
  }
  return part;
}

export function decryptMoveBundleV2(
  rawParts: string[],
  session: MoveReceiverSessionV2,
  nowSec = Math.floor(Date.now() / 1000)
): { bundleJson: string; sha256Hex: string; confirmCode: string } {
  if (!Number.isFinite(nowSec) || nowSec < 0) {
    throw new Error("Phone clock looks wrong. Check date and time.");
  }
  if (session.finalized) {
    throw new Error("This transfer session was already completed.");
  }
  if (nowSec > session.expiresAtSec) {
    wipeMoveReceiverSessionV2(session);
    throw new Error("This transfer session expired after 10 minutes. Start a fresh move.");
  }
  if (rawParts.length === 0 || rawParts.length > MAX_MOVE_PARTS) {
    throw new Error(rawParts.length === 0 ? "No Move QR parts scanned yet." : "Too many Move QR parts.");
  }
  const decoded = rawParts.map(decodeMoveBundlePartV2);
  const { bundleId, total } = decoded[0];
  const byPart = new Map<number, MoveBundlePartV2>();
  for (const p of decoded) {
    if (p.bundleId !== bundleId || p.total !== total) {
      throw new Error("Move QR parts belong to different transfers.");
    }
    const existing = byPart.get(p.part);
    if (existing && existing.dataB64 !== p.dataB64) {
      throw new Error("Conflicting duplicate Move QR part detected.");
    }
    byPart.set(p.part, p);
  }
  if (byPart.size !== total) {
    throw new Error(`Missing Move QR parts (${byPart.size} of ${total} scanned).`);
  }

  const headerPart = byPart.get(1);
  if (!headerPart || !headerPart.pkOldB64 || !headerPart.tagB64 || !headerPart.sha256) {
    throw new Error("Missing Move QR part 1 header.");
  }
  const { sha256: expectedHash, pkOldB64, tagB64 } = headerPart;
  for (const p of byPart.values()) {
    if (p.part > 1 && p.pkOldB64 && (p.pkOldB64 !== pkOldB64 || p.tagB64 !== tagB64 || p.sha256 !== expectedHash)) {
      throw new Error("Move QR parts belong to different transfers.");
    }
  }

  const chunks: Uint8Array[] = [];
  for (let i = 1; i <= total; i++) {
    chunks.push(base64UrlDecode(byPart.get(i)!.dataB64));
  }
  const ciphertext = concatBytes(...chunks);
  const pkOld = base64UrlDecode(pkOldB64);
  const providedTag = base64UrlDecode(tagB64);
  if (pkOld.length !== 32 || isAllZero(pkOld)) {
    throw new Error("Invalid sender key in transfer bundle.");
  }

  let encKey: Uint8Array | undefined;
  let macKey: Uint8Array | undefined;
  let plaintext: Uint8Array | undefined;

  try {
    const keys = deriveMoveKeys(
      session.ephemeralPrivateKey,
      pkOld,
      pkOld,
      session.ephemeralPublicKey
    );
    encKey = keys.encKey;
    macKey = keys.macKey;

    // Verify Encrypt-then-MAC in constant time BEFORE checking sha256 or decrypting!
    const expectedTag = computeMoveTag(
      macKey,
      bundleId,
      total,
      pkOld,
      session.ephemeralPublicKey,
      ciphertext
    );
    if (!timingSafeEqual(providedTag, expectedTag)) {
      throw new Error("Transfer bundle authentication failed — start the move again.");
    }

    const actualHash = bytesToHex(sha256(ciphertext));
    if (!timingSafeEqualStr(actualHash, expectedHash)) {
      throw new Error("Move bundle checksum failed — please scan again.");
    }

    plaintext = xorCtrStream(encKey, ciphertext);
    const bundleJson = utf8Decode(plaintext);
    wipeMoveReceiverSessionV2(session);

    return {
      bundleJson,
      sha256Hex: actualHash,
      confirmCode: deriveAuthenticatedConfirmCode(macKey, actualHash)
    };
  } finally {
    if (encKey) wipeBytes(encKey);
    if (macKey) wipeBytes(macKey);
    if (plaintext) wipeBytes(plaintext);
  }
}
