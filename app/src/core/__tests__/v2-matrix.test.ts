import { describe, expect, it } from "vitest";
import { ALLOWED_PERIODS, APPROVED_LIVE_PRESETS, type LivePresetId } from "../otp";
import { completeSymmetricSwapV2, createSwapOfferV2, decodeSwapOfferV2 } from "../swapV2";
import { createMoveReceiverSessionV2, decryptMoveBundleV2, encryptMoveBundleV2 } from "../moveV2";
import { decodeSentencesToBytes, encodeBytesToSentences, SENTENCE_PAYLOAD_BYTES } from "../sentences";
import { randomBytes } from "../encoding";

const NOW = 1_766_520_000;

describe("v2 exhaustive matrix & tamper tests", () => {
  it("round-trips all 8 live presets x all 4 refresh periods (32 combinations) via BOTH QR and silly sentences", () => {
    for (const presetId of APPROVED_LIVE_PRESETS as readonly LivePresetId[]) {
      for (const periodSeconds of ALLOWED_PERIODS) {
        const a = createSwapOfferV2({ presetId, periodSeconds, nowSec: NOW });
        const b = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });

        const decQr = decodeSwapOfferV2(a.qrPayload, NOW + 30);
        expect(decQr.presetId).toBe(presetId);
        expect(decQr.periodSeconds).toBe(periodSeconds);
        expect(decQr.source).toBe("qr");

        const decSent = decodeSwapOfferV2(a.sentencePayload, NOW + 30);
        expect(decSent.presetId).toBe(presetId);
        expect(decSent.periodSeconds).toBe(periodSeconds);
        expect(decSent.source).toBe("sentences");

        const doneA = completeSymmetricSwapV2({ session: a, theirRaw: b.sentencePayload, nowSec: NOW + 30 });
        const doneB = completeSymmetricSwapV2({ session: b, theirRaw: a.qrPayload, nowSec: NOW + 30 });
        expect(doneA.secret).toEqual(doneB.secret);
        expect(doneA.safetyWords).toEqual(doneB.safetyWords);
      }
    }
  });

  it("rejects missing, truncated, or extra sentence words with clear error text", () => {
    const bytes = randomBytes(SENTENCE_PAYLOAD_BYTES);
    const full = encodeBytesToSentences(bytes);
    const words = full.split(" ");

    const short = decodeSentencesToBytes(words.slice(0, 12).join(" "));
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.error).toMatch(/Missing/);

    const extra = decodeSentencesToBytes(`${full} extra`);
    expect(extra.ok).toBe(false);
    if (!extra.ok) expect(extra.error).toMatch(/Too many|isn’t recognized/);
  });

  it("rejects missing chunks and tampered Move v2 ciphertext", () => {
    const r = createMoveReceiverSessionV2();
    const enc = encryptMoveBundleV2(JSON.stringify({ x: "a".repeat(200) }), r.initQr, 60);
    expect(enc.parts.length).toBeGreaterThan(2);

    // Missing chunk
    expect(() => decryptMoveBundleV2(enc.parts.slice(0, -1), r)).toThrow(/Missing/);

    // Tampered chunk fails checksum before decryption
    const part0 = enc.parts[0];
    const idx = Math.floor(part0.length / 2);
    const badPart0 = part0.slice(0, idx) + (part0[idx] === "A" ? "B" : "A") + part0.slice(idx + 1);
    expect(() => decryptMoveBundleV2([badPart0, ...enc.parts.slice(1)], r)).toThrow();
  });
});
