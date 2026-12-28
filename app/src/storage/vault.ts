/**
 * Family OTP — Local Vault Adapter (Secrets vs Metadata + Sentinel Mismatch Detection)
 *
 * Security invariants:
 *   - Secrets (32-byte keys, backup phrases, Parent PIN hash) live ONLY in SecureStore
 *     with iOS `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (no iCloud backup, no migration).
 *   - Non-secret metadata (names, folders, presets, pins, retry counters) lives in SQLite
 *     excluded from iCloud (`NSURLIsExcludedFromBackupKey`) and Android Auto Backup (`allowBackup: false`).
 *   - Handles BOTH sentinel mismatch states at startup:
 *       1. "ghost-keychain": Secrets exist in Keychain, sentinel missing (iOS reinstall)
 *       2. "missing-keys": Sentinel exists, Keychain empty (metadata restored without keys)
 */

import { bytesToHex, hexToBytes, utf8Encode } from "../core/encoding";

export interface PersonRecord {
  id: string; // pairId derived symmetrically from X25519 swap
  name: string;
  /** Optional single contact photo (data URI or local file URI), stays strictly on this phone */
  photoUri?: string;
  /** When true, hide their live code and require typing what they say (off by default). */
  requireBlindCheck?: boolean;
  pinned: boolean;
  status: "active" | "blocked";
  mySpeakerId: string;
  theirSpeakerId: string;
  myPresetId: string;
  myPeriodSeconds: 30 | 60 | 120 | 300;
  theirPresetId: string;
  theirPeriodSeconds: 30 | 60 | 120 | 300;
  usesMyUsualStyle: boolean;
  pairedAtSec: number;
  backupEpoch: number;
  backupFormat: "words4" | "digits6";
  backupBurnedMySlots: number[];
  backupBurnedTheirSlots: number[];
}

export interface GroupRecord {
  id: string;
  name: string;
  memberIds: string[];
  pinned: boolean;
  /** Optional shared group-wide cycling code (separate from 1-on-1 pairwise keys). */
  sharedCodeEnabled?: boolean;
  sharedPresetId?: string;
  sharedPeriodSeconds?: 30 | 60 | 120 | 300;
  sharedCreatedAtSec?: number;
}

export type AppearancePref = "system" | "light" | "dark" | "high-contrast";

export const CURRENT_TERMS_VERSION = "2026-12-28";

export interface StoredMetadata {
  schemaVersion: 1 | 2;
  onboarded: boolean;
  /** Version string (CURRENT_TERMS_VERSION) the user explicitly agreed to. */
  termsAcceptedVersion?: string;
  /** Unix timestamp (seconds) when the user explicitly agreed to Terms & Privacy. */
  termsAcceptedAtSec?: number;
  defaultDisplayName?: string;
  /** Display-only UI direction preference (never affects crypto or QR payloads) */
  styleDirection?: "airy" | "tactile" | "studio";
  /** Display-only appearance preference (never affects crypto or QR payloads) */
  appearance?: AppearancePref;
  childMode: boolean;
  /** When true (default), Child Mode hides expected codes and requires tapping what the caller says. */
  childModeBlindCheck?: boolean;
  /** Account-wide default to hide regular contact codes & type what they say (off by default). */
  defaultBlindCheck?: boolean;
  checkMode: "tap-what-you-hear" | "show-expected";
  extraLargeCodes: boolean;
  reduceMotion: boolean;
  /** v2 accessibility & security prefs (all display/local-only) */
  alwaysShowSpokenLabels?: boolean;
  highContrastPatterns?: boolean;
  hapticsEnabled?: boolean;
  spokenButtonAudio?: boolean;
  appLockEnabled?: boolean;
  blockScreenshots?: boolean;
  /** v2 "usual passcode" defaults applied when adding someone new */
  usualPresetId?: string;
  usualPeriodSeconds?: 30 | 60 | 120 | 300;
  /** v2 plain contact-list people & user-created groups (each person has an isolated pairwise key) */
  people?: PersonRecord[];
  groups?: GroupRecord[];
  folders: Array<{ id: string; name: string }>;
  scopes: Array<{
    id: string;
    kind: "group" | "pair";
    sharedName: string;
    localName?: string;
    folderId: string | null;
    pinned: boolean;
    periodSeconds: 30 | 60 | 120 | 300;
    revision: number;
    isAdmin: boolean;
    myMemberId: string;
    avatarBg: string;
    needsRepair: boolean;
    updatePendingMemberIds: string[];
    /**
     * People this phone set up who have never scanned their joining code, as far as it has been told. Their phone
     * has no key yet, so a check could only fail. Display only. Missing means everybody is paired.
     */
    unpairedMemberIds?: string[];
    members: Array<{
      memberId: string;
      name: string;
      presetId: string;
    }>;
    /** Slot burn flags only (phrases are derived from secret + epoch!) */
    backupEpoch?: number;
    backupFormat?: "words4" | "digits6";
    backupBurnedMySlots: number[];
    backupBurnedTheirSlots: number[];
    /** Half-synced 1-on-1 Pair change staged until the peer scans the Update QR (PLAN.md §5.4). */
    pendingPairUpdate?: {
      revision: number;
      periodSeconds: 30 | 60 | 120 | 300;
      members: Array<{
        memberId: string;
        name: string;
        presetId: string;
      }>;
    };
  }>;
  /** Key: `${scopeOrPersonId}:${speakerId}:${windowCounter}` -> attempts used (0..2) */
  retryCounts: Record<string, number>;
  /** Key: `${scopeOrPersonId}:${speakerId}:${epoch}` -> backup phrase attempts used */
  backupAttempts?: Record<string, number>;
  /** Persisted 15-min failure/miss history keyed by personId and normalized name (survives app kill). */
  recentFailures?: Record<string, number>;
  recentMisses?: Record<string, number>;
  /** Parent PIN wrong-attempt backoff (hash itself lives in Secret Vault!) */
  pinFailedAttempts: number;
  pinLockedUntilSec: number;
}

export const EMPTY_METADATA: StoredMetadata = {
  schemaVersion: 1,
  onboarded: false,
  childMode: false,
  childModeBlindCheck: true,
  defaultBlindCheck: false,
  checkMode: "show-expected",
  extraLargeCodes: false,
  reduceMotion: false,
  alwaysShowSpokenLabels: true,
  highContrastPatterns: true,
  hapticsEnabled: true,
  spokenButtonAudio: false,
  appLockEnabled: false,
  blockScreenshots: true,
  usualPresetId: "n_6@v1",
  usualPeriodSeconds: 60,
  people: [],
  groups: [],
  folders: [],
  scopes: [],
  retryCounts: {},
  recentFailures: {},
  recentMisses: {},
  pinFailedAttempts: 0,
  pinLockedUntilSec: 0
};

export const SECRET_KEY_PARENT_PIN = "familyotp.parent_pin_hash.v1";

export type StartupMismatchState = "ok" | "ghost-keychain" | "missing-keys";

export interface VaultAdapter {
  getSecret(key: string): Promise<Uint8Array | null>;
  setSecret(key: string, value: Uint8Array): Promise<void>;
  deleteSecret(key: string): Promise<void>;
  listSecretKeys(): Promise<string[]>;
  getSecretString(key: string): Promise<string | null>;
  setSecretString(key: string, value: string): Promise<void>;
  setSecretsBatch?(entries: Record<string, string>): Promise<void>;
  deleteSecretString(key: string): Promise<void>;
  loadMetadata(): Promise<StoredMetadata>;
  saveMetadata(meta: StoredMetadata): Promise<void>;
  hasSentinel(): Promise<boolean>;
  setSentinel(present: boolean): Promise<void>;
  wipeAll(): Promise<void>;
  /** Reads back and compares EVERY secret exactly (scopes, backups, PIN) before allowing Move wipe! */
  verifySecretsMatch(expected: Record<string, string>): Promise<boolean>;
  /** Legacy helper for scope-only checks. */
  verifyKeysPersisted(expectedScopeIds: string[]): Promise<boolean>;
}

export async function detectStartupMismatch(vault: VaultAdapter): Promise<StartupMismatchState> {
  const sentinel = await vault.hasSentinel();
  const keys = (await vault.listSecretKeys()).filter(
    (k) =>
      k.startsWith("familyotp.scope.") ||
      k.startsWith("familyotp.person.") ||
      k.startsWith("familyotp.group.") ||
      k === SECRET_KEY_PARENT_PIN
  );
  if (!sentinel && keys.length > 0) return "ghost-keychain";
  if (!sentinel && (await vault.getSecretString(SECRET_KEY_PARENT_PIN))) return "ghost-keychain";
  if (sentinel && keys.filter((k) => k !== SECRET_KEY_PARENT_PIN).length === 0) {
    const meta = await vault.loadMetadata();
    const hasActivePerson = (meta.people ?? []).some((p) => p.status === "active");
    const hasSharedGroup = (meta.groups ?? []).some((g) => g.sharedCodeEnabled);
    if (meta.scopes.length > 0 || hasActivePerson || hasSharedGroup) return "missing-keys";
  }
  return "ok";
}

export function scopeSecretKey(scopeId: string): string {
  return `familyotp.scope.${scopeId}`;
}

export function personSecretKey(personId: string): string {
  return `familyotp.person.${personId}`;
}

export function groupSecretKey(groupId: string): string {
  return `familyotp.group.${groupId}`;
}

export function backupPhrasesKey(scopeId: string, speakerId: string): string {
  return `familyotp.backup.${scopeId}.${speakerId}`;
}

/**
 * Non-destructive helper that ensures v2 fields exist on any loaded metadata without breaking v1 tests.
 */
export function ensureV2Defaults(meta: StoredMetadata): StoredMetadata {
  return {
    ...meta,
    alwaysShowSpokenLabels: meta.alwaysShowSpokenLabels ?? true,
    highContrastPatterns: meta.highContrastPatterns ?? true,
    hapticsEnabled: meta.hapticsEnabled ?? true,
    spokenButtonAudio: meta.spokenButtonAudio ?? false,
    appLockEnabled: meta.appLockEnabled ?? false,
    blockScreenshots: meta.blockScreenshots ?? true,
    usualPresetId: meta.usualPresetId ?? "n_6@v1",
    usualPeriodSeconds: meta.usualPeriodSeconds ?? 60,
    people: Array.isArray(meta.people) ? meta.people : [],
    groups: Array.isArray(meta.groups) ? meta.groups : []
  };
}

/**
 * In-memory VaultAdapter for Storybook interactive walkthroughs and unit tests.
 */
export class MemoryVaultAdapter implements VaultAdapter {
  private secrets = new Map<string, string>();
  private metadata: StoredMetadata = structuredClone(EMPTY_METADATA);
  private sentinel = false;

  async getSecret(key: string): Promise<Uint8Array | null> {
    const hex = this.secrets.get(key);
    return hex ? hexToBytes(hex) : null;
  }

  async setSecret(key: string, value: Uint8Array): Promise<void> {
    this.secrets.set(key, bytesToHex(value));
  }

  async deleteSecret(key: string): Promise<void> {
    this.secrets.delete(key);
  }

  async listSecretKeys(): Promise<string[]> {
    return [...this.secrets.keys()];
  }

  async getSecretString(key: string): Promise<string | null> {
    return this.secrets.get(key) ?? null;
  }

  async setSecretString(key: string, value: string): Promise<void> {
    this.secrets.set(key, value);
  }

  async deleteSecretString(key: string): Promise<void> {
    this.secrets.delete(key);
  }

  async loadMetadata(): Promise<StoredMetadata> {
    return structuredClone(this.metadata);
  }

  async saveMetadata(meta: StoredMetadata): Promise<void> {
    this.metadata = structuredClone(meta);
  }

  async hasSentinel(): Promise<boolean> {
    return this.sentinel;
  }

  async setSentinel(present: boolean): Promise<void> {
    this.sentinel = present;
  }

  async wipeAll(): Promise<void> {
    this.secrets.clear();
    this.metadata = structuredClone(EMPTY_METADATA);
    this.sentinel = false;
  }

  async verifySecretsMatch(expected: Record<string, string>): Promise<boolean> {
    for (const [k, v] of Object.entries(expected)) {
      const readBack = await this.getSecretString(k);
      if (readBack !== v) return false;
    }
    return true;
  }

  async verifyKeysPersisted(expectedScopeIds: string[]): Promise<boolean> {
    for (const id of expectedScopeIds) {
      const s = await this.getSecret(scopeSecretKey(id));
      if (!s || s.length !== 32) return false;
    }
    return true;
  }
}

/**
 * Native Expo adapter backed by `expo-secure-store` (WHEN_UNLOCKED_THIS_DEVICE_ONLY)
 * and `expo-sqlite`. Dynamically imports native modules so pure-Node/Web bundles stay clean.
 *
 * NOTE for Stage 3 native release:
 *   - Apply `NSURLIsExcludedFromBackupKey` on the SQLite containing folder in iOS native plugin
 *     so metadata + `-wal`/`-shm` sidecars are never backed up to iCloud.
 *   - Exclude `database` & `sharedpref` in Android `<data-extraction-rules>`.
 */
export class ExpoVaultAdapter implements VaultAdapter {
  private static readonly INDEX_META_KEY = "familyotp.secret_index_chunks.v1";
  private static readonly INDEX_CHUNK_PREFIX = "familyotp.secret_index.";
  private static readonly MAX_CHUNK_BYTES = 1400;
  private indexQueue: Promise<void> = Promise.resolve();
  private metaQueue: Promise<void> = Promise.resolve();
  private dbPromise: Promise<import("expo-sqlite").SQLiteDatabase> | null = null;

  private runIndexOp<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.indexQueue.then(fn, fn);
    this.indexQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private runMetaOp<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.metaQueue.then(fn, fn);
    this.metaQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  } // safely below SecureStore 2048-byte limit!

  private async getSecureStore() {
    return await import("expo-secure-store");
  }

  private async getOpts() {
    const SecureStore = await this.getSecureStore();
    return {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
    };
  }

  private async getDb() {
    if (!this.dbPromise) {
      this.dbPromise = (async () => {
        const SQLite = await import("expo-sqlite");
        const db = await SQLite.openDatabaseAsync("familyotp_meta.db");
        await db.execAsync(
          "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);"
        );
        return db;
      })().catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return await this.dbPromise;
  }

  private async readIndex(): Promise<string[]> {
    const SecureStore = await this.getSecureStore();
    const opts = await this.getOpts();
    const countRaw = await SecureStore.getItemAsync(ExpoVaultAdapter.INDEX_META_KEY, opts);
    const count = countRaw ? Number(countRaw) : 0;
    if (!Number.isInteger(count) || count <= 0) return [];
    const all: string[] = [];
    for (let i = 0; i < count; i++) {
      const raw = await SecureStore.getItemAsync(`${ExpoVaultAdapter.INDEX_CHUNK_PREFIX}${i}`, opts);
      if (!raw) continue;
      try {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) {
          for (const x of arr) if (typeof x === "string") all.push(x);
        }
      } catch {
        // Ignore corrupt chunk and continue collecting others
      }
    }
    return [...new Set(all)];
  }

  private async writeIndex(keys: string[]): Promise<void> {
    const SecureStore = await this.getSecureStore();
    const opts = await this.getOpts();
    const unique = [...new Set(keys)];
    const chunks: string[][] = [];
    let current: string[] = [];
    for (const k of unique) {
      const candidate = JSON.stringify([...current, k]);
      if (utf8Encode(candidate).length > ExpoVaultAdapter.MAX_CHUNK_BYTES && current.length > 0) {
        chunks.push(current);
        current = [k];
      } else {
        current.push(k);
      }
    }
    if (current.length > 0) chunks.push(current);

    const prevCountRaw = await SecureStore.getItemAsync(ExpoVaultAdapter.INDEX_META_KEY, opts);
    const prevCount = prevCountRaw ? Number(prevCountRaw) : 0;

    for (let i = 0; i < chunks.length; i++) {
      await SecureStore.setItemAsync(
        `${ExpoVaultAdapter.INDEX_CHUNK_PREFIX}${i}`,
        JSON.stringify(chunks[i]),
        opts
      );
    }
    await SecureStore.setItemAsync(ExpoVaultAdapter.INDEX_META_KEY, String(chunks.length), opts);
    for (let i = chunks.length; i < prevCount; i++) {
      await SecureStore.deleteItemAsync(`${ExpoVaultAdapter.INDEX_CHUNK_PREFIX}${i}`, opts);
    }
  }

  async getSecret(key: string): Promise<Uint8Array | null> {
    const hex = await this.getSecretString(key);
    return hex ? hexToBytes(hex) : null;
  }

  async setSecret(key: string, value: Uint8Array): Promise<void> {
    await this.setSecretString(key, bytesToHex(value));
  }

  async deleteSecret(key: string): Promise<void> {
    await this.deleteSecretString(key);
  }

  async listSecretKeys(): Promise<string[]> {
    return await this.runIndexOp(async () => await this.readIndex());
  }

  async getSecretString(key: string): Promise<string | null> {
    const SecureStore = await this.getSecureStore();
    return await SecureStore.getItemAsync(key, await this.getOpts());
  }

  async setSecretString(key: string, value: string): Promise<void> {
    await this.runIndexOp(async () => {
      const SecureStore = await this.getSecureStore();
      await SecureStore.setItemAsync(key, value, await this.getOpts());
      const idx = await this.readIndex();
      if (!idx.includes(key)) {
        idx.push(key);
        await this.writeIndex(idx);
      }
    });
  }

  async setSecretsBatch(entries: Record<string, string>): Promise<void> {
    const items = Object.entries(entries);
    if (items.length === 0) return;
    await this.runIndexOp(async () => {
      const SecureStore = await this.getSecureStore();
      const opts = await this.getOpts();
      for (const [k, v] of items) {
        await SecureStore.setItemAsync(k, v, opts);
      }
      const idx = await this.readIndex();
      let changed = false;
      for (const [k] of items) {
        if (!idx.includes(k)) {
          idx.push(k);
          changed = true;
        }
      }
      if (changed) {
        await this.writeIndex(idx);
      }
    });
  }

  async deleteSecretString(key: string): Promise<void> {
    await this.runIndexOp(async () => {
      const SecureStore = await this.getSecureStore();
      await SecureStore.deleteItemAsync(key, await this.getOpts());
      const idx = await this.readIndex();
      await this.writeIndex(idx.filter((k) => k !== key));
    });
  }

  async loadMetadata(): Promise<StoredMetadata> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?;",
      ["meta"]
    );
    if (!row) return structuredClone(EMPTY_METADATA);
    try {
      return JSON.parse(row.value) as StoredMetadata;
    } catch {
      throw new Error("Saved Family OTP data looks damaged and could not be read.");
    }
  }

  async saveMetadata(meta: StoredMetadata): Promise<void> {
    await this.runMetaOp(async () => {
      const db = await this.getDb();
      await db.runAsync(
        "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?);",
        ["meta", JSON.stringify(meta)]
      );
    });
  }

  async hasSentinel(): Promise<boolean> {
    const db = await this.getDb();
    const row = await db.getFirstAsync<{ value: string }>(
      "SELECT value FROM kv WHERE key = ?;",
      ["sentinel"]
    );
    return row?.value === "1";
  }

  async setSentinel(present: boolean): Promise<void> {
    await this.runMetaOp(async () => {
      const db = await this.getDb();
      if (present) {
        await db.runAsync(
          "INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?);",
          ["sentinel", "1"]
        );
      } else {
        await db.runAsync("DELETE FROM kv WHERE key = ?;", ["sentinel"]);
      }
    });
  }

  async wipeAll(): Promise<void> {
    await this.runIndexOp(async () => {
      const SecureStore = await this.getSecureStore();
      const opts = await this.getOpts();
      const idx = await this.readIndex();
      for (const k of idx) {
        await SecureStore.deleteItemAsync(k, opts);
      }
      await SecureStore.deleteItemAsync(SECRET_KEY_PARENT_PIN, opts);
      const countRaw = await SecureStore.getItemAsync(ExpoVaultAdapter.INDEX_META_KEY, opts);
      const count = countRaw ? Number(countRaw) : 0;
      for (let i = 0; i < count; i++) {
        await SecureStore.deleteItemAsync(`${ExpoVaultAdapter.INDEX_CHUNK_PREFIX}${i}`, opts);
      }
      await SecureStore.deleteItemAsync(ExpoVaultAdapter.INDEX_META_KEY, opts);
    });
    await this.runMetaOp(async () => {
      const db = await this.getDb();
      await db.execAsync("DELETE FROM kv;");
      try {
        await db.execAsync("VACUUM;");
      } catch {
        // Safe no-op if platform SQLite rejects VACUUM in current transaction state
      }
    });
  }

  async verifySecretsMatch(expected: Record<string, string>): Promise<boolean> {
    for (const [k, v] of Object.entries(expected)) {
      const readBack = await this.getSecretString(k);
      if (readBack !== v) return false;
    }
    return true;
  }

  async verifyKeysPersisted(expectedScopeIds: string[]): Promise<boolean> {
    for (const id of expectedScopeIds) {
      const s = await this.getSecret(scopeSecretKey(id));
      if (!s || s.length !== 32) return false;
    }
    return true;
  }
}
