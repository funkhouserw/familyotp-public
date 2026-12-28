import { describe, expect, it } from "vitest";
import { randomBytes, randomUuid } from "../../core/encoding";
import { deriveBackupPhrases, deriveLiveCode, verifyBackupPhrase, verifyLiveCode } from "../../core/otp";
import { decodePairingPayload, encodePairingPayload } from "../../core/pairing";
import { MemoryVaultAdapter, scopeSecretKey } from "../../storage/vault";
import { pruneOldRetryCounts } from "../storeHelpers";
import { EMPTY_METADATA } from "../../storage/vault";

describe("End-to-end 3-person group across 3 independent device vaults", () => {
  it("gives each member a distinct slot QR and every pair verifies every other member's code", async () => {
    const momVault = new MemoryVaultAdapter();
    const dadVault = new MemoryVaultAdapter();
    const mayaVault = new MemoryVaultAdapter();

    const scopeId = randomUuid();
    const momId = randomUuid();
    const dadId = randomUuid();
    const mayaId = randomUuid();
    const secret = randomBytes(32);
    const nowSec = 1_766_400_025; // middle of 60s window
    const counter = Math.floor(nowSec / 60);

    const members = [
      { memberId: momId, name: "Mom", presetId: "w_2@v1" as const },
      { memberId: dadId, name: "Dad", presetId: "n_6@v1" as const },
      { memberId: mayaId, name: "Maya", presetId: "cs_kid_3@v1" as const }
    ];

    // Mom creates group and issues DISTINCT per-slot pairing QRs for Dad and Maya
    await momVault.setSecret(scopeSecretKey(scopeId), secret);
    const dadQr = encodePairingPayload({ kind: "group", scopeId, sharedName: "Smiths", periodSeconds: 60, revision: 1, secret, members, claimMemberId: dadId });
    const mayaQr = encodePairingPayload({ kind: "group", scopeId, sharedName: "Smiths", periodSeconds: 60, revision: 1, secret, members, claimMemberId: mayaId });

    // Dad joins as dadId; Maya joins as mayaId — NOT the same memberId!
    const dadDec = decodePairingPayload(dadQr);
    const mayaDec = decodePairingPayload(mayaQr);
    expect(dadDec.payload.claimMemberId).toBe(dadId);
    expect(mayaDec.payload.claimMemberId).toBe(mayaId);
    expect(dadDec.payload.claimMemberId).not.toBe(mayaDec.payload.claimMemberId);
    expect("secretB64" in dadDec.payload).toBe(false);

    await dadVault.setSecret(scopeSecretKey(scopeId), dadDec.secret);
    await mayaVault.setSecret(scopeSecretKey(scopeId), mayaDec.secret);

    const vaults = {
      [momId]: momVault,
      [dadId]: dadVault,
      [mayaId]: mayaVault
    };

    // Every pair (verifier, speaker) verifies speaker's directional live code!
    for (const speaker of members) {
      const speakerSec = (await vaults[speaker.memberId].getSecret(scopeSecretKey(scopeId)))!;
      const spoken = deriveLiveCode({
        secret: speakerSec,
        scopeId,
        speakerId: speaker.memberId,
        periodSeconds: 60,
        presetId: speaker.presetId,
        counter
      });
      for (const verifier of members) {
        if (verifier.memberId === speaker.memberId) continue;
        const verSec = (await vaults[verifier.memberId].getSecret(scopeSecretKey(scopeId)))!;
        const check = verifyLiveCode({
          secret: verSec,
          scopeId,
          speakerId: speaker.memberId,
          periodSeconds: 60,
          presetId: speaker.presetId,
          candidateCanonical: spoken.canonical,
          nowSec
        });
        expect(check.matched).toBe(true);
      }
    }

    // Direct reflection fails: Dad's 6-digit code cannot pass as Mom's code (or vice versa)
    const momWords = deriveLiveCode({ secret, scopeId, speakerId: momId, periodSeconds: 60, presetId: "w_2@v1", counter });
    const reflection = verifyLiveCode({
      secret,
      scopeId,
      speakerId: dadId,
      periodSeconds: 60,
      presetId: "n_6@v1",
      candidateCanonical: momWords.canonical,
      nowSec
    });
    expect(reflection.matched).toBe(false);
  });

  it("derives identical backup phrases on both phones from shared secret + epoch (A2)", () => {
    const scopeId = randomUuid();
    const momId = randomUuid();
    const secret = randomBytes(32);

    const onMom = deriveBackupPhrases({ secret, scopeId, speakerId: momId, epoch: 1, format: "words4", count: 3 });
    const onDad = deriveBackupPhrases({ secret, scopeId, speakerId: momId, epoch: 1, format: "words4", count: 3 });
    expect(onMom).toEqual(onDad);
    expect(verifyBackupPhrase(onDad, onMom[2].phrase)).toEqual({ matched: true, matchedSlot: 3 });

    // Bumping epoch generates a completely new replacement set
    const epoch2 = deriveBackupPhrases({ secret, scopeId, speakerId: momId, epoch: 2, format: "words4", count: 3 });
    expect(epoch2[0].phrase).not.toBe(onMom[0].phrase);
  });

  it("verifies exact secret match (including PIN) before Move wipe and prunes old retryCounts (A7/C5)", async () => {
    const newVault = new MemoryVaultAdapter();
    const expected = {
      [scopeSecretKey(randomUuid())]: "aa".repeat(32),
      "familyotp.parent_pin_hash.v1": "salt:deadbeef"
    };
    for (const [k, v] of Object.entries(expected)) {
      await newVault.setSecretString(k, v);
    }
    expect(await newVault.verifySecretsMatch(expected)).toBe(true);
    expect(await newVault.verifySecretsMatch({ ...expected, "familyotp.parent_pin_hash.v1": "wrong" })).toBe(false);

    const sId = randomUuid();
    const now = 6000; // counter = 100
    const meta = {
      ...structuredClone(EMPTY_METADATA),
      scopes: [{
        id: sId, kind: "pair" as const, sharedName: "Just us two", folderId: null, pinned: true,
        periodSeconds: 60 as const, revision: 1, isAdmin: true, myMemberId: randomUuid(),
        avatarBg: "#000", needsRepair: false, updatePendingMemberIds: [], members: [],
        backupBurnedMySlots: [], backupBurnedTheirSlots: []
      }],
      retryCounts: {
        [`${sId}:sp:50`]: 2,  // old -> prune!
        [`${sId}:sp:99`]: 1,  // recent -> keep!
        [`${sId}:sp:100`]: 2  // current -> keep!
      }
    };
    const pruned = pruneOldRetryCounts(meta, now);
    expect(Object.keys(pruned.retryCounts)).toEqual([`${sId}:sp:99`, `${sId}:sp:100`]);
  });
});
