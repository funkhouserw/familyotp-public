/**
 * Family OTP — Audited Cryptographic Derivation Core (v1)
 * Pure TypeScript — zero React Native imports.
 *
 * Implements docs/PLAN.md v3.0 §3.2 exactly:
 *   - HMAC-SHA256 via @noble/hashes
 *   - Unambiguous binary framing (lenPrefix UTF-8 + 16-byte raw UUIDs + BE integers)
 *   - Unbiased rejection sampling over 16-bit BE values
 *   - Uniform overflow chaining: digest_k = HMAC-SHA256(digest_0, uint32_be(k))
 *   - Symmetric boundary clock grace (at most 2 live windows active at any instant)
 *   - Separate async message stamp domain (familyotp:v1:async, numbers-only 6 or 8 digits)
 *   - Per-speaker app-generated backup phrases (4 curated words or 6 digits)
 */

import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  COLOR_BY_ID,
  SHAPE_BY_ID,
  type ColorId,
  type ColorShapeValue,
  type PresetId,
  type ShapeId
} from "../design/palette";
import {
  concatBytes,
  lenPrefix,
  normalizeUuid,
  randomBytes,
  timingSafeEqualStr,
  uint32BE,
  uint64BE,
  uint8,
  uuidToBytes
} from "./encoding";
import { WORDLIST_V1, WORDLIST_V1_SET } from "./wordlist";

/**
 * Canonical symbol order pinned directly inside `src/core/`.
 * Reordering UI arrays in `design/palette.ts` can NEVER silently alter derived codes!
 */
export const CANONICAL_COLOR_ORDER: readonly ColorId[] = [
  "red",
  "blue",
  "yellow",
  "green",
  "orange",
  "black"
] as const;
export const CANONICAL_KID_COLOR_ORDER: readonly ColorId[] = [
  "red",
  "blue",
  "yellow",
  "green"
] as const;
export const CANONICAL_SHAPE_ORDER: readonly ShapeId[] = [
  "circle",
  "square",
  "triangle",
  "star",
  "heart",
  "diamond"
] as const;
export const CANONICAL_KID_SHAPE_ORDER: readonly ShapeId[] = [
  "circle",
  "square",
  "triangle",
  "star"
] as const;

export type RefreshPeriod = 30 | 60 | 120 | 300;
export const ALLOWED_PERIODS: readonly RefreshPeriod[] = [30, 60, 120, 300] as const;

export const APPROVED_LIVE_PRESETS: readonly PresetId[] = [
  "cs_kid_3@v1",
  "cs_std_3@v1",
  "c_only_5@v1",
  "s_only_5@v1",
  "n_4@v1",
  "n_6@v1",
  "w_2@v1",
  "w_3@v1"
] as const;

export type LivePresetId = Exclude<PresetId, "async_n6@v1" | "async_n8@v1">;

export function assertValidPeriod(periodSeconds: number): asserts periodSeconds is RefreshPeriod {
  if (!ALLOWED_PERIODS.includes(periodSeconds as RefreshPeriod)) {
    throw new Error(`Unsupported refresh period: ${periodSeconds}s`);
  }
}

export function assertValidSecret(secret: Uint8Array): void {
  if (!(secret instanceof Uint8Array) || secret.length !== 32) {
    throw new Error(`Expected 32-byte secret, got ${secret?.length}`);
  }
}

export function assertApprovedLivePreset(presetId: string): asserts presetId is LivePresetId {
  if (!APPROVED_LIVE_PRESETS.includes(presetId as PresetId)) {
    throw new Error(`Preset is not approved for live codes: ${presetId}`);
  }
}

export interface LiveCodeValue {
  presetId: LivePresetId;
  canonical: string;
  spoken: string;
  colorShapes?: ColorShapeValue[];
  colors?: ColorId[];
  shapes?: ShapeId[];
  digits?: string;
  words?: string[];
}

export interface DeriveLiveCodeInput {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  periodSeconds: RefreshPeriod;
  presetId: LivePresetId;
  counter: number;
}

/**
 * Unbiased rejection-sampled symbol indices using uint16_be draws from HMAC-SHA256 digest stream.
 * Uniform overflow chaining: digest_k = HMAC-SHA256(digest_0, uint32_be(k)), k = 1, 2, ...
 */
export function sampleIndicesUnbiased(
  digest0: Uint8Array,
  alphabetSize: number,
  count: number
): { indices: number[]; discarded: number; blocksUsed: number } {
  if (digest0.length !== 32) {
    throw new Error("Expected 32-byte initial digest");
  }
  if (!Number.isInteger(alphabetSize) || alphabetSize < 2 || alphabetSize > 65536) {
    throw new RangeError(`Invalid alphabetSize: ${alphabetSize}`);
  }

  const limit = Math.floor(65536 / alphabetSize) * alphabetSize;
  const indices: number[] = [];
  let discarded = 0;
  let k = 0;
  let current = digest0;
  let pos = 0;

  while (indices.length < count) {
    if (pos + 2 > current.length) {
      k += 1;
      current = hmac(sha256, digest0, uint32BE(k));
      pos = 0;
    }
    const val = (current[pos] << 8) | current[pos + 1];
    pos += 2;
    if (val >= limit) {
      discarded += 1;
      continue;
    }
    indices.push(val % alphabetSize);
  }

  return { indices, discarded, blocksUsed: k + 1 };
}

export function computeLiveDigest(input: DeriveLiveCodeInput): Uint8Array {
  assertValidSecret(input.secret);
  assertValidPeriod(input.periodSeconds);
  assertApprovedLivePreset(input.presetId);
  if (!Number.isInteger(input.counter) || input.counter < 0) {
    throw new Error(`Invalid counter: ${input.counter}`);
  }

  const msg = concatBytes(
    lenPrefix("familyotp:v1:live"),
    uuidToBytes(normalizeUuid(input.scopeId)),
    uuidToBytes(normalizeUuid(input.speakerId)),
    uint32BE(input.periodSeconds),
    lenPrefix(input.presetId),
    uint64BE(input.counter)
  );
  return hmac(sha256, input.secret, msg);
}

export function deriveLiveCode(input: DeriveLiveCodeInput): LiveCodeValue {
  const digest0 = computeLiveDigest(input);
  const { presetId } = input;

  if (presetId === "cs_kid_3@v1" || presetId === "cs_std_3@v1") {
    const colorOrder = presetId === "cs_kid_3@v1" ? CANONICAL_KID_COLOR_ORDER : CANONICAL_COLOR_ORDER;
    const shapeOrder = presetId === "cs_kid_3@v1" ? CANONICAL_KID_SHAPE_ORDER : CANONICAL_SHAPE_ORDER;
    const alphabet = colorOrder.length * shapeOrder.length;
    const { indices } = sampleIndicesUnbiased(digest0, alphabet, 3);
    const colorShapes: ColorShapeValue[] = indices.map((idx) => ({
      color: colorOrder[Math.floor(idx / shapeOrder.length)],
      shape: shapeOrder[idx % shapeOrder.length]
    }));
    return {
      presetId,
      colorShapes,
      canonical: colorShapes.map((p) => `${p.color}:${p.shape}`).join("|"),
      spoken: colorShapes
        .map((p) => `${COLOR_BY_ID[p.color].label} ${SHAPE_BY_ID[p.shape].label}`)
        .join(", ")
    };
  }

  if (presetId === "c_only_5@v1") {
    const { indices } = sampleIndicesUnbiased(digest0, CANONICAL_COLOR_ORDER.length, 5);
    const colors = indices.map((i) => CANONICAL_COLOR_ORDER[i]);
    return {
      presetId,
      colors,
      canonical: colors.join("|"),
      spoken: colors.map((c) => COLOR_BY_ID[c].label).join(", ")
    };
  }

  if (presetId === "s_only_5@v1") {
    const { indices } = sampleIndicesUnbiased(digest0, CANONICAL_SHAPE_ORDER.length, 5);
    const shapes = indices.map((i) => CANONICAL_SHAPE_ORDER[i]);
    return {
      presetId,
      shapes,
      canonical: shapes.join("|"),
      spoken: shapes.map((s) => SHAPE_BY_ID[s].label).join(", ")
    };
  }

  if (presetId === "n_4@v1" || presetId === "n_6@v1") {
    const len = presetId === "n_4@v1" ? 4 : 6;
    const { indices } = sampleIndicesUnbiased(digest0, 10, len);
    const digits = indices.join("");
    return {
      presetId,
      digits,
      canonical: digits,
      spoken: len === 4 ? `${digits.slice(0, 2)} ${digits.slice(2)}` : `${digits.slice(0, 3)} ${digits.slice(3)}`
    };
  }

  // Words (w_2@v1, w_3@v1)
  const wordCount = presetId === "w_2@v1" ? 2 : 3;
  const { indices } = sampleIndicesUnbiased(digest0, WORDLIST_V1.length, wordCount);
  const words = indices.map((i) => WORDLIST_V1[i]);
  return {
    presetId,
    words,
    canonical: words.join(" "),
    spoken: words.join(" · ")
  };
}

/**
 * Symmetric edge-grace rule (docs/PLAN.md §3.3):
 *   - 60/120/300s period: 15s edge each side
 *   - 30s period: 5s edge each side
 *   - First edge -> [T-1, T], middle -> [T], last edge -> [T, T+1]
 *   - NEVER more than 2 counters valid at the same instant!
 */
export function getAcceptedLiveCounters(nowSec: number, periodSeconds: RefreshPeriod): number[] {
  assertValidPeriod(periodSeconds);
  if (!Number.isFinite(nowSec) || nowSec < 0) return [0];
  const t = Math.floor(nowSec / periodSeconds);
  const offset = ((Math.floor(nowSec) % periodSeconds) + periodSeconds) % periodSeconds;
  const edge = periodSeconds === 30 ? 5 : 15;
  if (offset < edge && t > 0) return [t - 1, t];
  if (offset >= periodSeconds - edge) return [t, t + 1];
  return [t];
}

export function getSecondsRemaining(nowSec: number, periodSeconds: RefreshPeriod): number {
  assertValidPeriod(periodSeconds);
  const offset = ((Math.floor(nowSec) % periodSeconds) + periodSeconds) % periodSeconds;
  return periodSeconds - offset;
}

export function verifyLiveCode(input: {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  periodSeconds: RefreshPeriod;
  presetId: LivePresetId;
  candidateCanonical: string;
  nowSec: number;
}): { matched: boolean; matchedCounter?: number } {
  const counters = getAcceptedLiveCounters(input.nowSec, input.periodSeconds);
  const normalized = normalizeCanonical(input.presetId, input.candidateCanonical);

  let matched = false;
  let matchedCounter: number | undefined;
  for (const counter of counters) {
    const expected = deriveLiveCode({
      secret: input.secret,
      scopeId: input.scopeId,
      speakerId: input.speakerId,
      periodSeconds: input.periodSeconds,
      presetId: input.presetId,
      counter
    });
    if (timingSafeEqualStr(expected.canonical, normalized)) {
      matched = true;
      matchedCounter = counter;
    }
  }
  return matched ? { matched: true, matchedCounter } : { matched: false };
}

export function normalizeCanonical(presetId: LivePresetId, raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (presetId === "n_4@v1" || presetId === "n_6@v1") {
    return trimmed.replace(/[\s\-]/g, "");
  }
  if (presetId === "w_2@v1" || presetId === "w_3@v1") {
    return trimmed.replace(/[·,\-]+/g, " ").replace(/\s+/g, " ").trim();
  }
  return trimmed;
}

/* -------------------------------------------------------------------------- */
/* Async Message / Email Stamps (familyotp:v1:async, numbers-only 6 or 8)     */
/* -------------------------------------------------------------------------- */

export function deriveAsyncStamp(input: {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  digits: 6 | 8;
  unixSeconds: number;
}): string {
  assertValidSecret(input.secret);
  if (input.digits !== 6 && input.digits !== 8) {
    throw new Error(`Async stamps must be 6 or 8 digits, got ${input.digits}`);
  }
  const minuteBucket = Math.floor(input.unixSeconds / 60);
  const digest0 = hmac(
    sha256,
    input.secret,
    concatBytes(
      lenPrefix("familyotp:v1:async"),
      uuidToBytes(normalizeUuid(input.scopeId)),
      uuidToBytes(normalizeUuid(input.speakerId)),
      uint8(input.digits),
      uint64BE(minuteBucket)
    )
  );
  const { indices } = sampleIndicesUnbiased(digest0, 10, input.digits);
  return indices.join("");
}

export function formatOffsetMinutes(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMinutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

export function formatAsyncSnippet(params: {
  /** Always pass sharedName — NEVER a user's private localName! */
  sharedName: string;
  speakerName: string;
  code: string;
  unixSeconds: number;
  /** Offset in minutes east of UTC (e.g., PST = -480). */
  utcOffsetMinutes: number;
}): string {
  const localMs = (params.unixSeconds + params.utcOffsetMinutes * 60) * 1000;
  const d = new Date(localMs);
  const yyyy = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const grouped =
    params.code.length === 6
      ? `${params.code.slice(0, 3)} ${params.code.slice(3)}`
      : `${params.code.slice(0, 4)} ${params.code.slice(4)}`;
  return `Family OTP (${params.sharedName} · ${params.speakerName}): ${grouped} — ${yyyy}-${mo}-${dd} ${hh}:${mi} ${formatOffsetMinutes(params.utcOffsetMinutes)}`;
}

export interface ParsedAsyncSnippet {
  claimedSharedName: string;
  claimedSpeakerName: string;
  digits: string;
  digitCount: 6 | 8;
  unixSeconds: number;
  offsetStr: string;
}

const SNIPPET_REGEX =
  /^Family OTP \((.+?) · (.+?)\):\s*([0-9][0-9\s]{4,10}[0-9])\s*[—\-–]\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})\s+([+-]\d{2}:\d{2})$/;

export function parseAsyncSnippet(raw: string): ParsedAsyncSnippet | null {
  const match = raw.trim().match(SNIPPET_REGEX);
  if (!match) return null;
  const [, claimedSharedName, claimedSpeakerName, rawDigits, y, mo, d, h, mi, offsetStr] = match;
  const digits = rawDigits.replace(/\s+/g, "");
  if (digits.length !== 6 && digits.length !== 8) return null;

  const sign = offsetStr[0] === "+" ? 1 : -1;
  const offH = Number(offsetStr.slice(1, 3));
  const offM = Number(offsetStr.slice(4, 6));
  if (offH > 14 || offM > 59) return null;
  const offsetMinutes = sign * (offH * 60 + offM);

  const yn = Number(y);
  const mon = Number(mo);
  const dn = Number(d);
  const hn = Number(h);
  const min = Number(mi);
  if (mon < 1 || mon > 12 || dn < 1 || dn > 31 || hn > 23 || min > 59) return null;

  // Reject impossible calendar dates (e.g., 2026-02-31) via strict round-trip check!
  const check = new Date(Date.UTC(yn, mon - 1, dn, hn, min));
  if (
    check.getUTCFullYear() !== yn ||
    check.getUTCMonth() !== mon - 1 ||
    check.getUTCDate() !== dn ||
    check.getUTCHours() !== hn ||
    check.getUTCMinutes() !== min
  ) {
    return null;
  }

  const utcMs = check.getTime() - offsetMinutes * 60_000;
  if (!Number.isFinite(utcMs) || utcMs < 60_000) return null;

  return {
    claimedSharedName: claimedSharedName.trim(),
    claimedSpeakerName: claimedSpeakerName.trim(),
    digits,
    digitCount: digits.length as 6 | 8,
    unixSeconds: Math.floor(utcMs / 1000),
    offsetStr
  };
}

export function formatAgeLabel(ageSeconds: number): string {
  const s = Math.max(0, Math.floor(ageSeconds));
  if (s < 90) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} ${m === 1 ? "minute" : "minutes"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} ${h === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(h / 24);
  return `${days} days ago`;
}

export function verifyAsyncStamp(input: {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  candidateDigits: string;
  stampUnixSeconds: number;
  nowSec: number;
}): {
  status: "matched" | "mismatch" | "future-refused";
  ageSeconds: number;
  ageLabel: string;
  /** Flags stamps older than 15 minutes as stale. */
  staleWarning: boolean;
} {
  const digits = input.candidateDigits.replace(/\s+/g, "");
  if (digits.length !== 6 && digits.length !== 8) {
    return { status: "mismatch", ageSeconds: 0, ageLabel: "Invalid length", staleWarning: false };
  }
  if (input.stampUnixSeconds > input.nowSec + 60) {
    return {
      status: "future-refused",
      ageSeconds: input.stampUnixSeconds - input.nowSec,
      ageLabel: "In the future",
      staleWarning: true
    };
  }

  const ageSeconds = Math.max(0, input.nowSec - input.stampUnixSeconds);
  const ageLabel = formatAgeLabel(ageSeconds);
  const staleWarning = ageSeconds > 15 * 60;

  let matched = false;
  for (const deltaMin of [-1, 0, 1]) {
    const candidateUnix = input.stampUnixSeconds + deltaMin * 60;
    if (!Number.isFinite(candidateUnix) || candidateUnix < 0) continue;
    const expected = deriveAsyncStamp({
      secret: input.secret,
      scopeId: input.scopeId,
      speakerId: input.speakerId,
      digits: digits.length as 6 | 8,
      unixSeconds: candidateUnix
    });
    if (timingSafeEqualStr(expected, digits)) {
      matched = true;
    }
  }

  return {
    status: matched ? "matched" : "mismatch",
    ageSeconds,
    ageLabel,
    staleWarning
  };
}

/* -------------------------------------------------------------------------- */
/* Per-Speaker App-Generated Backup Phrases (Pairs only in v1)                */
/* -------------------------------------------------------------------------- */

export interface BackupPhraseSlot {
  slot: number; // 1..3
  format: "words4" | "digits6";
  phrase: string;
  burned: boolean;
}

export function deriveBackupPhrases(input: {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  epoch: number;
  format: "words4" | "digits6";
  count?: number;
}): BackupPhraseSlot[] {
  assertValidSecret(input.secret);
  const normScope = normalizeUuid(input.scopeId);
  const normSpeaker = normalizeUuid(input.speakerId);
  if (!Number.isInteger(input.epoch) || input.epoch < 1) {
    throw new Error(`Invalid backup epoch: ${input.epoch}`);
  }
  const count = input.count ?? 3;
  const slots: BackupPhraseSlot[] = [];

  for (let s = 1; s <= count; s++) {
    const digest = hmac(
      sha256,
      input.secret,
      concatBytes(
        lenPrefix("familyotp:v1:backup"),
        uuidToBytes(normScope),
        uuidToBytes(normSpeaker),
        uint32BE(input.epoch),
        uint8(s),
        lenPrefix(input.format)
      )
    );
    if (input.format === "words4") {
      const { indices } = sampleIndicesUnbiased(digest, WORDLIST_V1.length, 4);
      slots.push({
        slot: s,
        format: input.format,
        phrase: indices.map((i) => WORDLIST_V1[i]).join(" "),
        burned: false
      });
    } else {
      const { indices } = sampleIndicesUnbiased(digest, 10, 6);
      slots.push({
        slot: s,
        format: input.format,
        phrase: indices.join(""),
        burned: false
      });
    }
  }
  return slots;
}

export function generateBackupPhrases(
  format: "words4" | "digits6",
  count = 3
): BackupPhraseSlot[] {
  const slots: BackupPhraseSlot[] = [];
  for (let s = 1; s <= count; s++) {
    const entropy = randomBytes(32);
    if (format === "words4") {
      const { indices } = sampleIndicesUnbiased(entropy, WORDLIST_V1.length, 4);
      slots.push({
        slot: s,
        format,
        phrase: indices.map((i) => WORDLIST_V1[i]).join(" "),
        burned: false
      });
    } else {
      const { indices } = sampleIndicesUnbiased(entropy, 10, 6);
      slots.push({
        slot: s,
        format,
        phrase: indices.join(""),
        burned: false
      });
    }
  }
  return slots;
}

export function autocompleteWords(prefix: string, limit = 5): string[] {
  const clean = prefix.trim().toLowerCase();
  if (!clean) return [];
  const out: string[] = [];
  for (const w of WORDLIST_V1) {
    if (w.startsWith(clean)) {
      out.push(w);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export function isWordInList(word: string): boolean {
  return WORDLIST_V1_SET.has(word.trim().toLowerCase());
}

export function verifyBackupPhrase(
  slots: BackupPhraseSlot[],
  candidateRaw: string
): { matched: boolean; matchedSlot?: number } {
  const cleaned = candidateRaw.trim().toLowerCase().replace(/[·,\-\s]+/g, " ");
  const digitsOnly = cleaned.replace(/\s+/g, "");

  let matchedSlot: number | undefined;
  for (const slot of slots) {
    if (slot.burned) continue;
    const candidate = slot.format === "digits6" ? digitsOnly : cleaned;
    if (timingSafeEqualStr(slot.phrase, candidate)) {
      matchedSlot = slot.slot;
    }
  }
  return matchedSlot !== undefined ? { matched: true, matchedSlot } : { matched: false };
}

/* -------------------------------------------------------------------------- */
/* Literal-code copy-with-time & older-timestamp checker (v2 simplified UX)   */
/* -------------------------------------------------------------------------- */

function formatUtcOffsetLabel(utcOffsetMinutes: number): string {
  const sign = utcOffsetMinutes < 0 ? "-" : "+";
  const abs = Math.abs(Math.round(utcOffsetMinutes));
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

export function formatLiteralCodeForCopy(code: LiveCodeValue): string {
  if (code.digits) {
    return code.digits.length === 6
      ? `${code.digits.slice(0, 3)} ${code.digits.slice(3)}`
      : code.digits.length === 4
        ? `${code.digits.slice(0, 2)} ${code.digits.slice(2)}`
        : code.digits;
  }
  if (code.words) {
    return code.words.join(" ");
  }
  if (code.colorShapes) {
    return code.colorShapes
      .map((p) => `${COLOR_BY_ID[p.color].label} ${SHAPE_BY_ID[p.shape].label}`)
      .join(", ");
  }
  if (code.colors) {
    return code.colors.map((c) => COLOR_BY_ID[c].label).join(", ");
  }
  if (code.shapes) {
    return code.shapes.map((s) => SHAPE_BY_ID[s].label).join(", ");
  }
  return code.canonical;
}

export function formatLiteralCodeWithTime(input: {
  code: LiveCodeValue;
  unixSeconds: number;
  utcOffsetMinutes: number;
}): string {
  if (!Number.isFinite(input.unixSeconds) || input.unixSeconds < 0) {
    throw new Error("Invalid unixSeconds for formatLiteralCodeWithTime");
  }
  if (!Number.isFinite(input.utcOffsetMinutes) || Math.abs(input.utcOffsetMinutes) > 840) {
    throw new Error("Invalid utcOffsetMinutes for formatLiteralCodeWithTime");
  }
  const shiftedMs = (input.unixSeconds + input.utcOffsetMinutes * 60) * 1000;
  const d = new Date(shiftedMs);
  const yyyy = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mi = String(d.getUTCMinutes()).padStart(2, "0");
  const off = formatUtcOffsetLabel(input.utcOffsetMinutes);
  return `${formatLiteralCodeForCopy(input.code)} — ${yyyy}-${mo}-${dd} ${hh}:${mi} ${off}`;
}

const VALID_COLOR_IDS = new Set<string>(CANONICAL_COLOR_ORDER);
const VALID_KID_COLOR_IDS = new Set<string>(CANONICAL_KID_COLOR_ORDER);
const VALID_SHAPE_IDS = new Set<string>(CANONICAL_SHAPE_ORDER);
const VALID_KID_SHAPE_IDS = new Set<string>(CANONICAL_KID_SHAPE_ORDER);

export function normalizeLiteralCandidate(
  presetId: LivePresetId,
  rawInput: string
): string | null {
  if (typeof rawInput !== "string") return null;
  const cleaned = rawInput.trim().toLowerCase();
  if (!cleaned) return null;

  if (presetId === "n_4@v1" || presetId === "n_6@v1") {
    const digitsOnly = cleaned.replace(/[\s\-_.·]+/g, "");
    const wantLen = presetId === "n_4@v1" ? 4 : 6;
    return new RegExp(`^\\d{${wantLen}}$`).test(digitsOnly) ? digitsOnly : null;
  }

  if (presetId === "w_2@v1" || presetId === "w_3@v1") {
    const words = cleaned
      .replace(/[^a-z\s]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const wantLen = presetId === "w_2@v1" ? 2 : 3;
    return words.length === wantLen ? words.join(" ") : null;
  }

  if (presetId === "c_only_5@v1") {
    const tokens = cleaned
      .replace(/[^a-z\s]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length !== 5 || !tokens.every((tok) => VALID_COLOR_IDS.has(tok))) return null;
    return tokens.join("|");
  }

  if (presetId === "s_only_5@v1") {
    const tokens = cleaned
      .replace(/[^a-z\s]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length !== 5 || !tokens.every((tok) => VALID_SHAPE_IDS.has(tok))) return null;
    return tokens.join("|");
  }

  // cs_kid_3@v1 or cs_std_3@v1: expect 3 color-shape pairs
  const colors = presetId === "cs_kid_3@v1" ? VALID_KID_COLOR_IDS : VALID_COLOR_IDS;
  const shapes = presetId === "cs_kid_3@v1" ? VALID_KID_SHAPE_IDS : VALID_SHAPE_IDS;
  const words = cleaned
    .replace(/[^a-z\s]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length !== 6) return null;
  const pairs: string[] = [];
  for (let i = 0; i < 6; i += 2) {
    const c = words[i];
    const s = words[i + 1];
    if (!colors.has(c) || !shapes.has(s)) return null;
    pairs.push(`${c}:${s}`);
  }
  return pairs.join("|");
}

function formatAgeLabelLiteral(ageSec: number): string {
  const s = Math.max(0, Math.round(ageSec));
  if (s < 90) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}

export function verifyLiteralCodeAtTimestamp(input: {
  secret: Uint8Array;
  scopeId: string;
  speakerId: string;
  presetId: LivePresetId;
  periodSeconds: RefreshPeriod;
  candidateRaw: string;
  stampUnixSeconds: number;
  nowSec: number;
}): {
  status: "matched" | "no-match" | "future-refused" | "bad-format";
  ageLabel?: string;
  staleWarning?: boolean;
} {
  assertValidSecret(input.secret);
  assertApprovedLivePreset(input.presetId);
  assertValidPeriod(input.periodSeconds);

  if (!Number.isFinite(input.nowSec) || input.nowSec < 0) {
    return { status: "bad-format" };
  }
  if (!Number.isFinite(input.stampUnixSeconds) || input.stampUnixSeconds < 0) {
    return { status: "bad-format" };
  }
  const futureSkewSec = Math.min(60, input.periodSeconds);
  if (input.stampUnixSeconds > input.nowSec + futureSkewSec) {
    return { status: "future-refused" };
  }
  const canonical = normalizeLiteralCandidate(input.presetId, input.candidateRaw);
  if (!canonical) {
    return { status: "bad-format" };
  }

  const maxCounter = Math.floor((input.nowSec + futureSkewSec) / input.periodSeconds);
  const baseCounter = Math.floor(input.stampUnixSeconds / input.periodSeconds);
  let matched = false;
  for (const offset of [0, -1, 1]) {
    const c = baseCounter + offset;
    if (c < 0 || c > maxCounter) continue;
    const expected = deriveLiveCode({
      secret: input.secret,
      scopeId: input.scopeId,
      speakerId: input.speakerId,
      periodSeconds: input.periodSeconds,
      presetId: input.presetId,
      counter: c
    });
    if (timingSafeEqualStr(expected.canonical, canonical)) {
      matched = true;
    }
  }
  if (!matched) return { status: "no-match" };

  const ageSec = Math.max(0, input.nowSec - input.stampUnixSeconds);
  return {
    status: "matched",
    ageLabel: formatAgeLabelLiteral(ageSec),
    staleWarning: ageSec > Math.max(300, input.periodSeconds * 2)
  };
}

export interface ParsedLiteralSnippet {
  codeText: string;
  unixSeconds: number;
  dateStr: string;
  timeStr: string;
  offsetStr: string;
}

export function parseLiteralMessageSnippet(text: string): ParsedLiteralSnippet | null {
  if (typeof text !== "string" || !text.trim() || text.length > 8192) return null;
  const re = /([A-Za-z0-9,\s\-]{2,80}?)\s*(?:—|\u2013|--|-)\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+([+-]\d{2}:\d{2})/;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const m = re.exec(line);
    if (!m) continue;
    let codeText = m[1].trim();
    const colonIdx = codeText.lastIndexOf(":");
    if (colonIdx >= 0) {
      codeText = codeText.slice(colonIdx + 1).trim();
    } else if (/\bcode\s+(?:is|was)\s+/i.test(codeText)) {
      codeText = codeText.replace(/^.*\bcode\s+(?:is|was)\s+/i, "").trim();
    }
    const dateStr = m[2];
    const timeStr = m[3];
    const offsetStr = m[4];
    const [y, mo, dd] = dateStr.split("-").map(Number);
    const [hh, mi] = timeStr.split(":").map(Number);
    const sign = offsetStr[0] === "-" ? -1 : 1;
    const [oh, om] = offsetStr.slice(1).split(":").map(Number);
    if (
      mo < 1 || mo > 12 ||
      dd < 1 || dd > 31 ||
      hh < 0 || hh > 23 ||
      mi < 0 || mi > 59 ||
      oh > 14 || om > 59
    ) {
      continue;
    }
    const offsetMin = sign * (oh * 60 + om);
    const checkDate = new Date(Date.UTC(y, mo - 1, dd, hh, mi, 0));
    if (
      checkDate.getUTCFullYear() !== y ||
      checkDate.getUTCMonth() !== mo - 1 ||
      checkDate.getUTCDate() !== dd
    ) {
      continue;
    }
    const unixSeconds = Math.floor(checkDate.getTime() / 1000) - offsetMin * 60;
    if (unixSeconds < 0) continue;
    return { codeText, unixSeconds, dateStr, timeStr, offsetStr };
  }
  return null;
}
