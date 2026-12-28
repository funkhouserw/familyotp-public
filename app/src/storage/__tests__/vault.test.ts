import { describe, expect, it } from "vitest";
import {
  detectStartupMismatch,
  MemoryVaultAdapter,
  scopeSecretKey
} from "../vault";
import { randomBytes, randomUuid } from "../../core/encoding";

describe("VaultAdapter sentinel mismatch & key persistence checks", () => {
  it("detects ghost Keychain secrets on iOS reinstall (no sentinel, secrets exist)", async () => {
    const vault = new MemoryVaultAdapter();
    await vault.setSecret(scopeSecretKey(randomUuid()), randomBytes(32));
    expect(await detectStartupMismatch(vault)).toBe("ghost-keychain");
  });

  it("detects missing keys when metadata was restored without Keychain", async () => {
    const vault = new MemoryVaultAdapter();
    const id = randomUuid();
    await vault.setSentinel(true);
    await vault.saveMetadata({
      schemaVersion: 1,
      onboarded: true,
      childMode: false,
      checkMode: "tap-what-you-hear",
      extraLargeCodes: false,
      reduceMotion: false,
      folders: [],
      scopes: [
        {
          id,
          kind: "pair",
          sharedName: "Just us two",
          folderId: null,
          pinned: true,
          periodSeconds: 60,
          revision: 1,
          isAdmin: true,
          myMemberId: randomUuid(),
          avatarBg: "#1D4ED8",
          needsRepair: false,
          updatePendingMemberIds: [],
          members: [],
          backupBurnedMySlots: [],
          backupBurnedTheirSlots: []
        }
      ],
      retryCounts: {},
      pinFailedAttempts: 0,
      pinLockedUntilSec: 0
    });
    expect(await detectStartupMismatch(vault)).toBe("missing-keys");
  });

  it("verifies persisted keys before allowing Move-to-New-Phone wipe", async () => {
    const vault = new MemoryVaultAdapter();
    const id = randomUuid();
    expect(await vault.verifyKeysPersisted([id])).toBe(false);
    await vault.setSecret(scopeSecretKey(id), randomBytes(32));
    expect(await vault.verifyKeysPersisted([id])).toBe(true);
    await vault.wipeAll();
    expect(await vault.verifyKeysPersisted([id])).toBe(false);
    expect(await vault.hasSentinel()).toBe(false);
  });

  it("handles concurrent secret writes without losing keys from the index", async () => {
    const vault = new MemoryVaultAdapter();
    const ids = Array.from({ length: 12 }, () => randomUuid());
    await Promise.all(
      ids.map((id) => vault.setSecret(scopeSecretKey(id), randomBytes(32)))
    );
    const keys = await vault.listSecretKeys();
    expect(keys).toHaveLength(12);
    expect(await vault.verifyKeysPersisted(ids)).toBe(true);
    await vault.wipeAll();
    expect(await vault.listSecretKeys()).toHaveLength(0);
  });
});
