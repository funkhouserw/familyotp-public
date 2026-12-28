import React, { useState } from "react";
import { View } from "react-native";
import { T } from "../ui";
import { RealQrCode } from "./RealQrCode";

/** Bigger than this is harder to fit in the other camera's view, not easier. */
const MAX_SIDE = 520;

/**
 * A code for another phone to scan. Leave `size` out and it takes the full width it is given, which is
 * what you want: put it in a full-bleed spot. Without a `value` it draws a stand-in for pictures of the app.
 */
export function QrFrame({
  value,
  seed = 1,
  label,
  size,
  caption
}: {
  value?: string;
  seed?: number;
  label?: string;
  size?: number;
  caption?: string;
}) {
  const [width, setWidth] = useState(0);
  const side = size ?? Math.min(width, MAX_SIDE);
  return (
    <View style={{ gap: 8, alignSelf: size ? "center" : "stretch" }}>
      <View
        onLayout={size ? undefined : (e) => setWidth(Math.floor(e.nativeEvent.layout.width))}
        style={{ backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", minHeight: side || 300 }}
      >
        {side > 0 ? (
          <RealQrCode
            value={value ?? `Family OTP example ${seed}`}
            size={side}
            label={label ?? (value ? undefined : "Example QR code")}
          />
        ) : null}
      </View>
      {caption ? (
        <T quiet center>
          {caption}
        </T>
      ) : null}
    </View>
  );
}
