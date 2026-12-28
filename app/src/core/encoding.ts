/**
 * Binary framing, UUID, Base64URL, constant-time compare, and CSPRNG helpers.
 * Pure TypeScript — zero React Native imports (runs identically in Node, Expo, and Web).
 */

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function utf8Encode(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function utf8Decode(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

export function uint8(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) {
    throw new RangeError(`uint8 out of range: ${value}`);
  }
  return new Uint8Array([value]);
}

export function uint16BE(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xffff) {
    throw new RangeError(`uint16BE out of range: ${value}`);
  }
  return new Uint8Array([(value >>> 8) & 0xff, value & 0xff]);
}

export function uint32BE(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) {
    throw new RangeError(`uint32BE out of range: ${value}`);
  }
  const out = new Uint8Array(4);
  const view = new DataView(out.buffer);
  view.setUint32(0, value, false);
  return out;
}

export function uint64BE(value: number | bigint): Uint8Array {
  const big = typeof value === "bigint" ? value : BigInt(Math.floor(value));
  if (big < 0n || big > 0xffffffffffffffffn) {
    throw new RangeError(`uint64BE out of range: ${value}`);
  }
  const out = new Uint8Array(8);
  const view = new DataView(out.buffer);
  view.setBigUint64(0, big, false);
  return out;
}

/**
 * Unambiguous length-prefixed UTF-8 string: uint16_be(byteLength) || utf8Bytes.
 */
export function lenPrefix(value: string): Uint8Array {
  const bytes = utf8Encode(value);
  return concatBytes(uint16BE(bytes.length), bytes);
}

export function normalizeUuid(uuid: string): string {
  if (typeof uuid !== "string" || !UUID_REGEX.test(uuid)) {
    throw new Error(`Invalid UUID: ${uuid}`);
  }
  return uuid.toLowerCase();
}

export function uuidToBytes(uuid: string): Uint8Array {
  const hex = normalizeUuid(uuid).replace(/-/g, "");
  return hexToBytes(hex);
}

export function bytesToUuid(bytes: Uint8Array): string {
  if (bytes.length !== 16) {
    throw new Error(`Expected 16 bytes for UUID, got ${bytes.length}`);
  }
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().toLowerCase();
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error("Invalid hex string");
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

const B64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function base64UrlEncode(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += B64_CHARS[(triple >> 18) & 63];
    out += B64_CHARS[(triple >> 12) & 63];
    if (i + 1 < bytes.length) out += B64_CHARS[(triple >> 6) & 63];
    if (i + 2 < bytes.length) out += B64_CHARS[triple & 63];
  }
  return out;
}

export function base64UrlDecode(input: string): Uint8Array {
  if (typeof input !== "string" || !/^[A-Za-z0-9\-_]*$/.test(input) || input.length % 4 === 1) {
    throw new Error("Invalid base64url string");
  }
  const lookup = (ch: string): number => {
    const code = ch.charCodeAt(0);
    if (code >= 65 && code <= 90) return code - 65;
    if (code >= 97 && code <= 122) return code - 71;
    if (code >= 48 && code <= 57) return code + 4;
    if (ch === "-") return 62;
    if (ch === "_") return 63;
    throw new Error(`Invalid base64url character: ${ch}`);
  };
  const byteLen = Math.floor((input.length * 3) / 4);
  const out = new Uint8Array(byteLen);
  let outIdx = 0;
  for (let i = 0; i < input.length; i += 4) {
    const a = lookup(input[i]);
    const b = lookup(input[i + 1]);
    const c = i + 2 < input.length ? lookup(input[i + 2]) : 0;
    const d = i + 3 < input.length ? lookup(input[i + 3]) : 0;
    // Reject non-zero trailing padding bits for strict canonical RFC 4648 base64url decoding.
    if (i + 2 === input.length && (b & 0x0f) !== 0) {
      throw new Error("Non-canonical base64url padding bits");
    }
    if (i + 3 === input.length && (c & 0x03) !== 0) {
      throw new Error("Non-canonical base64url padding bits");
    }
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

/**
 * Constant-time comparison for equal-length byte arrays.
 */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = utf8Encode(a);
  const bb = utf8Encode(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/**
 * Best-effort zeroing of sensitive key buffers.
 */
export function wipeBytes(bytes: Uint8Array): void {
  bytes.fill(0);
}

/**
 * Optional platform CSPRNG override (wire `expo-crypto`'s `getRandomBytes` on native iOS/Android
 * so we never assume `globalThis.crypto` exists in Hermes).
 */
let customRandomBytesProvider: ((length: number) => Uint8Array) | null = null;

export function setRandomBytesProvider(fn: ((length: number) => Uint8Array) | null): void {
  customRandomBytesProvider = fn;
}

/**
 * CSPRNG helper using injected provider (native Expo) or standard Web Crypto API (Node/Web).
 */
export function randomBytes(length: number): Uint8Array {
  if (customRandomBytesProvider) {
    return customRandomBytesProvider(length);
  }
  const out = new Uint8Array(length);
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== "function") {
    throw new Error("CSPRNG (crypto.getRandomValues) is unavailable — inject expo-crypto via setRandomBytesProvider");
  }
  c.getRandomValues(out);
  return out;
}

export function randomUuid(): string {
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // variant 10
  return bytesToUuid(b);
}

/**
 * Strip ASCII control characters AND invisible/spoofing Unicode format chars
 * (zero-width spaces, bidi overrides, BOM) so lookalike fake names cannot sneak past review.
 */
export function sanitizeDisplayName(raw: string, maxBytes = 48): string {
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0]/g, "")
    .trim();
  if (!cleaned) {
    throw new Error("Display name cannot be empty");
  }
  if (utf8Encode(cleaned).length > maxBytes) {
    throw new Error(`Display name exceeds ${maxBytes} UTF-8 bytes`);
  }
  return cleaned;
}
