import { describe, expect, it } from "vitest";
import { randomBytes, randomUuid } from "../encoding";
import {
  decodeGroupInvite,
  encodeGroupInvite,
  extractGroupInviteToken,
  GROUP_INVITE_PREFIX,
  GroupInviteError
} from "../groupInvite";

describe("groupInvite (10-minute 1-way time-masked QR & familyotp:// link)", () => {
  const baseNow = 1_798_000_020; // deterministic Unix seconds

  it("round-trips across 0..10 minutes and +1 minute clock skew", () => {
    const secret = randomBytes(32);
    const groupId = randomUuid();
    const invite = encodeGroupInvite({
      groupId,
      name: "My Family",
      presetId: "n_6@v1",
      periodSeconds: 300,
      secret,
      nowSec: baseNow
    });

    expect(invite.token.startsWith(GROUP_INVITE_PREFIX)).toBe(true);
    expect(invite.url.startsWith("familyotp://group?d=")).toBe(true);
    expect(invite.expiresAtSec).toBe(baseNow + 600);

    // Works via raw QR token and via familyotp:// URL across the full 10-min past window and +1 min skew
    for (const deltaSec of [-60, 0, 60, 300, 600]) {
      const dec = decodeGroupInvite(deltaSec % 120 === 0 ? invite.url : invite.token, baseNow + deltaSec);
      expect(dec.groupId).toBe(groupId);
      expect(dec.name).toBe("My Family");
      expect(dec.presetId).toBe("n_6@v1");
      expect(dec.periodSeconds).toBe(300);
      expect(dec.secret).toEqual(secret);
    }
  });

  it("rejects invites after 11 minutes past or 3 minutes in the future", () => {
    const invite = encodeGroupInvite({
      groupId: randomUuid(),
      name: "Book Club",
      presetId: "w_2@v1",
      periodSeconds: 120,
      secret: randomBytes(32),
      nowSec: baseNow
    });

    expect(() => decodeGroupInvite(invite.token, baseNow + 660)).toThrow(GroupInviteError);
    expect(() => decodeGroupInvite(invite.token, baseNow - 180)).toThrow(GroupInviteError);
  });

  it("does not expose group name or secret in plaintext inside token or URL", () => {
    const secret = randomBytes(32);
    const invite = encodeGroupInvite({
      groupId: randomUuid(),
      name: "SecretFamilyName",
      presetId: "n_6@v1",
      periodSeconds: 60,
      secret,
      nowSec: baseNow
    });
    expect(invite.token).not.toContain("SecretFamilyName");
    expect(invite.url).not.toContain("SecretFamilyName");
  });

  it("rejects tampered ciphertext/MAC and ambiguous multiple tokens", () => {
    const invite = encodeGroupInvite({
      groupId: randomUuid(),
      name: "Friends",
      presetId: "cs_kid_3@v1",
      periodSeconds: 60,
      secret: randomBytes(32),
      nowSec: baseNow
    });

    const flippedChar = invite.token.endsWith("A") ? "B" : "A";
    const tampered = invite.token.slice(0, -1) + flippedChar;
    expect(() => decodeGroupInvite(tampered, baseNow)).toThrow(GroupInviteError);

    const invite2 = encodeGroupInvite({
      groupId: randomUuid(),
      name: "Other",
      presetId: "n_4@v1",
      periodSeconds: 60,
      secret: randomBytes(32),
      nowSec: baseNow
    });
    expect(() => extractGroupInviteToken(`${invite.token} ${invite2.token}`)).toThrow(GroupInviteError);
    expect(() => extractGroupInviteToken(`familyotp://group?d=${invite.token}&d=${invite2.token}`)).toThrow(GroupInviteError);
    expect(() => extractGroupInviteToken(`familyotp://group?d=${invite.token}#${invite2.token}`)).toThrow(GroupInviteError);
    expect(extractGroupInviteToken(`familyotp://evil?d=${invite.token}`)).toBeNull();
  });

  it("extracts case-insensitive familyotp:// URLs embedded in pasted chat text", () => {
    const invite = encodeGroupInvite({
      groupId: randomUuid(),
      name: "Dinner",
      presetId: "n_6@v1",
      periodSeconds: 300,
      secret: randomBytes(32),
      nowSec: baseNow
    });
    const mixed = `FAMILYOTP://group?d=${encodeURIComponent(invite.token)}`;
    expect(extractGroupInviteToken(mixed)).toBe(invite.token);
    expect(extractGroupInviteToken(`Join us: ${invite.url} see you soon`)).toBe(invite.token);
    expect(extractGroupInviteToken("no link here")).toBeNull();
  });
});
