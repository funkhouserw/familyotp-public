import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { WORDLIST_V1, WORDLIST_V1_SHA256 } from "../wordlist";
import {
  APPROVED_LIVE_PRESETS,
  autocompleteWords,
  CANONICAL_COLOR_ORDER,
  CANONICAL_KID_COLOR_ORDER,
  CANONICAL_KID_SHAPE_ORDER,
  CANONICAL_SHAPE_ORDER,
  deriveAsyncStamp,
  deriveLiveCode,
  formatAsyncSnippet,
  generateBackupPhrases,
  getAcceptedLiveCounters,
  parseAsyncSnippet,
  sampleIndicesUnbiased,
  verifyAsyncStamp,
  verifyBackupPhrase,
  verifyLiveCode
} from "../otp";
import { hexToBytes, sanitizeDisplayName, uuidToBytes } from "../encoding";

const TEST_SECRET = hexToBytes(
  "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f"
);
const SCOPE_ID = "11111111-2222-4333-8444-555555555555";
const MOM_ID = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const MAYA_ID = "99999999-8888-4777-8666-555555555555";

describe("WORDLIST_V1 integrity", () => {
  it("contains exactly 1,024 unique sorted lowercase words matching pinned SHA-256", () => {
    expect(WORDLIST_V1.length).toBe(1024);
    expect(new Set(WORDLIST_V1).size).toBe(1024);
    const sorted = [...WORDLIST_V1].sort();
    expect(WORDLIST_V1).toEqual(sorted);
    for (const w of WORDLIST_V1) {
      expect(w).toMatch(/^[a-z]{4,7}$/);
    }
    const sha = createHash("sha256").update(WORDLIST_V1.join("\n"), "utf8").digest("hex");
    expect(sha).toBe(WORDLIST_V1_SHA256);
  });

  it("supports prefix autocomplete for backup word entry", () => {
    const matches = autocompleteWords("ma", 5);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((w) => w.startsWith("ma"))).toBe(true);
  });
});

describe("Rejection sampling & overflow chaining", () => {
  it("discards uint16 values >= floor(65536/N)*N with zero modulo bias", () => {
    // For N=10, limit=65530. 0xFFFF=65535 (discard), 0xFFFA=65530 (discard), 0xFFF9=65529 (%10=9).
    const digest = new Uint8Array(32);
    digest[0] = 0xff; digest[1] = 0xff; // 65535 discard
    digest[2] = 0xff; digest[3] = 0xfa; // 65530 discard
    digest[4] = 0xff; digest[5] = 0xf9; // 65529 -> 9
    digest[6] = 0x00; digest[7] = 0x03; // 3 -> 3
    const res = sampleIndicesUnbiased(digest, 10, 2);
    expect(res.discarded).toBe(2);
    expect(res.indices).toEqual([9, 3]);
    expect(res.blocksUsed).toBe(1);
  });

  it("chains digest_k = HMAC-SHA256(digest_0, uint32_be(k)) when digest_0 is exhausted", () => {
    // All 16 uint16 pairs in digest_0 are 0xFFFF (discarded for N=10), forcing k=1 block!
    const digest0 = new Uint8Array(32).fill(0xff);
    const res = sampleIndicesUnbiased(digest0, 10, 4);
    expect(res.discarded).toBeGreaterThanOrEqual(16);
    expect(res.blocksUsed).toBeGreaterThanOrEqual(2);
    expect(res.indices).toHaveLength(4);
    for (const i of res.indices) {
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(10);
    }
  });
});

describe("Directional live codes & symmetric clock grace", () => {
  it("produces different codes for different speakers (stops direct reflection)", () => {
    const mom = deriveLiveCode({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter: 29438400
    });
    const maya = deriveLiveCode({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MAYA_ID,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter: 29438400
    });
    expect(mom.digits).not.toBe(maya.digits);
  });

  it("rejects weak unapproved presets (cs_kid_2, c_only_3, c_only_4)", () => {
    for (const bad of ["cs_kid_2@v1", "c_only_3@v1", "c_only_4@v1", "async_n6@v1"]) {
      expect(() =>
        deriveLiveCode({
          secret: TEST_SECRET,
          scopeId: SCOPE_ID,
          speakerId: MOM_ID,
          periodSeconds: 60,
          presetId: bad as any,
          counter: 100
        })
      ).toThrow();
    }
    expect(APPROVED_LIVE_PRESETS).not.toContain("cs_kid_2@v1");
  });

  it("accepts at most 2 windows symmetrically at edges (speaker ahead OR behind)", () => {
    // period=60s -> edge=15s
    expect(getAcceptedLiveCounters(600 + 5, 60)).toEqual([9, 10]); // behind edge
    expect(getAcceptedLiveCounters(600 + 30, 60)).toEqual([10]);   // middle (1x)
    expect(getAcceptedLiveCounters(600 + 55, 60)).toEqual([10, 11]); // ahead edge
    // period=30s -> edge=5s
    expect(getAcceptedLiveCounters(300 + 2, 30)).toEqual([9, 10]);
    expect(getAcceptedLiveCounters(300 + 15, 30)).toEqual([10]);
    expect(getAcceptedLiveCounters(300 + 28, 30)).toEqual([10, 11]);
  });

  it("verifies speaker 10s ahead at verifier offset 52s (T+1 accepted)", () => {
    const t = 1_766_400_000; // divisible by 60
    const aheadCode = deriveLiveCode({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      periodSeconds: 60,
      presetId: "cs_kid_3@v1",
      counter: Math.floor(t / 60) + 1
    });
    const check = verifyLiveCode({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      periodSeconds: 60,
      presetId: "cs_kid_3@v1",
      candidateCanonical: aheadCode.canonical,
      nowSec: t + 52
    });
    expect(check.matched).toBe(true);
  });

  it("uuidToBytes rejects malformed UUIDs", () => {
    expect(() => uuidToBytes("not-a-uuid")).toThrow();
    expect(uuidToBytes(SCOPE_ID).length).toBe(16);
  });

  it("pins canonical symbol orders inside core (UI palette reordering cannot shift codes)", () => {
    expect(CANONICAL_KID_COLOR_ORDER).toEqual(["red", "blue", "yellow", "green"]);
    expect(CANONICAL_COLOR_ORDER).toEqual(["red", "blue", "yellow", "green", "orange", "black"]);
    expect(CANONICAL_KID_SHAPE_ORDER).toEqual(["circle", "square", "triangle", "star"]);
    expect(CANONICAL_SHAPE_ORDER).toEqual(["circle", "square", "triangle", "star", "heart", "diamond"]);
  });

  it("strips invisible Unicode format & bidi override spoofing characters from display names", () => {
    expect(sanitizeDisplayName("Mom\u200B\u202E")).toBe("Mom");
    expect(() => sanitizeDisplayName("\u200B\uFEFF")).toThrow();
  });

  it("rejects impossible calendar dates in parseAsyncSnippet (no rollover)", () => {
    expect(parseAsyncSnippet("Family OTP (Smiths · Sarah): 185 728 — 2026-13-45 27:88 -08:00")).toBeNull();
    expect(parseAsyncSnippet("Family OTP (Smiths · Sarah): 185 728 — 2026-02-30 12:00 -08:00")).toBeNull();
  });
});

describe("Async message stamps (domain-separated, numeric offset, stale warning)", () => {
  it("never collides with live 6-digit code for the same minute", () => {
    const ts = 1_766_400_000;
    const live = deriveLiveCode({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter: Math.floor(ts / 60)
    }).digits;
    const asyncCode = deriveAsyncStamp({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      digits: 6,
      unixSeconds: ts
    });
    expect(asyncCode).not.toBe(live);
  });

  it("formats and parses numeric UTC offset snippets cleanly", () => {
    const ts = Math.floor(Date.UTC(2026, 11, 22, 20, 5) / 1000); // 12:05 -08:00
    const code = deriveAsyncStamp({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      digits: 6,
      unixSeconds: ts
    });
    const snippet = formatAsyncSnippet({
      sharedName: "Smiths",
      speakerName: "Sarah",
      code,
      unixSeconds: ts,
      utcOffsetMinutes: -480
    });
    expect(snippet).toContain("-08:00");
    expect(snippet).not.toContain("PST");
    const parsed = parseAsyncSnippet(snippet);
    expect(parsed).not.toBeNull();
    expect(parsed!.claimedSharedName).toBe("Smiths");
    expect(parsed!.unixSeconds).toBe(ts);

    const fresh = verifyAsyncStamp({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      candidateDigits: parsed!.digits,
      stampUnixSeconds: parsed!.unixSeconds,
      nowSec: ts + 180
    });
    expect(fresh.status).toBe("matched");
    expect(fresh.staleWarning).toBe(false);

    const stale = verifyAsyncStamp({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      candidateDigits: parsed!.digits,
      stampUnixSeconds: parsed!.unixSeconds,
      nowSec: ts + 3600 * 14
    });
    expect(stale.status).toBe("matched");
    expect(stale.staleWarning).toBe(true);
    expect(stale.ageLabel).toContain("hours ago");

    const future = verifyAsyncStamp({
      secret: TEST_SECRET,
      scopeId: SCOPE_ID,
      speakerId: MOM_ID,
      candidateDigits: parsed!.digits,
      stampUnixSeconds: parsed!.unixSeconds,
      nowSec: ts - 600
    });
    expect(future.status).toBe("future-refused");
  });
});

describe("Per-speaker backup phrases", () => {
  it("generates 4-word & 6-digit phrases and rejects burned slots", () => {
    const words = generateBackupPhrases("words4", 3);
    expect(words).toHaveLength(3);
    expect(words[0].phrase.split(" ")).toHaveLength(4);
    const hit = verifyBackupPhrase(words, words[1].phrase);
    expect(hit).toEqual({ matched: true, matchedSlot: 2 });
    const afterBurn = words.map((s) => (s.slot === 2 ? { ...s, burned: true } : s));
    expect(verifyBackupPhrase(afterBurn, words[1].phrase).matched).toBe(false);

    const digits = generateBackupPhrases("digits6", 3);
    expect(digits[0].phrase).toMatch(/^\d{6}$/);
    expect(verifyBackupPhrase(digits, `${digits[0].phrase.slice(0, 3)} ${digits[0].phrase.slice(3)}`).matched).toBe(true);
  });
});
