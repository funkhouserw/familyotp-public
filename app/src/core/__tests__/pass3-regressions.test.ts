import { describe, expect, it, beforeEach } from "vitest";
import {
  exportFailures,
  failedLately,
  forgetEverything,
  forgetFailure,
  hydrateFailures,
  missedLately,
  REMEMBER_SECONDS,
  rememberFailure,
  rememberMiss
} from "../../app/views/checking/failures";
import { createSwapOfferV2, decodeSwapOfferV2 } from "../swapV2";

describe("Pass 3 regression tests", () => {
  beforeEach(() => {
    forgetEverything();
  });

  it("failures.ts persists across simulated app kill and survives contact rename via personId", () => {
    const t0 = 1_760_000_000;
    expect(rememberMiss("Maya", t0, "pair-maya-1")).toBe("one-left");
    expect(missedLately("Maya Renamed", t0 + 10, "pair-maya-1")).toBe(true);

    // Simulate app force-quit & cold start
    const saved = exportFailures(t0 + 10);
    forgetEverything();
    expect(missedLately("Maya", t0 + 10, "pair-maya-1")).toBe(false);

    hydrateFailures(saved.recentFailures, saved.recentMisses);
    expect(missedLately("Maya Renamed", t0 + 20, "pair-maya-1")).toBe(true);
    expect(rememberMiss("Maya Renamed", t0 + 20, "pair-maya-1")).toBe("hang-up");
    expect(failedLately("Maya Renamed", t0 + 30, "pair-maya-1")).toBe(true);

    // Export prunes entries older than REMEMBER_SECONDS
    const pruned = exportFailures(t0 + 20 + REMEMBER_SECONDS + 1);
    expect(Object.keys(pruned.recentFailures)).toHaveLength(0);
    expect(Object.keys(pruned.recentMisses)).toHaveLength(0);

    // Explicit match clears both name and personId
    rememberFailure("Ben", t0, "pair-ben-1");
    forgetFailure("Ben", "pair-ben-1");
    expect(failedLately("Ben", t0 + 1, "pair-ben-1")).toBe(false);
  });

  it("decodeSwapOfferV2 extracts FOTP2 QR token or 4 sentences from shared multi-line helper text", () => {
    const nowSec = 1_760_000_000;
    const offer = createSwapOfferV2({
      presetId: "n_6@v1",
      periodSeconds: 60,
      nowSec
    });

    const multiLine = `${offer.qrPayload}\n\nOr paste these 4 sentences inside Family OTP:\n${offer.sentencePayload}`;
    const decodedQr = decodeSwapOfferV2(multiLine, nowSec + 5);
    expect(decodedQr.source).toBe("qr");
    expect(decodedQr.presetId).toBe("n_6@v1");

    const prefixedSentences = `Or paste these 4 sentences inside Family OTP:\n${offer.sentencePayload}`;
    const decodedSentences = decodeSwapOfferV2(prefixedSentences, nowSec + 5);
    expect(decodedSentences.source).toBe("sentences");
    expect(decodedSentences.presetId).toBe("n_6@v1");
  });
});
