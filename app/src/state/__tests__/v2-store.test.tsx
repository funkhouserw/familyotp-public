// @vitest-environment happy-dom
import React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0 }));
vi.mock("expo-sqlite", () => ({}));

import { FamilyOtpProvider, useFamilyOtp } from "../store";
import { MemoryVaultAdapter, groupSecretKey, personSecretKey } from "../../storage/vault";
import { completeSymmetricSwapV2, createSwapOfferV2 } from "../../core/swapV2";
import { createMoveReceiverSessionV2 } from "../../core/moveV2";

const tick = async (ms = 25) => {
  await new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

const cleanups: Array<() => void> = [];
afterEach(() => {
  while (cleanups.length) cleanups.pop()!();
});

async function mountPhone(vault = new MemoryVaultAdapter()) {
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
  if (!ref.s?.ready) throw new Error("Store failed to hydrate");
  return {
    get s() {
      return ref.s!;
    },
    vault
  };
}

describe("v2 Store E2E (isolated pairwise secrets, plain groups, block/re-add, encrypted Move)", () => {
  it("runs complete swap -> verify -> group edit -> block -> re-add -> encrypted move lifecycle", async () => {
    const appA = await mountPhone();
    const appB = await mountPhone();

    const now = Math.floor(Date.now() / 1000);
    const offerA = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: now });
    const offerB = createSwapOfferV2({ presetId: "cs_kid_3@v1", periodSeconds: 120, nowSec: now });
    const doneA = completeSymmetricSwapV2({ session: offerA, theirRaw: offerB.sentencePayload, nowSec: now });
    const doneB = completeSymmetricSwapV2({ session: offerB, theirRaw: offerA.qrPayload, nowSec: now });

    await appA.s.addOrReplacePersonFromSwap({
      name: "Maya",
      pairId: doneA.pairId,
      secret: doneA.secret,
      mySpeakerId: doneA.mySpeakerId,
      theirSpeakerId: doneA.theirSpeakerId,
      myPresetId: doneA.myPresetId,
      myPeriodSeconds: doneA.myPeriodSeconds,
      theirPresetId: doneA.theirPresetId,
      theirPeriodSeconds: doneA.theirPeriodSeconds,
      usesMyUsualStyle: true
    });
    await appB.s.addOrReplacePersonFromSwap({
      name: "Arthur",
      pairId: doneB.pairId,
      secret: doneB.secret,
      mySpeakerId: doneB.mySpeakerId,
      theirSpeakerId: doneB.theirSpeakerId,
      myPresetId: doneB.myPresetId,
      myPeriodSeconds: doneB.myPeriodSeconds,
      theirPresetId: doneB.theirPresetId,
      theirPeriodSeconds: doneB.theirPeriodSeconds,
      usesMyUsualStyle: false
    });
    await tick();

    // Live directional code matches across phones
    const mayaCodeOnB = appB.s.getPersonLiveCode(doneB.pairId, "me");
    expect(mayaCodeOnB).not.toBeNull();
    expect(appA.s.verifyPersonCode(doneA.pairId, mayaCodeOnB!.canonical).status).toBe("matched");

    // Wrong code consumes 1 retry, second locks
    expect(appA.s.verifyPersonCode(doneA.pairId, "wrong").status).toBe("retry");
    await tick();
    expect(appA.s.verifyPersonCode(doneA.pairId, "wrong").status).toBe("locked-mismatch");
    await tick();

    // Group creation & deletion never touches Maya's secret or active status
    const g = await appA.s.createGroup("My Family", [doneA.pairId]);
    await tick();
    expect(appA.s.groups).toHaveLength(1);

    // Block Maya's lost phone: secret deleted immediately, status = blocked
    await appA.s.blockLostPhone(doneA.pairId);
    await tick();
    expect(await appA.vault.getSecret(personSecretKey(doneA.pairId))).toBeNull();
    expect(appA.s.people.find((p) => p.id === doneA.pairId)?.status).toBe("blocked");

    // Re-add Maya with a brand new ephemeral swap -> replaces blocked entry inside "My Family"!
    const reA = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: now });
    const reB = createSwapOfferV2({ presetId: "w_2@v1", periodSeconds: 60, nowSec: now });
    const reDoneA = completeSymmetricSwapV2({ session: reA, theirRaw: reB.qrPayload, nowSec: now });
    await appA.s.addOrReplacePersonFromSwap({
      name: "Maya",
      pairId: reDoneA.pairId,
      secret: reDoneA.secret,
      mySpeakerId: reDoneA.mySpeakerId,
      theirSpeakerId: reDoneA.theirSpeakerId,
      myPresetId: reDoneA.myPresetId,
      myPeriodSeconds: reDoneA.myPeriodSeconds,
      theirPresetId: reDoneA.theirPresetId,
      theirPeriodSeconds: reDoneA.theirPeriodSeconds,
      usesMyUsualStyle: true,
      replacePersonId: doneA.pairId
    });
    await tick();
    expect(appA.s.people).toHaveLength(1);
    expect(appA.s.people[0].id).toBe(reDoneA.pairId);
    expect(appA.s.people[0].status).toBe("active");
    expect(appA.s.groups.find((x) => x.id === g.id)?.memberIds).toEqual([reDoneA.pairId]);

    // Deleting group keeps Maya active
    await appA.s.deleteGroup(g.id);
    await tick();
    expect(appA.s.groups).toHaveLength(0);
    expect(appA.s.people).toHaveLength(1);

    // Encrypted Move v2 to a brand-new phone vault!
    const appNew = await mountPhone();
    const recvSession = createMoveReceiverSessionV2();
    const exported = await appA.s.exportEncryptedMoveBundle(recvSession.initQr);
    const moveRes = await appNew.s.importEncryptedMoveBundle(exported.parts, recvSession);
    await tick();
    expect(moveRes.ok).toBe(true);
    expect(moveRes.confirmCode).toBe(exported.confirmCode);
    expect(moveRes.movedPeopleCount).toBe(1);
    expect(appNew.s.people[0].name).toBe("Maya");
    expect(await appNew.vault.getSecret(personSecretKey(reDoneA.pairId))).toEqual(reDoneA.secret);
  });

  it("Pass 3 store invariants: lockPersonCurrentWindow, block clears pin, replace preserves index, blocked Move secret dropped", async () => {
    const app = await mountPhone();
    const now = Math.floor(Date.now() / 1000);

    const add = async (name: string) => {
      const a = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: now });
      const b = createSwapOfferV2({ presetId: "w_2@v1", periodSeconds: 60, nowSec: now });
      const done = completeSymmetricSwapV2({ session: a, theirRaw: b.qrPayload, nowSec: now });
      await app.s.addOrReplacePersonFromSwap({
        name,
        pairId: done.pairId,
        secret: done.secret,
        mySpeakerId: done.mySpeakerId,
        theirSpeakerId: done.theirSpeakerId,
        myPresetId: done.myPresetId,
        myPeriodSeconds: done.myPeriodSeconds,
        theirPresetId: done.theirPresetId,
        theirPeriodSeconds: done.theirPeriodSeconds,
        usesMyUsualStyle: true
      });
      await tick();
      return done;
    };

    const p1 = await add("Alice");
    await add("Bob");
    await app.s.updatePersonMeta(p1.pairId, { pinned: true });
    await tick();
    expect(app.s.people.find((p) => p.id === p1.pairId)?.pinned).toBe(true);

    // lockPersonCurrentWindow persists lockout for word codes / show-expected
    app.s.lockPersonCurrentWindow(p1.pairId);
    await tick();
    expect(app.s.getPersonRetriesLeft(p1.pairId)).toBe(0);

    // blockLostPhone unpins so blocked contacts cannot exhaust the 4 pin slots
    await app.s.blockLostPhone(p1.pairId);
    await tick();
    const blocked = app.s.people.find((p) => p.id === p1.pairId);
    expect(blocked?.status).toBe("blocked");
    expect(blocked?.pinned).toBe(false);

    // Re-adding Alice preserves her original index (index 0, before Bob)
    const rA = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: now });
    const rB = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: now });
    const rDone = completeSymmetricSwapV2({ session: rA, theirRaw: rB.qrPayload, nowSec: now });
    await app.s.addOrReplacePersonFromSwap({
      name: "Alice",
      pairId: rDone.pairId,
      secret: rDone.secret,
      mySpeakerId: rDone.mySpeakerId,
      theirSpeakerId: rDone.theirSpeakerId,
      myPresetId: rDone.myPresetId,
      myPeriodSeconds: rDone.myPeriodSeconds,
      theirPresetId: rDone.theirPresetId,
      theirPeriodSeconds: rDone.theirPeriodSeconds,
      usesMyUsualStyle: true,
      replacePersonId: p1.pairId
    });
    await tick();
    expect(app.s.people[0].name).toBe("Alice");
    expect(app.s.people[0].id).toBe(rDone.pairId);
    expect(app.s.people[1].name).toBe("Bob");

    // Block Alice again and ensure Move does NOT import a secret for blocked Alice
    await app.s.blockLostPhone(rDone.pairId);
    await tick();
    const appNew = await mountPhone();
    const recv = createMoveReceiverSessionV2();
    const exp = await app.s.exportEncryptedMoveBundle(recv.initQr);
    const res = await appNew.s.importEncryptedMoveBundle(exp.parts, recv);
    await tick();
    expect(res.ok).toBe(true);
    expect(await appNew.vault.getSecret(personSecretKey(rDone.pairId))).toBeNull();
  });

  it("supports optional shared group code -> 10-min invite -> join -> rotate -> Move v2 with prefs", async () => {
    const phoneA = await mountPhone();
    const phoneB = await mountPhone();

    // Set account-wide blind check ON on phoneA to verify Move v2 preserves it
    await phoneA.s.setGlobalPrefs({ defaultBlindCheck: true });
    await tick();
    expect(phoneA.s.meta.defaultBlindCheck).toBe(true);

    const g = await phoneA.s.createGroup("Family Chat", []);
    await tick();
    const enabled = await phoneA.s.enableOrRotateGroupSharedCode(g.id, {
      presetId: "n_6@v1",
      periodSeconds: 300
    });
    await tick();
    expect(enabled?.sharedCodeEnabled).toBe(true);
    const codeA = phoneA.s.getGroupLiveCode(g.id);
    expect(codeA?.digits).toMatch(/^\d{6}$/);

    // Invite phoneB via 10-min familyotp:// link
    const invite = await phoneA.s.createGroupInvite(g.id);
    expect(invite).not.toBeNull();
    expect(invite!.url.startsWith("familyotp://group?d=")).toBe(true);

    const joined = await phoneB.s.joinSharedGroupFromInvite(invite!.url);
    await tick();
    expect(joined.replacedExisting).toBe(false);
    expect(joined.group.name).toBe("Family Chat");
    expect(joined.group.sharedPresetId).toBe("n_6@v1");
    expect(joined.group.sharedPeriodSeconds).toBe(300);

    // Exact same cycling group code on both phones!
    const codeB = phoneB.s.getGroupLiveCode(g.id);
    expect(codeB?.canonical).toBe(codeA?.canonical);

    // Move v2 preserves shared group secret + defaultBlindCheck
    const phoneC = await mountPhone();
    const recv = createMoveReceiverSessionV2();
    const exp = await phoneA.s.exportEncryptedMoveBundle(recv.initQr);
    const moveRes = await phoneC.s.importEncryptedMoveBundle(exp.parts, recv);
    await tick();
    expect(moveRes.ok).toBe(true);
    expect(phoneC.s.meta.defaultBlindCheck).toBe(true);
    expect(await phoneC.vault.getSecret(groupSecretKey(g.id))).not.toBeNull();
    expect(phoneC.s.getGroupLiveCode(g.id)?.canonical).toBe(codeA?.canonical);

    // Rotating group code replaces secret cleanly on phoneA
    const prevSecret = await phoneA.vault.getSecret(groupSecretKey(g.id));
    await phoneA.s.enableOrRotateGroupSharedCode(g.id, {
      presetId: "w_2@v1",
      periodSeconds: 120
    });
    await tick();
    const nextSecret = await phoneA.vault.getSecret(groupSecretKey(g.id));
    expect(nextSecret).not.toEqual(prevSecret);
    expect(phoneA.s.getGroupLiveCode(g.id)?.words).toHaveLength(2);

    // Deleting group removes its shared secret from vault
    await phoneA.s.deleteGroup(g.id);
    await tick();
    expect(await phoneA.vault.getSecret(groupSecretKey(g.id))).toBeNull();
  });
});
