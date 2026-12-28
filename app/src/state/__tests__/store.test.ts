import { describe, expect, it } from "vitest";
import {
  getPinLockoutSeconds,
  hashParentPin,
  MAX_PINS,
  recordRetryAttempt,
  removeFolderFromMeta,
  togglePinInMeta,
  verifyParentPinHash
} from "../storeHelpers";
import { EMPTY_METADATA, type StoredMetadata } from "../../storage/vault";
import { randomUuid } from "../../core/encoding";

function makeMetaWithScopes(count: number, pinnedCount = 0): StoredMetadata {
  return {
    ...structuredClone(EMPTY_METADATA),
    folders: [{ id: "f1", name: "Friends" }],
    scopes: Array.from({ length: count }, (_, i) => ({
      id: randomUuid(),
      kind: "group",
      sharedName: `Group ${i}`,
      folderId: "f1",
      pinned: i < pinnedCount,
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
    }))
  };
}

describe("Store invariants", () => {
  it("caps pinned cards at 4", () => {
    const meta = makeMetaWithScopes(5, MAX_PINS);
    const res = togglePinInMeta(meta, meta.scopes[4].id);
    expect(res.limited).toBe(true);
    expect(res.meta.scopes.filter((s) => s.pinned)).toHaveLength(MAX_PINS);

    const unpin = togglePinInMeta(meta, meta.scopes[0].id);
    expect(unpin.limited).toBe(false);
    expect(unpin.meta.scopes.filter((s) => s.pinned)).toHaveLength(MAX_PINS - 1);
  });

  it("deleting a folder moves items to Unfiled without deleting pairings", () => {
    const meta = makeMetaWithScopes(3);
    const cleaned = removeFolderFromMeta(meta, "f1");
    expect(cleaned.folders).toHaveLength(0);
    expect(cleaned.scopes).toHaveLength(3);
    expect(cleaned.scopes.every((s) => s.folderId === null)).toBe(true);
  });

  it("persists retry count per window (1 initial + 1 retry = locked)", () => {
    const meta = makeMetaWithScopes(1);
    const scopeId = meta.scopes[0].id;
    const speakerId = randomUuid();
    const first = recordRetryAttempt(meta, scopeId, speakerId, 100);
    expect(first.lockedOut).toBe(false);
    expect(first.retriesLeft).toBe(1);
    const second = recordRetryAttempt(first.meta, scopeId, speakerId, 100);
    expect(second.lockedOut).toBe(true);
    expect(second.retriesLeft).toBe(0);
    // Different window starts fresh
    const nextWin = recordRetryAttempt(second.meta, scopeId, speakerId, 101);
    expect(nextWin.retriesLeft).toBe(1);
  });

  it("hashes Parent PIN with salt and enforces increasing backoff delays", () => {
    const h = hashParentPin("1234");
    expect(verifyParentPinHash("1234", h)).toBe(true);
    expect(verifyParentPinHash("9999", h)).toBe(false);
    expect(getPinLockoutSeconds(1)).toBe(0);
    expect(getPinLockoutSeconds(2)).toBe(0);
    expect(getPinLockoutSeconds(3)).toBe(5);
    expect(getPinLockoutSeconds(4)).toBe(15);
    expect(getPinLockoutSeconds(5)).toBe(30);
    expect(getPinLockoutSeconds(6)).toBe(60);
  });

  it("verifyAsyncStampAcrossScopes handles bad-format, future-refused, staleWarning, no-scope, and parenthetical names", async () => {
    const { verifyAsyncStampAcrossScopes } = await import("../storeHelpers");
    const { deriveAsyncStamp, formatAsyncSnippet } = await import("../../core/otp");
    const nowSec = 1_760_000_000;
    const secret = new Uint8Array(32).fill(0x2a);
    const scopeId = randomUuid();
    const myId = randomUuid();
    const momId = randomUuid();
    const scopes: StoredMetadata["scopes"] = [
      {
        id: scopeId,
        kind: "group",
        sharedName: "Smiths",
        folderId: null,
        pinned: true,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: myId,
        avatarBg: "#0A66FF",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: myId, name: "Alex", presetId: "n_6@v1" },
          { memberId: momId, name: "Mom (Sarah)", presetId: "n_6@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      }
    ];
    const getSec = async (id: string) => (id === scopeId ? secret : null);

    expect(
      (await verifyAsyncStampAcrossScopes({ pasted: "not a stamp", scopes, getScopeSecret: getSec, nowSec })).status
    ).toBe("bad-format");

    const futureCode = deriveAsyncStamp({ secret, scopeId, speakerId: momId, digits: 6, unixSeconds: nowSec + 3600 });
    const futureSnippet = formatAsyncSnippet({
      sharedName: "Smiths",
      speakerName: "Mom (Sarah)",
      code: futureCode,
      unixSeconds: nowSec + 3600,
      utcOffsetMinutes: 0
    });
    expect(
      (await verifyAsyncStampAcrossScopes({ pasted: futureSnippet, scopes, getScopeSecret: getSec, nowSec })).status
    ).toBe("future-refused");

    const staleTime = nowSec - 2 * 3600;
    const staleCode = deriveAsyncStamp({ secret, scopeId, speakerId: momId, digits: 6, unixSeconds: staleTime });
    const staleSnippet = formatAsyncSnippet({
      sharedName: "Smiths",
      speakerName: "Mom (Sarah)",
      code: staleCode,
      unixSeconds: staleTime,
      utcOffsetMinutes: -480
    });
    const staleRes = await verifyAsyncStampAcrossScopes({ pasted: staleSnippet, scopes, getScopeSecret: getSec, nowSec });
    expect(staleRes.status).toBe("matched");
    if (staleRes.status === "matched") {
      expect(staleRes.staleWarning).toBe(true);
      expect(staleRes.sharedName).toBe("Smiths");
    }

    const noScopeSnippet = formatAsyncSnippet({
      sharedName: "Unknown Circle",
      speakerName: "Mom (Sarah)",
      code: staleCode,
      unixSeconds: nowSec,
      utcOffsetMinutes: 0
    });
    expect(
      (await verifyAsyncStampAcrossScopes({ pasted: noScopeSnippet, scopes, getScopeSecret: getSec, nowSec })).status
    ).toBe("no-scope");
  });
});
