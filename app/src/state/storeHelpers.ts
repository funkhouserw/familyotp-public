/**
 * Pure-TS state invariants & Parent PIN hashing helpers (zero React imports).
 */

import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import {
  bytesToHex,
  concatBytes,
  hexToBytes,
  randomBytes,
  sanitizeDisplayName,
  timingSafeEqualStr,
  utf8Encode
} from "../core/encoding";
import { ALLOWED_PERIODS, APPROVED_LIVE_PRESETS, parseAsyncSnippet, verifyAsyncStamp } from "../core/otp";
import type { StoredMetadata } from "../storage/vault";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_PHOTO_DATA_URI_REGEX = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function isSafeRecordMap(obj: unknown): obj is Record<string, number> {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return false;
  for (const k of Object.keys(obj)) {
    if (DANGEROUS_KEYS.has(k)) return false;
    const v = (obj as Record<string, unknown>)[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return false;
  }
  return true;
}

function isValidSlotArray(arr: unknown): arr is number[] {
  if (!Array.isArray(arr)) return false;
  return arr.every((x) => typeof x === "number" && Number.isInteger(x) && x >= 1 && x <= 3);
}

export const MAX_PINS = 4;
export const MAX_BACKUP_TRIES_PER_EPOCH = 3;

export function backupAttemptKey(scopeId: string, speakerId: string, epoch: number): string {
  return `${scopeId}:${speakerId}:${epoch}`;
}

export function pruneOldRetryCounts(
  meta: StoredMetadata,
  nowSec: number
): StoredMetadata {
  const periods = new Map<string, number>();
  for (const s of meta.scopes) periods.set(s.id, s.periodSeconds);
  for (const p of meta.people ?? []) periods.set(p.id, p.theirPeriodSeconds);
  const next: Record<string, number> = {};
  for (const [key, count] of Object.entries(meta.retryCounts)) {
    const parts = key.split(":");
    if (parts.length !== 3) continue;
    const period = periods.get(parts[0]);
    if (!period) continue;
    const counter = Number(parts[2]);
    const currentCounter = Math.floor(nowSec / period);
    // Keep only current window and ±2 adjacent windows
    if (Number.isInteger(counter) && Math.abs(currentCounter - counter) <= 2) {
      next[key] = count;
    }
  }
  return { ...meta, retryCounts: next };
}

export function validateImportedMetadata(raw: unknown): raw is StoredMetadata {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Partial<StoredMetadata>;
  if (
    (m.schemaVersion !== 1 && m.schemaVersion !== 2) ||
    !Array.isArray(m.folders) ||
    !Array.isArray(m.scopes) ||
    typeof m.onboarded !== "boolean" ||
    typeof m.childMode !== "boolean" ||
    (m.checkMode !== "tap-what-you-hear" && m.checkMode !== "show-expected") ||
    (m.styleDirection !== undefined &&
      m.styleDirection !== "airy" &&
      m.styleDirection !== "tactile" &&
      m.styleDirection !== "studio") ||
    (m.appearance !== undefined &&
      m.appearance !== "system" &&
      m.appearance !== "light" &&
      m.appearance !== "dark" &&
      m.appearance !== "high-contrast")
  ) {
    return false;
  }
  if (m.childModeBlindCheck !== undefined && typeof m.childModeBlindCheck !== "boolean") {
    return false;
  }
  if (m.defaultBlindCheck !== undefined && typeof m.defaultBlindCheck !== "boolean") {
    return false;
  }
  if (m.usualPresetId !== undefined && !(APPROVED_LIVE_PRESETS as readonly string[]).includes(m.usualPresetId)) {
    return false;
  }
  if (m.usualPeriodSeconds !== undefined && !ALLOWED_PERIODS.includes(m.usualPeriodSeconds)) {
    return false;
  }
  if (m.pinFailedAttempts !== undefined && (typeof m.pinFailedAttempts !== "number" || !Number.isInteger(m.pinFailedAttempts) || m.pinFailedAttempts < 0)) {
    return false;
  }
  if (m.pinLockedUntilSec !== undefined && (typeof m.pinLockedUntilSec !== "number" || !Number.isFinite(m.pinLockedUntilSec) || m.pinLockedUntilSec < 0)) {
    return false;
  }
  if (m.backupAttempts !== undefined && !isSafeRecordMap(m.backupAttempts)) {
    return false;
  }
  if (m.recentFailures !== undefined && !isSafeRecordMap(m.recentFailures)) {
    return false;
  }
  if (m.recentMisses !== undefined && !isSafeRecordMap(m.recentMisses)) {
    return false;
  }
  if (m.retryCounts !== undefined && !isSafeRecordMap(m.retryCounts)) {
    return false;
  }
  if (m.people !== undefined) {
    if (!Array.isArray(m.people)) return false;
    const seenPersonIds = new Set<string>();
    for (const p of m.people) {
      if (!p || typeof p.id !== "string" || !UUID_REGEX.test(p.id) || seenPersonIds.has(p.id)) return false;
      seenPersonIds.add(p.id);
      if (typeof p.name !== "string" || !p.name) return false;
      try {
        sanitizeDisplayName(p.name, 40);
      } catch {
        return false;
      }
      if (
        p.photoUri !== undefined &&
        (typeof p.photoUri !== "string" ||
          p.photoUri.length > 180_050 ||
          !SAFE_PHOTO_DATA_URI_REGEX.test(p.photoUri))
      ) {
        return false;
      }
      if (typeof p.pinned !== "boolean") return false;
      if (p.requireBlindCheck !== undefined && typeof p.requireBlindCheck !== "boolean") return false;
      if (p.status !== "active" && p.status !== "blocked") return false;
      if (!ALLOWED_PERIODS.includes(p.myPeriodSeconds) || !ALLOWED_PERIODS.includes(p.theirPeriodSeconds)) return false;
      if (!(APPROVED_LIVE_PRESETS as readonly string[]).includes(p.myPresetId)) return false;
      if (!(APPROVED_LIVE_PRESETS as readonly string[]).includes(p.theirPresetId)) return false;
      if (typeof p.mySpeakerId !== "string" || !UUID_REGEX.test(p.mySpeakerId)) return false;
      if (typeof p.theirSpeakerId !== "string" || !UUID_REGEX.test(p.theirSpeakerId)) return false;
      if (typeof p.pairedAtSec !== "number" || !Number.isFinite(p.pairedAtSec) || p.pairedAtSec < 0) return false;
      if (typeof p.backupEpoch !== "number" || !Number.isInteger(p.backupEpoch) || p.backupEpoch < 1) return false;
      if (p.backupFormat !== "words4" && p.backupFormat !== "digits6") return false;
      if (!isValidSlotArray(p.backupBurnedMySlots) || !isValidSlotArray(p.backupBurnedTheirSlots)) return false;
    }
  }
  if (m.groups !== undefined) {
    if (!Array.isArray(m.groups)) return false;
    const seenGroupIds = new Set<string>();
    for (const g of m.groups) {
      if (
        !g ||
        typeof g.id !== "string" ||
        !g.id ||
        g.id.length > 64 ||
        g.id === "__proto__" ||
        g.id === "constructor" ||
        g.id === "prototype" ||
        seenGroupIds.has(g.id)
      ) {
        return false;
      }
      if (g.sharedCodeEnabled === true && !UUID_REGEX.test(g.id)) return false;
      seenGroupIds.add(g.id);
      if (typeof g.name !== "string" || !g.name) return false;
      try {
        sanitizeDisplayName(g.name, 40);
      } catch {
        return false;
      }
      if (typeof g.pinned !== "boolean") return false;
      if (!Array.isArray(g.memberIds) || !g.memberIds.every((id) => typeof id === "string" && id.length > 0)) {
        return false;
      }
      if (g.sharedCodeEnabled !== undefined && typeof g.sharedCodeEnabled !== "boolean") return false;
      if (g.sharedPresetId !== undefined && !(APPROVED_LIVE_PRESETS as readonly string[]).includes(g.sharedPresetId)) {
        return false;
      }
      if (g.sharedPeriodSeconds !== undefined && !ALLOWED_PERIODS.includes(g.sharedPeriodSeconds)) {
        return false;
      }
      if (g.sharedCodeEnabled === true && (!g.sharedPresetId || !g.sharedPeriodSeconds)) {
        return false;
      }
      if (
        g.sharedCreatedAtSec !== undefined &&
        (typeof g.sharedCreatedAtSec !== "number" || !Number.isFinite(g.sharedCreatedAtSec) || g.sharedCreatedAtSec < 0)
      ) {
        return false;
      }
    }
  }
  for (const f of m.folders) {
    if (!f || typeof f.id !== "string" || !f.id || typeof f.name !== "string") {
      return false;
    }
  }
  for (const s of m.scopes) {
    if (!s || typeof s.id !== "string" || !s.id) return false;
    if (s.kind !== "group" && s.kind !== "pair") return false;
    if (typeof s.sharedName !== "string" || !s.sharedName) return false;
    if (!ALLOWED_PERIODS.includes(s.periodSeconds)) return false;
    if (!Array.isArray(s.members) || s.members.length < 2 || s.members.length > 12) return false;
    const seenIds = new Set<string>();
    for (const mem of s.members) {
      if (!mem || typeof mem.memberId !== "string" || !mem.memberId) return false;
      if (typeof mem.name !== "string" || !mem.name) return false;
      if (!(APPROVED_LIVE_PRESETS as readonly string[]).includes(mem.presetId)) return false;
      if (seenIds.has(mem.memberId)) return false;
      seenIds.add(mem.memberId);
    }
    if (typeof s.myMemberId !== "string" || !seenIds.has(s.myMemberId)) return false;
    if (s.pendingPairUpdate !== undefined) {
      const pu = s.pendingPairUpdate;
      if (!pu || typeof pu !== "object") return false;
      if (typeof pu.revision !== "number" || !Number.isInteger(pu.revision) || pu.revision < 1) return false;
      if (!ALLOWED_PERIODS.includes(pu.periodSeconds)) return false;
      if (!Array.isArray(pu.members) || pu.members.length !== 2) return false;
      for (const mem of pu.members) {
        if (!mem || typeof mem.memberId !== "string" || !mem.memberId) return false;
        if (typeof mem.name !== "string" || !mem.name) return false;
        if (!(APPROVED_LIVE_PRESETS as readonly string[]).includes(mem.presetId)) return false;
      }
    }
  }
  return true;
}
export const DISALLOWED_PLACEHOLDER_NAMES = new Set(["me", "friend"]);

export function validateMemberName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "Please enter a name.";
  if (DISALLOWED_PLACEHOLDER_NAMES.has(trimmed.toLowerCase())) {
    return `Please use a real name everyone knows, not "${trimmed}".`;
  }
  return null;
}

export function findDuplicateMemberName(names: string[]): string | null {
  const seen = new Set<string>();
  for (const raw of names) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) return trimmed;
    seen.add(key);
  }
  return null;
}

export type AsyncStampLookupResult =
  | { status: "bad-format" }
  | { status: "no-scope"; sharedName: string }
  | { status: "no-member"; sharedName: string; speakerName: string }
  | { status: "future-refused" }
  | { status: "own-code"; scopeId: string; sharedName: string }
  | { status: "matched"; scopeId: string; sharedName: string; staleWarning: boolean; ageLabel: string }
  | { status: "no-match" };

export async function verifyAsyncStampAcrossScopes(params: {
  pasted: string;
  scopes: StoredMetadata["scopes"];
  getScopeSecret: (scopeId: string) => Promise<Uint8Array | null>;
  nowSec: number;
}): Promise<AsyncStampLookupResult> {
  const parsed = parseAsyncSnippet(params.pasted);
  if (!parsed) return { status: "bad-format" };

  const matchingScopes = params.scopes.filter(
    (s) => s.sharedName.toLowerCase() === parsed.claimedSharedName.toLowerCase()
  );
  if (matchingScopes.length === 0) {
    return { status: "no-scope", sharedName: parsed.claimedSharedName };
  }

  let foundAnyMember = false;
  let matchedOwnScope: StoredMetadata["scopes"][number] | null = null;

  for (const scope of matchingScopes) {
    const speakers = scope.members.filter(
      (m) => m.name.toLowerCase() === parsed.claimedSpeakerName.toLowerCase()
    );
    if (speakers.length === 0) continue;
    foundAnyMember = true;

    const secret = await params.getScopeSecret(scope.id);
    if (!secret) continue;

    for (const speaker of speakers) {
      const v = verifyAsyncStamp({
        secret,
        scopeId: scope.id,
        speakerId: speaker.memberId,
        candidateDigits: parsed.digits,
        stampUnixSeconds: parsed.unixSeconds,
        nowSec: params.nowSec
      });
      if (v.status === "future-refused") {
        return { status: "future-refused" };
      }
      if (v.status === "matched") {
        if (speaker.memberId === scope.myMemberId) {
          // NEVER show green for your own reflected stamp (#41 #1)!
          matchedOwnScope = scope;
          continue;
        }
        return {
          status: "matched",
          scopeId: scope.id,
          sharedName: scope.sharedName,
          staleWarning: Boolean(v.staleWarning),
          ageLabel: v.ageLabel ?? ""
        };
      }
    }
  }

  if (matchedOwnScope) {
    return {
      status: "own-code",
      scopeId: matchedOwnScope.id,
      sharedName: matchedOwnScope.sharedName
    };
  }
  if (!foundAnyMember) {
    return {
      status: "no-member",
      sharedName: parsed.claimedSharedName,
      speakerName: parsed.claimedSpeakerName
    };
  }
  return { status: "no-match" };
}

export const MAX_TRIES_PER_WINDOW = 2; // 1 initial + 1 retry

/** Increasing lockout delay (seconds) after consecutive wrong Parent PIN tries (B4). */
export function getPinLockoutSeconds(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  if (failedAttempts === 3) return 5;
  if (failedAttempts === 4) return 15;
  if (failedAttempts === 5) return 30;
  return 60;
}

const PIN_PBKDF2_ITERATIONS = 100_000;

export function hashParentPin(pin: string, saltHex?: string): string {
  const salt = saltHex ? hexToBytes(saltHex) : randomBytes(16);
  const digest = pbkdf2(sha256, utf8Encode(pin), salt, { c: PIN_PBKDF2_ITERATIONS, dkLen: 32 });
  return `v2:${bytesToHex(salt)}:${bytesToHex(digest)}`;
}

export function verifyParentPinHash(pin: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length === 3 && parts[0] === "v2") {
    const [, saltHex, expectedHash] = parts;
    if (!/^[0-9a-f]{32}$/i.test(saltHex) || !/^[0-9a-f]{64}$/i.test(expectedHash)) return false;
    const computed = hashParentPin(pin, saltHex).split(":")[2];
    return timingSafeEqualStr(computed, expectedHash);
  }
  // Backwards-compatible verification of legacy v1 salt:sha256 hashes
  if (parts.length === 2) {
    const [saltHex, expectedHash] = parts;
    if (!saltHex || !expectedHash) return false;
    const computed = bytesToHex(sha256(concatBytes(utf8Encode(saltHex), utf8Encode(":"), utf8Encode(pin))));
    return timingSafeEqualStr(computed, expectedHash);
  }
  return false;
}

export function togglePinInMeta(
  meta: StoredMetadata,
  scopeId: string
): { meta: StoredMetadata; limited: boolean } {
  const target = meta.scopes.find((s) => s.id === scopeId);
  if (!target) return { meta, limited: false };
  if (target.pinned) {
    return {
      meta: {
        ...meta,
        scopes: meta.scopes.map((s) => (s.id === scopeId ? { ...s, pinned: false } : s))
      },
      limited: false
    };
  }
  const currentPins = meta.scopes.filter((s) => s.pinned).length;
  if (currentPins >= MAX_PINS) {
    return { meta, limited: true };
  }
  return {
    meta: {
      ...meta,
      scopes: meta.scopes.map((s) => (s.id === scopeId ? { ...s, pinned: true } : s))
    },
    limited: false
  };
}

export function removeFolderFromMeta(meta: StoredMetadata, folderId: string): StoredMetadata {
  return {
    ...meta,
    folders: meta.folders.filter((f) => f.id !== folderId),
    scopes: meta.scopes.map((s) => (s.folderId === folderId ? { ...s, folderId: null } : s))
  };
}

export function retryKey(scopeId: string, speakerId: string, windowCounter: number): string {
  return `${scopeId}:${speakerId}:${windowCounter}`;
}

export function recordRetryAttempt(
  meta: StoredMetadata,
  scopeId: string,
  speakerId: string,
  windowCounter: number
): { meta: StoredMetadata; triesUsed: number; retriesLeft: number; lockedOut: boolean } {
  const key = retryKey(scopeId, speakerId, windowCounter);
  const prev = meta.retryCounts[key] ?? 0;
  const next = Math.min(MAX_TRIES_PER_WINDOW, prev + 1);
  return {
    meta: {
      ...meta,
      retryCounts: {
        ...meta.retryCounts,
        [key]: next
      }
    },
    triesUsed: next,
    retriesLeft: Math.max(0, MAX_TRIES_PER_WINDOW - next),
    lockedOut: next >= MAX_TRIES_PER_WINDOW
  };
}
