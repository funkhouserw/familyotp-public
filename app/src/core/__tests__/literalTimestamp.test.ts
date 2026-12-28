import { describe, expect, it } from "vitest";
import { randomBytes, randomUuid } from "../encoding";
import {
  APPROVED_LIVE_PRESETS,
  deriveLiveCode,
  formatLiteralCodeForCopy,
  formatLiteralCodeWithTime,
  parseLiteralMessageSnippet,
  verifyLiteralCodeAtTimestamp,
  type LivePresetId
} from "../otp";

describe("literal-code copy-with-time & older-timestamp verification", () => {
  const baseSec = 1_798_099_000;

  it("round-trips copy-with-time and verification across all 8 approved live presets", () => {
    const secret = randomBytes(32);
    const scopeId = randomUuid();
    const speakerId = randomUuid();

    for (const presetId of APPROVED_LIVE_PRESETS as readonly LivePresetId[]) {
      const periodSeconds = 300 as const;
      const counter = Math.floor(baseSec / periodSeconds);
      const code = deriveLiveCode({
        secret,
        scopeId,
        speakerId,
        periodSeconds,
        presetId,
        counter
      });

      const copied = formatLiteralCodeForCopy(code);
      const snippet = formatLiteralCodeWithTime({
        code,
        unixSeconds: baseSec,
        utcOffsetMinutes: -480
      });
      const parsed = parseLiteralMessageSnippet(`Hi, here is my code:\n${snippet}`);
      expect(parsed).not.toBeNull();
      expect(parsed!.codeText).toBe(copied);
      expect(Math.abs(parsed!.unixSeconds - baseSec)).toBeLessThan(60);

      // Delivery delay: checked 2 minutes later (still matches with ±1 window grace!)
      const check = verifyLiteralCodeAtTimestamp({
        secret,
        scopeId,
        speakerId,
        presetId,
        periodSeconds,
        candidateRaw: parsed!.codeText,
        stampUnixSeconds: parsed!.unixSeconds + 120,
        nowSec: baseSec + 180
      });
      expect(check.status).toBe("matched");
    }
  });

  it("refuses future timestamps and catches wrong codes cleanly", () => {
    const secret = randomBytes(32);
    const scopeId = randomUuid();
    const speakerId = randomUuid();
    const code = deriveLiveCode({
      secret,
      scopeId,
      speakerId,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter: Math.floor(baseSec / 60)
    });

    expect(
      verifyLiteralCodeAtTimestamp({
        secret,
        scopeId,
        speakerId,
        presetId: "n_6@v1",
        periodSeconds: 60,
        candidateRaw: code.digits!,
        stampUnixSeconds: baseSec + 600,
        nowSec: baseSec
      }).status
    ).toBe("future-refused");

    const wrong = code.digits === "000000" ? "111111" : "000000";
    expect(
      verifyLiteralCodeAtTimestamp({
        secret,
        scopeId,
        speakerId,
        presetId: "n_6@v1",
        periodSeconds: 60,
        candidateRaw: wrong,
        stampUnixSeconds: baseSec,
        nowSec: baseSec + 10
      }).status
    ).toBe("no-match");
  });

  it("keeps older codes valid across window boundary and flags stale >5 min codes", () => {
    const secret = randomBytes(32);
    const scopeId = randomUuid();
    const speakerId = randomUuid();
    const sentAt = 1_798_098_960; // 7:56-ish
    const code = deriveLiveCode({
      secret,
      scopeId,
      speakerId,
      periodSeconds: 300,
      presetId: "n_6@v1",
      counter: Math.floor(sentAt / 300)
    });

    const stale = verifyLiteralCodeAtTimestamp({
      secret,
      scopeId,
      speakerId,
      presetId: "n_6@v1",
      periodSeconds: 300,
      candidateRaw: `${code.digits!.slice(0, 3)} ${code.digits!.slice(3)}`,
      stampUnixSeconds: sentAt,
      nowSec: sentAt + 1200
    });
    expect(stale.status).toBe("matched");
    expect(stale.staleWarning).toBe(true);
    expect(stale.ageLabel).toBe("20 min ago");
  });
});
