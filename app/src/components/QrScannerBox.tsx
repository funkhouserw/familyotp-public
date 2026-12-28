import React, { useEffect, useRef, useState } from "react";
import { AppState, Linking, Pressable, View, Text } from "react-native";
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
  const [torchOn, setTorchOn] = useState(false);
  const [mountError, setMountError] = useState(false);
  const [appActive, setAppActive] = useState(true);
  const lastScanRef = useRef<{ value: string; atMs: number } | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppActive(next === "active");
      if (next !== "active") setTorchOn(false);
    });
    return () => sub.remove();
  }, []);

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
      setPhotoError(
        "Could not read a QR code from that picture on this phone. Scan with the camera or paste the 4 sentences instead."
      );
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
        {granted && !paused && appActive && !mountError ? (
          <>
            <CameraView
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onBarcodeScanned={handleBarcodeScanned}
              onMountError={() => setMountError(true)}
              style={{ width: "100%", height: "100%" }}
            />
            <QrFinder color="#FFFFFF" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={torchOn ? "Turn off flashlight" : "Turn on flashlight"}
              onPress={() => setTorchOn((v) => !v)}
              style={{
                position: "absolute",
                right: 12,
                bottom: 12,
                minHeight: 44,
                minWidth: 44,
                paddingHorizontal: 14,
                borderRadius: 999,
                backgroundColor: torchOn ? "#FFFFFF" : "rgba(0,0,0,0.65)",
                justifyContent: "center",
                alignItems: "center"
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "700", color: torchOn ? "#121915" : "#FFFFFF" }}>
                {torchOn ? "Light on" : "Light"}
              </Text>
            </Pressable>
          </>
        ) : (
          <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 22, gap: 16 }}>
            <Text style={{ fontSize: 18, fontWeight: "700", color: "#F4F4F6", textAlign: "center" }}>
              {mountError
                ? "Camera is busy (e.g. in a video call) or unavailable. Use Open QR photo or Paste 4 sentences."
                : paused || !appActive
                  ? "Camera paused"
                  : blocked
                    ? "Camera access is turned off for Family OTP."
                    : helperText ?? "Scan a Family OTP QR code using your camera."}
            </Text>
            {mountError || paused || !appActive ? null : blocked ? (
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
