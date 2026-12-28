import React, { createContext, useContext, useState } from "react";
import { KeyboardAvoidingView, Platform, View, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import type { LivePresetId, RefreshPeriod } from "../../core/otp";
import { resolveThemeTokens } from "../../design/theme";
import { callName, useAppTheme } from "../../ui";

/** One person at the table. The first in a list is always whoever is holding this phone. */
export interface Seat {
  name: string;
  presetId: LivePresetId;
}

/* ------------------------------------------------------------------- Room */

/** How much space the screen really has right now. Shrinks when the keyboard is up. */
const Room = createContext({ w: 390, h: 844 });
export const useRoom = () => useContext(Room);

export function Table({ children }: { children: React.ReactNode }) {
  const [room, setRoom] = useState({ w: 390, h: 844 });
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "web" ? undefined : "padding"}>
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) setRoom({ w: width, h: height });
        }}
      >
        <Room.Provider value={room}>{children}</Room.Provider>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Board colors, for a component that sets up its own board and so is not lying on it yet. */
export function useBoard() {
  const t = useAppTheme();
  return resolveThemeTokens(t.theme, t.cvd, "board");
}

/** From here up, things that stood side by side go one per line. */
export const BIG_TEXT = 1.3;

/**
 * Type sizes that respect the phone's text size setting. `fit` never lets the longest word break.
 * `shout` is for words already as big as the screen: they stay that big instead of growing again.
 */
export function useFit() {
  const { fontScale = 1 } = useWindowDimensions();
  const { w } = useRoom();
  const word = (text: string, width: number) => width / (Math.max(1, ...text.split(/[\s-]+/).map((x) => [...x].length)) * 0.62) / fontScale;
  return {
    scale: fontScale,
    large: fontScale > BIG_TEXT,
    /** Whether these words can go beside the back arrow or on the main button without one of them breaking */
    whole: (text: string) => word(text, w - 88) >= 30,
    fit: (text: string, width: number, max: number) => Math.floor(Math.min(max, word(text, width))),
    shout: (text: string, width: number, max: number) => Math.floor(Math.min(max / fontScale, word(text, width)))
  };
}

/** Somebody who has not sat down yet: the same three blocks, blank. */
export function Nobody({ height }: { height: number }) {
  const t = useAppTheme();
  return (
    <Svg width={height * 0.6} height={height} viewBox="0 0 60 100">
      <Path d="M8 61 H52 V100 H8 Z M2 59 A28 25 0 0 1 58 59 Z M14 33 A16 29 0 0 1 46 33 Z" fill={t.isHighContrast ? t.surfaceMuted : t.border} />
    </Svg>
  );
}

/* ------------------------------------------------------------------ Words */

export const call = callName;

export function own(name: string): string {
  return `${call(name)}\u2019s`;
}

export function listNames(names: string[]): string {
  const n = names.map(call);
  if (n.length > 3) return `${n[0]}, ${n[1]} and ${n.length - 2} more`;
  return n.length < 2 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

export function sayPeriod(p: RefreshPeriod): string {
  return p === 30 ? "30 seconds" : p === 60 ? "minute" : `${p / 60} minutes`;
}

/** Everything setup knows about the ways to say a code. */
export const WAYS: Record<LivePresetId, { says: string; suits: string }> = {
  "cs_kid_3@v1": {
    says: "Colors and shapes",
    suits: "Good for young children and anyone who doesn\u2019t read."
  },
  "cs_std_3@v1": {
    says: "Colors and shapes, bigger set",
    suits: "Good for older children. Harder to guess than the easy set."
  },
  "n_4@v1": {
    says: "Four numbers",
    suits: "Good for most grown-ups. Quick to say."
  },
  "n_6@v1": {
    says: "Six numbers",
    suits: "Like the codes a bank sends. Much harder to guess than four."
  },
  "w_2@v1": {
    says: "Two words",
    suits: "Good on a bad line, and very hard to guess."
  },
  "w_3@v1": {
    says: "Three words",
    suits: "The hardest to guess, if you don’t mind saying three words."
  },
  "s_only_5@v1": { says: "Five shapes", suits: "Good for anyone who mixes up colors." },
  "c_only_5@v1": { says: "Five colors", suits: "Good for someone who knows colors better than shapes." }
};
