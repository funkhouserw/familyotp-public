import { describe, expect, it } from "vitest";
import {
  completeSymmetricSwapV2,
  computeDeterministicSwapV2Vector,
  createSwapOfferV2,
  decodeSwapOfferV2,
  SWAP_V2_TTL_SECONDS,
  SwapV2Error
} from "../swapV2";
import { deriveLiveCode, verifyLiveCode } from "../otp";
import { hexToBytes } from "../encoding";
import { isAllowedForPhotoImport } from "../pairing";

const NOW = 1_766_520_000; // 2025-12-23 UTC

describe("Symmetric Ephemeral X25519 Swap v2 (FOTP2. + Sentences)", () => {
  it("derives identical secret, pairId, safety words, and opposite speakerIds regardless of scan order", () => {
    const alice = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    const bob = createSwapOfferV2({ presetId: "cs_kid_3@v1", periodSeconds: 120, nowSec: NOW + 15 });

    expect(alice.qrPayload.startsWith("FOTP2.")).toBe(true);
    expect(alice.qrPayload).not.toContain("://");
    expect(isAllowedForPhotoImport(alice.qrPayload)).toBe(true);

    // Alice pastes Bob's 4 silly sentences; Bob scans Alice's QR code!
    const doneA = completeSymmetricSwapV2({
      session: alice,
      theirRaw: bob.sentencePayload,
      nowSec: NOW + 40
    });
    const doneB = completeSymmetricSwapV2({
      session: bob,
      theirRaw: alice.qrPayload,
      nowSec: NOW + 40
    });

    expect(doneA.secret).toEqual(doneB.secret);
    expect(doneA.pairId).toBe(doneB.pairId);
    expect(doneA.safetyWords).toEqual(doneB.safetyWords);
    expect(doneA.safetyWords).toHaveLength(6);
    expect(doneA.mySpeakerId).toBe(doneB.theirSpeakerId);
    expect(doneA.theirSpeakerId).toBe(doneB.mySpeakerId);
    expect(doneA.theirPresetId).toBe("cs_kid_3@v1");
    expect(doneA.theirPeriodSeconds).toBe(120);
    expect(doneB.theirPresetId).toBe("n_6@v1");
    expect(doneB.theirPeriodSeconds).toBe(60);

    // Both ephemeral private keys are permanently wiped!
    expect(alice.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
    expect(bob.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);

    // Replay blocked
    expect(() =>
      completeSymmetricSwapV2({ session: alice, theirRaw: bob.qrPayload, nowSec: NOW + 45 })
    ).toThrow(SwapV2Error);

    // Directional live code verification matches seamlessly on both phones
    const bobCode = deriveLiveCode({
      secret: doneB.secret,
      scopeId: doneB.pairId,
      speakerId: doneB.mySpeakerId,
      periodSeconds: doneB.myPeriodSeconds,
      presetId: doneB.myPresetId,
      counter: Math.floor((NOW + 60) / 120)
    });
    const checkOnAlice = verifyLiveCode({
      secret: doneA.secret,
      scopeId: doneA.pairId,
      speakerId: doneA.theirSpeakerId,
      periodSeconds: doneA.theirPeriodSeconds,
      presetId: doneA.theirPresetId,
      candidateCanonical: bobCode.canonical,
      nowSec: NOW + 60
    });
    expect(checkOnAlice.matched).toBe(true);
  });

  it("rejects self-scan, expired offers, future clock skew, and legacy FOTP1 QRs", () => {
    const s = createSwapOfferV2({ presetId: "w_2@v1", periodSeconds: 30, nowSec: NOW });

    expect(() => completeSymmetricSwapV2({ session: s, theirRaw: s.qrPayload, nowSec: NOW + 5 })).toThrow(
      /your own code/
    );
    expect(() => decodeSwapOfferV2(s.qrPayload, s.expiresAtSec + 1)).toThrow(/expired/);
    expect(() => decodeSwapOfferV2(s.qrPayload, s.createdAtSec - 300)).toThrow(/future/);
    expect(() => decodeSwapOfferV2("FOTP1.abc123", NOW)).toThrow(/older code format/);

    const other = createSwapOfferV2({ presetId: "n_4@v1", periodSeconds: 60, nowSec: NOW });
    expect(() =>
      completeSymmetricSwapV2({
        session: s,
        theirRaw: other.qrPayload,
        nowSec: s.createdAtSec + SWAP_V2_TTL_SECONDS + 10
      })
    ).toThrow(/expired/);
    expect(s.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
  });

  it("rejects tampered QR checksums and sentence typos", () => {
    const s = createSwapOfferV2({ presetId: "s_only_5@v1", periodSeconds: 300, nowSec: NOW });
    // Flip a real payload char (not base64url trailing padding bits)
    const idx = s.qrPayload.length - 3;
    const tampered = s.qrPayload.slice(0, idx) + (s.qrPayload[idx] === "A" ? "B" : "A") + s.qrPayload.slice(idx + 1);
    expect(() => decodeSwapOfferV2(tampered, NOW + 10)).toThrow(/safety check|unreadable/);

    const words = s.sentencePayload.split(" ");
    words[0] = words[0] === "Two" ? "Three" : "Two";
    expect(() => decodeSwapOfferV2(words.join(" "), NOW + 10)).toThrow(/swapped or mistyped/);
  });

  it("matches deterministic test vectors", () => {
    const res = computeDeterministicSwapV2Vector({
      presetA: "n_6@v1",
      periodA: 60,
      privA: hexToBytes("1111111111111111111111111111111111111111111111111111111111111111"),
      presetB: "c_only_5@v1",
      periodB: 30,
      privB: hexToBytes("2222222222222222222222222222222222222222222222222222222222222222"),
      nowSec: NOW
    });
    expect(res.fromA.secret).toEqual(res.fromB.secret);
    expect(res.fromA.safetyWords).toEqual(res.fromB.safetyWords);
  });
});
