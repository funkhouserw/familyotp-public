/**
 * Family OTP — Optional Shared Group Invite (v2, 1-way 10-minute time-masked QR / familyotp:// link)
 * Pure TypeScript — zero React Native imports.
 *
 * Honest security note:
 *   This is a convenience 1-way invite for low-level shared group codes (e.g., family chats).
 *   It masks the payload with the creation minute bucket (NOT embedded in plaintext) so
 *   casual scanning of an old screenshot fails after 10 minutes. It does NOT resist a
 *   determined offline attacker who knows roughly when the link was made.
 *   For high-stakes 1-on-1 calls, use the real 2-way ephemeral X25519 swap (`swapV2.ts`).
 */

import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  base64UrlDecode,
  base64UrlEncode,
  concatBytes,
  lenPrefix,
  normalizeUuid,
  randomBytes,
  sanitizeDisplayName,
  timingSafeEqual,
  uint32BE,
  uint64BE,
  uint8,
  utf8Decode,
  utf8Encode,
  wipeBytes
} from "./encoding";
import {
  assertApprovedLivePreset,
  assertValidPeriod,
  assertValidSecret,
  type LivePresetId,
  type RefreshPeriod
} from "./otp";

export const GROUP_SHARED_SPEAKER_ID = "00000000-0000-4000-8000-000000000000";
export const GROUP_INVITE_PREFIX = "FOTP2G.";
export const GROUP_INVITE_URL_PREFIX = "familyotp://group?d=";
export const GROUP_INVITE_TTL_MINUTES = 10;
export const GROUP_INVITE_TTL_SECONDS = GROUP_INVITE_TTL_MINUTES * 60;

const VERSION_BYTE = 2;
const SALT_BYTES = 16;
const MAC_BYTES = 32;
const HEADER_BYTES = 1 + SALT_BYTES + MAC_BYTES;
const MAX_TOKEN_LENGTH = 512;
const MAX_INPUT_LENGTH = 4096;
const SANE_MIN_UNIX_SEC = 1_577_836_800; // 2020-01-01
const SANE_MAX_UNIX_SEC = 4_102_444_800; // 2100-01-01

const BUCKET_OFFSETS = [0, -1, 1, -2, 2, -3, -4, -5, -6, -7, -8, -9, -10] as const;

export type GroupInviteErrorCode = "invalid-input" | "expired-or-invalid" | "ambiguous";

export class GroupInviteError extends Error {
  readonly code: GroupInviteErrorCode;

  constructor(code: GroupInviteErrorCode, message: string) {
    super(message);
    this.name = "GroupInviteError";
    this.code = code;
  }
}

export interface GroupInviteInput {
  groupId: string;
  name: string;
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  secret: Uint8Array;
  nowSec: number;
}

export interface EncodedGroupInvite {
  token: string;
  url: string;
  expiresAtSec: number;
}

export interface DecodedGroupInvite {
  groupId: string;
  name: string;
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  secret: Uint8Array;
}

function assertSaneNowSec(nowSec: number): void {
  if (!Number.isFinite(nowSec) || nowSec < SANE_MIN_UNIX_SEC || nowSec > SANE_MAX_UNIX_SEC) {
    throw new GroupInviteError(
      "invalid-input",
      "Your phone’s date looks wrong. Check Date & Time in Settings before sharing or joining a group."
    );
  }
}

function deriveInviteKeys(
  salt: Uint8Array,
  minuteBucket: number
): { encKey: Uint8Array; macKey: Uint8Array } {
  const master = hmac(
    sha256,
    utf8Encode("familyotp:v2:group-invite-key"),
    concatBytes(salt, uint64BE(minuteBucket))
  );
  try {
    return {
      encKey: hmac(sha256, master, lenPrefix("enc")),
      macKey: hmac(sha256, master, lenPrefix("mac"))
    };
  } finally {
    wipeBytes(master);
  }
}

function xorCtrStream(key: Uint8Array, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length);
  let offset = 0;
  let block = 0;
  while (offset < data.length) {
    const ks = hmac(sha256, key, uint32BE(block));
    try {
      const take = Math.min(ks.length, data.length - offset);
      for (let i = 0; i < take; i++) {
        out[offset + i] = data[offset + i] ^ ks[i];
      }
      offset += take;
      block += 1;
    } finally {
      wipeBytes(ks);
    }
  }
  return out;
}

function computeInviteMac(
  macKey: Uint8Array,
  salt: Uint8Array,
  ciphertext: Uint8Array
): Uint8Array {
  return hmac(
    sha256,
    macKey,
    concatBytes(
      lenPrefix("familyotp:v2:group-invite-mac"),
      uint8(VERSION_BYTE),
      salt,
      ciphertext
    )
  );
}

export function encodeGroupInvite(input: GroupInviteInput): EncodedGroupInvite {
  assertSaneNowSec(input.nowSec);
  const groupId = normalizeUuid(input.groupId);
  const name = sanitizeDisplayName(input.name, 40);
  if (!name) {
    throw new GroupInviteError("invalid-input", "Group name cannot be empty.");
  }
  assertApprovedLivePreset(input.presetId);
  assertValidPeriod(input.periodSeconds);
  assertValidSecret(input.secret);

  const secretCopy = new Uint8Array(input.secret);
  const plaintext = utf8Encode(
    JSON.stringify({
      v: 2,
      g: groupId,
      n: name,
      p: input.presetId,
      r: input.periodSeconds,
      k: base64UrlEncode(secretCopy)
    })
  );
  wipeBytes(secretCopy);

  const salt = randomBytes(SALT_BYTES);
  const minuteBucket = Math.floor(input.nowSec / 60);
  const { encKey, macKey } = deriveInviteKeys(salt, minuteBucket);
  try {
    const ciphertext = xorCtrStream(encKey, plaintext);
    const mac = computeInviteMac(macKey, salt, ciphertext);
    const frame = concatBytes(uint8(VERSION_BYTE), salt, mac, ciphertext);
    const token = `${GROUP_INVITE_PREFIX}${base64UrlEncode(frame)}`;
    return {
      token,
      url: `${GROUP_INVITE_URL_PREFIX}${encodeURIComponent(token)}`,
      expiresAtSec: Math.floor(input.nowSec) + GROUP_INVITE_TTL_SECONDS
    };
  } finally {
    wipeBytes(encKey);
    wipeBytes(macKey);
    wipeBytes(plaintext);
  }
}

export function extractGroupInviteToken(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_INPUT_LENGTH) return null;

  const unique = new Set<string>();
  const collectFrom = (text: string) => {
    const found = text.match(/FOTP2G\.[A-Za-z0-9_-]+/g);
    if (found) {
      for (const tok of found) unique.add(tok);
    }
  };

  // Handle familyotp://group?... URLs (case-insensitive scheme, strict host check, collect ALL params!)
  if (/^familyotp:\/\//i.test(trimmed)) {
    const afterScheme = trimmed.replace(/^familyotp:\/\//i, "");
    const slashOrQ = afterScheme.search(/[/?#]/);
    const host = (slashOrQ >= 0 ? afterScheme.slice(0, slashOrQ) : afterScheme).toLowerCase();
    if (host !== "group") {
      return null;
    }
    const qIdx = trimmed.indexOf("?");
    const hashIdx = trimmed.indexOf("#");
    if (qIdx >= 0) {
      const query = trimmed.slice(qIdx + 1, hashIdx >= 0 && hashIdx > qIdx ? hashIdx : undefined);
      const params = query.split("&");
      for (const pair of params) {
        const eq = pair.indexOf("=");
        const rawVal = eq >= 0 ? pair.slice(eq + 1) : pair;
        try {
          collectFrom(decodeURIComponent(rawVal.replace(/\+/g, " ")));
        } catch {
          collectFrom(rawVal);
        }
      }
    }
    if (hashIdx >= 0) {
      try {
        collectFrom(decodeURIComponent(trimmed.slice(hashIdx + 1)));
      } catch {
        collectFrom(trimmed.slice(hashIdx + 1));
      }
    }
  } else {
    // Also decode percent-encoded FOTP2G%2E if pasted inside chat text
    collectFrom(trimmed);
    if (/FOTP2G%2E/i.test(trimmed)) {
      try {
        collectFrom(decodeURIComponent(trimmed.replace(/\+/g, " ")));
      } catch {
        // Ignore malformed percent-encoding elsewhere in message
      }
    }
  }

  if (unique.size === 0) return null;
  if (unique.size > 1) {
    throw new GroupInviteError(
      "ambiguous",
      "Found more than one group invite code in that text. Paste just one invite."
    );
  }
  const [token] = unique;
  if (token.length > MAX_TOKEN_LENGTH) return null;
  return token;
}

export function decodeGroupInvite(raw: string, nowSec: number): DecodedGroupInvite {
  assertSaneNowSec(nowSec);
  const token = extractGroupInviteToken(raw);
  if (!token) {
    throw new GroupInviteError(
      "invalid-input",
      "No group invite found. Scan a group QR code or paste a familyotp:// group link."
    );
  }

  let frame: Uint8Array;
  try {
    frame = base64UrlDecode(token.slice(GROUP_INVITE_PREFIX.length));
  } catch {
    throw new GroupInviteError(
      "expired-or-invalid",
      "This group invite code is damaged or invalid. Ask the organizer for a fresh one."
    );
  }

  if (frame.length < HEADER_BYTES + 10 || frame[0] !== VERSION_BYTE) {
    throw new GroupInviteError(
      "expired-or-invalid",
      "This group invite code is invalid or unsupported. Ask the organizer for a fresh one."
    );
  }

  const salt = frame.slice(1, 1 + SALT_BYTES);
  const mac = frame.slice(1 + SALT_BYTES, HEADER_BYTES);
  const ciphertext = frame.slice(HEADER_BYTES);
  const currentBucket = Math.floor(nowSec / 60);

  let matchedEncKey: Uint8Array | null = null;
  for (const offset of BUCKET_OFFSETS) {
    const bucket = currentBucket + offset;
    if (bucket < 0) continue;
    const { encKey, macKey } = deriveInviteKeys(salt, bucket);
    try {
      const expectedMac = computeInviteMac(macKey, salt, ciphertext);
      if (timingSafeEqual(expectedMac, mac)) {
        matchedEncKey = new Uint8Array(encKey);
        break;
      }
    } finally {
      wipeBytes(encKey);
      wipeBytes(macKey);
    }
  }

  if (!matchedEncKey) {
    throw new GroupInviteError(
      "expired-or-invalid",
      "This group invite expired (valid for 10 minutes) or is invalid. Ask the organizer for a fresh one."
    );
  }

  let plaintext: Uint8Array | null = null;
  try {
    plaintext = xorCtrStream(matchedEncKey, ciphertext);
    const parsed = JSON.parse(utf8Decode(plaintext)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || parsed.v !== 2) {
      throw new Error("Invalid invite payload version");
    }
    if (typeof parsed.g !== "string" || typeof parsed.n !== "string") {
      throw new Error("Missing invite fields");
    }
    if (typeof parsed.p !== "string" || typeof parsed.r !== "number" || typeof parsed.k !== "string") {
      throw new Error("Invalid invite code config");
    }
    const groupId = normalizeUuid(parsed.g);
    const name = sanitizeDisplayName(parsed.n, 40);
    if (!name) throw new Error("Empty group name");
    assertApprovedLivePreset(parsed.p);
    assertValidPeriod(parsed.r);
    const secret = base64UrlDecode(parsed.k);
    try {
      assertValidSecret(secret);
    } catch {
      wipeBytes(secret);
      throw new Error("Invalid group secret length");
    }
    return {
      groupId,
      name,
      presetId: parsed.p,
      periodSeconds: parsed.r,
      secret
    };
  } catch (e) {
    if (e instanceof GroupInviteError) throw e;
    throw new GroupInviteError(
      "expired-or-invalid",
      "This group invite could not be read. Ask the organizer for a fresh one."
    );
  } finally {
    wipeBytes(matchedEncKey);
    if (plaintext) wipeBytes(plaintext);
  }
}
