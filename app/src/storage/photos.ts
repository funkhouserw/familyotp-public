/**
 * Family OTP — Single Contact Photo Picker (C4, C16)
 *
 * Strictly picks ONE photo at a time via the OS picker (`expo-image-picker`).
 * NEVER requests OS Contacts / address book permissions.
 * Verifies magic bytes (JPEG/PNG/WebP only — never SVG or spoofed MIME), caps embedded size,
 * and deletes the temporary cropped cache file after reading base64.
 */

export interface PickedPhotoResult {
  status: "picked" | "cancelled" | "denied" | "too-large" | "error";
  photoUri?: string;
}

const MAX_BASE64_BYTES = 180_000; // ~135 KB raw JPEG ceiling to keep SQLite snappy

function decodeFirstBytes(b64: string, maxBytes = 12): number[] {
  const clean = b64.replace(/\s+/g, "").slice(0, 20);
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const out: number[] = [];
  for (let i = 0; i + 3 < clean.length && out.length < maxBytes; i += 4) {
    const a = chars.indexOf(clean[i]);
    const b = chars.indexOf(clean[i + 1]);
    const c = clean[i + 2] === "=" ? 0 : chars.indexOf(clean[i + 2]);
    const d = clean[i + 3] === "=" ? 0 : chars.indexOf(clean[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) return [];
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    out.push((triple >> 16) & 0xff);
    if (clean[i + 2] !== "=" && out.length < maxBytes) out.push((triple >> 8) & 0xff);
    if (clean[i + 3] !== "=" && out.length < maxBytes) out.push(triple & 0xff);
  }
  return out;
}

function sniffImageMime(b64: string): "image/jpeg" | "image/png" | "image/webp" | null {
  const b = decodeFirstBytes(b64, 12);
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export async function pickSingleContactPhoto(): Promise<PickedPhotoResult> {
  let tempUri: string | undefined;
  try {
    const ImagePicker = await import("expo-image-picker");
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.25,
      base64: true
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return { status: "cancelled" };
    }
    const asset = result.assets[0];
    tempUri = asset.uri;
    if (!asset.base64) {
      return { status: "error" };
    }
    if (asset.base64.length > MAX_BASE64_BYTES) {
      return { status: "too-large" };
    }
    const mime = sniffImageMime(asset.base64);
    if (!mime) {
      return { status: "error" };
    }
    return { status: "picked", photoUri: `data:${mime};base64,${asset.base64}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("permission") || msg.includes("denied")) {
      return { status: "denied" };
    }
    return { status: "error" };
  } finally {
    if (tempUri && tempUri.startsWith("file://")) {
      try {
        const FS = await import("expo-file-system");
        if (typeof (FS as { deleteAsync?: unknown }).deleteAsync === "function") {
          await (FS as { deleteAsync: (uri: string, opts?: { idempotent?: boolean }) => Promise<void> }).deleteAsync(
            tempUri,
            { idempotent: true }
          );
        }
      } catch {
        // Best-effort temp cache cleanup
      }
    }
  }
}
