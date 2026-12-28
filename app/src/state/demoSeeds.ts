/**
 * Deterministic demo seeds for Storybook interactive walkthroughs.
 * Uses real 32-byte keys so every walkthrough runs genuine HMAC-SHA256 & X25519 crypto.
 */

import { hexToBytes } from "../core/encoding";
import { hashParentPin } from "./storeHelpers";
import {
  MemoryVaultAdapter,
  scopeSecretKey,
  SECRET_KEY_PARENT_PIN,
  type StoredMetadata
} from "../storage/vault";

export const DEMO_IDS = {
  smithsScope: "10000000-0000-4000-8000-000000000001",
  friends1Scope: "10000000-0000-4000-8000-000000000002",
  mayaPairScope: "10000000-0000-4000-8000-000000000003",
  sarahPairScope: "10000000-0000-4000-8000-000000000004",
  workScope: "10000000-0000-4000-8000-000000000005",
  samPairScope: "10000000-0000-4000-8000-000000000006",
  grandpaId: "20000000-0000-4000-8000-000000000001",
  sarahId: "20000000-0000-4000-8000-000000000002",
  momId: "20000000-0000-4000-8000-000000000003",
  dadId: "20000000-0000-4000-8000-000000000004",
  mayaId: "20000000-0000-4000-8000-000000000005",
  alexId: "20000000-0000-4000-8000-000000000006",
  samId: "20000000-0000-4000-8000-000000000007",
  priyaId: "20000000-0000-4000-8000-000000000008",
  joId: "20000000-0000-4000-8000-000000000009",
  helenId: "20000000-0000-4000-8000-00000000000a",
  marcusId: "20000000-0000-4000-8000-00000000000b",
  wesId: "20000000-0000-4000-8000-00000000000c",
  leoId: "20000000-0000-4000-8000-00000000000d"
} as const;

export const DEMO_SECRETS = {
  smiths: hexToBytes("aa11bb22cc33dd44ee55ff6600112233445566778899aabbccddeeff00112233"),
  friends1: hexToBytes("11aa22bb33cc44dd55ee66ff770088112233445566778899aabbccddeeff0044"),
  mayaPair: hexToBytes("99887766554433221100ffeeddccbbaa99887766554433221100ffeeddccbb55"),
  sarahPair: hexToBytes("5566778899aabbccddeeff00112233445566778899aabbccddeeff0011223366"),
  samPair: hexToBytes("7766554433221100ffeeddccbbaa99887766554433221100ffeeddccbbaa9911"),
  work: hexToBytes("abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789")
};

export const DEMO_PARENT_PIN = "1234";

export function createSeededAdultVault(): MemoryVaultAdapter {
  const vault = new MemoryVaultAdapter();
  const meta: StoredMetadata = {
    schemaVersion: 1,
    onboarded: true,
    childMode: false,
    checkMode: "tap-what-you-hear",
    extraLargeCodes: false,
    reduceMotion: false,
    folders: [
      { id: "family", name: "Family" },
      { id: "friends", name: "Friends" },
      { id: "work", name: "Outdoors" }
    ],
    scopes: [
      {
        id: DEMO_IDS.sarahPairScope,
        kind: "pair",
        sharedName: "Just us two",
        localName: "Sarah",
        folderId: "family",
        pinned: true,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#C82828",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.sarahId, name: "Sarah", presetId: "n_6@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.mayaPairScope,
        kind: "pair",
        sharedName: "Just us two",
        localName: "Maya",
        folderId: "family",
        pinned: true,
        periodSeconds: 120,
        revision: 1,
        isAdmin: true,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#008C68",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.mayaId, name: "Maya", presetId: "cs_kid_3@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.samPairScope,
        kind: "pair",
        sharedName: "Just us two",
        localName: "Uncle Sam",
        folderId: "family",
        pinned: true,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#5B21B6",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.samId, name: "Uncle Sam", presetId: "w_2@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.smithsScope,
        kind: "group",
        sharedName: "Smiths",
        localName: "My People",
        folderId: "family",
        pinned: false,
        periodSeconds: 60,
        revision: 2,
        isAdmin: true,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#1D4ED8",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.sarahId, name: "Sarah", presetId: "n_6@v1" },
          { memberId: DEMO_IDS.momId, name: "Mom", presetId: "w_2@v1" },
          { memberId: DEMO_IDS.mayaId, name: "Maya", presetId: "cs_kid_3@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.friends1Scope,
        kind: "group",
        sharedName: "Book Club",
        folderId: "friends",
        pinned: false,
        periodSeconds: 60,
        revision: 1,
        isAdmin: false,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#E66C00",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.alexId, name: "Alex", presetId: "w_2@v1" },
          { memberId: DEMO_IDS.priyaId, name: "Priya", presetId: "w_2@v1" },
          { memberId: DEMO_IDS.joId, name: "Jo", presetId: "n_6@v1" },
          { memberId: DEMO_IDS.helenId, name: "Helen", presetId: "n_4@v1" },
          { memberId: DEMO_IDS.marcusId, name: "Marcus", presetId: "cs_std_3@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.workScope,
        kind: "group",
        sharedName: "Trail Crew",
        folderId: "work",
        pinned: false,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: DEMO_IDS.grandpaId,
        avatarBg: "#181E29",
        needsRepair: false,
        updatePendingMemberIds: [DEMO_IDS.leoId],
        members: [
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_6@v1" },
          { memberId: DEMO_IDS.alexId, name: "Alex", presetId: "n_6@v1" },
          { memberId: DEMO_IDS.wesId, name: "Wes", presetId: "w_3@v1" },
          { memberId: DEMO_IDS.leoId, name: "Leo", presetId: "n_6@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      }
    ],
    retryCounts: {},
    pinFailedAttempts: 0,
    pinLockedUntilSec: 0
  };

  void vault.saveMetadata(meta);
  void vault.setSentinel(true);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.smithsScope), DEMO_SECRETS.smiths);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.sarahPairScope), DEMO_SECRETS.sarahPair);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.mayaPairScope), DEMO_SECRETS.mayaPair);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.samPairScope), DEMO_SECRETS.samPair);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.friends1Scope), DEMO_SECRETS.friends1);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.workScope), DEMO_SECRETS.work);
  void vault.setSecretString(SECRET_KEY_PARENT_PIN, hashParentPin(DEMO_PARENT_PIN));
  return vault;
}

/**
 * Child Mode phone belonging to Maya (5):
 * Shows the grown-ups SHE knows (Mom, Dad, Grandpa) — NOT herself! (shows grown-ups, not the child)
 */
export function createSeededChildVault(): MemoryVaultAdapter {
  const vault = new MemoryVaultAdapter();
  const meta: StoredMetadata = {
    schemaVersion: 1,
    onboarded: true,
    childMode: true,
    checkMode: "tap-what-you-hear",
    extraLargeCodes: true,
    reduceMotion: false,
    folders: [],
    scopes: [
      {
        id: DEMO_IDS.mayaPairScope,
        kind: "pair",
        sharedName: "Just us two",
        localName: "Mom",
        folderId: null,
        pinned: true,
        periodSeconds: 120,
        revision: 1,
        isAdmin: false,
        myMemberId: DEMO_IDS.mayaId,
        avatarBg: "#C82828",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.mayaId, name: "Maya", presetId: "cs_kid_3@v1" },
          { memberId: DEMO_IDS.momId, name: "Mom", presetId: "cs_kid_3@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: DEMO_IDS.smithsScope,
        kind: "group",
        sharedName: "Smiths",
        localName: "Family",
        folderId: null,
        pinned: true,
        periodSeconds: 120,
        revision: 1,
        isAdmin: false,
        myMemberId: DEMO_IDS.mayaId,
        avatarBg: "#006BB8",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: DEMO_IDS.mayaId, name: "Maya", presetId: "cs_kid_3@v1" },
          { memberId: DEMO_IDS.dadId, name: "Dad", presetId: "cs_kid_3@v1" },
          { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "cs_kid_3@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      }
    ],
    retryCounts: {},
    pinFailedAttempts: 0,
    pinLockedUntilSec: 0
  };

  void vault.saveMetadata(meta);
  void vault.setSentinel(true);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.mayaPairScope), DEMO_SECRETS.mayaPair);
  void vault.setSecret(scopeSecretKey(DEMO_IDS.smithsScope), DEMO_SECRETS.smiths);
  void vault.setSecretString(SECRET_KEY_PARENT_PIN, hashParentPin(DEMO_PARENT_PIN));
  return vault;
}
