import React from "react";
import { Text, type StyleProp, type TextProps, type TextStyle } from "react-native";
import { useAppTheme } from "../design/theme";
import { FALLBACK_WEIGHT, FONT_BODY, FONT_DISPLAY } from "./fonts";

/**
 * The whole scale. Big jumps on purpose: a screen has one shout, some names, and reading text.
 *   shout 64  answers ("Hang up.")
 *   title 40  what this screen is asking
 *   name  28  people, groups, spoken symbols, main actions
 *   lead  21  a sentence that matters
 *   body  18  reading text and controls
 *   small 16  the smallest text allowed
 */
export const SIZE = { shout: 64, title: 40, name: 28, lead: 21, body: 18, small: 16 } as const;
export type TypeSize = keyof typeof SIZE;

export interface TProps extends Omit<TextProps, "style"> {
  size?: TypeSize | number;
  bold?: boolean;
  /** Second voice: same colour family, a step quieter */
  quiet?: boolean;
  color?: string;
  center?: boolean;
  tabular?: boolean;
  style?: StyleProp<TextStyle>;
}

export function T({ size = "body", bold, quiet, color, center, tabular, style, ...rest }: TProps) {
  const t = useAppTheme();
  const px = typeof size === "number" ? size : SIZE[size];
  const heavy = bold ?? px >= SIZE.name;
  return (
    <Text
      {...rest}
      style={[
        {
          fontFamily: heavy ? FONT_DISPLAY : FONT_BODY,
          fontWeight: FALLBACK_WEIGHT ? (heavy ? "800" : "500") : "normal",
          fontSize: px,
          lineHeight: Math.round(px * (px >= 36 ? 1.04 : px >= 24 ? 1.12 : 1.34)),
          letterSpacing: px >= 36 ? -0.012 * px : 0,
          color: color ?? (quiet ? t.inkMuted : t.ink),
          textAlign: center ? "center" : undefined,
          fontVariant: tabular ? ["tabular-nums"] : undefined
        },
        style
      ]}
    />
  );
}

/** Largest size at which the longest word of `text` still fits in `width`. Gabarito ExtraBold averages 0.6em a letter. */
export function fitSize(text: string, width: number, max: number, min = 22): number {
  const longest = Math.max(1, ...text.split(/[\s-]+/).map((w) => [...w].length));
  return Math.max(min, Math.min(max, Math.floor(width / (longest * 0.6))));
}
