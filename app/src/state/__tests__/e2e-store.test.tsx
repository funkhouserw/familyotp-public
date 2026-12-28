// @vitest-environment happy-dom
/**
 * Real-Store E2E Tests (mounts real <FamilyOtpProvider> instances)
 * Covers store end-to-end security and state regressions:
 *   1. 3-person group: distinct per-slot QRs, all 6 directional checks pass
 *   2. Non-admin Dad calling removeMemberFromGroup or rotateScopeKey throws
 *   3. Backup phrases work immediately after pairing; owner marks slot burned;
 *      bumpBackupEpoch + applyUpdateQr syncs both phones; rotate + re-pair
 *      syncs epoch & clears backupAttempts lockout
 *   4. Admin re-pair checklist clears via markMemberRepaired
 *   5. Move round-trip succeeds with exact secret read-back + 6-digit confirmCode;
 *      Move bundle with secrets: {} or missing childMode PIN is REJECTED
 *   6. Reinstall ghost-keychain detected cleanly
 */

import React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0 }));
vi.mock("expo-sqlite", () => ({}));

import { FamilyOtpProvider, useFamilyOtp } from "../store";
import { MemoryVaultAdapter, scopeSecretKey, SECRET_KEY_PARENT_PIN } from "../../storage/vault";
import { assembleMoveBundle } from "../../core/pairing";
import { deriveAsyncStamp, formatAsyncSnippet } from "../../core/otp";
import { verifyAsyncStampAcrossScopes } from "../storeHelpers";

/** Wait, then let React finish. On a busy machine the timer can fire before the screen has caught up. */
const tick = async (ms = 25) => {
  await new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};
const cleanups: Array<() => void> = [];

type StoreHandle = {
  readonly s: ReturnType<typeof useFamilyOtp>;
  readonly vault: MemoryVaultAdapter;
};

async function mountPhone(vault = new MemoryVaultAdapter()): Promise<StoreHandle> {
  const ref: { s?: ReturnType<typeof useFamilyOtp> } = {};
  function Capture() {
    ref.s = useFamilyOtp();
    return null;
  }
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  root.render(
    <FamilyOtpProvider vault={vault}>
      <Capture />
    </FamilyOtpProvider>
  );
  cleanups.push(() => {
    root.unmount();
    el.remove();
  });
  for (let i = 0; i < 40 && !ref.s?.ready; i++) {
    await tick(10);
  }
  if (!ref.s?.ready) throw new Error("Store failed to become ready");
  return {
    get s() {
      return ref.s!;
    },
    vault
  };
}

afterEach(() => {
  while (cleanups.length) cleanups.pop()?.();
});

describe("Real <FamilyOtpProvider> E2E", () => {
  it("3-person group: distinct per-slot QRs, all 6 directional checks pass, non-admin blocked", async () => {
    const A = await mountPhone();
    const B = await mountPhone();
    const C = await mountPhone();

    const mk = await A.s.createScope({
      kind: "group",
      sharedName: "Smiths",
      periodSeconds: 300,
      myName: "Mom",
      myPresetId: "n_6@v1",
      otherMembers: [
        { name: "Dad", presetId: "n_6@v1" },
        { name: "Maya", presetId: "cs_kid_3@v1" }
      ]
    });
    await tick();

    const id = mk.scopeId;
    const members = A.s.meta.scopes[0].members;
    const qrDad = await A.s.getPairingQrForScope(id, members[1].memberId);
    const qrMaya = await A.s.getPairingQrForScope(id, members[2].memberId);
    expect(qrDad).toBeTruthy();
    expect(qrMaya).toBeTruthy();
    expect(qrDad).not.toBe(qrMaya);

    await B.s.importPairingQr(qrDad!, members[1].memberId);
    await C.s.importPairingQr(qrMaya!, members[2].memberId);
    await tick();

    const phones = [A, B, C];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        if (i === j) continue;
        const spoken = phones[j].s.getLiveCode(id, members[j].memberId)!.canonical;
        expect(phones[i].s.verifyCode(id, members[j].memberId, spoken).status).toBe("matched");
      }
    }

    // Non-admin Dad cannot remove Maya or rotate the group key
    await expect(B.s.removeMemberFromGroup(id, members[2].memberId)).rejects.toThrow();
    await expect(B.s.rotateScopeKey(id)).rejects.toThrow();
    expect(B.s.meta.scopes[0].members).toHaveLength(3);
  });

  it("Backup phrases: match immediately, owner burns slot, epoch bump + Update QR syncs, rotate + re-pair resets epoch & attempts", async () => {
    const P = await mountPhone();
    const Q = await mountPhone();

    const mk = await P.s.createScope({
      kind: "pair",
      sharedName: "Us",
      periodSeconds: 60,
      myName: "Ann",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Bob", presetId: "n_6@v1" }]
    });
    await tick();

    const [ann, bob] = P.s.meta.scopes[0].members.map((m) => m.memberId);
    await Q.s.importPairingQr(mk.pairingQr, bob);
    await tick();

    // Matches right after pairing
    const annSlot1 = P.s.getOwnBackupPhrases(mk.scopeId)[0].phrase;
    expect((await Q.s.checkBackupPhrase(mk.scopeId, ann, annSlot1)).matched).toBe(true);
    await tick();

    // Owner marks slot burned manually
    await P.s.burnBackupSlot(mk.scopeId, ann, 1);
    await tick();
    expect(P.s.getOwnBackupPhrases(mk.scopeId)[0].burned).toBe(true);

    // Exhaust Q's backup attempts
    for (let i = 0; i < 3; i++) {
      await Q.s.checkBackupPhrase(mk.scopeId, ann, "wrong wrong wrong wrong");
      await tick();
    }
    expect(Q.s.getBackupAttemptsLeft(mk.scopeId, ann)).toBe(0);

    // Bump epoch + apply Update QR on Q keeps both phones synced and clears lockout
    const bump = await P.s.bumpBackupEpoch(mk.scopeId, "words4");
    await tick();
    expect(bump.updateQr).toBeTruthy();
    await Q.s.applyUpdateQr(mk.scopeId, bump.updateQr!);
    await tick();
    expect(Q.s.meta.scopes[0].backupEpoch).toBe(bump.epoch);
    const annNewSlot1 = P.s.getOwnBackupPhrases(mk.scopeId)[0].phrase;
    expect((await Q.s.checkBackupPhrase(mk.scopeId, ann, annNewSlot1)).matched).toBe(true);
    await tick();

    // Rotate key + re-pair resets epoch & clears attempts & clears needsRepair via markMemberRepaired
    await P.s.rotateScopeKey(mk.scopeId);
    await tick();
    expect(P.s.meta.scopes[0].needsRepair).toBe(true);
    const rejoinQr = await P.s.getPairingQrForScope(mk.scopeId, bob);
    await Q.s.importPairingQr(rejoinQr!, bob);
    await tick();
    expect(Q.s.meta.scopes[0].backupEpoch).toBe(P.s.meta.scopes[0].backupEpoch);
    expect(Q.s.getBackupAttemptsLeft(mk.scopeId, ann)).toBe(3);

    await P.s.markMemberRepaired(mk.scopeId, bob);
    await tick();
    expect(P.s.meta.scopes[0].needsRepair).toBe(false);
    expect(P.s.meta.scopes[0].updatePendingMemberIds).toHaveLength(0);
  });

  it("Admin keeps isAdmin when re-scanning own slot; non-admin cannot emit group pairing QR; duplicate names refused & checklist uses memberId", async () => {
    const admin = await mountPhone();
    const mom2 = await mountPhone();
    const mom3 = await mountPhone();

    // Duplicate names within the same group are refused (#41 #2)
    await expect(
      admin.s.createScope({
        kind: "group",
        sharedName: "Moms",
        periodSeconds: 60,
        myName: "Alex",
        myPresetId: "n_6@v1",
        otherMembers: [
          { name: "Mom", presetId: "n_6@v1" },
          { name: "mom", presetId: "n_4@v1" }
        ]
      })
    ).rejects.toThrow(/both be named/);

    // Placeholder names "Me" and "Friend" are refused (#41 #2)
    await expect(
      admin.s.createScope({
        kind: "pair",
        sharedName: "Test",
        periodSeconds: 60,
        myName: "Me",
        myPresetId: "n_6@v1",
        otherMembers: [{ name: "Sarah", presetId: "n_6@v1" }]
      })
    ).rejects.toThrow(/real name/);

    const mk = await admin.s.createScope({
      kind: "group",
      sharedName: "Moms",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [
        { name: "Mom (Sarah)", presetId: "n_6@v1" },
        { name: "Mom (Linda)", presetId: "n_4@v1" }
      ]
    });
    await tick();
    expect(admin.s.meta.defaultDisplayName).toBe("Alex");
    const [alexId, momAId, momBId] = admin.s.meta.scopes[0].members.map((m) => m.memberId);

    // Non-admin member cannot generate a group pairing QR
    const qrMomA = await admin.s.getPairingQrForScope(mk.scopeId, momAId);
    await mom2.s.importPairingQr(qrMomA!, momAId);
    await tick();
    expect(await mom2.s.getPairingQrForScope(mk.scopeId, momBId)).toBeNull();

    // Admin re-scanning own slot keeps isAdmin === true
    const qrAdmin = await admin.s.getPairingQrForScope(mk.scopeId, alexId);
    await admin.s.importPairingQr(qrAdmin!, alexId);
    await tick();
    expect(admin.s.meta.scopes[0].isAdmin).toBe(true);

    // Rotate key -> members tracked distinctly by memberId
    await admin.s.rotateScopeKey(mk.scopeId);
    await tick();
    expect(admin.s.meta.scopes[0].updatePendingMemberIds).toEqual([momAId, momBId]);
    await admin.s.markMemberRepaired(mk.scopeId, momAId);
    await tick();
    expect(admin.s.meta.scopes[0].updatePendingMemberIds).toEqual([momBId]);
    expect(admin.s.meta.scopes[0].needsRepair).toBe(true);
    await admin.s.markMemberRepaired(mk.scopeId, momBId);
    await tick();
    expect(admin.s.meta.scopes[0].needsRepair).toBe(false);
    expect(mom3.s.meta.scopes).toHaveLength(0);
  });

  it("Move merges existing groups/folders, asks on conflicts, keeps receiving phone Child Mode/PIN, and rejects unknown presetId", async () => {
    const oldP = await mountPhone();
    const oldMk = await oldP.s.createScope({
      kind: "pair",
      sharedName: "Incoming",
      periodSeconds: 60,
      myName: "Ann",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Bob", presetId: "n_6@v1" }]
    });
    await tick();
    const exported = await oldP.s.exportMoveBundleParts();
    const json = assembleMoveBundle(exported.parts);

    // Receiving phone already has an existing group + Child Mode OFF
    const dst = await mountPhone();
    const existingMk = await dst.s.createScope({
      kind: "pair",
      sharedName: "Existing",
      periodSeconds: 60,
      myName: "Lee",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Sam", presetId: "n_6@v1" }]
    });
    await tick();

    const merged = await dst.s.importAndVerifyMoveBundle(json, exported.sha256Hex);
    await tick();
    expect(merged.ok).toBe(true);
    expect(dst.s.meta.scopes.map((s) => s.id).sort()).toEqual([existingMk.scopeId, oldMk.scopeId].sort());
    expect(dst.s.meta.childMode).toBe(false);

    // Re-importing identical key skips conflict prompt completely (#33 #1)
    const sameAgain = await dst.s.importAndVerifyMoveBundle(json, exported.sha256Hex);
    expect(sameAgain.ok).toBe(true);
    expect(sameAgain.conflicts).toBeUndefined();

    // Rotate key on oldP -> differing key at higher revision triggers per-item conflict with recommended: "incoming"
    await oldP.s.rotateScopeKey(oldMk.scopeId);
    await tick();
    const oldRev = oldP.s.meta.scopes[0].revision;
    const oldSpeaker = oldP.s.meta.scopes[0].members[0].memberId;
    const expRotated = await oldP.s.exportMoveBundleParts();
    const jsonRotated = assembleMoveBundle(expRotated.parts);
    const conflict = await dst.s.importAndVerifyMoveBundle(jsonRotated, expRotated.sha256Hex);
    expect(conflict.ok).toBe(false);
    expect(conflict.conflicts?.[0]).toMatchObject({
      scopeId: oldMk.scopeId,
      incomingRevision: oldRev,
      recommended: "incoming"
    });

    // Honor per-item resolution: replace-existing updates to the newer key!
    const resolved = await dst.s.importAndVerifyMoveBundle(jsonRotated, expRotated.sha256Hex, {
      [oldMk.scopeId]: "replace-existing"
    });
    await tick();
    expect(resolved.ok).toBe(true);
    // The two phones' clocks tick up to a second apart, so right at a change of code give both time to turn over.
    await vi.waitFor(() => expect(dst.s.getLiveCode(oldMk.scopeId, oldSpeaker)?.canonical).toBe(oldP.s.getLiveCode(oldMk.scopeId, oldSpeaker)?.canonical), { timeout: 2500 });

    // Enforces MAX_PINS (4) when merging (#33 #2): 4 pinned + 1 pinned = 4 pinned
    const fullPins = await mountPhone();
    for (let i = 0; i < 4; i++) {
      await fullPins.s.createScope({
        kind: "pair",
        sharedName: `Pin ${i}`,
        periodSeconds: 60,
        myName: "Alex",
        myPresetId: "n_6@v1",
        otherMembers: [{ name: `P${i}`, presetId: "n_6@v1" }]
      });
      await tick();
    }
    expect(fullPins.s.meta.scopes.filter((s) => s.pinned)).toHaveLength(4);
    const pinMerged = await fullPins.s.importAndVerifyMoveBundle(jsonRotated, expRotated.sha256Hex);
    await tick();
    expect(pinMerged.ok).toBe(true);
    expect(fullPins.s.meta.scopes.filter((s) => s.pinned)).toHaveLength(4);

    // Receiving phone with Child Mode + PIN and 0 groups keeps Child Mode ON & its own PIN (#33 #3)
    const emptyChild = await mountPhone();
    await emptyChild.s.setParentPin("9876");
    await emptyChild.s.setChildMode(true);
    await tick();
    expect(emptyChild.s.meta.scopes).toHaveLength(0);
    const childMerged = await emptyChild.s.importAndVerifyMoveBundle(jsonRotated, expRotated.sha256Hex);
    await tick();
    expect(childMerged.ok).toBe(true);
    expect(emptyChild.s.meta.childMode).toBe(true);
    expect((await emptyChild.s.checkParentPin("9876")).ok).toBe(true);

    // Unknown presetId rejected by validateImportedMetadata
    const badPreset = JSON.parse(json);
    badPreset.metadata.scopes[0].members[0].presetId = "zzz";
    const badRes = await (await mountPhone()).s.importAndVerifyMoveBundle(JSON.stringify(badPreset));
    expect(badRes.ok).toBe(false);
  });

  it("Move bundle round-trip works with 6-digit confirm code; rejects empty secrets and missing childMode PIN", async () => {
    const oldP = await mountPhone();
    const mk = await oldP.s.createScope({
      kind: "pair",
      sharedName: "XY",
      periodSeconds: 60,
      myName: "Xi",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Yo", presetId: "n_6@v1" }]
    });
    await tick();
    const xi = oldP.s.meta.scopes[0].members[0].memberId;
    await oldP.s.setParentPin("2468");
    await oldP.s.setChildMode(true);
    await tick();

    const exported = await oldP.s.exportMoveBundleParts();
    expect(exported.confirmCode).toMatch(/^\d{6}$/);
    const json = assembleMoveBundle(exported.parts);

    // Valid round-trip succeeds with matching confirm code and live code
    const newP = await mountPhone();
    const ok = await newP.s.importAndVerifyMoveBundle(json, exported.sha256Hex);
    await tick();
    expect(ok.ok).toBe(true);
    expect(ok.confirmCode).toBe(exported.confirmCode);
    // The two phones' clocks tick up to a second apart, so right at a change of code give both time to turn over.
    await vi.waitFor(() => expect(newP.s.getLiveCode(mk.scopeId, xi)?.canonical).toBe(oldP.s.getLiveCode(mk.scopeId, xi)?.canonical), { timeout: 2500 });

    // Empty secrets rejected
    const noSecrets = JSON.parse(json);
    noSecrets.secrets = {};
    const bad1 = await (await mountPhone()).s.importAndVerifyMoveBundle(JSON.stringify(noSecrets));
    expect(bad1.ok).toBe(false);

    // childMode true without PIN secret rejected
    const noPin = JSON.parse(json);
    delete noPin.secrets[SECRET_KEY_PARENT_PIN];
    const bad2 = await (await mountPhone()).s.importAndVerifyMoveBundle(JSON.stringify(noPin));
    expect(bad2.ok).toBe(false);
  });

  it("updatePairSettings keeps old period active until peer syncs via MAC Update QR and parent confirms", async () => {
    const parent = await mountPhone();
    const kid = await mountPhone();
    const created = await parent.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      myName: "Mom",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Maya", presetId: "cs_kid_3@v1" }]
    });
    await tick();

    await kid.s.importPairingQr(created.pairingQr, created.firstClaimMemberId);
    await tick();

    // Staging keeps old active periodSeconds = 60s until confirmed (PLAN.md §5.4)
    const staged = await parent.s.updatePairSettings(created.scopeId, { periodSeconds: 120 });
    await tick();
    expect(staged?.periodSeconds).toBe(60);
    expect(staged?.revision).toBe(1);
    expect(staged?.pendingPairUpdate?.periodSeconds).toBe(120);
    expect(staged?.pendingPairUpdate?.revision).toBe(2);
    expect(staged?.updatePendingMemberIds).toEqual([created.firstClaimMemberId]);

    const updQr = await parent.s.getUpdateQrForScope(created.scopeId);
    expect(updQr).toMatch(/^FOTP1U\./);

    const peerUpdated = await kid.s.applyUpdateQr(created.scopeId, updQr!);
    await tick();
    expect(peerUpdated.periodSeconds).toBe(120);
    expect(peerUpdated.revision).toBe(2);
    expect(peerUpdated.updatePendingMemberIds).toEqual([]);

    // Confirming promotes pendingPairUpdate on Phone A
    const promoted = await parent.s.confirmPendingPairUpdate(created.scopeId);
    await tick();
    expect(promoted?.periodSeconds).toBe(120);
    expect(promoted?.revision).toBe(2);
    expect(promoted?.pendingPairUpdate).toBeUndefined();
    expect(promoted?.updatePendingMemberIds).toEqual([]);
  });

  it("Duplicate sharedName ('Just us two'): async stamp verification matches other pair and refuses own reflected stamp (#41 #1)", async () => {
    const p = await mountPhone();
    const pair1 = await p.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Mom", presetId: "n_6@v1" }]
    });
    await tick();
    const pair2 = await p.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Grandpa", presetId: "n_6@v1" }]
    });
    await tick();

    const s2 = p.s.meta.scopes.find((s) => s.id === pair2.scopeId)!;
    const alex = s2.members.find((m) => m.memberId === s2.myMemberId)!;
    const grandpa = s2.members.find((m) => m.name === "Grandpa")!;
    const secret2 = (await p.s.getScopeSecret(pair2.scopeId))!;
    const nowSec = Math.floor(Date.now() / 1000);

    // Grandpa's stamp matches pair2 (green!)
    const grandpaSnippet = formatAsyncSnippet({
      sharedName: "Just us two",
      speakerName: "Grandpa",
      code: deriveAsyncStamp({
        secret: secret2,
        scopeId: pair2.scopeId,
        speakerId: grandpa.memberId,
        digits: 6,
        unixSeconds: nowSec
      }),
      unixSeconds: nowSec,
      utcOffsetMinutes: 0
    });
    const resOther = await verifyAsyncStampAcrossScopes({
      pasted: grandpaSnippet,
      scopes: p.s.meta.scopes,
      getScopeSecret: p.s.getScopeSecret,
      nowSec
    });
    expect(resOther.status).toBe("matched");
    if (resOther.status === "matched") expect(resOther.scopeId).toBe(pair2.scopeId);

    // Alex's OWN reflected stamp MUST return "own-code", NEVER "matched"!
    const ownSnippet = formatAsyncSnippet({
      sharedName: "Just us two",
      speakerName: alex.name,
      code: deriveAsyncStamp({
        secret: secret2,
        scopeId: pair2.scopeId,
        speakerId: alex.memberId,
        digits: 6,
        unixSeconds: nowSec
      }),
      unixSeconds: nowSec,
      utcOffsetMinutes: 0
    });
    const resOwn = await verifyAsyncStampAcrossScopes({
      pasted: ownSnippet,
      scopes: p.s.meta.scopes,
      getScopeSecret: p.s.getScopeSecret,
      nowSec
    });
    expect(resOwn.status).toBe("own-code");
    expect(pair1.scopeId).not.toBe(pair2.scopeId);
  });

  it("Detects reinstall ghost-keychain cleanly", async () => {
    const v = new MemoryVaultAdapter();
    await v.setSecret(scopeSecretKey("11111111-1111-4111-8111-111111111111"), new Uint8Array(32).fill(7));
    const p = await mountPhone(v);
    expect(p.s.startupMismatch).toBe("ghost-keychain");
  });

  it("pendingPairUpdate preserves chained edits, clears on revert/cancel/applyUpdateQr, and preserves needsRepair after key rotation", async () => {
    const p = await mountPhone();
    const pair = await p.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Maya", presetId: "cs_kid_3@v1" }]
    });
    await tick();

    // Chain 2 edits: period 60 -> 120, then myPreset n_6 -> w_2. Must keep BOTH staged!
    await p.s.updatePairSettings(pair.scopeId, { periodSeconds: 120 });
    await tick();
    await p.s.updatePairSettings(pair.scopeId, { myPresetId: "w_2@v1" });
    await tick();
    let scope = p.s.meta.scopes[0];
    expect(scope.periodSeconds).toBe(60); // active remains untouched
    expect(scope.pendingPairUpdate?.periodSeconds).toBe(120);
    expect(scope.pendingPairUpdate?.members.find((m) => m.memberId === scope.myMemberId)?.presetId).toBe("w_2@v1");

    // Cancel clears pendingPairUpdate cleanly
    await p.s.cancelPendingPairUpdate(pair.scopeId);
    await tick();
    expect(p.s.meta.scopes[0].pendingPairUpdate).toBeUndefined();

    // Revert back to active value clears pendingPairUpdate instead of sticking
    await p.s.updatePairSettings(pair.scopeId, { periodSeconds: 120 });
    await tick();
    expect(p.s.meta.scopes[0].pendingPairUpdate?.periodSeconds).toBe(120);
    await p.s.updatePairSettings(pair.scopeId, { periodSeconds: 60 });
    await tick();
    expect(p.s.meta.scopes[0].pendingPairUpdate).toBeUndefined();

    // Key rotation sets needsRepair; confirming pendingPairUpdate MUST preserve needsRepair!
    await p.s.rotateScopeKey(pair.scopeId);
    await tick();
    await p.s.updatePairSettings(pair.scopeId, { periodSeconds: 300 });
    await tick();
    await p.s.confirmPendingPairUpdate(pair.scopeId);
    await tick();
    scope = p.s.meta.scopes[0];
    expect(scope.periodSeconds).toBe(300);
    expect(scope.needsRepair).toBe(true);
    expect(scope.updatePendingMemberIds.length).toBe(1);

    // bumpBackupEpoch clears any stale pendingPairUpdate
    await p.s.updatePairSettings(pair.scopeId, { periodSeconds: 120 });
    await tick();
    await p.s.bumpBackupEpoch(pair.scopeId, "digits6");
    await tick();
    expect(p.s.meta.scopes[0].pendingPairUpdate).toBeUndefined();
    expect(p.s.meta.scopes[0].backupFormat).toBe("digits6");
  });

  it("Move merge keeps receiving phone theme, display name, PIN lockout, and max backupAttempts", async () => {
    const src = await mountPhone();
    await src.s.setDefaultDisplayName("Ann");
    await src.s.setStyleDirection("airy");
    await src.s.setAppearance("light");
    await src.s.createScope({
      kind: "pair",
      sharedName: "Src Pair",
      periodSeconds: 60,
      myName: "Ann",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Bob", presetId: "n_6@v1" }]
    });
    await tick();
    const exported = await src.s.exportMoveBundleParts();
    const json = assembleMoveBundle(exported.parts);

    const dst = await mountPhone();
    await dst.s.setDefaultDisplayName("Sam");
    await tick();
    await dst.s.setStyleDirection("studio");
    await tick();
    await dst.s.setAppearance("dark");
    await tick();
    await dst.s.setParentPin("1234");
    await tick();
    await dst.s.setChildMode(true);
    await tick();
    await dst.s.createScope({
      kind: "pair",
      sharedName: "Dst Pair",
      periodSeconds: 60,
      myName: "Sam",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Lee", presetId: "n_6@v1" }]
    });
    await tick();
    // Trigger 4 wrong PIN attempts -> active lockout on receiving phone
    await dst.s.checkParentPin("0000");
    await tick();
    await dst.s.checkParentPin("0000");
    await tick();
    await dst.s.checkParentPin("0000");
    await tick();
    const locked = await dst.s.checkParentPin("0000");
    await tick();
    expect(locked.lockoutSeconds).toBeGreaterThan(0);

    const merged = await dst.s.importAndVerifyMoveBundle(json, exported.sha256Hex);
    await tick();
    expect(merged.ok).toBe(true);
    expect(dst.s.meta.defaultDisplayName).toBe("Sam");
    expect(dst.s.meta.styleDirection).toBe("studio");
    expect(dst.s.meta.appearance).toBe("dark");
    expect(dst.s.meta.childMode).toBe(true);
    expect(dst.s.meta.pinLockedUntilSec).toBeGreaterThan(0);
    expect(dst.s.meta.pinFailedAttempts).toBe(3);
  });

  it("removeMemberFromGroup works for admin and flags remaining members pending", async () => {
    const admin = await mountPhone();
    const mk = await admin.s.createScope({
      kind: "group",
      sharedName: "Club",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [
        { name: "Ben", presetId: "n_6@v1" },
        { name: "Cara", presetId: "n_4@v1" }
      ]
    });
    await tick();
    const [, benId, caraId] = admin.s.meta.scopes[0].members.map((m) => m.memberId);
    await admin.s.removeMemberFromGroup(mk.scopeId, benId);
    await tick();
    expect(admin.s.meta.scopes[0].members.map((m) => m.memberId)).not.toContain(benId);
    expect(admin.s.meta.scopes[0].updatePendingMemberIds).toEqual([caraId]);
    expect(admin.s.meta.scopes[0].needsRepair).toBe(true);
  });

  it("addMemberToGroup and duplicate check work cleanly", async () => {
    const admin = await mountPhone();
    const mk = await admin.s.createScope({
      kind: "group",
      sharedName: "Squad",
      periodSeconds: 60,
      myName: "Alex",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Ben", presetId: "n_6@v1" }]
    });
    await tick();
    const added = await admin.s.addMemberToGroup(mk.scopeId, { name: "Dana", presetId: "cs_std_3@v1" });
    await tick();
    expect(added?.inviteQr.startsWith("FOTP1.")).toBe(true);
    expect(added?.updateQr.startsWith("FOTP1U.")).toBe(true);
    expect(admin.s.meta.scopes[0].members).toHaveLength(3);
  });

  it("Chained FTUE setters in the same closure NEVER erase newly created scopes (metaRef atomicity)", async () => {
    const p = await mountPhone();
    // Deliberately NO await tick() between calls — mirrors LiveOnboardingView.handleFinish!
    await p.s.setDefaultDisplayName("Taylor");
    const created = await p.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 120,
      myName: "Taylor",
      myPresetId: "w_2@v1",
      otherMembers: [{ name: "Maya", presetId: "cs_kid_3@v1" }]
    });
    await p.s.completeOnboarding();
    await p.s.setChildMode(true);
    await tick();

    expect(p.s.meta.onboarded).toBe(true);
    expect(p.s.meta.defaultDisplayName).toBe("Taylor");
    expect(p.s.meta.childMode).toBe(true);
    expect(p.s.meta.scopes).toHaveLength(1);
    expect(p.s.meta.scopes[0].id).toBe(created.scopeId);
    expect(p.s.meta.scopes[0].periodSeconds).toBe(120);
  });

  it("applyUpdateQr rejects snapshot omitting myMemberId and bumpBackupEpoch flags partner pending", async () => {
    const alice = await mountPhone();
    const bob = await mountPhone();
    const pair = await alice.s.createScope({
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      myName: "Alice",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Bob", presetId: "n_6@v1" }]
    });
    await tick();
    await bob.s.importPairingQr(pair.pairingQr, pair.firstClaimMemberId);
    await tick();

    const bumped = await alice.s.bumpBackupEpoch(pair.scopeId, "digits6");
    await tick();
    const bobId = alice.s.meta.scopes[0].members.find((m) => m.name === "Bob")!.memberId;
    expect(alice.s.meta.scopes[0].updatePendingMemberIds).toEqual([bobId]);
    expect(bumped.updateQr?.startsWith("FOTP1U.")).toBe(true);

    // Construct a malicious/broken Update QR dropping Bob's memberId
    const secret = await alice.s.getScopeSecret(pair.scopeId);
    const { encodeUpdatePayload } = await import("../../core/pairing");
    const badQr = encodeUpdatePayload(secret!, {
      scopeId: pair.scopeId,
      kind: "pair",
      sharedName: "Just us two",
      periodSeconds: 60,
      revision: 99,
      members: [
        { memberId: alice.s.meta.scopes[0].myMemberId, name: "Alice", presetId: "n_6@v1" },
        { memberId: "00000000-0000-4000-8000-000000000099", name: "Eve", presetId: "n_6@v1" }
      ]
    });
    await expect(bob.s.applyUpdateQr(pair.scopeId, badQr)).rejects.toThrow(/member slot/i);
  });

  it("Move replace-existing preserves localName/folderId and clears stale backupAttempts on rotated key", async () => {
    const oldP = await mountPhone();
    const mk = await oldP.s.createScope({
      kind: "pair",
      sharedName: "Pair A",
      periodSeconds: 60,
      myName: "Ann",
      myPresetId: "n_6@v1",
      otherMembers: [{ name: "Ben", presetId: "n_6@v1" }]
    });
    await tick();
    const exp1 = await oldP.s.exportMoveBundleParts();
    const dst = await mountPhone();
    await dst.s.importAndVerifyMoveBundle(assembleMoveBundle(exp1.parts), exp1.sha256Hex);
    await tick();
    await dst.s.renameLocalScope(mk.scopeId, "My Best Friend");
    await tick();
    const benId = dst.s.meta.scopes[0].members.find((m) => m.name === "Ben")!.memberId;
    // Exhaust all 3 backup attempts on dst
    await dst.s.checkBackupPhrase(mk.scopeId, benId, "wrong one two three");
    await tick();
    await dst.s.checkBackupPhrase(mk.scopeId, benId, "wrong one two three");
    await tick();
    await dst.s.checkBackupPhrase(mk.scopeId, benId, "wrong one two three");
    await tick();
    expect(dst.s.getBackupAttemptsLeft(mk.scopeId, benId)).toBe(0);

    // Rotate key on oldP and move to dst with replace-existing
    await oldP.s.rotateScopeKey(mk.scopeId);
    await tick();
    const exp2 = await oldP.s.exportMoveBundleParts();
    const res = await dst.s.importAndVerifyMoveBundle(assembleMoveBundle(exp2.parts), exp2.sha256Hex, {
      [mk.scopeId]: "replace-existing"
    });
    await tick();
    expect(res.ok).toBe(true);
    expect(dst.s.meta.scopes[0].localName).toBe("My Best Friend");
    expect(dst.s.getBackupAttemptsLeft(mk.scopeId, benId)).toBe(3);
  });

  it("remembers who has never paired until they scan or a code of theirs matches", async () => {
    const p = await mountPhone();
    const made = await p.s.createScope({
      kind: "group",
      sharedName: "Smiths",
      periodSeconds: 120,
      myName: "Alex",
      myPresetId: "n_4@v1",
      otherMembers: [
        { name: "Maya", presetId: "cs_kid_3@v1" },
        { name: "Sam", presetId: "n_4@v1" }
      ]
    });
    await tick();
    const scope = () => p.s.meta.scopes.find((s) => s.id === made.scopeId)!;
    const id = (name: string) => scope().members.find((m) => m.name === name)!.memberId;
    expect(scope().unpairedMemberIds).toEqual([id("Maya"), id("Sam")]);

    await p.s.markMemberPaired(made.scopeId, id("Maya"));
    await tick();
    expect(scope().unpairedMemberIds).toEqual([id("Sam")]);

    const added = await p.s.addMemberToGroup(made.scopeId, { name: "Priya", presetId: "n_4@v1" });
    await tick();
    expect(scope().unpairedMemberIds).toEqual([id("Sam"), added!.memberId]);

    await p.s.markMemberRepaired(made.scopeId, id("Sam"));
    await tick();
    expect(scope().unpairedMemberIds).toEqual([added!.memberId]);

    // The phone that joins has the key, so nobody looks unpaired there.
    expect(scope().needsRepair).toBe(false);
  });

  it("a joining QR never carries a staged pair change, so scanning it leaves the change staged and codes still match", async () => {
    const a = await mountPhone();
    const made = await a.s.createScope({
      kind: "pair", sharedName: "Just us two", periodSeconds: 60, myName: "Alex", myPresetId: "n_4@v1",
      otherMembers: [{ name: "Maya", presetId: "n_4@v1" }]
    });
    await tick();
    const scope = () => a.s.meta.scopes.find((s) => s.id === made.scopeId)!;
    const maya = scope().members.find((m) => m.name === "Maya")!.memberId;
    const alex = scope().myMemberId;
    await a.s.updatePairSettings(made.scopeId, { periodSeconds: 300 });
    await tick();

    const qr = await a.s.getPairingQrForScope(made.scopeId, maya);
    const b = await mountPhone();
    await b.s.importPairingQr(qr!, maya);
    await tick();
    await a.s.markJoinScanned(made.scopeId, maya);
    await tick();

    expect(scope().unpairedMemberIds).toEqual([]);
    expect(scope().periodSeconds).toBe(60);
    expect(scope().pendingPairUpdate?.periodSeconds).toBe(300);
    expect(b.s.verifyCode(made.scopeId, alex, a.s.getLiveCode(made.scopeId, alex)!.canonical).status).toBe("matched");
  });
});
