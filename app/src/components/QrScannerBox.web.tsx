import React from "react";
import { View } from "react-native";
import { T, Tone, useAppTheme } from "../ui";
import { QrFinder } from "./QrFinder";

export interface QrScannerBoxProps {
  onScan: (data: string) => void;
  paused?: boolean;
  /** Strictly true ONLY for ephemeral remote-swap screens (FOTP1R1. / FOTP1R2.). */
  allowPhotoImport?: boolean;
  helperText?: string;
  height?: number;
}

/** Desktop stand-in. There is no camera here; the paste box that goes with it is `PasteCode`. */
export function QrScannerBox({ paused = false, allowPhotoImport = false, helperText, height = 390 }: QrScannerBoxProps) {
  return (
    <Tone tone="board" style={{ height: allowPhotoImport ? Math.min(height, 280) : height, overflow: "hidden" }}>
      <Inside>
        {paused
          ? "The camera is resting."
          : allowPhotoImport
            ? "On a phone, you open the picture here."
            : helperText ?? "On a phone, the camera shows here."}
      </Inside>
    </Tone>
  );
}

function Inside({ children }: { children: string }) {
  const t = useAppTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <QrFinder color={t.ink} />
      <T size="lead" bold center style={{ maxWidth: 210 }}>
        {children}
      </T>
    </View>
  );
}
