/**
 * Pure-TypeScript PNG encoder for QR codes.
 * Zero native dependencies — produces a crisp, standard RGB PNG (8-bit, no alpha)
 * using uncompressed zlib stored blocks (RFC 1950/1951) with valid CRC-32 and Adler-32.
 */

import QRCode from "qrcode";

const QUIET_MODULES = 4;
const DARK_RGB = [0x12, 0x19, 0x15] as const;
const LIGHT_RGB = [0xff, 0xff, 0xff] as const;

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  const MOD = 65521;
  for (let i = 0; i < data.length; i++) {
    a = (a + data[i]) % MOD;
    b = (b + a) % MOD;
  }
  return ((b << 16) | a) >>> 0;
}

function writeU32BE(buf: Uint8Array, offset: number, val: number): void {
  buf[offset] = (val >>> 24) & 0xff;
  buf[offset + 1] = (val >>> 16) & 0xff;
  buf[offset + 2] = (val >>> 8) & 0xff;
  buf[offset + 3] = val & 0xff;
}

function writeChunk(type: string, data: Uint8Array): Uint8Array {
  const chunk = new Uint8Array(12 + data.length);
  writeU32BE(chunk, 0, data.length);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  const crc = crc32(chunk.subarray(4, 8 + data.length));
  writeU32BE(chunk, 8 + data.length, crc);
  return chunk;
}

function zlibStore(raw: Uint8Array): Uint8Array {
  const MAX_BLOCK = 65535;
  const numBlocks = Math.max(1, Math.ceil(raw.length / MAX_BLOCK));
  const out = new Uint8Array(2 + numBlocks * 5 + raw.length + 4);
  // zlib header (CM=8 deflate, CINFO=7 32K, FCHECK makes header divisible by 31)
  out[0] = 0x78;
  out[1] = 0x01;
  let pos = 2;
  let offset = 0;
  for (let i = 0; i < numBlocks; i++) {
    const len = Math.min(MAX_BLOCK, raw.length - offset);
    const isFinal = i === numBlocks - 1 ? 1 : 0;
    const nlen = (~len) & 0xffff;
    out[pos++] = isFinal;
    out[pos++] = len & 0xff;
    out[pos++] = (len >>> 8) & 0xff;
    out[pos++] = nlen & 0xff;
    out[pos++] = (nlen >>> 8) & 0xff;
    if (len > 0) {
      out.set(raw.subarray(offset, offset + len), pos);
      pos += len;
      offset += len;
    }
  }
  writeU32BE(out, pos, adler32(raw));
  return out;
}

export function encodeQrPngBytes(value: string, targetSizePx = 640): Uint8Array {
  const qr = QRCode.create(value, { errorCorrectionLevel: value.length > 300 ? "L" : "M" }).modules;
  const count = qr.size;
  const totalModules = count + QUIET_MODULES * 2;
  const scale = Math.max(1, Math.floor(targetSizePx / totalModules));
  const width = totalModules * scale;
  const height = width;

  // RGB scanlines: 1 filter byte (0 = None) + width * 3 bytes per row
  const rowStride = 1 + width * 3;
  const raw = new Uint8Array(rowStride * height);

  // Fill entire image with pure white first (filter bytes stay 0)
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0;
    raw.fill(LIGHT_RGB[0], rowStart + 1, rowStart + rowStride);
  }

  // Paint dark QR modules snapped cleanly to integer pixel blocks
  for (let mr = 0; mr < count; mr++) {
    for (let mc = 0; mc < count; mc++) {
      if (!qr.get(mr, mc)) continue;
      const pyStart = (mr + QUIET_MODULES) * scale;
      const pxStart = (mc + QUIET_MODULES) * scale;
      for (let dy = 0; dy < scale; dy++) {
        const rowStart = (pyStart + dy) * rowStride + 1;
        for (let dx = 0; dx < scale; dx++) {
          const idx = rowStart + (pxStart + dx) * 3;
          raw[idx] = DARK_RGB[0];
          raw[idx + 1] = DARK_RGB[1];
          raw[idx + 2] = DARK_RGB[2];
        }
      }
    }
  }

  const signature = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdrData = new Uint8Array(13);
  writeU32BE(ihdrData, 0, width);
  writeU32BE(ihdrData, 4, height);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 2; // color type: RGB
  ihdrData[10] = 0; // compression: deflate
  ihdrData[11] = 0; // filter: adaptive
  ihdrData[12] = 0; // interlace: none

  const ihdr = writeChunk("IHDR", ihdrData);
  const idat = writeChunk("IDAT", zlibStore(raw));
  const iend = writeChunk("IEND", new Uint8Array(0));

  const png = new Uint8Array(signature.length + ihdr.length + idat.length + iend.length);
  let p = 0;
  png.set(signature, p);
  p += signature.length;
  png.set(ihdr, p);
  p += ihdr.length;
  png.set(idat, p);
  p += idat.length;
  png.set(iend, p);
  return png;
}
