/**
 * Family OTP — Silly-Sentence Encoding for Ephemeral Swap Payloads (v2, C7 & C15)
 * Pure TypeScript — zero React Native imports.
 *
 * Encodes an exact 38-byte (304-bit) public ephemeral swap payload into 4 memorable,
 * typo-checked English sentences (76 bits per sentence, 9 content words per sentence):
 *   "{Num} {Adj1} {Noun1}s {Verb} {a|an} {Adj2} {Noun2} near {Num2} {Adj3} {Noun3}s."
 *
 * Glue words ("a", "an", "the", "near", "by", "with", "and") carry zero bits.
 * Never carries a secret — ONLY the public ephemeral X25519 key + preset + period + timestamp + checksum16.
 */

import {
  SENTENCE_ADJS,
  SENTENCE_NOUNS,
  SENTENCE_NUMS,
  SENTENCE_VERBS
} from "./sentencesData";

export const SENTENCE_PAYLOAD_BYTES = 38;
export const SENTENCES_COUNT = 4;
export const BITS_PER_SENTENCE = 76;
export const CONTENT_WORDS_PER_SENTENCE = 9;
export const TOTAL_CONTENT_WORDS = SENTENCES_COUNT * CONTENT_WORDS_PER_SENTENCE; // 36

type SlotKind = "num" | "adj" | "noun-plural" | "noun-singular" | "verb";

const SENTENCE_TEMPLATE: readonly { kind: SlotKind; bits: number }[] = [
  { kind: "num", bits: 5 },
  { kind: "adj", bits: 9 },
  { kind: "noun-plural", bits: 10 },
  { kind: "verb", bits: 9 },
  { kind: "adj", bits: 9 },
  { kind: "noun-singular", bits: 10 },
  { kind: "num", bits: 5 },
  { kind: "adj", bits: 9 },
  { kind: "noun-plural", bits: 10 }
] as const;

const GLUE_WORDS = new Set(["a", "an", "the", "near", "by", "with", "and"]);

function listForKind(kind: SlotKind): readonly string[] {
  switch (kind) {
    case "num":
      return SENTENCE_NUMS;
    case "adj":
      return SENTENCE_ADJS;
    case "verb":
      return SENTENCE_VERBS;
    case "noun-plural":
    case "noun-singular":
      return SENTENCE_NOUNS;
  }
}

const INDEX_MAPS: Record<"num" | "adj" | "verb" | "noun", Map<string, number>> = {
  num: new Map(SENTENCE_NUMS.map((w, i) => [w, i])),
  adj: new Map(SENTENCE_ADJS.map((w, i) => [w, i])),
  verb: new Map(SENTENCE_VERBS.map((w, i) => [w, i])),
  noun: new Map(SENTENCE_NOUNS.map((w, i) => [w, i]))
};

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function articleFor(word: string): "a" | "an" {
  return /^(?:[aeiou]|honest|honor|hour)/.test(word) ? "an" : "a";
}

function bytesToBits(bytes: Uint8Array): number[] {
  const bits: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    for (let b = 7; b >= 0; b--) {
      bits.push((bytes[i] >> b) & 1);
    }
  }
  return bits;
}

function bitsToBytes(bits: number[], byteLength: number): Uint8Array {
  const out = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | (bits[i * 8 + b] ?? 0);
    }
    out[i] = val;
  }
  return out;
}

function readBits(bits: number[], offset: number, width: number): number {
  let val = 0;
  for (let i = 0; i < width; i++) {
    val = (val << 1) | (bits[offset + i] ?? 0);
  }
  return val;
}

function writeBits(bits: number[], val: number, width: number): void {
  for (let i = width - 1; i >= 0; i--) {
    bits.push((val >> i) & 1);
  }
}

export function encodeBytesToSentences(bytes: Uint8Array): string {
  if (!(bytes instanceof Uint8Array) || bytes.length !== SENTENCE_PAYLOAD_BYTES) {
    throw new Error(`Expected exactly ${SENTENCE_PAYLOAD_BYTES} bytes for sentence encoding`);
  }
  const bits = bytesToBits(bytes);
  let bitPos = 0;
  const sentences: string[] = [];

  for (let s = 0; s < SENTENCES_COUNT; s++) {
    const num1 = SENTENCE_NUMS[readBits(bits, bitPos, 5)]; bitPos += 5;
    const adj1 = SENTENCE_ADJS[readBits(bits, bitPos, 9)]; bitPos += 9;
    const noun1 = SENTENCE_NOUNS[readBits(bits, bitPos, 10)]; bitPos += 10;
    const verb = SENTENCE_VERBS[readBits(bits, bitPos, 9)]; bitPos += 9;
    const adj2 = SENTENCE_ADJS[readBits(bits, bitPos, 9)]; bitPos += 9;
    const noun2 = SENTENCE_NOUNS[readBits(bits, bitPos, 10)]; bitPos += 10;
    const num2 = SENTENCE_NUMS[readBits(bits, bitPos, 5)]; bitPos += 5;
    const adj3 = SENTENCE_ADJS[readBits(bits, bitPos, 9)]; bitPos += 9;
    const noun3 = SENTENCE_NOUNS[readBits(bits, bitPos, 10)]; bitPos += 10;

    sentences.push(
      `${capitalize(num1)} ${adj1} ${noun1}s ${verb} ${articleFor(adj2)} ${adj2} ${noun2} near ${num2} ${adj3} ${noun3}s.`
    );
  }

  return sentences.join(" ");
}

function tokenizeContentWords(text: string): string[] {
  const rawTokens = text
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return rawTokens.filter((tok) => !GLUE_WORDS.has(tok));
}

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function closestWords(word: string, kind: SlotKind, limit = 3): string[] {
  const list = listForKind(kind);
  const target = kind === "noun-plural" && word.endsWith("s") && word.length > 3 ? word.slice(0, -1) : word;
  if (target.length === 0 || target.length > 24) return [];
  const maxDist = Math.min(3, Math.max(2, Math.floor(target.length / 2)));
  const scored = list
    .map((candidate) => ({ candidate, dist: editDistance(target, candidate) }))
    .filter((x) => x.dist <= maxDist)
    .sort((a, b) => a.dist - b.dist || a.candidate.localeCompare(b.candidate));
  return scored.slice(0, limit).map((x) => (kind === "noun-plural" ? `${x.candidate}s` : x.candidate));
}

export type DecodeSentencesResult =
  | { ok: true; bytes: Uint8Array }
  | {
      ok: false;
      error: string;
      badWord?: string;
      badPosition?: number;
      suggestions?: string[];
    };

export function decodeSentencesToBytes(text: string): DecodeSentencesResult {
  const tokens = tokenizeContentWords(text);
  if (tokens.length === 0) {
    return { ok: false, error: "Paste the 4 sentences they sent you." };
  }

  const bits: number[] = [];
  for (let i = 0; i < Math.min(tokens.length, TOTAL_CONTENT_WORDS); i++) {
    const token = tokens[i];
    const slot = SENTENCE_TEMPLATE[i % CONTENT_WORDS_PER_SENTENCE];
    let idx: number | undefined;

    if (slot.kind === "num") idx = INDEX_MAPS.num.get(token);
    else if (slot.kind === "adj") idx = INDEX_MAPS.adj.get(token);
    else if (slot.kind === "verb") idx = INDEX_MAPS.verb.get(token);
    else if (slot.kind === "noun-singular") idx = INDEX_MAPS.noun.get(token);
    else {
      // noun-plural: accept exact "word" + "s", or bare singular if someone dropped the trailing s
      const stem = token.endsWith("s") ? token.slice(0, -1) : token;
      idx = INDEX_MAPS.noun.get(stem);
      if (idx === undefined) idx = INDEX_MAPS.noun.get(token);
    }

    if (idx === undefined) {
      const suggestions = closestWords(token, slot.kind, 3);
      const hint = suggestions.length
        ? ` Did you mean ${suggestions.map((s) => `"${s}"`).join(" or ")}?`
        : "";
      return {
        ok: false,
        error: `Word ${i + 1} "${token}" isn’t recognized.${hint}`,
        badWord: token,
        badPosition: i + 1,
        suggestions
      };
    }

    writeBits(bits, idx, slot.bits);
  }

  if (tokens.length < TOTAL_CONTENT_WORDS) {
    const remaining = TOTAL_CONTENT_WORDS - tokens.length;
    return {
      ok: false,
      error: `Missing ${remaining} word${remaining === 1 ? "" : "s"} — paste all 4 sentences.`
    };
  }
  if (tokens.length > TOTAL_CONTENT_WORDS) {
    return {
      ok: false,
      error: `Too many words (${tokens.length} found; expected ${TOTAL_CONTENT_WORDS}). Check for extra text.`
    };
  }

  return { ok: true, bytes: bitsToBytes(bits, SENTENCE_PAYLOAD_BYTES) };
}

/**
 * Returns slot-aware word completions for the word currently being typed.
 */
export function suggestSentenceWords(partialText: string, limit = 5): string[] {
  const trailingSpace = /\s$/.test(partialText);
  const rawTokens = partialText
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  if (rawTokens.length === 0) {
    return SENTENCE_NUMS.slice(0, limit);
  }

  const completedTokens = trailingSpace ? rawTokens : rawTokens.slice(0, -1);
  const prefix = trailingSpace ? "" : rawTokens[rawTokens.length - 1];
  const contentCount = completedTokens.filter((t) => !GLUE_WORDS.has(t)).length;
  if (contentCount >= TOTAL_CONTENT_WORDS) return [];

  const slot = SENTENCE_TEMPLATE[contentCount % CONTENT_WORDS_PER_SENTENCE];
  const list = listForKind(slot.kind);
  const matches: string[] = [];
  for (const w of list) {
    const rendered = slot.kind === "noun-plural" ? `${w}s` : w;
    if (!prefix || rendered.startsWith(prefix) || w.startsWith(prefix)) {
      matches.push(rendered);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

/** Quick heuristic to decide whether free text looks like a sentence swap rather than a QR string. */
export function looksLikeSentencePayload(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("FOTP")) return false;
  const words = tokenizeContentWords(trimmed);
  return words.length >= 6;
}
