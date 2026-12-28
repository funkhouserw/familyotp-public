import React, { useRef, useState } from "react";
import { Linking, View, Text } from "react-native";
import { CameraView, scanFromURLAsync, useCameraPermissions } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { isAllowedForPhotoImport } from "../core/pairing";
import { useAppTheme } from "../design/theme";
import { ActionButton, Banner } from "../ui/controls";
import { QrFinder } from "./QrFinder";

export interface QrScannerBoxProps {
  onScan: (data: string) => void;
  paused?: boolean;
  /** Strictly true ONLY for ephemeral remote-swap screens (FOTP2. / FOTP1R1. / FOTP1R2.). */
  allowPhotoImport?: boolean;
  helperText?: string;
  height?: number;
}

const DUPLICATE_DEBOUNCE_MS = 1200;

export function QrScannerBox({
  onScan,
  paused = false,
  allowPhotoImport = false,
  helperText,
  height = 340
}: QrScannerBoxProps) {
  const t = useAppTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const [photoError, setPhotoError] = useState<string | null>(null);
  const lastScanRef = useRef<{ value: string; atMs: number } | null>(null);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (paused) return;
    const trimmed = data.trim();
    if (!trimmed) return;
    const now = Date.now();
    const last = lastScanRef.current;
    if (last && last.value === trimmed && now - last.atMs < DUPLICATE_DEBOUNCE_MS) return;
    lastScanRef.current = { value: trimmed, atMs: now };
    setPhotoError(null);
    onScan(trimmed);
  };

  const handlePickPhoto = async () => {
    setPhotoError(null);
    try {
      const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1, allowsEditing: false });
      if (picked.canceled || !picked.assets || picked.assets.length === 0) return;
      const results = await scanFromURLAsync(picked.assets[0].uri, ["qr"]);
      const data = results?.[0]?.data?.trim();
      if (!data) {
        setPhotoError("There is no QR code in that picture. Pick the screenshot they sent you.");
        return;
      }
      if (!isAllowedForPhotoImport(data)) {
        setPhotoError("That QR code can’t be loaded from a picture. Ask them to open Add someone for a fresh temporary code.");
        return;
      }
      onScan(data);
    } catch {
      setPhotoError("That picture would not open. Try another one.");
    }
  };

  const granted = Boolean(permission?.granted);
  const blocked = Boolean(permission && !permission.granted && !permission.canAskAgain);

  return (
    <View style={{ gap: 12 }}>
      {allowPhotoImport ? (
        <View style={{ paddingHorizontal: 18 }}>
          <ActionButton label="Open picture" icon="photo" variant="secondary" onPress={() => void handlePickPhoto()} />
        </View>
      ) : null}
      {photoError ? (
        <View style={{ paddingHorizontal: 18 }}>
          <Banner kind="warn" body={photoError} />
        </View>
      ) : null}
      <View
        style={{
          height: allowPhotoImport ? Math.min(height, 260) : height,
          marginHorizontal: 18,
          borderRadius: 20,
          overflow: "hidden",
          backgroundColor: "#141619",
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder
        }}
      >
        {granted && !paused ? (
          <>
            <CameraView
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={handleBarcodeScanned}
              style={{ width: "100%", height: "100%" }}
            />
            <QrFinder color="#FFFFFF" />
          </>
        ) : (
          <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 22, gap: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: "700", color: "#F4F4F6", textAlign: "center" }}>
              {paused
                ? "Camera paused"
                : blocked
                  ? "Camera access is turned off for Family OTP."
                  : helperText ?? "Scan a Family OTP QR code using your camera."}
            </Text>
            {paused ? null : blocked ? (
              <ActionButton
                label="Open phone Settings"
                icon="settings"
                variant="on-stop"
                onPress={() => void Linking.openSettings()}
              />
            ) : (
              <ActionButton
                label="Turn on camera"
                icon="camera"
                variant="on-stop"
                onPress={() => void requestPermission()}
              />
            )}
          </View>
        )}
      </View>
    </View>
  );
}
