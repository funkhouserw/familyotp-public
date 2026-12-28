import { describe, expect, it } from "vitest";
import vectors from "../test-vectors.v1.json";
import { WORDLIST_V1_SHA256 } from "../wordlist";
import { deriveAsyncStamp, deriveLiveCode, sampleIndicesUnbiased, type LivePresetId, type RefreshPeriod } from "../otp";
import { bytesToHex, hexToBytes } from "../encoding";
import { computeDeterministicRemoteSwapVector, computeUpdateMac, type UpdateSnapshot } from "../pairing";

describe("Fixed Cross-Platform Test Vectors (v1)", () => {
  const secret = hexToBytes(vectors.secretHex);

  it("matches pinned wordlist SHA-256", () => {
    expect(WORDLIST_V1_SHA256).toBe(vectors.wordlistSha256);
  });

  for (const v of vectors.liveVectors) {
    it(`live vector: ${v.presetId} (period=${v.periodSeconds}s, ts=${v.unixSeconds})`, () => {
      const code = deriveLiveCode({
        secret,
        scopeId: vectors.scopeId,
        speakerId: v.speakerId,
        periodSeconds: v.periodSeconds as RefreshPeriod,
        presetId: v.presetId as LivePresetId,
        counter: v.counter
      });
      expect(code.canonical).toBe(v.expectedCanonical);
      expect(code.spoken).toBe(v.expectedSpoken);
    });
  }

  for (const v of vectors.asyncVectors) {
    it(`async vector: ${v.digits} digits (ts=${v.unixSeconds})`, () => {
      const code = deriveAsyncStamp({
        secret,
        scopeId: vectors.scopeId,
        speakerId: v.speakerId,
        digits: v.digits as 6 | 8,
        unixSeconds: v.unixSeconds
      });
      expect(code).toBe(v.expectedDigits);
    });
  }

  it("rejection sampling discard vector", () => {
    const r = vectors.rejectionSamplingVector;
    const res = sampleIndicesUnbiased(hexToBytes(r.digest0Hex), r.alphabetSize, r.count);
    expect(res.indices).toEqual(r.expectedIndices);
    expect(res.discarded).toBe(r.expectedDiscarded);
  });

  it("digest exhaustion k=1 chaining vector", () => {
    const e = vectors.digestExhaustionVector;
    const res = sampleIndicesUnbiased(hexToBytes(e.digest0Hex), e.alphabetSize, e.count);
    expect(res.indices).toEqual(e.expectedIndices);
    expect(res.discarded).toBe(e.expectedDiscarded);
    expect(res.blocksUsed).toBe(e.expectedBlocksUsed);
  });

  it("update QR MAC vector", () => {
    const mac = computeUpdateMac(secret, vectors.updateMacVector.snapshot as UpdateSnapshot);
    expect(bytesToHex(mac)).toBe(vectors.updateMacVector.expectedMacHex);
  });

  it("remote swap X25519 + 6-word safety phrase vector", () => {
    const rv = vectors.remoteSwapVector;
    const res = computeDeterministicRemoteSwapVector({
      scopeId: rv.scopeId,
      creatorMemberId: rv.creatorMemberId,
      creatorName: rv.creatorName,
      creatorPresetId: rv.creatorPresetId as LivePresetId,
      creatorPriv: hexToBytes(rv.creatorPrivHex),
      joinerMemberId: rv.joinerMemberId,
      joinerName: rv.joinerName,
      joinerPresetId: rv.joinerPresetId as LivePresetId,
      joinerPriv: hexToBytes(rv.joinerPrivHex),
      sharedName: rv.sharedName,
      periodSeconds: rv.periodSeconds as RefreshPeriod,
      nowSec: rv.nowSec
    });
    expect(res.qr1).toBe(rv.qr1);
    expect(res.qr2).toBe(rv.qr2);
    expect(bytesToHex(res.sharedSecret)).toBe(rv.expectedSharedSecretHex);
    expect(res.safetyWords).toEqual(rv.expectedSafetyWords);
  });
});
