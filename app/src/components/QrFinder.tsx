import React, { useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";

/** Where the other phone's code goes: the three big corner squares every one of these codes has. */
export function QrFinder({ color, inset = 24 }: { color: string; inset?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const side = Math.min(box.w, box.h) - inset * 2;
  const k = side * 0.24;
  const corner = (x: number, y: number) =>
    `M${x} ${y}h${k}v${k}h${-k}z M${x + k / 7} ${y + k / 7}v${(k * 5) / 7}h${(k * 5) / 7}v${(-k * 5) / 7}z M${x + (k * 2) / 7} ${y + (k * 2) / 7}h${(k * 3) / 7}v${(k * 3) / 7}h${(-k * 3) / 7}z`;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}
    >
      {side > 0 ? (
        <Svg width={side} height={side}>
          <Path fillRule="evenodd" fill={color} d={`${corner(0, 0)} ${corner(side - k, 0)} ${corner(0, side - k)}`} />
        </Svg>
      ) : null}
    </View>
  );
}
