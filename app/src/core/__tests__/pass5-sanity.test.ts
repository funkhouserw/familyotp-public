// @vitest-environment happy-dom
import React from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({ WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0 }));
vi.mock("expo-sqlite", () => ({}));

import { FamilyOtpProvider, useFamilyOtp } from "../../state/store";
import {
  EMPTY_METADATA,
  MemoryVaultAdapter,
  personSecretKey,
  type GroupRecord,
  type PersonRecord
} from "../../storage/vault";
import { createMoveReceiverSessionV2 } from "../moveV2";
import { bytesToHex, randomBytes } from "../encoding";
import { MAX_MOVE_PARTS } from "../pairing";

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
    React.createElement(FamilyOtpProvider, { vault, children: React.createElement(Capture) })
  );
  cleanups.push(() => {
    root.unmount();
    el.remove();
  });
  for (let i = 0; i < 50 && !ref.s?.ready; i++) {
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

describe("Pass 5 sanity & scalability tests", () => {
  it("C2: 100 contacts + 20 groups exports into compact binary QR parts within MAX_MOVE_PARTS and imports cleanly", async () => {
    const oldVault = new MemoryVaultAdapter();
    const now = Math.floor(Date.now() / 1000);
    const people: PersonRecord[] = [];
    for (let i = 0; i < 100; i++) {
      const hex = String(i + 1).padStart(12, "0");
      const id = `11111111-1111-4111-8111-${hex}`;
      people.push({
        id,
        name: `Contact ${i + 1}`,
        pinned: i < 2,
        status: "active",
        mySpeakerId: `22222222-2222-4222-8222-${hex}`,
        theirSpeakerId: `33333333-3333-4333-8333-${hex}`,
        myPresetId: "n_6@v1",
        myPeriodSeconds: 60,
        theirPresetId: "n_6@v1",
        theirPeriodSeconds: 60,
        usesMyUsualStyle: true,
        pairedAtSec: now,
        backupEpoch: 1,
        backupFormat: "words4",
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      });
      await oldVault.setSecretString(personSecretKey(id), bytesToHex(randomBytes(32)));
    }
    const groups: GroupRecord[] = Array.from({ length: 20 }, (_, gi) => ({
      id: `g-${gi + 1}`,
      name: `Group ${gi + 1}`,
      pinned: false,
      memberIds: people.slice(gi * 5, gi * 5 + 10).map((p) => p.id)
    }));
    await oldVault.saveMetadata({
      ...EMPTY_METADATA,
      schemaVersion: 2,
      onboarded: true,
      people,
      groups
    });
    await oldVault.setSentinel(true);

    const oldApp = await mountPhone(oldVault);
    const newApp = await mountPhone();
    const recv = createMoveReceiverSessionV2(now);
    const enc = await oldApp.s.exportEncryptedMoveBundle(recv.initQr);
    expect(enc.parts.length).toBeLessThanOrEqual(MAX_MOVE_PARTS);
    // Single-pass binary framing stays far smaller than the old 1,681-char double-encoded JSON QR!
    const maxLen = Math.max(...enc.parts.map((p) => p.length));
    expect(maxLen).toBeLessThan(1200);

    const res = await newApp.s.importEncryptedMoveBundle([...enc.parts].reverse(), recv);
    await tick();
    expect(res.ok).toBe(true);
    expect(res.confirmCode).toBe(enc.confirmCode);
    expect(newApp.s.people).toHaveLength(100);
    expect(newApp.s.groups).toHaveLength(20);
  });

  it("C3: keepLocal merge enforces blocked-always-wins and preserves local name & group union", async () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const spkA = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const spkB = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const now = Math.floor(Date.now() / 1000);

    const oldVault = new MemoryVaultAdapter();
    await oldVault.setSecretString(personSecretKey(id), bytesToHex(randomBytes(32)));
    await oldVault.saveMetadata({
      ...EMPTY_METADATA,
      schemaVersion: 2,
      onboarded: true,
      people: [
        {
          id,
          name: "Old Name",
          pinned: true,
          status: "active",
          mySpeakerId: spkA,
          theirSpeakerId: spkB,
          myPresetId: "n_6@v1",
          myPeriodSeconds: 60,
          theirPresetId: "n_6@v1",
          theirPeriodSeconds: 60,
          usesMyUsualStyle: true,
          pairedAtSec: now,
          backupEpoch: 1,
          backupFormat: "words4",
          backupBurnedMySlots: [],
          backupBurnedTheirSlots: []
        }
      ],
      groups: [{ id: "g-shared", name: "Shared", pinned: false, memberIds: ["m1"] }]
    });
    await oldVault.setSentinel(true);

    const newVault = new MemoryVaultAdapter();
    await newVault.saveMetadata({
      ...EMPTY_METADATA,
      schemaVersion: 2,
      onboarded: true,
      people: [
        {
          id,
          name: "Local Renamed",
          pinned: false,
          status: "blocked",
          mySpeakerId: spkA,
          theirSpeakerId: spkB,
          myPresetId: "n_6@v1",
          myPeriodSeconds: 60,
          theirPresetId: "n_6@v1",
          theirPeriodSeconds: 60,
          usesMyUsualStyle: true,
          pairedAtSec: now - 10,
          backupEpoch: 2,
          backupFormat: "words4",
          backupBurnedMySlots: [],
          backupBurnedTheirSlots: []
        }
      ],
      groups: [{ id: "g-shared", name: "Shared", pinned: false, memberIds: ["m2"] }]
    });
    await newVault.setSentinel(true);

    const oldApp = await mountPhone(oldVault);
    const newApp = await mountPhone(newVault);
    const recv = createMoveReceiverSessionV2(now);
    const enc = await oldApp.s.exportEncryptedMoveBundle(recv.initQr);
    const res = await newApp.s.importEncryptedMoveBundle(enc.parts, recv);
    await tick();

    expect(res.ok).toBe(true);
    const mergedPerson = newApp.s.people.find((p) => p.id === id);
    expect(mergedPerson?.status).toBe("blocked");
    expect(mergedPerson?.pinned).toBe(false);
    expect(mergedPerson?.name).toBe("Local Renamed");
    expect(mergedPerson?.backupEpoch).toBe(2);
    expect(await newApp.vault.getSecret(personSecretKey(id))).toBeNull();
    expect(newApp.s.groups.find((g) => g.id === "g-shared")?.memberIds.sort()).toEqual(["m1", "m2"]);
  });
});
