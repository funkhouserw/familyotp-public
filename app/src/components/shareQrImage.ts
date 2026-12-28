import { Platform, Share } from "react-native";
import { encodeQrPngBytes } from "../core/qrPng";

export async function shareQrImageNative({
  qrPayload,
  fallbackMessage,
  filename = "familyotp-pairing-qr.png",
  dialogTitle = "Share pairing QR code"
}: {
  qrPayload: string;
  fallbackMessage: string;
  filename?: string;
  dialogTitle?: string;
}): Promise<"shared-image" | "shared-text" | "unavailable"> {
  if (Platform.OS === "web") {
    return "unavailable";
  }

  try {
    const [{ File, Paths }, Sharing] = await Promise.all([
      import("expo-file-system"),
      import("expo-sharing")
    ]);
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      const pngBytes = encodeQrPngBytes(qrPayload, 640);
      const file = new File(Paths.cache, filename);
      file.create({ overwrite: true });
      await file.write(pngBytes);
      await Sharing.shareAsync(file.uri, {
        mimeType: "image/png",
        UTI: "public.png",
        dialogTitle
      });
      return "shared-image";
    }
  } catch {
    // Fall back to text Share sheet below
  }

  try {
    await Share.share({ message: fallbackMessage });
    return "shared-text";
  } catch {
    return "unavailable";
  }
}
