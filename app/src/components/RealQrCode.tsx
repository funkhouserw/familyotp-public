import React, { memo, useMemo } from "react";
import { PixelRatio, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import QRCode from "qrcode";

/** Clear space the standard asks for on every side, in modules. */
const QUIET = 4;
const DARK = "#121915";

/**
 * A plain, scannable QR code: dark plum on pure white, square modules, full quiet zone, nothing on top.
 * `size` is the whole white square. Modules snap to whole screen pixels so edges stay crisp for the camera.
 */
export const RealQrCode = memo(function RealQrCode({
  value,
  size = 240,
  label = "QR code for the other phone to scan"
}: {
  value: string;
  size?: number;
  label?: string;
}) {
  const { d, count } = useMemo(() => {
    // On a screen there is no dirt to correct for, so long codes trade correction for bigger modules.
    const m = QRCode.create(value, { errorCorrectionLevel: value.length > 300 ? "L" : "M" }).modules;
    let path = "";
    for (let r = 0; r < m.size; r++) {
      for (let c = 0; c < m.size; c++) {
        if (!m.get(r, c)) continue;
        const from = c;
        while (c + 1 < m.size && m.get(r, c + 1)) c++;
        path += `M${from} ${r}h${c - from + 1}v1h${from - c - 1}z`;
      }
    }
    return { d: path, count: m.size };
  }, [value]);

  const px = PixelRatio.get();
  const cell = Math.max(1, Math.floor((size * px) / (count + QUIET * 2))) / px;
  const side = cell * count;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: size, height: size, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}
    >
      <Svg width={side} height={side} viewBox={`0 0 ${count} ${count}`}>
        <Path d={d} fill={DARK} />
      </Svg>
    </View>
  );
});
