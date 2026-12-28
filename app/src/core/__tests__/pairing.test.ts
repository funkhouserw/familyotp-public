import { describe, expect, it } from "vitest";
import {
  acceptEphemeralSwapOffer,
  assembleMoveBundle,
  classifyQrPayload,
  createEphemeralSwapOffer,
  decodeAndVerifyUpdatePayload,
  decodePairingPayload,
  encodeMoveBundle,
  encodePairingPayload,
  encodeUpdatePayload,
  EPHEMERAL_SWAP_TTL_SECONDS,
  finalizeEphemeralSwap,
  isAllowedForPhotoImport,
  MAX_CIRCLE_MEMBERS
} from "../pairing";
import { deriveLiveCode } from "../otp";
import { hexToBytes, randomBytes, randomUuid } from "../encoding";

const SECRET = hexToBytes(
  "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"
);

describe("Non-URL QR Pairing Payload (FOTP1.)", () => {
  it("round-trips a group pairing payload without URL scheme", () => {
    const scopeId = randomUuid();
    const m1 = randomUuid();
    const m2 = randomUuid();
    const qr = encodePairingPayload({
      kind: "group",
      scopeId,
      sharedName: "Smiths",
      periodSeconds: 60,
      revision: 1,
      secret: SECRET,
      members: [
        { memberId: m1, name: "Grandpa", presetId: "n_4@v1" },
        { memberId: m2, name: "Maya", presetId: "cs_kid_3@v1" }
      ]
    });
    expect(qr.startsWith("FOTP1.")).toBe(true);
    expect(qr).not.toContain("://");
    expect(classifyQrPayload(qr)).toBe("pair");
    expect(isAllowedForPhotoImport(qr)).toBe(false); // MUST NOT allow photo import of FOTP1 secret!

    const decoded = decodePairingPayload(qr);
    expect(decoded.payload.sharedName).toBe("Smiths");
    expect(decoded.payload.members).toHaveLength(2);
    expect(decoded.secret).toEqual(SECRET);
  });

  it("caps groups at 12 members", () => {
    const members = Array.from({ length: MAX_CIRCLE_MEMBERS + 1 }, (_, i) => ({
      memberId: randomUuid(),
      name: `Member ${i}`,
      presetId: "n_6@v1" as const
    }));
    expect(() =>
      encodePairingPayload({
        kind: "group",
        scopeId: randomUuid(),
        sharedName: "Too Big",
        periodSeconds: 60,
        revision: 1,
        secret: SECRET,
        members
      })
    ).toThrow();
  });
});

describe("MAC-Authenticated Update QR (FOTP1U.)", () => {
  it("verifies full-snapshot update and rejects forged MAC or stale revision", () => {
    const scopeId = randomUuid();
    const m1 = randomUuid();
    const m2 = randomUuid();
    const m3 = randomUuid();
    const qr = encodeUpdatePayload(SECRET, {
      scopeId,
      kind: "group",
      sharedName: "Smiths",
      periodSeconds: 60,
      revision: 4,
      members: [
        { memberId: m1, name: "Mom", presetId: "n_6@v1" },
        { memberId: m2, name: "Dad", presetId: "w_2@v1" },
        { memberId: m3, name: "Maya", presetId: "cs_kid_3@v1" }
      ]
    });
    expect(qr.startsWith("FOTP1U.")).toBe(true);
    expect(isAllowedForPhotoImport(qr)).toBe(false);

    const verified = decodeAndVerifyUpdatePayload(qr, SECRET, scopeId, 2); // skipped rev 3 cleanly!
    expect(verified.revision).toBe(4);
    expect(verified.members).toHaveLength(3);

    // Stale revision rejected
    expect(() => decodeAndVerifyUpdatePayload(qr, SECRET, scopeId, 4)).toThrow();
    // Wrong secret / forged MAC rejected
    expect(() => decodeAndVerifyUpdatePayload(qr, randomBytes(32), scopeId, 2)).toThrow();
  });
});

describe("2-Way 10-Min Ephemeral X25519 Remote QR Swap", () => {
  it("derives identical shared secret, live codes, and 6-word safety phrase — then wipes private keys", () => {
    const now = 1_766_400_000;
    const scopeId = randomUuid();
    const aliceId = randomUuid();
    const bobId = randomUuid();

    const { session, qr1 } = createEphemeralSwapOffer({
      scopeId,
      creatorMemberId: aliceId,
      creatorName: "Sarah",
      creatorPresetId: "n_6@v1",
      nowSec: now
    });
    expect(qr1.startsWith("FOTP1R1.")).toBe(true);
    expect(isAllowedForPhotoImport(qr1)).toBe(true);

    const joiner = acceptEphemeralSwapOffer({
      qr1,
      joinerMemberId: bobId,
      joinerName: "Grandpa",
      joinerPresetId: "cs_std_3@v1",
      nowSec: now + 90
    });
    expect(joiner.qr2.startsWith("FOTP1R2.")).toBe(true);
    expect(isAllowedForPhotoImport(joiner.qr2)).toBe(true);

    const creator = finalizeEphemeralSwap({
      session,
      qr2: joiner.qr2,
      nowSec: now + 180
    });

    // Identical 256-bit secret & identical 6-word transcript check!
    expect(creator.secret).toEqual(joiner.secret);
    expect(creator.safetyWords).toEqual(joiner.safetyWords);
    expect(creator.safetyWords).toHaveLength(6);

    // Both phones derive identical live codes for Sarah
    const counter = Math.floor((now + 180) / 60);
    const aliceView = deriveLiveCode({
      secret: creator.secret,
      scopeId,
      speakerId: aliceId,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter
    });
    const bobView = deriveLiveCode({
      secret: joiner.secret,
      scopeId,
      speakerId: aliceId,
      periodSeconds: 60,
      presetId: "n_6@v1",
      counter
    });
    expect(aliceView.digits).toBe(bobView.digits);

    // Ephemeral private key is zeroed & replay rejected!
    expect(session.finalized).toBe(true);
    expect(session.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
    expect(() =>
      finalizeEphemeralSwap({ session, qr2: joiner.qr2, nowSec: now + 190 })
    ).toThrow(/already used/);
  });

  it("rejects expired QR #1 and expired session after 10 minutes", () => {
    const now = 1_766_400_000;
    const { session, qr1 } = createEphemeralSwapOffer({
      scopeId: randomUuid(),
      creatorMemberId: randomUuid(),
      creatorName: "Sarah",
      creatorPresetId: "n_6@v1",
      nowSec: now
    });
    expect(() =>
      acceptEphemeralSwapOffer({
        qr1,
        joinerMemberId: randomUuid(),
        joinerName: "Grandpa",
        joinerPresetId: "n_4@v1",
        nowSec: now + EPHEMERAL_SWAP_TTL_SECONDS + 1
      })
    ).toThrow(/expired/);

    // Accept before expiry, finalize after expiry
    const joiner = acceptEphemeralSwapOffer({
      qr1,
      joinerMemberId: randomUuid(),
      joinerName: "Grandpa",
      joinerPresetId: "n_4@v1",
      nowSec: now + 10
    });
    expect(() =>
      finalizeEphemeralSwap({
        session,
        qr2: joiner.qr2,
        nowSec: now + EPHEMERAL_SWAP_TTL_SECONDS + 5
      })
    ).toThrow(/expired/);
    expect(session.ephemeralPrivateKey.every((b) => b === 0)).toBe(true);
  });
});

describe("Move to New Phone chunked bundle (FOTP1M.)", () => {
  it("chunks, reassembles out of order, and blocks photo import", () => {
    const payload = JSON.stringify({
      scopes: Array.from({ length: 12 }, (_, i) => ({
        id: `scope-${i}`,
        secret: "a".repeat(64),
        name: `Group ${i}`
      }))
    });
    const bundle = encodeMoveBundle(payload, 350);
    expect(bundle.parts.length).toBeGreaterThan(2);
    expect(isAllowedForPhotoImport(bundle.parts[0])).toBe(false);

    const reversed = [...bundle.parts].reverse();
    expect(assembleMoveBundle(reversed)).toBe(payload);

    // Missing chunk rejected
    expect(() => assembleMoveBundle(bundle.parts.slice(0, -1))).toThrow(/Missing/);

    // Exceeding MAX_MOVE_PARTS (80 chunks) rejected upfront BEFORE displaying any QR or wiping a phone
    expect(() => encodeMoveBundle("x".repeat(8500), 100)).toThrow(/too large/);
  });
});

describe("Pairing security regression tests", () => {
  it("never returns secretB64 inside decodePairingPayload metadata (#6)", () => {
    const scopeId = randomUuid();
    const m1 = randomUuid();
    const m2 = randomUuid();
    const qr = encodePairingPayload({
      kind: "pair",
      scopeId,
      sharedName: "Just us two",
      periodSeconds: 60,
      revision: 1,
      secret: SECRET,
      members: [
        { memberId: m1, name: "Sarah", presetId: "n_6@v1" },
        { memberId: m2, name: "Grandpa", presetId: "n_4@v1" }
      ],
      claimMemberId: m2
    });
    const decoded = decodePairingPayload(qr);
    expect("secretB64" in decoded.payload).toBe(false);
    expect(decoded.payload.claimMemberId).toBe(m2);
  });

  it("rejects uppercase/lowercase duplicate UUIDs in roster (#4)", () => {
    const id = randomUuid();
    expect(() =>
      encodePairingPayload({
        kind: "group",
        scopeId: randomUuid(),
        sharedName: "Dup",
        periodSeconds: 60,
        revision: 1,
        secret: SECRET,
        members: [
          { memberId: id.toLowerCase(), name: "A", presetId: "n_6@v1" },
          { memberId: id.toUpperCase(), name: "B", presetId: "n_6@v1" }
        ]
      })
    ).toThrow(/Duplicate memberId/);
  });

  it("rejects equal creator/joiner memberId in BOTH accept and finalize (#3)", () => {
    const now = 1_766_400_000;
    const sharedId = randomUuid();
    const { session, qr1 } = createEphemeralSwapOffer({
      scopeId: randomUuid(),
      creatorMemberId: sharedId,
      creatorName: "Sarah",
      creatorPresetId: "n_6@v1",
      nowSec: now
    });
    expect(() =>
      acceptEphemeralSwapOffer({
        qr1,
        joinerMemberId: sharedId.toUpperCase(),
        joinerName: "Grandpa",
        joinerPresetId: "n_4@v1",
        nowSec: now + 5
      })
    ).toThrow(/cannot match creator/);

    // Craft a malicious QR #2 claiming the creator's memberId directly and ensure finalize rejects it too
    const forgedReply = `FOTP1R2.${Buffer.from(
      JSON.stringify({
        v: 1,
        scopeId: session.scopeId,
        joinerMemberId: sharedId,
        joinerName: "Fake",
        joinerPresetId: "n_4@v1",
        joinerPubB64: Buffer.from(session.ephemeralPublicKey).toString("base64url")
      })
    ).toString("base64url")}`;
    expect(() => finalizeEphemeralSwap({ session, qr2: forgedReply, nowSec: now + 5 })).toThrow(
      /cannot match creator/
    );
  });

  it("rejects QR #1 with missing expiresAtSec or wrong TTL (#5)", () => {
    const now = 1_766_400_000;
    const { offer } = createEphemeralSwapOffer({
      scopeId: randomUuid(),
      creatorMemberId: randomUuid(),
      creatorName: "Sarah",
      creatorPresetId: "n_6@v1",
      nowSec: now
    });
    const missingExp = `FOTP1R1.${Buffer.from(
      JSON.stringify({ ...offer, expiresAtSec: undefined })
    ).toString("base64url")}`;
    expect(() =>
      acceptEphemeralSwapOffer({
        qr1: missingExp,
        joinerMemberId: randomUuid(),
        joinerName: "Grandpa",
        joinerPresetId: "n_4@v1",
        nowSec: now + 10
      })
    ).toThrow(/timestamps/);

    const badTtl = `FOTP1R1.${Buffer.from(
      JSON.stringify({ ...offer, expiresAtSec: offer.createdAtSec + 999999 })
    ).toString("base64url")}`;
    expect(() =>
      acceptEphemeralSwapOffer({
        qr1: badTtl,
        joinerMemberId: randomUuid(),
        joinerName: "Grandpa",
        joinerPresetId: "n_4@v1",
        nowSec: now + 10
      })
    ).toThrow(/expiry window/);
  });

  it("changes 6 safety words if period or creator preset is tampered in QR #1 (#2)", () => {
    const now = 1_766_400_000;
    const { offer, qr1 } = createEphemeralSwapOffer({
      scopeId: randomUuid(),
      creatorMemberId: randomUuid(),
      creatorName: "Sarah",
      creatorPresetId: "n_6@v1",
      periodSeconds: 60,
      nowSec: now
    });
    const tamperedQr1 = `FOTP1R1.${Buffer.from(
      JSON.stringify({ ...offer, periodSeconds: 300 })
    ).toString("base64url")}`;
    const joinerId = randomUuid();
    const ok = acceptEphemeralSwapOffer({
      qr1,
      joinerMemberId: joinerId,
      joinerName: "Grandpa",
      joinerPresetId: "n_4@v1",
      nowSec: now
    });
    const tampered = acceptEphemeralSwapOffer({
      qr1: tamperedQr1,
      joinerMemberId: joinerId,
      joinerName: "Grandpa",
      joinerPresetId: "n_4@v1",
      nowSec: now
    });
    expect(tampered.safetyWords).not.toEqual(ok.safetyWords);
  });
});
