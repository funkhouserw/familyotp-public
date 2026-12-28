import React from "react";
import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { T, useAppTheme } from "../../../ui";
import { useFit } from "./shared";

/** The few things in this area that are neither people nor pieces, cut from the same paper. */

/** A handset put down on its base: the call is over. `lifted` is a call still going on. */
export function Handset({ width, color, hole, lifted }: { width: number; color: string; hole: string; lifted?: boolean }) {
  return (
    <Svg width={width} height={width * 0.62} viewBox="0 0 200 124">
      <Path
        d="M4 60 V44 Q4 6 58 6 H142 Q196 6 196 44 V60 H138 V40 H62 V60 Z"
        fill={color}
        transform={lifted ? "translate(10 16) rotate(-12 100 30) scale(0.86)" : undefined}
      />
      <Path d="M66 50 H134 V66 L184 122 H16 L66 66 Z" fill={color} transform={lifted ? "translate(24 36) scale(0.72)" : undefined} />
      <Circle cx={100} cy={lifted ? 104 : 94} r={lifted ? 10 : 14} fill={hole} />
    </Svg>
  );
}

/** The phone in your hand, standing where a person would. What it expected is its own doing, not yours. */
export function PhoneBlock({ height, color, hole }: { height: number; color: string; hole: string }) {
  return (
    <Svg width={height * 0.6} height={height} viewBox="0 0 60 100">
      <Rect x={6} y={0} width={48} height={100} fill={color} />
      <Rect x={13} y={10} width={34} height={68} fill={hole} />
      <Circle cx={30} cy={89} r={5} fill={color === hole ? "none" : hole} />
    </Svg>
  );
}

/** Once more, from the start */
export function Loop({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M52 26 A30 30 0 1 1 22 56" fill="none" stroke={color} strokeWidth={17} />
      <Path d="M56 2 V50 L22 26 Z" fill={color} />
    </Svg>
  );
}

/** "Hang up." is orange; in high contrast it is the reverse of a match, white on black inside a heavy frame. */
export function useAlarm() {
  const t = useAppTheme();
  return t.isHighContrast ? { ground: t.bg, ink: t.ink, frame: 12 } : { ground: t.cautionSoft, ink: t.caution, frame: 0 };
}

/** The two words, with the handset going down beside the short one. */
export function HangWords({ w, size }: { w: number; size: number }) {
  const { px } = useFit();
  const { ground, ink } = useAlarm();
  return (
    <View>
      <T size={px(size)} bold color={ink} accessibilityRole="header" style={{ lineHeight: px(size * 0.92), letterSpacing: px(-0.02 * size) }}>
        {"Hang\nup."}
      </T>
      <View pointerEvents="none" style={{ position: "absolute", left: size * 1.37, bottom: size * 0.1 }}>
        <Handset width={Math.max(0, Math.min(w - size * 1.37, size))} color={ink} hole={ground} />
      </View>
    </View>
  );
}

/** The two words, each with a bar beside it running off the edge: together, one big equals sign. */
export function SameWords({ w, size }: { w: number; size: number }) {
  const t = useAppTheme();
  const { px } = useFit();
  // The bars take whatever the words leave, so bigger letters make them shorter and never run into them.
  return (
    <View style={{ width: w, flexDirection: "row", gap: size * 0.14 }}>
      <T size={px(size)} bold accessibilityRole="header" style={{ lineHeight: px(size * 0.94), flexShrink: 0 }}>
        {"Same\ncode."}
      </T>
      <View style={{ flex: 1 }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ flex: 1, justifyContent: "center" }}>
            <View style={{ height: size * 0.46, backgroundColor: t.accent }} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** The biggest those words can be and still leave room for the bars */
export const sameSize = (w: number) => (w * 0.72 - 8) / 2.5;
