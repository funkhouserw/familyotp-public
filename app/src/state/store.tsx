/**
 * Family OTP — Reactive Application Store (Hardened v2)
 * Store security and state invariants:
 *   - Multi-member group creation + add/remove members + per-slot pairing QR (A1)
 *   - Backup phrases derived deterministically from secret + epoch (A2)
 *   - Only YOUR OWN backup phrases can be revealed (never the other person's) (A3)
 *   - Backup phrase attempt limit per epoch (A8)
 *   - previewPairingQr() detects overwrite before replacing existing scope (A6)
 *   - Exact secret read-back comparison + metadata validation before Move wipe (A7)
 *   - Pruned retryCounts in storage and excluded from Move bundle (C5)
 *   - Startup sentinel mismatch detection (ghost-keychain / missing-keys) (A10)
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  randomBytes,
  randomUuid,
  sanitizeDisplayName,
  wipeBytes
} from "../core/encoding";
import {
  deriveBackupPhrases,
  deriveLiveCode,
  verifyBackupPhrase,
  verifyLiveCode,
  type BackupPhraseSlot,
  type LiveCodeValue,
  type LivePresetId,
  type RefreshPeriod
} from "../core/otp";
import {
  decodeAndVerifyUpdatePayload,
  decodePairingPayload,
  deriveMoveConfirmCode,
  encodeMoveBundle,
  encodePairingPayload,
  encodeUpdatePayload,
  MAX_CIRCLE_MEMBERS,
  type DecodedPairingMetadata,
  type RosterMember
} from "../core/pairing";
import {
  forgetEverything as forgetAllFailures,
  hydrateFailures,
  setFailurePersistence
} from "../app/views/checking/failures";
import {
  decodeGroupInvite,
  encodeGroupInvite,
  GROUP_SHARED_SPEAKER_ID
} from "../core/groupInvite";
import {
  CURRENT_TERMS_VERSION,
  detectStartupMismatch,
  EMPTY_METADATA,
  ensureV2Defaults,
  groupSecretKey,
  personSecretKey,
  scopeSecretKey,
  SECRET_KEY_PARENT_PIN,
  type AppearancePref,
  type GroupRecord,
  type PersonRecord,
  type StartupMismatchState,
  type StoredMetadata,
  type VaultAdapter
} from "../storage/vault";
import {
  decryptMoveBundleV2,
  encryptMoveBundleV2,
  type MoveReceiverSessionV2
} from "../core/moveV2";
import {
  backupAttemptKey,
  findDuplicateMemberName,
  getPinLockoutSeconds,
  hashParentPin,
  MAX_BACKUP_TRIES_PER_EPOCH,
  MAX_PINS,
  MAX_TRIES_PER_WINDOW,
  pruneOldRetryCounts,
  recordRetryAttempt,
  removeFolderFromMeta,
  retryKey,
  togglePinInMeta,
  validateImportedMetadata,
  validateMemberName,
  verifyParentPinHash
} from "./storeHelpers";

export {
  getPinLockoutSeconds,
  hashParentPin,
  MAX_BACKUP_TRIES_PER_EPOCH,
  MAX_PINS,
  MAX_TRIES_PER_WINDOW,
  pruneOldRetryCounts,
  recordRetryAttempt,
  removeFolderFromMeta,
  retryKey,
  togglePinInMeta,
  validateImportedMetadata,
  verifyParentPinHash
};

export type ScopeMeta = StoredMetadata["scopes"][number];

export interface MoveConflict {
  scopeId: string;
  sharedName: string;
  existingRevision: number;
  incomingRevision: number;
  recommended: "incoming" | "existing";
}

export interface MoveExportBundle {
  v: 1;
  metadata: StoredMetadata;
  secrets: Record<string, string>;
}

interface FamilyOtpContextValue {
  ready: boolean;
  startupMismatch: StartupMismatchState;
  meta: StoredMetadata;
  nowSec: number;
  hasParentPin: boolean;
  secretsVersion: number;
  storageError: string | null;
  retryHydrate: () => void;
  getLiveCode: (scopeId: string, speakerId: string) => LiveCodeValue | null;
  verifyCode: (
    scopeId: string,
    speakerId: string,
    candidateCanonical: string
  ) => { status: "matched" | "retry" | "locked-mismatch"; retriesLeft: number };
  getRetriesLeft: (scopeId: string, speakerId: string) => number;
  createScope: (input: {
    kind: "group" | "pair";
    sharedName: string;
    localName?: string;
    periodSeconds: RefreshPeriod;
    myName: string;
    myPresetId: LivePresetId;
    otherMembers: Array<{ name: string; presetId: LivePresetId }>;
    folderId?: string | null;
  }) => Promise<{ scopeId: string; pairingQr: string; firstClaimMemberId: string }>;
  addMemberToGroup: (
    scopeId: string,
    member: { name: string; presetId: LivePresetId }
  ) => Promise<{ memberId: string; inviteQr: string; updateQr: string } | null>;
  removeMemberFromGroup: (scopeId: string, memberId: string) => Promise<void>;
  deleteScope: (scopeId: string) => Promise<void>;
  previewPairingQr: (qr: string) => { payload: DecodedPairingMetadata; willReplace: boolean };
  importPairingQr: (qr: string, claimMemberId: string, localName?: string) => Promise<ScopeMeta>;
  importRawScope: (input: { scope: ScopeMeta; secret: Uint8Array }) => Promise<void>;
  getPairingQrForScope: (scopeId: string, claimMemberId: string) => Promise<string | null>;
  getUpdateQrForScope: (scopeId: string) => Promise<string | null>;
  updatePairSettings: (
    scopeId: string,
    patch: { periodSeconds?: RefreshPeriod; myPresetId?: LivePresetId; theirPresetId?: LivePresetId }
  ) => Promise<ScopeMeta | null>;
  confirmPendingPairUpdate: (scopeId: string) => Promise<ScopeMeta | null>;
  cancelPendingPairUpdate: (scopeId: string) => Promise<ScopeMeta | null>;
  applyUpdateQr: (scopeId: string, qr: string) => Promise<ScopeMeta>;
  getScopeSecret: (scopeId: string) => Promise<Uint8Array | null>;
  renameLocalScope: (scopeId: string, localName: string) => Promise<void>;
  assignFolder: (scopeId: string, folderId: string | null) => Promise<void>;
  togglePin: (scopeId: string) => Promise<{ limited: boolean }>;
  createFolder: (name: string) => Promise<string>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;
  setChildMode: (enabled: boolean) => Promise<void>;
  setCheckMode: (mode: "tap-what-you-hear" | "show-expected") => Promise<void>;
  setParentPin: (pin: string) => Promise<void>;
  checkParentPin: (pin: string) => Promise<{ ok: boolean; lockoutSeconds: number }>;
  /** Returns ONLY your own backup phrases (speakerId === scope.myMemberId)! */
  getOwnBackupPhrases: (scopeId: string) => BackupPhraseSlot[];
  getBackupAttemptsLeft: (scopeId: string, speakerId: string) => number;
  burnBackupSlot: (scopeId: string, speakerId: string, slot: number) => Promise<void>;
  checkBackupPhrase: (
    scopeId: string,
    speakerId: string,
    candidate: string
  ) => Promise<{ matched: boolean; matchedSlot?: number; attemptsLeft: number }>;
  bumpBackupEpoch: (scopeId: string, format: "words4" | "digits6") => Promise<{ updateQr: string | null; epoch: number }>;
  markMemberRepaired: (scopeId: string, memberId: string) => Promise<void>;
  markMemberPaired: (scopeId: string, memberId: string) => Promise<void>;
  markJoinScanned: (scopeId: string, memberId: string) => Promise<void>;
  rotateScopeKey: (scopeId: string) => Promise<void>;
  exportMoveBundleParts: () => Promise<{ parts: string[]; sha256Hex: string; confirmCode: string }>;
  importAndVerifyMoveBundle: (
    jsonBundle: string,
    expectedSha256Hex?: string,
    resolutions?: Record<string, "keep-existing" | "replace-existing">
  ) => Promise<{
    ok: boolean;
    confirmCode?: string;
    error?: string;
    conflicts?: MoveConflict[];
  }>;
  resolveGhostKeychainKeep: () => Promise<void>;
  wipeEverything: () => Promise<void>;
  setDefaultDisplayName: (name: string) => Promise<void>;
  setStyleDirection: (style: "airy" | "tactile" | "studio") => Promise<void>;
  setAppearance: (appearance: AppearancePref) => Promise<void>;
  setExtraLargeCodes: (enabled: boolean) => Promise<void>;
  setReduceMotion: (enabled: boolean) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  acceptTerms: () => Promise<void>;
  /* --- v2 plain contact-list API (C1–C18, Q1–Q3, Q5) --- */
  people: PersonRecord[];
  groups: GroupRecord[];
  usualPresetId: LivePresetId;
  usualPeriodSeconds: RefreshPeriod;
  addOrReplacePersonFromSwap: (input: {
    name: string;
    photoUri?: string;
    pairId: string;
    secret: Uint8Array;
    mySpeakerId: string;
    theirSpeakerId: string;
    myPresetId: LivePresetId;
    myPeriodSeconds: RefreshPeriod;
    theirPresetId: LivePresetId;
    theirPeriodSeconds: RefreshPeriod;
    usesMyUsualStyle: boolean;
    replacePersonId?: string;
  }) => Promise<PersonRecord>;
  updatePersonMeta: (
    personId: string,
    patch: { name?: string; photoUri?: string | null; pinned?: boolean; requireBlindCheck?: boolean }
  ) => Promise<{ pinLimited?: boolean }>;
  blockLostPhone: (personId: string) => Promise<void>;
  removePerson: (personId: string) => Promise<void>;
  createGroup: (name: string, memberIds: string[]) => Promise<GroupRecord>;
  updateGroup: (
    groupId: string,
    patch: { name?: string; memberIds?: string[]; pinned?: boolean }
  ) => Promise<{ pinLimited?: boolean }>;
  deleteGroup: (groupId: string) => Promise<void>;
  enableOrRotateGroupSharedCode: (
    groupId: string,
    opts: { presetId: LivePresetId; periodSeconds: RefreshPeriod }
  ) => Promise<GroupRecord | null>;
  disableGroupSharedCode: (groupId: string) => Promise<void>;
  getGroupLiveCode: (groupId: string) => LiveCodeValue | null;
  getGroupSecret: (groupId: string) => Promise<Uint8Array | null>;
  createGroupInvite: (
    groupId: string
  ) => Promise<{ token: string; url: string; expiresAtSec: number } | null>;
  joinSharedGroupFromInvite: (
    rawInvite: string
  ) => Promise<{ group: GroupRecord; replacedExisting: boolean }>;
  getPersonLiveCode: (personId: string, who: "me" | "them") => LiveCodeValue | null;
  getPersonSecret: (personId: string) => Promise<Uint8Array | null>;
  verifyPersonCode: (
    personId: string,
    candidateCanonical: string
  ) => { status: "matched" | "retry" | "locked-mismatch"; retriesLeft: number };
  getPersonRetriesLeft: (personId: string) => number;
  lockPersonCurrentWindow: (personId: string) => void;
  setUsualPasscode: (input: { presetId: LivePresetId; periodSeconds: RefreshPeriod }) => Promise<void>;
  getPersonOwnBackupPhrases: (personId: string) => BackupPhraseSlot[];
  getPersonBackupAttemptsLeft: (personId: string) => number;
  burnPersonBackupSlot: (personId: string, who: "me" | "them", slot: number) => Promise<void>;
  checkPersonBackupPhrase: (
    personId: string,
    candidate: string
  ) => Promise<{ matched: boolean; matchedSlot?: number; attemptsLeft: number }>;
  bumpPersonBackupEpoch: (personId: string, format: "words4" | "digits6") => Promise<number>;
  setGlobalPrefs: (patch: {
    alwaysShowSpokenLabels?: boolean;
    highContrastPatterns?: boolean;
    hapticsEnabled?: boolean;
    spokenButtonAudio?: boolean;
    appLockEnabled?: boolean;
    blockScreenshots?: boolean;
    childModeBlindCheck?: boolean;
    defaultBlindCheck?: boolean;
  }) => Promise<void>;
  exportEncryptedMoveBundle: (
    newPhoneInitQr: string
  ) => Promise<{ parts: string[]; sha256Hex: string; confirmCode: string }>;
  importEncryptedMoveBundle: (
    parts: string[],
    session: MoveReceiverSessionV2
  ) => Promise<{ ok: boolean; confirmCode?: string; error?: string; movedPeopleCount?: number }>;
}

const FamilyOtpContext = createContext<FamilyOtpContextValue | null>(null);

export function FamilyOtpProvider({
  vault,
  children
}: {
  vault: VaultAdapter;
  children: React.ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [startupMismatch, setStartupMismatch] = useState<StartupMismatchState>("ok");
  const [storageError, setStorageError] = useState<string | null>(null);
  const [meta, setMeta] = useState<StoredMetadata>(EMPTY_METADATA);
  const metaRef = useRef<StoredMetadata>(EMPTY_METADATA);
  const [secretCache, setSecretCache] = useState<Record<string, Uint8Array>>({});
  const [hasParentPin, setHasParentPin] = useState(false);
  const [secretsVersion, setSecretsVersion] = useState(0);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const hydrateEpochRef = useRef(0);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const timer = setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hydrate = useCallback(async () => {
    const epoch = hydrateEpochRef.current;
    setStorageError(null);
    try {
      const mismatch = await detectStartupMismatch(vault);
      if (epoch !== hydrateEpochRef.current) return;
      const loaded = ensureV2Defaults(
        pruneOldRetryCounts(
          await vault.loadMetadata(),
          Math.floor(Date.now() / 1000)
        )
      );
      if (epoch !== hydrateEpochRef.current) return;
      const nextCache: Record<string, Uint8Array> = {};
      for (const s of loaded.scopes) {
        const sec = await vault.getSecret(scopeSecretKey(s.id));
        if (sec) nextCache[s.id] = sec;
      }
      for (const p of loaded.people ?? []) {
        const sec = await vault.getSecret(personSecretKey(p.id));
        if (sec) nextCache[p.id] = sec;
      }
      for (const g of loaded.groups ?? []) {
        if (!g.sharedCodeEnabled) continue;
        const sec = await vault.getSecret(groupSecretKey(g.id));
        if (sec) nextCache[`group:${g.id}`] = sec;
      }
      const pinHash = await vault.getSecretString(SECRET_KEY_PARENT_PIN);
      if (epoch !== hydrateEpochRef.current) {
        for (const buf of Object.values(nextCache)) wipeBytes(buf);
        return;
      }
      hydrateFailures(loaded.recentFailures, loaded.recentMisses);
      setStartupMismatch(mismatch);
      metaRef.current = loaded;
      setMeta(loaded);
      setSecretCache((prev) => {
        for (const [id, buf] of Object.entries(prev)) {
          if (nextCache[id] !== buf) wipeBytes(buf);
        }
        return nextCache;
      });
      setHasParentPin(Boolean(pinHash));
      setReady(true);
      setSecretsVersion((v) => v + 1);
    } catch (e) {
      if (epoch !== hydrateEpochRef.current) return;
      setStorageError(
        e instanceof Error
          ? e.message
          : "Could not open saved Family OTP data on this phone."
      );
      setReady(true);
    }
  }, [vault]);

  const retryHydrate = useCallback(() => {
    setReady(false);
    setStorageError(null);
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  const persistMeta = useCallback(
    async (next: StoredMetadata) => {
      const pruned = pruneOldRetryCounts(next, Math.floor(Date.now() / 1000));
      metaRef.current = pruned;
      setMeta(pruned);
      const writeEpoch = hydrateEpochRef.current;
      const op = persistQueueRef.current.then(async () => {
        if (writeEpoch !== hydrateEpochRef.current) return;
        await vault.saveMetadata(pruned);
        await vault.setSentinel(true);
      });
      persistQueueRef.current = op.then(
        () => undefined,
        () => undefined
      );
      await op;
    },
    [vault]
  );

  useEffect(() => {
    setFailurePersistence((snapshot) => {
      const cur = metaRef.current;
      void persistMeta({
        ...cur,
        recentFailures: snapshot.recentFailures,
        recentMisses: snapshot.recentMisses
      });
    });
    return () => setFailurePersistence(null);
  }, [persistMeta]);

  const getLiveCode = useCallback(
    (scopeId: string, speakerId: string): LiveCodeValue | null => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      const secret = secretCache[scopeId];
      if (!scope || !secret) return null;
      const member = scope.members.find((m) => m.memberId === speakerId);
      if (!member) return null;
      if (!Number.isFinite(nowSec) || nowSec < 0) return null;
      const counter = Math.floor(nowSec / scope.periodSeconds);
      return deriveLiveCode({
        secret,
        scopeId: scope.id,
        speakerId: member.memberId,
        periodSeconds: scope.periodSeconds,
        presetId: member.presetId as LivePresetId,
        counter
      });
    },
    [meta.scopes, secretCache, nowSec]
  );

  const getRetriesLeft = useCallback(
    (scopeId: string, speakerId: string): number => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      if (!scope) return 0;
      const windowCounter = Math.floor(nowSec / scope.periodSeconds);
      const used = meta.retryCounts[retryKey(scopeId, speakerId, windowCounter)] ?? 0;
      return Math.max(0, MAX_TRIES_PER_WINDOW - used);
    },
    [meta.scopes, meta.retryCounts, nowSec]
  );

  const verifyCode = useCallback(
    (scopeId: string, speakerId: string, candidateCanonical: string) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      const secret = secretCache[scopeId];
      if (!scope || !secret) return { status: "locked-mismatch" as const, retriesLeft: 0 };
      const member = scope.members.find((m) => m.memberId === speakerId);
      if (!member) return { status: "locked-mismatch" as const, retriesLeft: 0 };

      const windowCounter = Math.floor(nowSec / scope.periodSeconds);
      const currentUsed = curMeta.retryCounts[retryKey(scopeId, speakerId, windowCounter)] ?? 0;
      if (currentUsed >= MAX_TRIES_PER_WINDOW) {
        return { status: "locked-mismatch" as const, retriesLeft: 0 };
      }

      const res = verifyLiveCode({
        secret,
        scopeId: scope.id,
        speakerId: member.memberId,
        periodSeconds: scope.periodSeconds,
        presetId: member.presetId as LivePresetId,
        candidateCanonical,
        nowSec
      });
      if (res.matched) {
        return { status: "matched" as const, retriesLeft: MAX_TRIES_PER_WINDOW - currentUsed };
      }

      const updated = recordRetryAttempt(curMeta, scopeId, speakerId, windowCounter);
      void persistMeta(updated.meta);
      return {
        status: updated.lockedOut ? ("locked-mismatch" as const) : ("retry" as const),
        retriesLeft: updated.retriesLeft
      };
    },
    [secretCache, nowSec, persistMeta]
  );

  const createScope = useCallback<FamilyOtpContextValue["createScope"]>(
    async (input) => {
      if (input.otherMembers.length < 1) {
        throw new Error("Add at least one other person");
      }
      if (input.kind === "pair" && input.otherMembers.length !== 1) {
        throw new Error("1-on-1 Pair must have exactly 1 other person");
      }
      if (input.otherMembers.length + 1 > MAX_CIRCLE_MEMBERS) {
        throw new Error(`Groups are capped at ${MAX_CIRCLE_MEMBERS} members`);
      }
      const myErr = validateMemberName(input.myName);
      if (myErr) throw new Error(myErr);
      for (const m of input.otherMembers) {
        const mErr = validateMemberName(m.name);
        if (mErr) throw new Error(mErr);
      }
      const dup = findDuplicateMemberName([input.myName, ...input.otherMembers.map((m) => m.name)]);
      if (dup) {
        throw new Error(`Two people in the same group can't both be named "${dup}". Add a last initial or nickname.`);
      }

      const scopeId = randomUuid();
      const myMemberId = randomUuid();
      const secret = randomBytes(32);
      const myCleanName = sanitizeDisplayName(input.myName, 40);
      const members: RosterMember[] = [
        { memberId: myMemberId, name: myCleanName, presetId: input.myPresetId },
        ...input.otherMembers.map((m) => ({
          memberId: randomUuid(),
          name: sanitizeDisplayName(m.name, 40),
          presetId: m.presetId
        }))
      ];
      const colors = ["#1D4ED8", "#008C68", "#C82828", "#E66C00", "#181E29"];
      const scope: ScopeMeta = {
        id: scopeId,
        kind: input.kind,
        sharedName: sanitizeDisplayName(input.sharedName, 48),
        localName: input.localName?.trim() || undefined,
        folderId: input.folderId ?? null,
        pinned: metaRef.current.scopes.filter((s) => s.pinned).length < MAX_PINS,
        periodSeconds: input.periodSeconds,
        revision: 1,
        isAdmin: true,
        myMemberId,
        avatarBg: colors[metaRef.current.scopes.length % colors.length],
        needsRepair: false,
        updatePendingMemberIds: [],
        unpairedMemberIds: members.slice(1).map((m) => m.memberId),
        members,
        backupEpoch: 1,
        backupFormat: "words4",
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      };

      await vault.setSecret(scopeSecretKey(scopeId), secret);
      setSecretCache((prev) => ({ ...prev, [scopeId]: secret }));
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        onboarded: true,
        defaultDisplayName: myCleanName,
        scopes: [...curMeta.scopes, scope]
      });

      const firstClaimMemberId = members[1].memberId;
      const pairingQr = encodePairingPayload({
        kind: scope.kind,
        scopeId: scope.id,
        sharedName: scope.sharedName,
        periodSeconds: scope.periodSeconds,
        revision: scope.revision,
        secret,
        members,
        claimMemberId: firstClaimMemberId,
        backupEpoch: scope.backupEpoch,
        backupFormat: scope.backupFormat
      });
      return { scopeId, pairingQr, firstClaimMemberId };
    },
    [vault, persistMeta]
  );

  const addMemberToGroup = useCallback<FamilyOtpContextValue["addMemberToGroup"]>(
    async (scopeId, member) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      const secret = await vault.getSecret(scopeSecretKey(scopeId));
      if (!scope || !secret || scope.kind !== "group" || !scope.isAdmin) return null;
      if (scope.members.length >= MAX_CIRCLE_MEMBERS) {
        throw new Error(`Groups are capped at ${MAX_CIRCLE_MEMBERS} members`);
      }
      const mErr = validateMemberName(member.name);
      if (mErr) throw new Error(mErr);
      const dup = findDuplicateMemberName([...scope.members.map((m) => m.name), member.name]);
      if (dup) {
        throw new Error(`Someone in ${scope.sharedName} is already named "${dup}". Use a distinct name or nickname.`);
      }
      const newMemberId = randomUuid();
      const cleanMember: RosterMember = {
        memberId: newMemberId,
        name: sanitizeDisplayName(member.name, 40),
        presetId: member.presetId
      };
      const nextMembers = [...(scope.members as RosterMember[]), cleanMember];
      const nextRevision = scope.revision + 1;
      const nextScope: ScopeMeta = {
        ...scope,
        revision: nextRevision,
        members: nextMembers,
        unpairedMemberIds: [...(scope.unpairedMemberIds ?? []), newMemberId],
        updatePendingMemberIds: [
          ...new Set([
            ...scope.updatePendingMemberIds,
            ...scope.members.filter((m) => m.memberId !== scope.myMemberId).map((m) => m.memberId)
          ])
        ]
      };
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => (s.id === scopeId ? nextScope : s))
      });

      const inviteQr = encodePairingPayload({
        kind: "group",
        scopeId: nextScope.id,
        sharedName: nextScope.sharedName,
        periodSeconds: nextScope.periodSeconds,
        revision: nextRevision,
        secret,
        members: nextMembers,
        claimMemberId: newMemberId,
        backupEpoch: nextScope.backupEpoch ?? 1,
        backupFormat: nextScope.backupFormat ?? "words4"
      });
      const updateQr = encodeUpdatePayload(secret, {
        scopeId: nextScope.id,
        kind: "group",
        sharedName: nextScope.sharedName,
        periodSeconds: nextScope.periodSeconds,
        revision: nextRevision,
        members: nextMembers,
        backupEpoch: nextScope.backupEpoch ?? 1,
        backupFormat: nextScope.backupFormat ?? "words4"
      });
      return { memberId: newMemberId, inviteQr, updateQr };
    },
    [vault, persistMeta]
  );

  const removeMemberFromGroup = useCallback(
    async (scopeId: string, memberId: string) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope || scope.kind !== "group" || memberId === scope.myMemberId) return;
      if (!scope.isAdmin) {
        throw new Error("Only the group admin can remove people");
      }
      if (scope.members.length <= 2) {
        throw new Error("A group needs at least 2 members. Delete the group instead.");
      }
      // Removing a member rotates the secret immediately so the removed person loses access on this phone!
      const fresh = randomBytes(32);
      const remaining = scope.members.filter((m) => m.memberId !== memberId);
      await vault.setSecret(scopeSecretKey(scopeId), fresh);
      setSecretCache((prev) => {
        if (prev[scopeId] && prev[scopeId] !== fresh) wipeBytes(prev[scopeId]);
        return { ...prev, [scopeId]: fresh };
      });
      const nextBackupAttempts = Object.fromEntries(
        Object.entries(curMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${scopeId}:`))
      );
      await persistMeta({
        ...curMeta,
        backupAttempts: nextBackupAttempts,
        scopes: curMeta.scopes.map((s) =>
          s.id === scopeId
            ? {
                ...s,
                members: remaining,
                unpairedMemberIds: s.unpairedMemberIds?.filter((id) => id !== memberId),
                revision: s.revision + 1,
                backupEpoch: 1,
                backupBurnedMySlots: [],
                backupBurnedTheirSlots: [],
                pendingPairUpdate: undefined,
                needsRepair: true,
                updatePendingMemberIds: remaining
                  .filter((m) => m.memberId !== s.myMemberId)
                  .map((m) => m.memberId)
              }
            : s
        )
      });
    },
    [vault, persistMeta]
  );

  const deleteScope = useCallback(
    async (scopeId: string) => {
      await vault.deleteSecret(scopeSecretKey(scopeId));
      setSecretCache((prev) => {
        const next = { ...prev };
        if (next[scopeId]) wipeBytes(next[scopeId]);
        delete next[scopeId];
        return next;
      });
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.filter((s) => s.id !== scopeId)
      });
    },
    [vault, persistMeta]
  );

  const previewPairingQr = useCallback(
    (qr: string) => {
      const { payload } = decodePairingPayload(qr);
      const willReplace = meta.scopes.some((s) => s.id === payload.scopeId);
      return { payload, willReplace };
    },
    [meta.scopes]
  );

  const importRawScope = useCallback<FamilyOtpContextValue["importRawScope"]>(
    async ({ scope, secret }) => {
      await vault.setSecret(scopeSecretKey(scope.id), secret);
      setSecretCache((prev) => ({ ...prev, [scope.id]: secret }));
      const curMeta = metaRef.current;
      const exists = curMeta.scopes.some((s) => s.id === scope.id);
      const nextScopes = exists
        ? curMeta.scopes.map((s) => (s.id === scope.id ? scope : s))
        : [...curMeta.scopes, scope];
      await persistMeta({ ...curMeta, onboarded: true, scopes: nextScopes });
    },
    [vault, persistMeta]
  );

  const importPairingQr = useCallback<FamilyOtpContextValue["importPairingQr"]>(
    async (qr, claimMemberId, localName) => {
      const { payload, secret } = decodePairingPayload(qr);
      const validMember = payload.members.find((m) => m.memberId === claimMemberId);
      if (!validMember) {
        throw new Error("Selected member is not part of this pairing QR");
      }
      const curMeta = metaRef.current;
      const existing = curMeta.scopes.find((s) => s.id === payload.scopeId);
      const scope: ScopeMeta = {
        id: payload.scopeId,
        kind: payload.kind,
        sharedName: payload.sharedName,
        localName: localName?.trim() || existing?.localName || undefined,
        folderId: existing?.folderId ?? null,
        pinned: existing?.pinned ?? curMeta.scopes.filter((s) => s.pinned).length < MAX_PINS,
        periodSeconds: payload.periodSeconds,
        revision: payload.revision,
        isAdmin:
          existing && existing.myMemberId === validMember.memberId ? existing.isAdmin : false,
        myMemberId: validMember.memberId,
        avatarBg: existing?.avatarBg ?? "#008C68",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: payload.members,
        backupEpoch: payload.backupEpoch,
        backupFormat: payload.backupFormat,
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      };
      // Clear stale backupAttempts for this scope whenever pairing/re-pairing (#5)!
      const nextBackupAttempts = Object.fromEntries(
        Object.entries(curMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${scope.id}:`))
      );
      await vault.setSecret(scopeSecretKey(scope.id), secret);
      setSecretCache((prev) => ({ ...prev, [scope.id]: secret }));
      const latestMeta = metaRef.current;
      const exists = latestMeta.scopes.some((s) => s.id === scope.id);
      const nextScopes = exists
        ? latestMeta.scopes.map((s) => (s.id === scope.id ? scope : s))
        : [...latestMeta.scopes, scope];
      await persistMeta({ ...latestMeta, onboarded: true, backupAttempts: nextBackupAttempts, scopes: nextScopes });
      return scope;
    },
    [vault, persistMeta]
  );

  const getPairingQrForScope = useCallback(
    async (scopeId: string, claimMemberId: string) => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      const secret = await vault.getSecret(scopeSecretKey(scopeId));
      if (!scope || !secret) return null;
      if (scope.kind === "group" && !scope.isAdmin) return null;
      if (!scope.members.some((m) => m.memberId === claimMemberId)) return null;
      return encodePairingPayload({
        kind: scope.kind,
        scopeId: scope.id,
        sharedName: scope.sharedName,
        periodSeconds: scope.periodSeconds,
        revision: scope.revision,
        secret,
        members: scope.members as RosterMember[],
        claimMemberId,
        backupEpoch: scope.backupEpoch ?? 1,
        backupFormat: scope.backupFormat ?? "words4"
      });
    },
    [meta.scopes, vault]
  );

  const getUpdateQrForScope = useCallback(
    async (scopeId: string) => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      const secret = await vault.getSecret(scopeSecretKey(scopeId));
      if (!scope || !secret) return null;
      if (scope.kind === "group" && !scope.isAdmin) return null;
      const pending = scope.kind === "pair" ? scope.pendingPairUpdate : undefined;
      return encodeUpdatePayload(secret, {
        scopeId: scope.id,
        kind: scope.kind,
        sharedName: scope.sharedName,
        periodSeconds: pending ? pending.periodSeconds : scope.periodSeconds,
        revision: pending ? pending.revision : scope.revision,
        members: (pending ? pending.members : scope.members) as RosterMember[],
        backupEpoch: scope.backupEpoch ?? 1,
        backupFormat: scope.backupFormat ?? "words4"
      });
    },
    [meta.scopes, vault]
  );

  const updatePairSettings = useCallback(
    async (
      scopeId: string,
      patch: { periodSeconds?: RefreshPeriod; myPresetId?: LivePresetId; theirPresetId?: LivePresetId }
    ): Promise<ScopeMeta | null> => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope || scope.kind !== "pair") return null;
      const peer = scope.members.find((m) => m.memberId !== scope.myMemberId);
      // Preserve previously staged edits when chaining multiple changes before syncing!
      const basePeriod = scope.pendingPairUpdate ? scope.pendingPairUpdate.periodSeconds : scope.periodSeconds;
      const baseMembers = scope.pendingPairUpdate ? scope.pendingPairUpdate.members : scope.members;
      const nextPeriod = patch.periodSeconds ?? basePeriod;
      const nextMembers = baseMembers.map((m) => {
        if (m.memberId === scope.myMemberId && patch.myPresetId) {
          return { ...m, presetId: patch.myPresetId };
        }
        if (m.memberId !== scope.myMemberId && patch.theirPresetId) {
          return { ...m, presetId: patch.theirPresetId };
        }
        return m;
      });
      const changed =
        nextPeriod !== scope.periodSeconds ||
        nextMembers.some((m, i) => m.presetId !== scope.members[i].presetId);
      if (!changed) {
        if (!scope.pendingPairUpdate) return scope;
        // Reverting staged changes back to active values clears pendingPairUpdate cleanly.
        const cleared: ScopeMeta = {
          ...scope,
          pendingPairUpdate: undefined,
          updatePendingMemberIds: scope.needsRepair ? scope.updatePendingMemberIds : []
        };
        await persistMeta({
          ...curMeta,
          scopes: curMeta.scopes.map((s) => (s.id === scopeId ? cleared : s))
        });
        return cleared;
      }

      // PLAN.md §5.4: keep the OLD active settings running until the peer scans the Update QR!
      const updated: ScopeMeta = {
        ...scope,
        pendingPairUpdate: {
          revision: scope.revision + 1,
          periodSeconds: nextPeriod,
          members: nextMembers
        },
        updatePendingMemberIds: peer ? [peer.memberId] : []
      };
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => (s.id === scopeId ? updated : s))
      });
      return updated;
    },
    [persistMeta]
  );

  const confirmPendingPairUpdate = useCallback(
    async (scopeId: string): Promise<ScopeMeta | null> => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope || scope.kind !== "pair" || !scope.pendingPairUpdate) return null;
      const pu = scope.pendingPairUpdate;
      // Preserve needsRepair / pending re-pair list if a key rotation hasn't been repaired yet!
      const updated: ScopeMeta = {
        ...scope,
        revision: pu.revision,
        periodSeconds: pu.periodSeconds,
        members: pu.members,
        pendingPairUpdate: undefined,
        updatePendingMemberIds: scope.needsRepair ? scope.updatePendingMemberIds : [],
        needsRepair: scope.needsRepair
      };
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => (s.id === scopeId ? updated : s))
      });
      return updated;
    },
    [persistMeta]
  );

  const cancelPendingPairUpdate = useCallback(
    async (scopeId: string): Promise<ScopeMeta | null> => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope || scope.kind !== "pair" || !scope.pendingPairUpdate) return null;
      const updated: ScopeMeta = {
        ...scope,
        pendingPairUpdate: undefined,
        updatePendingMemberIds: scope.needsRepair ? scope.updatePendingMemberIds : []
      };
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => (s.id === scopeId ? updated : s))
      });
      return updated;
    },
    [persistMeta]
  );

  const applyUpdateQr = useCallback(
    async (scopeId: string, qr: string) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      const secret = await vault.getSecret(scopeSecretKey(scopeId));
      if (!scope || !secret) throw new Error("Group or pair not found");
      const snap = decodeAndVerifyUpdatePayload(qr, secret, scope.id, scope.revision);
      if (snap.kind !== scope.kind) {
        throw new Error("That update QR does not match this group or pair type.");
      }
      if (!snap.members.some((m) => m.memberId === scope.myMemberId)) {
        throw new Error("That update QR no longer includes your member slot. Ask the admin to re-add or re-pair you.");
      }
      const nextEpoch = snap.backupEpoch ?? scope.backupEpoch ?? 1;
      const epochChanged = nextEpoch !== (scope.backupEpoch ?? 1);
      // Preserves this phone's private localName and clears stale staged edits!
      const updated: ScopeMeta = {
        ...scope,
        sharedName: snap.sharedName,
        periodSeconds: snap.periodSeconds,
        revision: snap.revision,
        members: snap.members,
        backupEpoch: nextEpoch,
        backupFormat: snap.backupFormat ?? scope.backupFormat ?? "words4",
        backupBurnedMySlots: epochChanged ? [] : scope.backupBurnedMySlots,
        backupBurnedTheirSlots: epochChanged ? [] : scope.backupBurnedTheirSlots,
        pendingPairUpdate: undefined,
        updatePendingMemberIds: []
      };
      const latestMeta = metaRef.current;
      const nextBackupAttempts = epochChanged
        ? Object.fromEntries(Object.entries(latestMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${scopeId}:`)))
        : latestMeta.backupAttempts;
      await persistMeta({
        ...latestMeta,
        backupAttempts: nextBackupAttempts,
        scopes: latestMeta.scopes.map((s) => (s.id === scopeId ? updated : s))
      });
      return updated;
    },
    [vault, persistMeta]
  );

  const getScopeSecret = useCallback(
    async (scopeId: string) => vault.getSecret(scopeSecretKey(scopeId)),
    [vault]
  );

  const renameLocalScope = useCallback(
    async (scopeId: string, localName: string) => {
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) =>
          s.id === scopeId ? { ...s, localName: localName.trim() || undefined } : s
        )
      });
    },
    [persistMeta]
  );

  const assignFolder = useCallback(
    async (scopeId: string, folderId: string | null) => {
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => (s.id === scopeId ? { ...s, folderId } : s))
      });
    },
    [persistMeta]
  );

  const togglePin = useCallback(
    async (scopeId: string) => {
      const res = togglePinInMeta(metaRef.current, scopeId);
      if (!res.limited) await persistMeta(res.meta);
      return { limited: res.limited };
    },
    [persistMeta]
  );

  const createFolder = useCallback(
    async (name: string) => {
      const curMeta = metaRef.current;
      const cleanName = sanitizeDisplayName(name, 32);
      const id = randomUuid();
      await persistMeta({
        ...curMeta,
        folders: [...curMeta.folders, { id, name: cleanName }]
      });
      return id;
    },
    [persistMeta]
  );

  const renameFolder = useCallback(
    async (folderId: string, name: string) => {
      const curMeta = metaRef.current;
      const cleanName = sanitizeDisplayName(name, 32);
      await persistMeta({
        ...curMeta,
        folders: curMeta.folders.map((f) =>
          f.id === folderId ? { ...f, name: cleanName } : f
        )
      });
    },
    [persistMeta]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      await persistMeta(removeFolderFromMeta(metaRef.current, folderId));
    },
    [persistMeta]
  );

  const setChildMode = useCallback(
    async (enabled: boolean) => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, childMode: enabled });
    },
    [persistMeta]
  );

  const setCheckMode = useCallback(
    async (mode: "tap-what-you-hear" | "show-expected") => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, checkMode: mode });
    },
    [persistMeta]
  );

  const setParentPin = useCallback(
    async (pin: string) => {
      if (!/^\d{4}$/.test(pin)) throw new Error("PIN must be 4 digits");
      await vault.setSecretString(SECRET_KEY_PARENT_PIN, hashParentPin(pin));
      setHasParentPin(true);
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, pinFailedAttempts: 0, pinLockedUntilSec: 0 });
    },
    [vault, persistMeta]
  );

  const pinLockDeadlineMsRef = useRef(0);
  const checkParentPin = useCallback(
    async (pin: string) => {
      const curMeta = metaRef.current;
      const now = Math.floor(Date.now() / 1000);
      if (pinLockDeadlineMsRef.current > Date.now()) {
        return { ok: false, lockoutSeconds: Math.min(60, Math.ceil((pinLockDeadlineMsRef.current - Date.now()) / 1000)) };
      }
      if (curMeta.pinLockedUntilSec > now) {
        return { ok: false, lockoutSeconds: Math.min(60, curMeta.pinLockedUntilSec - now) };
      }
      const stored = await vault.getSecretString(SECRET_KEY_PARENT_PIN);
      if (!stored) {
        // Fail closed while Child Mode is active (Pass 4 H4).
        return { ok: !curMeta.childMode, lockoutSeconds: 0 };
      }
      if (verifyParentPinHash(pin, stored)) {
        pinLockDeadlineMsRef.current = 0;
        await persistMeta({ ...curMeta, pinFailedAttempts: 0, pinLockedUntilSec: 0 });
        return { ok: true, lockoutSeconds: 0 };
      }
      const nextFails = curMeta.pinFailedAttempts + 1;
      const delay = getPinLockoutSeconds(nextFails);
      if (delay > 0) {
        pinLockDeadlineMsRef.current = Date.now() + delay * 1000;
      }
      await persistMeta({
        ...curMeta,
        pinFailedAttempts: nextFails,
        pinLockedUntilSec: delay > 0 ? now + delay : 0
      });
      return { ok: false, lockoutSeconds: delay };
    },
    [vault, persistMeta]
  );

  // Deterministic backup phrases derived from shared secret + epoch (A2)
  const computeSpeakerPhrases = useCallback(
    (scope: ScopeMeta, speakerId: string): BackupPhraseSlot[] => {
      const secret = secretCache[scope.id];
      if (!secret) return [];
      const epoch = scope.backupEpoch ?? 1;
      const format = scope.backupFormat ?? "words4";
      const burned =
        speakerId === scope.myMemberId ? scope.backupBurnedMySlots : scope.backupBurnedTheirSlots;
      return deriveBackupPhrases({ secret, scopeId: scope.id, speakerId, epoch, format, count: 3 }).map(
        (slot) => ({ ...slot, burned: burned.includes(slot.slot) })
      );
    },
    [secretCache]
  );

  // A3: ONLY return your own backup phrases — never the other person's!
  const getOwnBackupPhrases = useCallback(
    (scopeId: string): BackupPhraseSlot[] => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      if (!scope) return [];
      return computeSpeakerPhrases(scope, scope.myMemberId);
    },
    [meta.scopes, computeSpeakerPhrases]
  );

  const getBackupAttemptsLeft = useCallback(
    (scopeId: string, speakerId: string): number => {
      const scope = meta.scopes.find((s) => s.id === scopeId);
      if (!scope) return 0;
      const used =
        meta.backupAttempts?.[backupAttemptKey(scopeId, speakerId, scope.backupEpoch ?? 1)] ?? 0;
      return Math.max(0, MAX_BACKUP_TRIES_PER_EPOCH - used);
    },
    [meta.scopes, meta.backupAttempts]
  );

  const burnBackupSlot = useCallback(
    async (scopeId: string, speakerId: string, slot: number) => {
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => {
          if (s.id !== scopeId) return s;
          if (speakerId === s.myMemberId) {
            return { ...s, backupBurnedMySlots: [...new Set([...s.backupBurnedMySlots, slot])] };
          }
          return {
            ...s,
            backupBurnedTheirSlots: [...new Set([...s.backupBurnedTheirSlots, slot])]
          };
        })
      });
    },
    [persistMeta]
  );

  const checkBackupPhrase = useCallback(
    async (scopeId: string, speakerId: string, candidate: string) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope) return { matched: false, attemptsLeft: 0 };
      const epoch = scope.backupEpoch ?? 1;
      const aKey = backupAttemptKey(scopeId, speakerId, epoch);
      const used = curMeta.backupAttempts?.[aKey] ?? 0;
      if (used >= MAX_BACKUP_TRIES_PER_EPOCH) {
        return { matched: false, attemptsLeft: 0 };
      }

      const slots = computeSpeakerPhrases(scope, speakerId);
      const res = verifyBackupPhrase(slots, candidate);
      if (res.matched && res.matchedSlot !== undefined) {
        await burnBackupSlot(scopeId, speakerId, res.matchedSlot);
        return { ...res, attemptsLeft: MAX_BACKUP_TRIES_PER_EPOCH - used };
      }

      const nextUsed = used + 1;
      await persistMeta({
        ...curMeta,
        backupAttempts: { ...(curMeta.backupAttempts ?? {}), [aKey]: nextUsed }
      });
      return {
        matched: false,
        attemptsLeft: Math.max(0, MAX_BACKUP_TRIES_PER_EPOCH - nextUsed)
      };
    },
    [computeSpeakerPhrases, burnBackupSlot, persistMeta]
  );

  const bumpBackupEpoch = useCallback(
    async (scopeId: string, format: "words4" | "digits6") => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      const secret = await vault.getSecret(scopeSecretKey(scopeId));
      if (!scope || !secret) return { updateQr: null, epoch: 1 };
      const nextEpoch = (scope.backupEpoch ?? 1) + 1;
      const nextRevision = scope.revision + 1;
      const nextBackupAttempts = Object.fromEntries(
        Object.entries(curMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${scopeId}:`))
      );
      const peerIds = scope.members
        .filter((m) => m.memberId !== scope.myMemberId)
        .map((m) => m.memberId);
      await persistMeta({
        ...curMeta,
        backupAttempts: nextBackupAttempts,
        scopes: curMeta.scopes.map((s) =>
          s.id === scopeId
            ? {
                ...s,
                revision: nextRevision,
                backupEpoch: nextEpoch,
                backupFormat: format,
                backupBurnedMySlots: [],
                backupBurnedTheirSlots: [],
                pendingPairUpdate: undefined,
                updatePendingMemberIds: peerIds
              }
            : s
        )
      });
      const updateQr = encodeUpdatePayload(secret, {
        scopeId: scope.id,
        kind: scope.kind,
        sharedName: scope.sharedName,
        periodSeconds: scope.periodSeconds,
        revision: nextRevision,
        members: scope.members as RosterMember[],
        backupEpoch: nextEpoch,
        backupFormat: format
      });
      return { updateQr, epoch: nextEpoch };
    },
    [vault, persistMeta]
  );

  const markMemberRepaired = useCallback(
    async (scopeId: string, memberId: string) => {
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((old) => {
          if (old.id !== scopeId) return old;
          const s = { ...old, unpairedMemberIds: old.unpairedMemberIds?.filter((id) => id !== memberId) };
          const remaining = s.updatePendingMemberIds.filter((id) => id !== memberId);
          if (remaining.length === 0 && s.kind === "pair" && s.pendingPairUpdate) {
            const pu = s.pendingPairUpdate;
            return {
              ...s,
              revision: pu.revision,
              periodSeconds: pu.periodSeconds,
              members: pu.members,
              pendingPairUpdate: undefined,
              updatePendingMemberIds: [],
              needsRepair: false
            };
          }
          return {
            ...s,
            updatePendingMemberIds: remaining,
            needsRepair: remaining.length > 0 ? s.needsRepair : false
          };
        })
      });
    },
    [persistMeta]
  );

  /** Their phone has the key: they scanned the joining code, or a code of theirs just matched. */
  const markMemberPaired = useCallback(
    async (scopeId: string, memberId: string) => {
      const curMeta = metaRef.current;
      if (!curMeta.scopes.some((s) => s.id === scopeId && s.unpairedMemberIds?.includes(memberId))) return;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) =>
          s.id === scopeId ? { ...s, unpairedMemberIds: s.unpairedMemberIds?.filter((id) => id !== memberId) } : s
        )
      });
    },
    [persistMeta]
  );

  /**
   * They scanned the joining QR code. It carries the current key, people and settings, but never a pair change that
   * is still staged, so that stays staged until they scan the update.
   */
  const markJoinScanned = useCallback(
    async (scopeId: string, memberId: string) => {
      const curMeta = metaRef.current;
      await persistMeta({
        ...curMeta,
        scopes: curMeta.scopes.map((s) => {
          if (s.id !== scopeId) return s;
          const staged = Boolean(s.pendingPairUpdate);
          const left = staged ? s.updatePendingMemberIds : s.updatePendingMemberIds.filter((id) => id !== memberId);
          return {
            ...s,
            unpairedMemberIds: s.unpairedMemberIds?.filter((id) => id !== memberId),
            updatePendingMemberIds: left,
            needsRepair: staged || left.length === 0 ? false : s.needsRepair
          };
        })
      });
    },
    [persistMeta]
  );

  const rotateScopeKey = useCallback(
    async (scopeId: string) => {
      const curMeta = metaRef.current;
      const scope = curMeta.scopes.find((s) => s.id === scopeId);
      if (!scope) return;
      if (scope.kind === "group" && !scope.isAdmin) {
        throw new Error("Only the group admin can change the group key");
      }
      const fresh = randomBytes(32);
      await vault.setSecret(scopeSecretKey(scopeId), fresh);
      setSecretCache((prev) => {
        if (prev[scopeId] && prev[scopeId] !== fresh) wipeBytes(prev[scopeId]);
        return { ...prev, [scopeId]: fresh };
      });
      const latestMeta = metaRef.current;
      const nextBackupAttempts = Object.fromEntries(
        Object.entries(latestMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${scopeId}:`))
      );
      await persistMeta({
        ...latestMeta,
        backupAttempts: nextBackupAttempts,
        scopes: latestMeta.scopes.map((s) =>
          s.id === scopeId
            ? {
                ...s,
                revision: s.revision + 1,
                backupEpoch: 1,
                backupBurnedMySlots: [],
                backupBurnedTheirSlots: [],
                pendingPairUpdate: undefined,
                needsRepair: true,
                updatePendingMemberIds: s.members
                  .filter((m) => m.memberId !== s.myMemberId)
                  .map((m) => m.memberId)
              }
            : s
        )
      });
    },
    [vault, persistMeta]
  );

  const exportMoveBundleParts = useCallback(async () => {
    const keys = await vault.listSecretKeys();
    const secrets: Record<string, string> = {};
    for (const k of keys) {
      const val = await vault.getSecretString(k);
      if (val) secrets[k] = val;
    }
    // C5: Strip ephemeral retryCounts from Move bundle!
    const cleanMeta: StoredMetadata = { ...metaRef.current, retryCounts: {} };
    const bundle: MoveExportBundle = { v: 1, metadata: cleanMeta, secrets };
    const encoded = encodeMoveBundle(JSON.stringify(bundle), 350);
    return {
      parts: encoded.parts,
      sha256Hex: encoded.sha256Hex,
      confirmCode: deriveMoveConfirmCode(encoded.sha256Hex)
    };
  }, [vault]);

  const importAndVerifyMoveBundle = useCallback(
    async (
      jsonBundle: string,
      expectedSha256Hex?: string,
      resolutions?: Record<string, "keep-existing" | "replace-existing">
    ): Promise<{
      ok: boolean;
      confirmCode?: string;
      error?: string;
      conflicts?: MoveConflict[];
    }> => {
      let bundle: MoveExportBundle;
      try {
        bundle = JSON.parse(jsonBundle) as MoveExportBundle;
      } catch {
        return { ok: false, error: "Could not read Move bundle." };
      }
      if (bundle.v !== 1 || !bundle.secrets || typeof bundle.secrets !== "object" || !validateImportedMetadata(bundle.metadata)) {
        return { ok: false, error: "Move bundle format is invalid." };
      }
      // Require a valid 32-byte (64-hex) key for EVERY scope!
      for (const s of bundle.metadata.scopes) {
        const keyHex = bundle.secrets[scopeSecretKey(s.id)];
        if (typeof keyHex !== "string" || !/^[0-9a-f]{64}$/i.test(keyHex)) {
          return { ok: false, error: `Move bundle is missing the secret key for "${s.sharedName}".` };
        }
      }
      const curMeta = metaRef.current;
      const hasExistingScopes = curMeta.scopes.length > 0;
      const keepLocalSettings = hasExistingScopes || curMeta.childMode || hasParentPin;
      if (!keepLocalSettings && bundle.metadata.childMode) {
        const pinHash = bundle.secrets[SECRET_KEY_PARENT_PIN];
        if (typeof pinHash !== "string" || !pinHash.includes(":")) {
          return { ok: false, error: "Move bundle is missing the Child Mode Parent PIN." };
        }
      }

      const existingById = new Map(curMeta.scopes.map((s) => [s.id, s]));
      const unresolvedConflicts: MoveConflict[] = [];
      const secretsToWrite: Record<string, string> = {};
      const incomingScopesToApply: ScopeMeta[] = [];
      const keptExistingScopes: ScopeMeta[] = [];

      // Keep every existing scope not mentioned in the bundle
      const incomingIds = new Set(bundle.metadata.scopes.map((s) => s.id));
      for (const ex of curMeta.scopes) {
        if (!incomingIds.has(ex.id)) {
          keptExistingScopes.push(ex);
        }
      }

      // Inspect every incoming scope individually (identical keys auto-merge; differing keys resolve per item!)
      const replacedScopeIds = new Set<string>();
      for (const s of bundle.metadata.scopes) {
        const existing = existingById.get(s.id);
        const incomingKeyHex = bundle.secrets[scopeSecretKey(s.id)];
        if (!existing) {
          secretsToWrite[scopeSecretKey(s.id)] = incomingKeyHex;
          incomingScopesToApply.push(s);
          continue;
        }
        const existingKeyHex = await vault.getSecretString(scopeSecretKey(s.id));
        const sameKey =
          typeof existingKeyHex === "string" &&
          existingKeyHex.toLowerCase() === incomingKeyHex.toLowerCase();
        if (sameKey) {
          if (s.revision > existing.revision) {
            incomingScopesToApply.push({
              ...s,
              localName: existing.localName,
              folderId: existing.folderId,
              pinned: existing.pinned,
              isAdmin: s.myMemberId === existing.myMemberId ? existing.isAdmin : s.isAdmin
            });
          } else {
            keptExistingScopes.push(existing);
          }
          continue;
        }

        const choice = resolutions?.[s.id];
        if (!choice) {
          unresolvedConflicts.push({
            scopeId: s.id,
            sharedName: s.sharedName,
            existingRevision: existing.revision,
            incomingRevision: s.revision,
            recommended: s.revision >= existing.revision ? "incoming" : "existing"
          });
          continue;
        }
        if (choice === "keep-existing") {
          keptExistingScopes.push(existing);
        } else {
          secretsToWrite[scopeSecretKey(s.id)] = incomingKeyHex;
          replacedScopeIds.add(s.id);
          incomingScopesToApply.push({
            ...s,
            localName: existing.localName,
            folderId: existing.folderId,
            pinned: existing.pinned
          });
        }
      }

      if (unresolvedConflicts.length > 0) {
        return {
          ok: false,
          conflicts: unresolvedConflicts,
          error: "Some items have different keys on both phones. Choose which copy to keep for each one."
        };
      }

      if (!keepLocalSettings && bundle.secrets[SECRET_KEY_PARENT_PIN]) {
        secretsToWrite[SECRET_KEY_PARENT_PIN] = bundle.secrets[SECRET_KEY_PARENT_PIN];
      }

      // Write and read back EVERY written secret for exact verification!
      for (const [k, v] of Object.entries(secretsToWrite)) {
        if (typeof v !== "string") return { ok: false, error: "Corrupt secret entry in bundle." };
        await vault.setSecretString(k, v);
      }
      if (Object.keys(secretsToWrite).length > 0) {
        const exactMatch = await vault.verifySecretsMatch(secretsToWrite);
        if (!exactMatch) {
          return { ok: false, error: "Could not verify saved keys on this phone." };
        }
      }

      // Enforce MAX_PINS (4) when adding incoming pinned scopes
      let pinnedCount = keptExistingScopes.filter((s) => s.pinned).length;
      const cappedIncoming = incomingScopesToApply.map((s) => {
        if (!s.pinned) return s;
        if (pinnedCount >= MAX_PINS) {
          return { ...s, pinned: false };
        }
        pinnedCount += 1;
        return s;
      });

      // Merge folders (preserve existing by ID, add new incoming folders)
      const latestMeta = metaRef.current;
      const existingFolderIds = new Set(latestMeta.folders.map((f) => f.id));
      const mergedFolders = [
        ...latestMeta.folders,
        ...bundle.metadata.folders.filter((f) => !existingFolderIds.has(f.id))
      ];

      const mergedScopes = [...keptExistingScopes, ...cappedIncoming];

      const mergedBackupAttempts: Record<string, number> = {
        ...(keepLocalSettings
          ? Object.fromEntries(
              Object.entries(latestMeta.backupAttempts ?? {}).filter(
                ([k]) => !Array.from(replacedScopeIds).some((id) => k.startsWith(`${id}:`))
              )
            )
          : {})
      };
      for (const [k, v] of Object.entries(bundle.metadata.backupAttempts ?? {})) {
        if (typeof v === "number" && Number.isFinite(v)) {
          mergedBackupAttempts[k] = Math.max(mergedBackupAttempts[k] ?? 0, v);
        }
      }

      const mergedMeta: StoredMetadata = {
        ...bundle.metadata,
        onboarded: true,
        // Keep receiving phone's local prefs, theme, display name & lockouts when merging onto an existing phone!
        defaultDisplayName: keepLocalSettings
          ? latestMeta.defaultDisplayName ?? bundle.metadata.defaultDisplayName
          : bundle.metadata.defaultDisplayName,
        styleDirection: keepLocalSettings ? latestMeta.styleDirection : bundle.metadata.styleDirection,
        appearance: keepLocalSettings ? latestMeta.appearance : bundle.metadata.appearance,
        childMode: keepLocalSettings ? latestMeta.childMode : bundle.metadata.childMode,
        checkMode: keepLocalSettings ? latestMeta.checkMode : bundle.metadata.checkMode,
        extraLargeCodes: keepLocalSettings ? latestMeta.extraLargeCodes : bundle.metadata.extraLargeCodes,
        reduceMotion: keepLocalSettings ? latestMeta.reduceMotion : bundle.metadata.reduceMotion,
        pinFailedAttempts: keepLocalSettings ? latestMeta.pinFailedAttempts : bundle.metadata.pinFailedAttempts,
        pinLockedUntilSec: keepLocalSettings ? latestMeta.pinLockedUntilSec : bundle.metadata.pinLockedUntilSec,
        folders: mergedFolders,
        scopes: mergedScopes,
        retryCounts: keepLocalSettings ? latestMeta.retryCounts : {},
        backupAttempts: mergedBackupAttempts
      };

      await vault.saveMetadata(mergedMeta);
      await vault.setSentinel(true);
      await hydrate();
      return {
        ok: true,
        confirmCode: expectedSha256Hex ? deriveMoveConfirmCode(expectedSha256Hex) : undefined
      };
    },
    [meta, hasParentPin, vault, hydrate]
  );

  const resolveGhostKeychainKeep = useCallback(async () => {
    await vault.setSentinel(true);
    setStartupMismatch("ok");
  }, [vault]);

  const wipeEverything = useCallback(async () => {
    hydrateEpochRef.current += 1;
    pinLockDeadlineMsRef.current = 0;
    forgetAllFailures();
    await persistQueueRef.current;
    await vault.wipeAll();
    metaRef.current = EMPTY_METADATA;
    setMeta(EMPTY_METADATA);
    setSecretCache((prev) => {
      for (const buf of Object.values(prev)) wipeBytes(buf);
      return {};
    });
    setHasParentPin(false);
    setStartupMismatch("ok");
    setSecretsVersion((v) => v + 1);
  }, [vault]);

  const setDefaultDisplayName = useCallback(
    async (name: string) => {
      const trimmedRaw = name.trim();
      if (!trimmedRaw) {
        const curMeta = metaRef.current;
        await persistMeta({ ...curMeta, defaultDisplayName: undefined });
        return;
      }
      const trimmed = sanitizeDisplayName(trimmedRaw, 40);
      const err = validateMemberName(trimmed);
      if (err) throw new Error(err);
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, defaultDisplayName: trimmed });
    },
    [persistMeta]
  );

  const setStyleDirection = useCallback(
    async (style: "airy" | "tactile" | "studio") => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, styleDirection: style });
    },
    [persistMeta]
  );

  const setAppearance = useCallback(
    async (appearance: AppearancePref) => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, appearance });
    },
    [persistMeta]
  );

  const setExtraLargeCodes = useCallback(
    async (enabled: boolean) => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, extraLargeCodes: enabled });
    },
    [persistMeta]
  );

  const setReduceMotion = useCallback(
    async (enabled: boolean) => {
      const curMeta = metaRef.current;
      await persistMeta({ ...curMeta, reduceMotion: enabled });
    },
    [persistMeta]
  );

  const completeOnboarding = useCallback(async () => {
    const curMeta = metaRef.current;
    await persistMeta({ ...curMeta, onboarded: true });
  }, [persistMeta]);

  const acceptTerms = useCallback(async () => {
    const curMeta = metaRef.current;
    await persistMeta({
      ...curMeta,
      termsAcceptedVersion: CURRENT_TERMS_VERSION,
      termsAcceptedAtSec: Math.floor(Date.now() / 1000)
    });
  }, [persistMeta]);

  /* ---------------------------------------------------------------------- */
  /* v2 Plain Contact-List + Isolated Pairwise Secrets API (C1–C18, Q1–Q3)  */
  /* ---------------------------------------------------------------------- */

  const people = meta.people ?? [];
  const groups = meta.groups ?? [];
  const usualPresetId = (meta.usualPresetId ?? "n_6@v1") as LivePresetId;
  const usualPeriodSeconds = (meta.usualPeriodSeconds ?? 60) as RefreshPeriod;

  const totalPinsCount = (m: StoredMetadata) =>
    (m.people ?? []).filter((p) => p.pinned).length + (m.groups ?? []).filter((g) => g.pinned).length;

  const addOrReplacePersonFromSwap = useCallback<FamilyOtpContextValue["addOrReplacePersonFromSwap"]>(
    async (input) => {
      const cleanName = sanitizeDisplayName(input.name, 40);
      const curMeta = ensureV2Defaults(metaRef.current);
      const oldList = curMeta.people ?? [];
      const oldPerson = input.replacePersonId
        ? oldList.find((p) => p.id === input.replacePersonId)
        : undefined;

      const record: PersonRecord = {
        id: input.pairId,
        name: cleanName,
        photoUri: input.photoUri ?? oldPerson?.photoUri,
        pinned: oldPerson?.pinned ?? false,
        status: "active",
        mySpeakerId: input.mySpeakerId,
        theirSpeakerId: input.theirSpeakerId,
        myPresetId: input.myPresetId,
        myPeriodSeconds: input.myPeriodSeconds,
        theirPresetId: input.theirPresetId,
        theirPeriodSeconds: input.theirPeriodSeconds,
        usesMyUsualStyle: input.usesMyUsualStyle,
        pairedAtSec: Math.floor(Date.now() / 1000),
        backupEpoch: 1,
        backupFormat: "words4",
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      };

      // If replacing a blocked/existing person under a new pairId, delete old secret & update group memberships!
      if (oldPerson && oldPerson.id !== record.id) {
        await vault.deleteSecret(personSecretKey(oldPerson.id));
      }
      await vault.setSecret(personSecretKey(record.id), input.secret);
      const cachedCopy = new Uint8Array(input.secret);
      const oldBufToWipe: Uint8Array[] = [];
      setSecretCache((prev) => {
        const next = { ...prev };
        if (oldPerson && oldPerson.id !== record.id && next[oldPerson.id]) {
          oldBufToWipe.push(next[oldPerson.id]);
          delete next[oldPerson.id];
        }
        if (next[record.id]) {
          oldBufToWipe.push(next[record.id]);
        }
        next[record.id] = cachedCopy;
        return next;
      });
      if (oldBufToWipe.length > 0) {
        setTimeout(() => oldBufToWipe.forEach((b) => wipeBytes(b)), 0);
      }

      const oldIdx = input.replacePersonId
        ? oldList.findIndex((p) => p.id === input.replacePersonId)
        : -1;
      const nextPeople = oldList.filter((p) => p.id !== record.id && p.id !== input.replacePersonId);
      if (oldIdx >= 0 && oldIdx <= nextPeople.length) {
        nextPeople.splice(oldIdx, 0, record);
      } else {
        nextPeople.push(record);
      }

      const nextGroups = (curMeta.groups ?? []).map((g) => {
        if (!oldPerson || oldPerson.id === record.id) return g;
        if (!g.memberIds.includes(oldPerson.id)) return g;
        return {
          ...g,
          memberIds: [...new Set(g.memberIds.map((id) => (id === oldPerson.id ? record.id : id)))]
        };
      });

      const nextRetry = Object.fromEntries(
        Object.entries(curMeta.retryCounts).filter(
          ([k]) => !k.startsWith(`${record.id}:`) && (!oldPerson || !k.startsWith(`${oldPerson.id}:`))
        )
      );
      const nextBackupAttempts = Object.fromEntries(
        Object.entries(curMeta.backupAttempts ?? {}).filter(
          ([k]) => !k.startsWith(`${record.id}:`) && (!oldPerson || !k.startsWith(`${oldPerson.id}:`))
        )
      );

      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        onboarded: true,
        people: nextPeople,
        groups: nextGroups,
        retryCounts: nextRetry,
        backupAttempts: nextBackupAttempts
      });
      return record;
    },
    [vault, persistMeta]
  );

  const updatePersonMeta = useCallback<FamilyOtpContextValue["updatePersonMeta"]>(
    async (personId, patch) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      const target = (curMeta.people ?? []).find((p) => p.id === personId);
      if (!target) return {};
      let pinLimited = false;
      let nextPinned = target.pinned;
      if (patch.pinned !== undefined && patch.pinned !== target.pinned) {
        if (patch.pinned && totalPinsCount(curMeta) >= MAX_PINS) {
          pinLimited = true;
        } else {
          nextPinned = patch.pinned;
        }
      }
      const nextName = patch.name !== undefined ? sanitizeDisplayName(patch.name, 40) : target.name;
      const nextPhoto = patch.photoUri === null ? undefined : patch.photoUri ?? target.photoUri;
      const nextBlind =
        patch.requireBlindCheck !== undefined ? patch.requireBlindCheck : target.requireBlindCheck;
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        people: (curMeta.people ?? []).map((p) =>
          p.id === personId
            ? { ...p, name: nextName, photoUri: nextPhoto, pinned: nextPinned, requireBlindCheck: nextBlind }
            : p
        )
      });
      return pinLimited ? { pinLimited: true } : {};
    },
    [persistMeta]
  );

  const blockLostPhone = useCallback(
    async (personId: string) => {
      await vault.deleteSecret(personSecretKey(personId));
      setSecretCache((prev) => {
        const next = { ...prev };
        if (next[personId]) wipeBytes(next[personId]);
        delete next[personId];
        return next;
      });
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        retryCounts: Object.fromEntries(
          Object.entries(curMeta.retryCounts).filter(([k]) => !k.startsWith(`${personId}:`))
        ),
        backupAttempts: Object.fromEntries(
          Object.entries(curMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${personId}:`))
        ),
        people: (curMeta.people ?? []).map((p) =>
          p.id === personId
            ? {
                ...p,
                pinned: false,
                status: "blocked",
                backupBurnedMySlots: [],
                backupBurnedTheirSlots: []
              }
            : p
        )
      });
    },
    [vault, persistMeta]
  );

  const removePerson = useCallback(
    async (personId: string) => {
      await vault.deleteSecret(personSecretKey(personId));
      setSecretCache((prev) => {
        const next = { ...prev };
        if (next[personId]) wipeBytes(next[personId]);
        delete next[personId];
        return next;
      });
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        people: (curMeta.people ?? []).filter((p) => p.id !== personId),
        groups: (curMeta.groups ?? []).map((g) => ({
          ...g,
          memberIds: g.memberIds.filter((id) => id !== personId)
        })),
        retryCounts: Object.fromEntries(
          Object.entries(curMeta.retryCounts).filter(([k]) => !k.startsWith(`${personId}:`))
        )
      });
    },
    [vault, persistMeta]
  );

  const createGroup = useCallback<FamilyOtpContextValue["createGroup"]>(
    async (name, memberIds) => {
      const cleanName = sanitizeDisplayName(name, 40);
      const curMeta = ensureV2Defaults(metaRef.current);
      const validIds = new Set((curMeta.people ?? []).map((p) => p.id));
      const group: GroupRecord = {
        id: randomUuid(),
        name: cleanName,
        memberIds: [...new Set(memberIds.filter((id) => validIds.has(id)))],
        pinned: false
      };
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        onboarded: true,
        groups: [...(curMeta.groups ?? []), group]
      });
      return group;
    },
    [persistMeta]
  );

  const updateGroup = useCallback<FamilyOtpContextValue["updateGroup"]>(
    async (groupId, patch) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      const target = (curMeta.groups ?? []).find((g) => g.id === groupId);
      if (!target) return {};
      let pinLimited = false;
      let nextPinned = target.pinned;
      if (patch.pinned !== undefined && patch.pinned !== target.pinned) {
        if (patch.pinned && totalPinsCount(curMeta) >= MAX_PINS) {
          pinLimited = true;
        } else {
          nextPinned = patch.pinned;
        }
      }
      const nextName = patch.name !== undefined ? sanitizeDisplayName(patch.name, 40) : target.name;
      const validIds = new Set((curMeta.people ?? []).map((p) => p.id));
      const nextMembers =
        patch.memberIds !== undefined
          ? [...new Set(patch.memberIds.filter((id) => validIds.has(id)))]
          : target.memberIds;
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        groups: (curMeta.groups ?? []).map((g) =>
          g.id === groupId ? { ...g, name: nextName, memberIds: nextMembers, pinned: nextPinned } : g
        )
      });
      return pinLimited ? { pinLimited: true } : {};
    },
    [persistMeta]
  );

  const deleteGroup = useCallback(
    async (groupId: string) => {
      await vault.deleteSecret(groupSecretKey(groupId));
      const oldBufs: Uint8Array[] = [];
      setSecretCache((prev) => {
        const key = `group:${groupId}`;
        if (!prev[key]) return prev;
        const next = { ...prev };
        oldBufs.push(next[key]);
        delete next[key];
        return next;
      });
      if (oldBufs.length > 0) setTimeout(() => oldBufs.forEach((b) => wipeBytes(b)), 0);
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        groups: (curMeta.groups ?? []).filter((g) => g.id !== groupId)
      });
    },
    [vault, persistMeta]
  );

  const enableOrRotateGroupSharedCode = useCallback<FamilyOtpContextValue["enableOrRotateGroupSharedCode"]>(
    async (groupId, opts) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      const target = (curMeta.groups ?? []).find((g) => g.id === groupId);
      if (!target) return null;
      const freshSecret = randomBytes(32);
      const cachedCopy = new Uint8Array(freshSecret);
      const now = Math.floor(Date.now() / 1000);
      try {
        await vault.setSecret(groupSecretKey(groupId), freshSecret);
      } catch (e) {
        wipeBytes(cachedCopy);
        throw e;
      } finally {
        wipeBytes(freshSecret);
      }
      const oldBufs: Uint8Array[] = [];
      setSecretCache((prev) => {
        const key = `group:${groupId}`;
        const next = { ...prev };
        if (next[key]) oldBufs.push(next[key]);
        next[key] = cachedCopy;
        return next;
      });
      if (oldBufs.length > 0) setTimeout(() => oldBufs.forEach((b) => wipeBytes(b)), 0);
      const updated: GroupRecord = {
        ...target,
        sharedCodeEnabled: true,
        sharedPresetId: opts.presetId,
        sharedPeriodSeconds: opts.periodSeconds,
        sharedCreatedAtSec: now
      };
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        groups: (curMeta.groups ?? []).map((g) => (g.id === groupId ? updated : g))
      });
      setSecretsVersion((v) => v + 1);
      return updated;
    },
    [vault, persistMeta]
  );

  const disableGroupSharedCode = useCallback(
    async (groupId: string) => {
      await vault.deleteSecret(groupSecretKey(groupId));
      const oldBufs: Uint8Array[] = [];
      setSecretCache((prev) => {
        const key = `group:${groupId}`;
        if (!prev[key]) return prev;
        const next = { ...prev };
        oldBufs.push(next[key]);
        delete next[key];
        return next;
      });
      if (oldBufs.length > 0) setTimeout(() => oldBufs.forEach((b) => wipeBytes(b)), 0);
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        groups: (curMeta.groups ?? []).map((g) =>
          g.id === groupId
            ? {
                ...g,
                sharedCodeEnabled: false,
                sharedPresetId: undefined,
                sharedPeriodSeconds: undefined,
                sharedCreatedAtSec: undefined
              }
            : g
        )
      });
    },
    [vault, persistMeta]
  );

  const getGroupLiveCode = useCallback(
    (groupId: string): LiveCodeValue | null => {
      const group = (meta.groups ?? []).find((g) => g.id === groupId);
      const secret = secretCache[`group:${groupId}`];
      if (!group || !group.sharedCodeEnabled || !group.sharedPresetId || !group.sharedPeriodSeconds || !secret) {
        return null;
      }
      if (!Number.isFinite(nowSec) || nowSec < 0) return null;
      const counter = Math.floor(nowSec / group.sharedPeriodSeconds);
      try {
        return deriveLiveCode({
          secret,
          scopeId: group.id,
          speakerId: GROUP_SHARED_SPEAKER_ID,
          periodSeconds: group.sharedPeriodSeconds,
          presetId: group.sharedPresetId as LivePresetId,
          counter
        });
      } catch {
        return null;
      }
    },
    [meta.groups, secretCache, nowSec]
  );

  const getGroupSecret = useCallback(
    async (groupId: string): Promise<Uint8Array | null> => {
      const cached = secretCache[`group:${groupId}`];
      if (cached) return new Uint8Array(cached);
      return vault.getSecret(groupSecretKey(groupId));
    },
    [secretCache, vault]
  );

  const createGroupInvite = useCallback<FamilyOtpContextValue["createGroupInvite"]>(
    async (groupId) => {
      const group = (metaRef.current.groups ?? []).find((g) => g.id === groupId);
      if (!group || !group.sharedCodeEnabled || !group.sharedPresetId || !group.sharedPeriodSeconds) {
        return null;
      }
      const secret = await getGroupSecret(groupId);
      if (!secret) return null;
      try {
        return encodeGroupInvite({
          groupId: group.id,
          name: group.name,
          presetId: group.sharedPresetId as LivePresetId,
          periodSeconds: group.sharedPeriodSeconds,
          secret,
          nowSec: Math.floor(Date.now() / 1000)
        });
      } finally {
        wipeBytes(secret);
      }
    },
    [getGroupSecret]
  );

  const joinSharedGroupFromInvite = useCallback<FamilyOtpContextValue["joinSharedGroupFromInvite"]>(
    async (rawInvite) => {
      const now = Math.floor(Date.now() / 1000);
      const decoded = decodeGroupInvite(rawInvite, now);
      let cachedCopy: Uint8Array;
      try {
        await vault.setSecret(groupSecretKey(decoded.groupId), decoded.secret);
        cachedCopy = new Uint8Array(decoded.secret);
      } finally {
        wipeBytes(decoded.secret);
      }
      const oldBufs: Uint8Array[] = [];
      setSecretCache((prev) => {
        const key = `group:${decoded.groupId}`;
        const next = { ...prev };
        if (next[key]) oldBufs.push(next[key]);
        next[key] = cachedCopy;
        return next;
      });
      if (oldBufs.length > 0) setTimeout(() => oldBufs.forEach((b) => wipeBytes(b)), 0);
      const curMeta = ensureV2Defaults(metaRef.current);
      const existing = (curMeta.groups ?? []).find((g) => g.id === decoded.groupId);
      const nextGroup: GroupRecord = {
        id: decoded.groupId,
        name: decoded.name,
        memberIds: existing?.memberIds ?? [],
        pinned: existing?.pinned ?? false,
        sharedCodeEnabled: true,
        sharedPresetId: decoded.presetId,
        sharedPeriodSeconds: decoded.periodSeconds,
        sharedCreatedAtSec: now
      };
      const nextGroups = existing
        ? (curMeta.groups ?? []).map((g) => (g.id === decoded.groupId ? nextGroup : g))
        : [...(curMeta.groups ?? []), nextGroup];
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        onboarded: true,
        groups: nextGroups
      });
      setSecretsVersion((v) => v + 1);
      return { group: nextGroup, replacedExisting: Boolean(existing) };
    },
    [vault, persistMeta]
  );

  const getPersonLiveCode = useCallback(
    (personId: string, who: "me" | "them"): LiveCodeValue | null => {
      const person = (meta.people ?? []).find((p) => p.id === personId);
      const secret = secretCache[personId];
      if (!person || person.status !== "active" || !secret) return null;
      const speakerId = who === "me" ? person.mySpeakerId : person.theirSpeakerId;
      const periodSeconds = (who === "me" ? person.myPeriodSeconds : person.theirPeriodSeconds) as RefreshPeriod;
      const presetId = (who === "me" ? person.myPresetId : person.theirPresetId) as LivePresetId;
      if (!Number.isFinite(nowSec) || nowSec < 0) return null;
      const counter = Math.floor(nowSec / periodSeconds);
      return deriveLiveCode({
        secret,
        scopeId: person.id,
        speakerId,
        periodSeconds,
        presetId,
        counter
      });
    },
    [meta.people, secretCache, nowSec]
  );

  const getPersonSecret = useCallback(
    async (personId: string) => vault.getSecret(personSecretKey(personId)),
    [vault]
  );

  const getPersonRetriesLeft = useCallback(
    (personId: string): number => {
      const person = (meta.people ?? []).find((p) => p.id === personId);
      if (!person || person.status !== "active") return 0;
      const windowCounter = Math.floor(nowSec / person.theirPeriodSeconds);
      const used = meta.retryCounts[retryKey(person.id, person.theirSpeakerId, windowCounter)] ?? 0;
      return Math.max(0, MAX_TRIES_PER_WINDOW - used);
    },
    [meta.people, meta.retryCounts, nowSec]
  );

  const verifyPersonCode = useCallback(
    (personId: string, candidateCanonical: string) => {
      const curMeta = metaRef.current;
      const person = (curMeta.people ?? []).find((p) => p.id === personId);
      const secret = secretCache[personId];
      if (!person || person.status !== "active" || !secret) {
        return { status: "locked-mismatch" as const, retriesLeft: 0 };
      }
      const windowCounter = Math.floor(nowSec / person.theirPeriodSeconds);
      const currentUsed = curMeta.retryCounts[retryKey(person.id, person.theirSpeakerId, windowCounter)] ?? 0;
      if (currentUsed >= MAX_TRIES_PER_WINDOW) {
        return { status: "locked-mismatch" as const, retriesLeft: 0 };
      }

      const res = verifyLiveCode({
        secret,
        scopeId: person.id,
        speakerId: person.theirSpeakerId,
        periodSeconds: person.theirPeriodSeconds as RefreshPeriod,
        presetId: person.theirPresetId as LivePresetId,
        candidateCanonical,
        nowSec
      });
      if (res.matched) {
        return { status: "matched" as const, retriesLeft: MAX_TRIES_PER_WINDOW - currentUsed };
      }
      const updated = recordRetryAttempt(curMeta, person.id, person.theirSpeakerId, windowCounter);
      void persistMeta(updated.meta);
      return {
        status: updated.lockedOut ? ("locked-mismatch" as const) : ("retry" as const),
        retriesLeft: updated.retriesLeft
      };
    },
    [secretCache, nowSec, persistMeta]
  );

  const lockPersonCurrentWindow = useCallback(
    (personId: string) => {
      const curMeta = metaRef.current;
      const person = (curMeta.people ?? []).find((p) => p.id === personId);
      if (!person || person.status !== "active") return;
      const windowCounter = Math.floor(nowSec / person.theirPeriodSeconds);
      const rKey = retryKey(person.id, person.theirSpeakerId, windowCounter);
      void persistMeta({
        ...curMeta,
        retryCounts: {
          ...curMeta.retryCounts,
          [rKey]: MAX_TRIES_PER_WINDOW
        }
      });
    },
    [nowSec, persistMeta]
  );

  const setUsualPasscode = useCallback<FamilyOtpContextValue["setUsualPasscode"]>(
    async (input) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        usualPresetId: input.presetId,
        usualPeriodSeconds: input.periodSeconds
      });
    },
    [persistMeta]
  );

  const computePersonBackupSlots = useCallback(
    (person: PersonRecord, who: "me" | "them"): BackupPhraseSlot[] => {
      const secret = secretCache[person.id];
      if (!secret || person.status !== "active") return [];
      const speakerId = who === "me" ? person.mySpeakerId : person.theirSpeakerId;
      const burned = who === "me" ? person.backupBurnedMySlots : person.backupBurnedTheirSlots;
      return deriveBackupPhrases({
        secret,
        scopeId: person.id,
        speakerId,
        epoch: person.backupEpoch,
        format: person.backupFormat,
        count: 3
      }).map((s) => ({ ...s, burned: burned.includes(s.slot) }));
    },
    [secretCache]
  );

  const getPersonOwnBackupPhrases = useCallback(
    (personId: string) => {
      const person = (meta.people ?? []).find((p) => p.id === personId);
      if (!person) return [];
      return computePersonBackupSlots(person, "me");
    },
    [meta.people, computePersonBackupSlots]
  );

  const getPersonBackupAttemptsLeft = useCallback(
    (personId: string) => {
      const person = (meta.people ?? []).find((p) => p.id === personId);
      if (!person) return 0;
      const used = meta.backupAttempts?.[backupAttemptKey(person.id, person.theirSpeakerId, person.backupEpoch)] ?? 0;
      return Math.max(0, MAX_BACKUP_TRIES_PER_EPOCH - used);
    },
    [meta.people, meta.backupAttempts]
  );

  const burnPersonBackupSlot = useCallback(
    async (personId: string, who: "me" | "them", slot: number) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        people: (curMeta.people ?? []).map((p) => {
          if (p.id !== personId) return p;
          if (who === "me") {
            return { ...p, backupBurnedMySlots: [...new Set([...p.backupBurnedMySlots, slot])] };
          }
          return { ...p, backupBurnedTheirSlots: [...new Set([...p.backupBurnedTheirSlots, slot])] };
        })
      });
    },
    [persistMeta]
  );

  const checkPersonBackupPhrase = useCallback(
    async (personId: string, candidate: string) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      const person = (curMeta.people ?? []).find((p) => p.id === personId);
      if (!person || person.status !== "active") return { matched: false, attemptsLeft: 0 };
      const aKey = backupAttemptKey(person.id, person.theirSpeakerId, person.backupEpoch);
      const used = curMeta.backupAttempts?.[aKey] ?? 0;
      if (used >= MAX_BACKUP_TRIES_PER_EPOCH) return { matched: false, attemptsLeft: 0 };
      const slots = computePersonBackupSlots(person, "them");
      const res = verifyBackupPhrase(slots, candidate);
      if (res.matched && res.matchedSlot !== undefined) {
        await burnPersonBackupSlot(person.id, "them", res.matchedSlot);
        return { ...res, attemptsLeft: MAX_BACKUP_TRIES_PER_EPOCH - used };
      }
      const nextUsed = used + 1;
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        backupAttempts: { ...(curMeta.backupAttempts ?? {}), [aKey]: nextUsed }
      });
      return { matched: false, attemptsLeft: Math.max(0, MAX_BACKUP_TRIES_PER_EPOCH - nextUsed) };
    },
    [computePersonBackupSlots, burnPersonBackupSlot, persistMeta]
  );

  const bumpPersonBackupEpoch = useCallback(
    async (personId: string, format: "words4" | "digits6") => {
      const curMeta = ensureV2Defaults(metaRef.current);
      const target = (curMeta.people ?? []).find((p) => p.id === personId);
      if (!target) return 1;
      const nextEpoch = target.backupEpoch + 1;
      await persistMeta({
        ...curMeta,
        schemaVersion: 2,
        backupAttempts: Object.fromEntries(
          Object.entries(curMeta.backupAttempts ?? {}).filter(([k]) => !k.startsWith(`${personId}:`))
        ),
        people: (curMeta.people ?? []).map((p) =>
          p.id === personId
            ? {
                ...p,
                backupEpoch: nextEpoch,
                backupFormat: format,
                backupBurnedMySlots: [],
                backupBurnedTheirSlots: []
              }
            : p
        )
      });
      return nextEpoch;
    },
    [persistMeta]
  );

  const setGlobalPrefs = useCallback<FamilyOtpContextValue["setGlobalPrefs"]>(
    async (patch) => {
      const curMeta = ensureV2Defaults(metaRef.current);
      await persistMeta({ ...curMeta, schemaVersion: 2, ...patch });
    },
    [persistMeta]
  );

  const exportEncryptedMoveBundle = useCallback<FamilyOtpContextValue["exportEncryptedMoveBundle"]>(
    async (newPhoneInitQr) => {
      const keys = await vault.listSecretKeys();
      const secrets: Record<string, string> = {};
      for (const k of keys) {
        if (
          !k.startsWith("familyotp.person.") &&
          !k.startsWith("familyotp.group.") &&
          !k.startsWith("familyotp.scope.") &&
          k !== SECRET_KEY_PARENT_PIN
        ) {
          continue;
        }
        const val = await vault.getSecretString(k);
        if (val) secrets[k] = val;
      }
      const cur = ensureV2Defaults(metaRef.current);
      // Strip embedded contact photos so Move QR bundles stay compact even for 100+ people!
      const cleanPeople = (cur.people ?? []).map(({ photoUri: _drop, ...rest }) => rest);
      const cleanMeta: StoredMetadata = {
        ...cur,
        schemaVersion: 2,
        people: cleanPeople,
        retryCounts: {}
      };
      // Compact representation when exporting pure v2 contact lists so 100 contacts + 20 groups fit easily in <= 80 crisp QRs (Pass 5 C2).
      const payloadObj =
        cleanMeta.scopes.length === 0 && cleanMeta.folders.length === 0
          ? {
              v: 2,
              c: 1,
              m: {
                o: cleanMeta.onboarded ? 1 : 0,
                n: cleanMeta.defaultDisplayName,
                a: cleanMeta.appearance,
                ch: cleanMeta.childMode ? 1 : 0,
                cb: cleanMeta.childModeBlindCheck === false ? 0 : 1,
                db: cleanMeta.defaultBlindCheck ? 1 : 0,
                ck: cleanMeta.checkMode,
                xl: cleanMeta.extraLargeCodes ? 1 : 0,
                rm: cleanMeta.reduceMotion ? 1 : 0,
                sl: cleanMeta.alwaysShowSpokenLabels === false ? 0 : 1,
                hc: cleanMeta.highContrastPatterns === false ? 0 : 1,
                hp: cleanMeta.hapticsEnabled === false ? 0 : 1,
                al: cleanMeta.appLockEnabled ? 1 : 0,
                bs: cleanMeta.blockScreenshots === false ? 0 : 1,
                up: cleanMeta.usualPresetId,
                ur: cleanMeta.usualPeriodSeconds,
                pf: cleanMeta.pinFailedAttempts,
                pl: cleanMeta.pinLockedUntilSec
              },
              p: cleanPeople.map((p) => [
                p.id,
                p.name,
                (p.pinned ? 1 : 0) |
                  (p.status === "blocked" ? 2 : 0) |
                  (p.usesMyUsualStyle ? 4 : 0) |
                  (p.requireBlindCheck ? 8 : 0),
                p.mySpeakerId,
                p.theirSpeakerId,
                p.myPresetId,
                p.myPeriodSeconds,
                p.theirPresetId,
                p.theirPeriodSeconds,
                p.pairedAtSec,
                p.backupEpoch,
                p.backupFormat === "digits6" ? 1 : 0,
                p.backupBurnedMySlots,
                p.backupBurnedTheirSlots,
                p.status === "active" ? secrets[personSecretKey(p.id)] ?? "" : ""
              ]),
              g: (cleanMeta.groups ?? []).map((g) =>
                g.sharedCodeEnabled
                  ? [
                      g.id,
                      g.name,
                      g.pinned ? 1 : 0,
                      g.memberIds,
                      1,
                      g.sharedPresetId ?? "",
                      g.sharedPeriodSeconds ?? 60,
                      g.sharedCreatedAtSec ?? 0,
                      secrets[groupSecretKey(g.id)] ?? ""
                    ]
                  : [g.id, g.name, g.pinned ? 1 : 0, g.memberIds]
              ),
              pin: secrets[SECRET_KEY_PARENT_PIN] ?? undefined
            }
          : { v: 2, metadata: cleanMeta, secrets };
      const payload = JSON.stringify(payloadObj);
      const enc = encryptMoveBundleV2(payload, newPhoneInitQr, 750);
      return { parts: enc.parts, sha256Hex: enc.sha256Hex, confirmCode: enc.confirmCode };
    },
    [vault]
  );

  const importEncryptedMoveBundle = useCallback<FamilyOtpContextValue["importEncryptedMoveBundle"]>(
    async (parts, session) => {
      let decrypted: { bundleJson: string; sha256Hex: string; confirmCode: string };
      try {
        decrypted = decryptMoveBundleV2(parts, session);
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Could not decrypt transfer." };
      }

      let rawParsed: Record<string, unknown>;
      try {
        rawParsed = JSON.parse(decrypted.bundleJson) as Record<string, unknown>;
      } catch {
        return { ok: false, error: "Transfer data could not be read." };
      }
      let bundle: { v: number; metadata: StoredMetadata; secrets: Record<string, string> };
      if (rawParsed && rawParsed.v === 2 && rawParsed.c === 1 && Array.isArray(rawParsed.p) && rawParsed.m && typeof rawParsed.m === "object") {
        // Expand compact v2 Move payload back into canonical StoredMetadata + secrets.
        const cm = rawParsed.m as Record<string, unknown>;
        const rebuiltSecrets: Record<string, string> = {};
        if (typeof rawParsed.pin === "string") rebuiltSecrets[SECRET_KEY_PARENT_PIN] = rawParsed.pin;
        const rebuiltPeople: PersonRecord[] = [];
        for (const row of rawParsed.p as unknown[]) {
          if (!Array.isArray(row) || row.length < 15) return { ok: false, error: "Transfer format is invalid." };
          const flags = Number(row[2]);
          const status = (flags & 2) !== 0 ? "blocked" : "active";
          const id = String(row[0]);
          const secHex = row[14];
          if (status === "active" && typeof secHex === "string" && secHex) {
            rebuiltSecrets[personSecretKey(id)] = secHex;
          }
          rebuiltPeople.push({
            id,
            name: String(row[1]),
            pinned: (flags & 1) !== 0,
            status,
            usesMyUsualStyle: (flags & 4) !== 0,
            requireBlindCheck: (flags & 8) !== 0 ? true : undefined,
            mySpeakerId: String(row[3]),
            theirSpeakerId: String(row[4]),
            myPresetId: String(row[5]),
            myPeriodSeconds: Number(row[6]) as 30 | 60 | 120 | 300,
            theirPresetId: String(row[7]),
            theirPeriodSeconds: Number(row[8]) as 30 | 60 | 120 | 300,
            pairedAtSec: Number(row[9]),
            backupEpoch: Number(row[10]),
            backupFormat: Number(row[11]) === 1 ? "digits6" : "words4",
            backupBurnedMySlots: Array.isArray(row[12]) ? (row[12] as number[]) : [],
            backupBurnedTheirSlots: Array.isArray(row[13]) ? (row[13] as number[]) : []
          });
        }
        const rebuiltGroups: GroupRecord[] = [];
        if (Array.isArray(rawParsed.g)) {
          for (const row of rawParsed.g as unknown[]) {
            if (!Array.isArray(row) || row.length < 4) {
              return { ok: false, error: "Transfer format is invalid." };
            }
            const id = String(row[0]);
            const sharedEnabled = Number(row[4]) === 1;
            if (sharedEnabled && typeof row[8] === "string" && row[8]) {
              rebuiltSecrets[groupSecretKey(id)] = row[8];
            }
            rebuiltGroups.push({
              id,
              name: String(row[1]),
              pinned: Number(row[2]) === 1,
              memberIds: Array.isArray(row[3]) ? (row[3] as string[]) : [],
              ...(sharedEnabled
                ? {
                    sharedCodeEnabled: true,
                    sharedPresetId: typeof row[5] === "string" ? row[5] : undefined,
                    sharedPeriodSeconds: Number(row[6]) as 30 | 60 | 120 | 300,
                    sharedCreatedAtSec: Number(row[7]) || 0
                  }
                : {})
            });
          }
        }
        bundle = {
          v: 2,
          metadata: {
            ...EMPTY_METADATA,
            schemaVersion: 2,
            onboarded: Number(cm.o) === 1,
            defaultDisplayName: typeof cm.n === "string" ? cm.n : undefined,
            appearance: cm.a as StoredMetadata["appearance"],
            childMode: Number(cm.ch) === 1,
            childModeBlindCheck: Number(cm.cb) !== 0,
            defaultBlindCheck: Number(cm.db) === 1,
            checkMode: (cm.ck === "show-expected" ? "show-expected" : "tap-what-you-hear"),
            extraLargeCodes: Number(cm.xl) === 1,
            reduceMotion: Number(cm.rm) === 1,
            alwaysShowSpokenLabels: Number(cm.sl) !== 0,
            highContrastPatterns: Number(cm.hc) !== 0,
            hapticsEnabled: Number(cm.hp) !== 0,
            appLockEnabled: Number(cm.al) === 1,
            blockScreenshots: Number(cm.bs) !== 0,
            usualPresetId: typeof cm.up === "string" ? cm.up : EMPTY_METADATA.usualPresetId,
            usualPeriodSeconds: typeof cm.ur === "number" ? (cm.ur as 30 | 60 | 120 | 300) : EMPTY_METADATA.usualPeriodSeconds,
            pinFailedAttempts: typeof cm.pf === "number" ? cm.pf : 0,
            pinLockedUntilSec: typeof cm.pl === "number" ? cm.pl : 0,
            people: rebuiltPeople,
            groups: rebuiltGroups
          },
          secrets: rebuiltSecrets
        };
      } else {
        bundle = rawParsed as { v: number; metadata: StoredMetadata; secrets: Record<string, string> };
      }
      if (bundle.v !== 2 || !bundle.secrets || typeof bundle.secrets !== "object" || !validateImportedMetadata(bundle.metadata)) {
        return { ok: false, error: "Transfer format is invalid." };
      }

      const incomingPeople = bundle.metadata.people ?? [];
      for (const p of incomingPeople) {
        if (p.status !== "active") continue;
        const hex = bundle.secrets[personSecretKey(p.id)];
        if (typeof hex !== "string" || !/^[0-9a-f]{64}$/i.test(hex)) {
          return { ok: false, error: `Missing key for ${p.name}.` };
        }
      }
      for (const s of bundle.metadata.scopes) {
        const hex = bundle.secrets[scopeSecretKey(s.id)];
        if (typeof hex !== "string" || !/^[0-9a-f]{64}$/i.test(hex)) {
          return { ok: false, error: `Missing key for ${s.sharedName}.` };
        }
      }

      const curMeta = ensureV2Defaults(metaRef.current);
      const keepLocal = (curMeta.people?.length ?? 0) > 0 || curMeta.scopes.length > 0 || curMeta.childMode || hasParentPin;

      if (!keepLocal && bundle.metadata.childMode) {
        const pinHash = bundle.secrets[SECRET_KEY_PARENT_PIN];
        if (typeof pinHash !== "string" || !pinHash.includes(":")) {
          return { ok: false, error: "Transfer bundle is missing the Child Mode Parent PIN." };
        }
      }

      const curPeopleById = new Map((curMeta.people ?? []).map((p) => [p.id, p]));
      const activeIncomingIds = new Set(incomingPeople.filter((p) => p.status === "active").map((p) => p.id));
      const sharedIncomingGroupIds = new Set(
        (bundle.metadata.groups ?? []).filter((g) => g.sharedCodeEnabled).map((g) => g.id)
      );
      const validScopeIds = new Set(bundle.metadata.scopes.map((s) => s.id));
      for (const g of bundle.metadata.groups ?? []) {
        if (!g.sharedCodeEnabled) continue;
        const hex = bundle.secrets[groupSecretKey(g.id)];
        if (typeof hex !== "string" || !/^[0-9a-f]{64}$/i.test(hex)) {
          return { ok: false, error: `Missing shared key for group ${g.name}.` };
        }
      }
      const blockedIdsToEnforce = new Set(incomingPeople.filter((p) => p.status === "blocked").map((p) => p.id));
      if (keepLocal) {
        // Blocked ALWAYS wins over active during merge (Pass 5 C3).
        for (const [id, prev] of curPeopleById.entries()) {
          if (prev.status === "blocked") blockedIdsToEnforce.add(id);
        }
      }

      const secretsToWrite: Record<string, string> = {};
      for (const [k, v] of Object.entries(bundle.secrets)) {
        if (typeof v !== "string") continue;
        if (k.startsWith("familyotp.person.")) {
          const pid = k.slice("familyotp.person.".length);
          if (!activeIncomingIds.has(pid) || blockedIdsToEnforce.has(pid) || !/^[0-9a-f]{64}$/i.test(v)) continue;
          const prev = curPeopleById.get(pid);
          if (keepLocal && prev && prev.pairedAtSec > (incomingPeople.find((p) => p.id === pid)?.pairedAtSec ?? 0)) {
            continue;
          }
          secretsToWrite[k] = v;
        } else if (k.startsWith("familyotp.group.")) {
          const gid = k.slice("familyotp.group.".length);
          if (!sharedIncomingGroupIds.has(gid) || !/^[0-9a-f]{64}$/i.test(v)) continue;
          const prevG = (curMeta.groups ?? []).find((g) => g.id === gid);
          const incomingG = (bundle.metadata.groups ?? []).find((g) => g.id === gid);
          if (
            keepLocal &&
            prevG?.sharedCodeEnabled &&
            (prevG.sharedCreatedAtSec ?? 0) >= (incomingG?.sharedCreatedAtSec ?? 0)
          ) {
            continue;
          }
          secretsToWrite[k] = v;
        } else if (k.startsWith("familyotp.scope.")) {
          const sid = k.slice("familyotp.scope.".length);
          if (!validScopeIds.has(sid) || !/^[0-9a-f]{64}$/i.test(v)) continue;
          secretsToWrite[k] = v;
        } else if (k === SECRET_KEY_PARENT_PIN) {
          if (keepLocal || !v.includes(":")) continue;
          secretsToWrite[k] = v;
        }
      }

      if (vault.setSecretsBatch) {
        await vault.setSecretsBatch(secretsToWrite);
      } else {
        for (const [k, v] of Object.entries(secretsToWrite)) {
          await vault.setSecretString(k, v);
        }
      }
      if (Object.keys(secretsToWrite).length > 0) {
        const ok = await vault.verifySecretsMatch(secretsToWrite);
        if (!ok) {
          return { ok: false, error: "Could not verify saved keys on this phone." };
        }
      }
      for (const blockedId of blockedIdsToEnforce) {
        await vault.deleteSecret(personSecretKey(blockedId));
      }

      const existingPeopleMap = new Map((curMeta.people ?? []).map((p) => [p.id, p]));
      for (const p of incomingPeople) {
        const prev = existingPeopleMap.get(p.id);
        if (prev && keepLocal) {
          const forceBlocked = prev.status === "blocked" || p.status === "blocked";
          const useHigherEpoch = Math.max(prev.backupEpoch, p.backupEpoch);
          const sameEpoch = prev.backupEpoch === p.backupEpoch;
          existingPeopleMap.set(p.id, {
            ...(prev.pairedAtSec >= p.pairedAtSec ? prev : p),
            name: prev.name,
            pinned: forceBlocked ? false : prev.pinned,
            status: forceBlocked ? "blocked" : "active",
            photoUri: prev.photoUri ?? p.photoUri,
            backupEpoch: useHigherEpoch,
            backupBurnedMySlots: forceBlocked
              ? []
              : sameEpoch
                ? [...new Set([...prev.backupBurnedMySlots, ...p.backupBurnedMySlots])]
                : prev.backupEpoch > p.backupEpoch
                  ? prev.backupBurnedMySlots
                  : p.backupBurnedMySlots,
            backupBurnedTheirSlots: forceBlocked
              ? []
              : sameEpoch
                ? [...new Set([...prev.backupBurnedTheirSlots, ...p.backupBurnedTheirSlots])]
                : prev.backupEpoch > p.backupEpoch
                  ? prev.backupBurnedTheirSlots
                  : p.backupBurnedTheirSlots
          });
        } else {
          existingPeopleMap.set(p.id, prev?.photoUri && !p.photoUri ? { ...p, photoUri: prev.photoUri } : p);
        }
      }
      const existingGroupsMap = new Map((curMeta.groups ?? []).map((g) => [g.id, g]));
      for (const g of bundle.metadata.groups ?? []) {
        const prevG = existingGroupsMap.get(g.id);
        if (prevG && keepLocal) {
          const useIncomingShared =
            Boolean(g.sharedCodeEnabled) &&
            (!prevG.sharedCodeEnabled ||
              (g.sharedCreatedAtSec ?? 0) > (prevG.sharedCreatedAtSec ?? 0));
          existingGroupsMap.set(g.id, {
            ...prevG,
            memberIds: [...new Set([...prevG.memberIds, ...g.memberIds])],
            ...(useIncomingShared
              ? {
                  sharedCodeEnabled: true,
                  sharedPresetId: g.sharedPresetId,
                  sharedPeriodSeconds: g.sharedPeriodSeconds,
                  sharedCreatedAtSec: g.sharedCreatedAtSec
                }
              : {})
          });
        } else {
          existingGroupsMap.set(g.id, g);
        }
      }

      const mergedFolders = keepLocal
        ? [...new Map([...curMeta.folders, ...bundle.metadata.folders].map((f) => [f.id, f])).values()]
        : bundle.metadata.folders;
      const mergedScopesMap = new Map((keepLocal ? curMeta.scopes : []).map((s) => [s.id, s]));
      for (const s of bundle.metadata.scopes) {
        const prev = mergedScopesMap.get(s.id);
        if (prev && keepLocal && (prev.backupEpoch ?? 1) === (s.backupEpoch ?? 1)) {
          mergedScopesMap.set(s.id, {
            ...s,
            backupBurnedMySlots: [...new Set([...prev.backupBurnedMySlots, ...s.backupBurnedMySlots])],
            backupBurnedTheirSlots: [...new Set([...prev.backupBurnedTheirSlots, ...s.backupBurnedTheirSlots])]
          });
        } else {
          mergedScopesMap.set(s.id, s);
        }
      }
      const mergedBackupAttempts: Record<string, number> = {};
      for (const [k, v] of Object.entries(bundle.metadata.backupAttempts ?? {})) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
        if (typeof v === "number" && Number.isFinite(v) && v >= 0) mergedBackupAttempts[k] = v;
      }
      if (keepLocal && curMeta.backupAttempts) {
        for (const [k, v] of Object.entries(curMeta.backupAttempts)) {
          if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
          if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
            mergedBackupAttempts[k] = Math.max(mergedBackupAttempts[k] ?? 0, v);
          }
        }
      }

      // Enforce MAX_PINS (4) across combined people + groups!
      let pinsUsed = 0;
      const cappedPeople = [...existingPeopleMap.values()].map((p) => {
        if (!p.pinned) return p;
        if (pinsUsed >= MAX_PINS) return { ...p, pinned: false };
        pinsUsed += 1;
        return p;
      });
      const cappedGroups = [...existingGroupsMap.values()].map((g) => {
        if (!g.pinned) return g;
        if (pinsUsed >= MAX_PINS) return { ...g, pinned: false };
        pinsUsed += 1;
        return g;
      });

      const now = Math.floor(Date.now() / 1000);
      // Explicitly construct allowlisted metadata (never spread raw bundle.metadata, Pass 4 H1).
      const merged: StoredMetadata = {
        schemaVersion: 2,
        onboarded: true,
        defaultDisplayName: keepLocal ? curMeta.defaultDisplayName ?? bundle.metadata.defaultDisplayName : bundle.metadata.defaultDisplayName,
        styleDirection: keepLocal ? curMeta.styleDirection : bundle.metadata.styleDirection,
        appearance: keepLocal ? curMeta.appearance : bundle.metadata.appearance,
        childMode: keepLocal ? curMeta.childMode : bundle.metadata.childMode,
        childModeBlindCheck: keepLocal
          ? curMeta.childModeBlindCheck
          : bundle.metadata.childModeBlindCheck,
        defaultBlindCheck: keepLocal ? curMeta.defaultBlindCheck : bundle.metadata.defaultBlindCheck,
        checkMode: keepLocal ? curMeta.checkMode : bundle.metadata.checkMode,
        extraLargeCodes: keepLocal ? curMeta.extraLargeCodes : bundle.metadata.extraLargeCodes,
        reduceMotion: keepLocal ? curMeta.reduceMotion : bundle.metadata.reduceMotion,
        alwaysShowSpokenLabels: keepLocal ? curMeta.alwaysShowSpokenLabels : bundle.metadata.alwaysShowSpokenLabels,
        highContrastPatterns: keepLocal ? curMeta.highContrastPatterns : bundle.metadata.highContrastPatterns,
        hapticsEnabled: keepLocal ? curMeta.hapticsEnabled : bundle.metadata.hapticsEnabled,
        spokenButtonAudio: keepLocal ? curMeta.spokenButtonAudio : bundle.metadata.spokenButtonAudio,
        appLockEnabled: keepLocal ? curMeta.appLockEnabled : bundle.metadata.appLockEnabled,
        blockScreenshots: keepLocal ? curMeta.blockScreenshots : bundle.metadata.blockScreenshots,
        usualPresetId: keepLocal ? curMeta.usualPresetId : bundle.metadata.usualPresetId,
        usualPeriodSeconds: keepLocal ? curMeta.usualPeriodSeconds : bundle.metadata.usualPeriodSeconds,
        pinFailedAttempts: keepLocal ? curMeta.pinFailedAttempts : bundle.metadata.pinFailedAttempts,
        pinLockedUntilSec: keepLocal
          ? curMeta.pinLockedUntilSec
          : Math.min(now + 60, Math.max(0, bundle.metadata.pinLockedUntilSec ?? 0)),
        people: cappedPeople,
        groups: cappedGroups,
        folders: mergedFolders,
        scopes: [...mergedScopesMap.values()],
        backupAttempts: mergedBackupAttempts,
        retryCounts: keepLocal ? curMeta.retryCounts : {},
        recentFailures: keepLocal ? curMeta.recentFailures : {},
        recentMisses: keepLocal ? curMeta.recentMisses : {}
      };
      await vault.saveMetadata(merged);
      await vault.setSentinel(true);
      await hydrate();
      return {
        ok: true,
        confirmCode: decrypted.confirmCode,
        movedPeopleCount: incomingPeople.length
      };
    },
    [vault, hasParentPin, hydrate]
  );

  const value = useMemo<FamilyOtpContextValue>(
    () => ({
      ready,
      startupMismatch,
      meta,
      nowSec,
      hasParentPin,
      secretsVersion,
      storageError,
      retryHydrate,
      getLiveCode,
      verifyCode,
      getRetriesLeft,
      createScope,
      addMemberToGroup,
      removeMemberFromGroup,
      deleteScope,
      previewPairingQr,
      importPairingQr,
      importRawScope,
      getPairingQrForScope,
      getUpdateQrForScope,
      updatePairSettings,
      confirmPendingPairUpdate,
      cancelPendingPairUpdate,
      applyUpdateQr,
      getScopeSecret,
      renameLocalScope,
      assignFolder,
      togglePin,
      createFolder,
      renameFolder,
      deleteFolder,
      setChildMode,
      setCheckMode,
      setParentPin,
      checkParentPin,
      getOwnBackupPhrases,
      getBackupAttemptsLeft,
      burnBackupSlot,
      checkBackupPhrase,
      bumpBackupEpoch,
      markMemberRepaired,
      markMemberPaired,
      markJoinScanned,
      rotateScopeKey,
      exportMoveBundleParts,
      importAndVerifyMoveBundle,
      resolveGhostKeychainKeep,
      wipeEverything,
      setDefaultDisplayName,
      setStyleDirection,
      setAppearance,
      setExtraLargeCodes,
      setReduceMotion,
      completeOnboarding,
      acceptTerms,
      people,
      groups,
      usualPresetId,
      usualPeriodSeconds,
      addOrReplacePersonFromSwap,
      updatePersonMeta,
      blockLostPhone,
      removePerson,
      createGroup,
      updateGroup,
      deleteGroup,
      enableOrRotateGroupSharedCode,
      disableGroupSharedCode,
      getGroupLiveCode,
      getGroupSecret,
      createGroupInvite,
      joinSharedGroupFromInvite,
      getPersonLiveCode,
      getPersonSecret,
      verifyPersonCode,
      getPersonRetriesLeft,
      lockPersonCurrentWindow,
      setUsualPasscode,
      getPersonOwnBackupPhrases,
      getPersonBackupAttemptsLeft,
      burnPersonBackupSlot,
      checkPersonBackupPhrase,
      bumpPersonBackupEpoch,
      setGlobalPrefs,
      exportEncryptedMoveBundle,
      importEncryptedMoveBundle
    }),
    [
      ready,
      startupMismatch,
      meta,
      nowSec,
      hasParentPin,
      secretsVersion,
      storageError,
      retryHydrate,
      getLiveCode,
      verifyCode,
      getRetriesLeft,
      createScope,
      addMemberToGroup,
      removeMemberFromGroup,
      deleteScope,
      previewPairingQr,
      importPairingQr,
      importRawScope,
      getPairingQrForScope,
      getUpdateQrForScope,
      updatePairSettings,
      confirmPendingPairUpdate,
      cancelPendingPairUpdate,
      applyUpdateQr,
      getScopeSecret,
      renameLocalScope,
      assignFolder,
      togglePin,
      createFolder,
      renameFolder,
      deleteFolder,
      setChildMode,
      setCheckMode,
      setParentPin,
      checkParentPin,
      getOwnBackupPhrases,
      getBackupAttemptsLeft,
      burnBackupSlot,
      checkBackupPhrase,
      bumpBackupEpoch,
      markMemberRepaired,
      markMemberPaired,
      markJoinScanned,
      rotateScopeKey,
      exportMoveBundleParts,
      importAndVerifyMoveBundle,
      resolveGhostKeychainKeep,
      wipeEverything,
      setDefaultDisplayName,
      setStyleDirection,
      setAppearance,
      setExtraLargeCodes,
      setReduceMotion,
      completeOnboarding,
      acceptTerms,
      people,
      groups,
      usualPresetId,
      usualPeriodSeconds,
      addOrReplacePersonFromSwap,
      updatePersonMeta,
      blockLostPhone,
      removePerson,
      createGroup,
      updateGroup,
      deleteGroup,
      enableOrRotateGroupSharedCode,
      disableGroupSharedCode,
      getGroupLiveCode,
      getGroupSecret,
      createGroupInvite,
      joinSharedGroupFromInvite,
      getPersonLiveCode,
      getPersonSecret,
      verifyPersonCode,
      getPersonRetriesLeft,
      lockPersonCurrentWindow,
      setUsualPasscode,
      getPersonOwnBackupPhrases,
      getPersonBackupAttemptsLeft,
      burnPersonBackupSlot,
      checkPersonBackupPhrase,
      bumpPersonBackupEpoch,
      setGlobalPrefs,
      exportEncryptedMoveBundle,
      importEncryptedMoveBundle
    ]
  );

  return <FamilyOtpContext.Provider value={value}>{children}</FamilyOtpContext.Provider>;
}

export function useFamilyOtp() {
  const ctx = useContext(FamilyOtpContext);
  if (!ctx) throw new Error("useFamilyOtp must be used inside <FamilyOtpProvider>");
  return ctx;
}
