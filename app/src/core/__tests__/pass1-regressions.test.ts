import { describe, expect, it } from "vitest";
import { base64UrlDecode, base64UrlEncode, randomBytes } from "../encoding";
import { createMoveReceiverSessionV2, decryptMoveBundleV2, encryptMoveBundleV2, MOVE_SESSION_TTL_SECONDS } from "../moveV2";
import { findStamps } from "../../app/views/messages/findStamps";

describe("Pass 1 security & reliability regressions", () => {
  it("rejects non-canonical base64url trailing padding bits", () => {
    const valid = base64UrlEncode(new Uint8Array([0x01, 0x02, 0x03, 0x04])); // length 6 (rem 2)
    expect(valid).toHaveLength(6);
    // Flip a padding bit (bit 0 of last char)
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const lastIdx = chars.indexOf(valid[5]);
    const bad = valid.slice(0, 5) + chars[lastIdx ^ 1];
    expect(() => base64UrlDecode(bad)).toThrow(/padding/);
  });

  it("binds bundleId & total in Move v2 MAC and enforces 10-min receiver session expiry", () => {
    const now = 1_766_520_000;
    const session = createMoveReceiverSessionV2(now);
    const enc = encryptMoveBundleV2(JSON.stringify({ ok: true }), session.initQr, 750);

    // Tamper bundleId inside compact binary part frame (bytes 3..8)
    const rawFrame = base64UrlDecode(enc.parts[0].slice("FOTP2M.".length));
    rawFrame[3] ^= 0xff;
    const spoofed = `FOTP2M.${base64UrlEncode(rawFrame)}`;
    expect(() => decryptMoveBundleV2([spoofed], session, now + 5)).toThrow(/authentication failed/);

    // Expired receiver session rejected and key wiped
    expect(() => decryptMoveBundleV2(enc.parts, session, now + MOVE_SESSION_TTL_SECONDS + 1)).toThrow(/expired/);
    expect(session.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
  });

  it("extracts Family OTP stamp embedded inside a full email or text message", () => {
    const fullEmail =
      "Hey there,\nRunning 10 minutes late to dinner!\n\nFamily OTP (Direct · Sarah): 185 728 — 2026-12-22 12:05 -08:00\n\nSent from my phone.";
    const parsed = findStamps(fullEmail)[0]?.parsed ?? null;
    expect(parsed).not.toBeNull();
    expect(parsed?.claimedSpeakerName).toBe("Sarah");
    expect(parsed?.digits).toBe("185728");
  });

  it("fits 100 contacts (photos stripped) cleanly inside MAX_MOVE_PARTS (80)", () => {
    const session = createMoveReceiverSessionV2();
    const secrets: Record<string, string> = {};
    const people = Array.from({ length: 100 }, (_, i) => {
      const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
      secrets[`familyotp.person.${id}`] = Buffer.from(randomBytes(32)).toString("hex");
      return {
        id,
        name: `Person ${i}`,
        pinned: i < 4,
        status: "active",
        mySpeakerId: id,
        theirSpeakerId: id,
        myPresetId: "n_6@v1",
        myPeriodSeconds: 60,
        theirPresetId: "n_6@v1",
        theirPeriodSeconds: 60,
        usesMyUsualStyle: true,
        pairedAtSec: 1766520000,
        backupEpoch: 1,
        backupFormat: "words4",
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      };
    });
    const bundleJson = JSON.stringify({ v: 2, metadata: { people, groups: [], scopes: [] }, secrets });
    const enc = encryptMoveBundleV2(bundleJson, session.initQr, 750);
    expect(enc.parts.length).toBeLessThanOrEqual(80);
  });
});
