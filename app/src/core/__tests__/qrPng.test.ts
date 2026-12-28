import { describe, expect, it } from "vitest";
import { crc32, encodeQrPngBytes } from "../qrPng";
import { createSwapOfferV2 } from "../swapV2";

function readU32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

describe("encodeQrPngBytes", () => {
  it("encodes a valid PNG for a real FOTP2. pairing payload", () => {
    const offer = createSwapOfferV2({
      presetId: "n_6@v1",
      periodSeconds: 60,
      nowSec: Math.floor(Date.now() / 1000)
    });
    const png = encodeQrPngBytes(offer.qrPayload, 640);

    // Standard 8-byte PNG signature
    expect(Array.from(png.slice(0, 8))).toEqual([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
    ]);

    // Walk chunks and verify CRC-32 + chunk order (IHDR -> IDAT -> IEND)
    const types: string[] = [];
    let offset = 8;
    let width = 0;
    let height = 0;
    while (offset < png.length) {
      const len = readU32BE(png, offset);
      const type = String.fromCharCode(
        png[offset + 4],
        png[offset + 5],
        png[offset + 6],
        png[offset + 7]
      );
      types.push(type);
      const dataStart = offset + 8;
      const dataEnd = dataStart + len;
      const expectedCrc = readU32BE(png, dataEnd);
      const actualCrc = crc32(png.slice(offset + 4, dataEnd));
      expect(actualCrc).toBe(expectedCrc);

      if (type === "IHDR") {
        width = readU32BE(png, dataStart);
        height = readU32BE(png, dataStart + 4);
      }
      offset = dataEnd + 4;
    }

    expect(offset).toBe(png.length);
    expect(types).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(width).toBe(height);
    expect(width).toBeGreaterThan(200);
    expect(width).toBeLessThanOrEqual(640);
  });
});
