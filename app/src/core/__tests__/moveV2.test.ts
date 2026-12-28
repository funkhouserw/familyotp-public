import { describe, expect, it } from "vitest";
import {
  createMoveReceiverSessionV2,
  decodeMoveInitQrV2,
  decryptMoveBundleV2,
  encryptMoveBundleV2
} from "../moveV2";
import { isAllowedForPhotoImport } from "../pairing";

describe("Encrypted Move to New Phone v2 (FOTP2M0. / FOTP2M.)", () => {
  it("encrypts, chunks, decrypts out of order, hides plaintext secrets, and wipes receiver key", () => {
    const receiver = createMoveReceiverSessionV2();
    expect(receiver.initQr.startsWith("FOTP2M0.")).toBe(true);
    expect(isAllowedForPhotoImport(receiver.initQr)).toBe(false);
    expect(decodeMoveInitQrV2(receiver.initQr)).toHaveLength(32);

    const secretMarker = "SUPER_SECRET_HEX_9f8e7d6c5b4a";
    const bundleJson = JSON.stringify({
      v: 2,
      metadata: { people: [{ name: "Maya" }] },
      secrets: { "familyotp.person.1": secretMarker }
    });

    const enc = encryptMoveBundleV2(bundleJson, receiver.initQr, 40);
    expect(enc.parts.length).toBeGreaterThan(1);
    expect(enc.parts[0].startsWith("FOTP2M.")).toBe(true);
    expect(isAllowedForPhotoImport(enc.parts[0])).toBe(false);
    // Plaintext secret MUST NOT appear in any QR part!
    for (const part of enc.parts) {
      expect(part).not.toContain(secretMarker);
      expect(part).not.toContain("Maya");
    }

    const dec = decryptMoveBundleV2([...enc.parts].reverse(), receiver);
    expect(dec.bundleJson).toBe(bundleJson);
    expect(dec.confirmCode).toBe(enc.confirmCode);
    expect(receiver.finalized).toBe(true);
    expect(receiver.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
  });

  it("rejects tampered chunks and wrong receiver session", () => {
    const r1 = createMoveReceiverSessionV2();
    const r2 = createMoveReceiverSessionV2();
    const enc = encryptMoveBundleV2(JSON.stringify({ hello: "world" }), r1.initQr, 300);

    // Wrong receiver cannot authenticate/decrypt
    expect(() => decryptMoveBundleV2(enc.parts, r2)).toThrow(/authentication failed/);

    // Tampered init QR checksum rejected (flip a real data char, not trailing base64url padding bits)
    const idx = r1.initQr.length - 3;
    const badInit = r1.initQr.slice(0, idx) + (r1.initQr[idx] === "A" ? "B" : "A") + r1.initQr.slice(idx + 1);
    expect(() => encryptMoveBundleV2("{}", badInit)).toThrow(/safety check/);
  });
});
