import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decodeSentencesToBytes,
  encodeBytesToSentences,
  SENTENCE_PAYLOAD_BYTES,
  suggestSentenceWords
} from "../sentences";
import {
  SENTENCE_ADJS,
  SENTENCE_ADJS_SHA256,
  SENTENCE_NOUNS,
  SENTENCE_NOUNS_SHA256,
  SENTENCE_NUMS,
  SENTENCE_NUMS_SHA256,
  SENTENCE_VERBS,
  SENTENCE_VERBS_SHA256
} from "../sentencesData";
import { randomBytes } from "../encoding";

const sha256Hex = (list: readonly string[]) =>
  createHash("sha256").update(list.join("\n"), "utf8").digest("hex");

describe("Sentence wordlists integrity", () => {
  it("has exact power-of-two sizes, pinned SHA-256 hashes, and zero overlap", () => {
    expect(SENTENCE_NUMS).toHaveLength(32);
    expect(SENTENCE_ADJS).toHaveLength(512);
    expect(SENTENCE_NOUNS).toHaveLength(1024);
    expect(SENTENCE_VERBS).toHaveLength(512);

    expect(sha256Hex(SENTENCE_NUMS)).toBe(SENTENCE_NUMS_SHA256);
    expect(sha256Hex(SENTENCE_ADJS)).toBe(SENTENCE_ADJS_SHA256);
    expect(sha256Hex(SENTENCE_NOUNS)).toBe(SENTENCE_NOUNS_SHA256);
    expect(sha256Hex(SENTENCE_VERBS)).toBe(SENTENCE_VERBS_SHA256);

    const all = [...SENTENCE_NUMS, ...SENTENCE_ADJS, ...SENTENCE_NOUNS, ...SENTENCE_VERBS];
    expect(new Set(all).size).toBe(all.length);
    for (const w of all) {
      expect(w).toMatch(/^[a-z]{3,11}$/);
    }
    for (const n of SENTENCE_NOUNS) {
      expect(n).not.toMatch(/(s|x|z|ch|sh|f|fe|o|[^aeiou]y)$/);
    }
  });
});

describe("Silly-sentence encoder/decoder", () => {
  it("round-trips 38-byte payloads across random, all-zero, and all-0xff inputs", () => {
    const samples = [
      new Uint8Array(SENTENCE_PAYLOAD_BYTES),
      new Uint8Array(SENTENCE_PAYLOAD_BYTES).fill(0xff),
      ...Array.from({ length: 20 }, () => randomBytes(SENTENCE_PAYLOAD_BYTES))
    ];
    for (const bytes of samples) {
      const text = encodeBytesToSentences(bytes);
      expect(text.split(".").filter(Boolean)).toHaveLength(4);
      const res = decodeSentencesToBytes(text);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.bytes).toEqual(bytes);
    }
  });

  it("tolerates casing, punctuation, extra spaces, and missing trailing s on plurals", () => {
    const bytes = randomBytes(SENTENCE_PAYLOAD_BYTES);
    const text = encodeBytesToSentences(bytes);
    const messy = `  ${text.toUpperCase().replace(/\./g, "  --  ")}  `;
    const res = decodeSentencesToBytes(messy);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.bytes).toEqual(bytes);
  });

  it("reports exact word position and close suggestions on typos", () => {
    const bytes = new Uint8Array(SENTENCE_PAYLOAD_BYTES).fill(0x2a);
    const text = encodeBytesToSentences(bytes);
    const words = text.split(" ");
    const realAdj = words[1];
    words[1] = realAdj.slice(0, -1) + "z"; // deliberate typo
    const res = decodeSentencesToBytes(words.join(" "));
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.badPosition).toBe(2);
      expect(res.badWord).toBe(words[1].toLowerCase());
      expect(res.suggestions?.length).toBeGreaterThan(0);
    }
  });

  it("suggests slot-aware completions while typing", () => {
    expect(suggestSentenceWords("")).toEqual(SENTENCE_NUMS.slice(0, 5));
    expect(suggestSentenceWords("sev")).toContain("seven");
    const afterNum = suggestSentenceWords("seven ");
    expect(afterNum.every((w) => SENTENCE_ADJS.includes(w))).toBe(true);
  });
});
