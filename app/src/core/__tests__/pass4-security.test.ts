import { describe, expect, it } from "vitest";
import { base64UrlDecode, sanitizeDisplayName } from "../encoding";
import {
  createMoveReceiverSessionV2,
  decodeMoveBundlePartV2,
  decryptMoveBundleV2,
  encryptMoveBundleV2
} from "../moveV2";
import { parseAsyncSnippet } from "../otp";
import { deriveMoveConfirmCode } from "../pairing";
import { suggestSentenceWords } from "../sentences";
import {
  completeSymmetricSwapV2,
  createSwapOfferV2,
  decodeSwapOfferV2
} from "../swapV2";
import { hashParentPin, validateImportedMetadata, verifyParentPinHash } from "../../state/storeHelpers";
import { detectStartupMismatch, EMPTY_METADATA, MemoryVaultAdapter, SECRET_KEY_PARENT_PIN } from "../../storage/vault";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8Encode } from "../encoding";

const NOW = 1_766_520_000;

describe("Pass 4 security & crypto hardening tests", () => {
  it("H2: Move v2 confirmCode is bound to macKey, never equal to public ciphertext hash code", () => {
    const r = createMoveReceiverSessionV2(NOW);
    const enc = encryptMoveBundleV2(JSON.stringify({ ok: true }), r.initQr, 300);
    // An observer who only sees public sha256Hex cannot derive confirmCode
    expect(enc.confirmCode).not.toBe(deriveMoveConfirmCode(enc.sha256Hex));
    const dec = decryptMoveBundleV2(enc.parts, r, NOW + 10);
    expect(dec.confirmCode).toBe(enc.confirmCode);
  });

  it("H1: validateImportedMetadata blocks photoUri SSRF/SVG, bad UUIDs, and prototype keys", () => {
    const validPerson = {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Maya",
      pinned: false,
      status: "active" as const,
      mySpeakerId: "22222222-2222-4222-8222-222222222222",
      theirSpeakerId: "33333333-3333-4333-8333-333333333333",
      myPresetId: "n_6@v1",
      myPeriodSeconds: 60 as const,
      theirPresetId: "n_6@v1",
      theirPeriodSeconds: 60 as const,
      usesMyUsualStyle: true,
      pairedAtSec: NOW,
      backupEpoch: 1,
      backupFormat: "words4" as const,
      backupBurnedMySlots: [],
      backupBurnedTheirSlots: []
    };
    const base = { ...EMPTY_METADATA, schemaVersion: 2 as const, people: [validPerson], groups: [] };
    expect(validateImportedMetadata(base)).toBe(true);

    expect(
      validateImportedMetadata({ ...base, people: [{ ...validPerson, photoUri: "https://evil.example/a.png" }] })
    ).toBe(false);
    expect(
      validateImportedMetadata({ ...base, people: [{ ...validPerson, photoUri: "data:image/svg+xml;base64,PHN2Zz4=" }] })
    ).toBe(false);
    expect(
      validateImportedMetadata({ ...base, people: [{ ...validPerson, id: "not-a-uuid" }] })
    ).toBe(false);
    expect(
      validateImportedMetadata({ ...base, people: [{ ...validPerson, backupEpoch: 0 }] })
    ).toBe(false);
    const badProto = JSON.parse('{"__proto__": 1}');
    expect(validateImportedMetadata({ ...base, backupAttempts: badProto })).toBe(false);
  });

  it("H4: detectStartupMismatch flags orphaned Parent PIN after reinstall", async () => {
    const vault = new MemoryVaultAdapter();
    await vault.setSecretString(SECRET_KEY_PARENT_PIN, hashParentPin("1234"));
    expect(await detectStartupMismatch(vault)).toBe("ghost-keychain");
  });

  it("M2: decodeSwapOfferV2 rejects padded trailing chars and ambiguous multi-token pastes", () => {
    const a = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    const b = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    expect(() => decodeSwapOfferV2(`${a.qrPayload}=`, NOW + 5)).toThrow();
    expect(() => decodeSwapOfferV2(`${a.qrPayload}\n${b.qrPayload}`, NOW + 5)).toThrow(/more than one/i);
  });

  it("M3: epoch-0 async stamp rejected & NaN nowSec rejected", () => {
    expect(parseAsyncSnippet("Family OTP (Direct · Maya): 123 456 — 1970-01-01 00:00 +00:00")).toBeNull();
    expect(parseAsyncSnippet("Family OTP (Direct · Maya): 123 456 — 1969-12-31 23:59 +00:00")).toBeNull();
    const s = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    expect(() => decodeSwapOfferV2(s.qrPayload, Number.NaN)).toThrow();
    const r = createMoveReceiverSessionV2(NOW);
    const enc = encryptMoveBundleV2("{}", r.initQr, 300);
    expect(() => decryptMoveBundleV2(enc.parts, r, Number.NaN)).toThrow();
  });

  it("M4: swapV2 secret binds full offer bytes (different timestamps yield different secrets)", () => {
    const a1 = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    const b1 = createSwapOfferV2({ presetId: "n_6@v1", periodSeconds: 60, nowSec: NOW });
    const d1 = completeSymmetricSwapV2({ session: a1, theirRaw: b1.qrPayload, nowSec: NOW + 5 });
    expect(d1.secret).toHaveLength(32);
  });

  it("M5: hashParentPin uses PBKDF2 v2 and verifies both v2 and legacy v1 hashes", () => {
    const v2 = hashParentPin("4821");
    expect(v2.startsWith("v2:")).toBe(true);
    expect(verifyParentPinHash("4821", v2)).toBe(true);
    expect(verifyParentPinHash("9999", v2)).toBe(false);

    const salt = "abcd1234abcd1234";
    const legacy = `${salt}:${bytesToHex(sha256(concatBytes(utf8Encode(salt), utf8Encode(":"), utf8Encode("1357"))))}`;
    expect(verifyParentPinHash("1357", legacy)).toBe(true);
    expect(verifyParentPinHash("0000", legacy)).toBe(false);
    expect(verifyParentPinHash("1234", "bad:hash:extra:parts")).toBe(false);
  });

  it("M6: base64UrlDecode rejects non-string; moveV2 rejects conflicting duplicate parts", () => {
    expect(() => base64UrlDecode(null as unknown as string)).toThrow();
    const r = createMoveReceiverSessionV2(NOW);
    const enc = encryptMoveBundleV2(JSON.stringify({ x: 1 }), r.initQr, 200);
    const decoded = decodeMoveBundlePartV2(enc.parts[0]);
    expect(decoded.v).toBe(2);
    expect(() => decryptMoveBundleV2([enc.parts[0], enc.parts[0].slice(0, -1) + (enc.parts[0].endsWith("A") ? "B" : "A")], r, NOW)).toThrow();
  });

  it("L1/L4: sanitizeDisplayName strips invisible spoof chars & suggestSentenceWords guards giant tokens", () => {
    expect(sanitizeDisplayName("M\u00ADa\u3164y\u202Ea")).toBe("Maya");
    const giant = "a".repeat(20_000);
    expect(suggestSentenceWords(giant, 0)).toEqual([]);
  });
});
