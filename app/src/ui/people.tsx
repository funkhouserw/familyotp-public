import React, { createContext, useContext } from "react";
import { View } from "react-native";
import Svg, { G, Path } from "react-native-svg";
import { CREAM, PINK, TANGERINE, useAppTheme } from "../design/theme";

/**
 * People. Everyone is three blocks stacked up, worked out from their name, so the same person looks the
 * same on every phone in the family. Built from arches, halves and slabs in cream, pink and tangerine:
 * never a code shape, never a code pattern, always stacked and never in a row of three loose pieces.
 */
const FEET: ((f: string) => React.ReactNode)[] = [
  (f) => <Path d="M6 100 V60 H54 V100 H40 V88 A10 10 0 0 0 20 88 V100 Z" fill={f} />,
  (f) => <Path d="M0 100 A30 40 0 0 1 60 100 Z" fill={f} />,
  (f) => <Path d="M16 60 H44 L58 100 H2 Z" fill={f} />,
  (f) => <Path d="M8 60 H52 V100 H8 Z" fill={f} />,
  (f) => <Path d="M4 60 H56 A28 40 0 0 1 36 100 H24 A28 40 0 0 1 4 60 Z" fill={f} />,
  (f) => <Path d="M6 60 H26 V100 H6 Z M34 60 H54 V100 H34 Z" fill={f} />,
  (f) => <Path d="M8 60 H52 V74 H44 V100 H34 V80 H26 V100 H16 V74 H8 Z" fill={f} />,
  (f) => <Path d="M2 60 H58 L44 80 L58 100 H2 L16 80 Z" fill={f} />
];
const MIDDLES: ((f: string) => React.ReactNode)[] = [
  (f) => <Path d="M0 34 H60 A30 26 0 0 1 0 34 Z" fill={f} />,
  (f) => <Path d="M10 34 H50 V60 H10 Z" fill={f} />,
  (f) => <Path d="M2 60 A28 26 0 0 1 58 60 Z" fill={f} />,
  (f) => <Path d="M0 34 H60 V44 H0 Z M12 48 H48 V60 H12 Z" fill={f} />,
  (f) => <Path d="M4 34 H30 A26 26 0 0 1 56 60 H4 Z" fill={f} />,
  (f) => <Path d="M8 34 H52 L40 60 H20 Z" fill={f} />,
  (f) => <Path d="M22 34 H38 V41 H58 V53 H38 V60 H22 V53 H2 V41 H22 Z" fill={f} />,
  (f) => <Path d="M14 34 H46 A13 13 0 0 1 46 60 H14 A13 13 0 0 1 14 34 Z" fill={f} />
];
const TOPS: ((f: string) => React.ReactNode)[] = [
  (f) => <Path d="M14 34 A16 30 0 0 1 46 34 Z" fill={f} />,
  (f) => <Path d="M14 6 H46 V20 A16 14 0 0 1 14 20 Z" fill={f} />,
  (f) => <Path d="M16 34 V4 A30 30 0 0 1 46 34 Z" fill={f} />,
  (f) => <Path d="M12 34 V6 H24 V15 H36 V24 H48 V34 Z" fill={f} />,
  (f) => <Path d="M30 0 A24 24 0 0 1 30 34 A24 24 0 0 1 30 0 Z" fill={f} />,
  (f) => <Path d="M18 12 H42 V34 H18 Z M8 6 H52 V13 H8 Z" fill={f} />,
  (f) => <Path d="M14 34 V6 L22 16 L30 4 L38 16 L46 6 V34 Z" fill={f} />,
  (f) => <Path d="M30 2 C32 18 38 24 54 28 V34 H6 V28 C22 24 28 18 30 2 Z" fill={f} />,
  (f) => <Path d="M30 34 H18 V24 A17 11 0 1 1 42 24 V34 Z" fill={f} />,
  (f) => <Path d="M12 34 V16 A18 14 0 0 1 48 16 V34 H38 V22 H22 V34 Z" fill={f} />,
  (f) => <Path d="M2 34 V26 H16 V8 H44 V26 H58 V34 Z" fill={f} />,
  (f) => <Path d="M12 34 V10 A9 9 0 0 1 30 10 A9 9 0 0 1 48 10 V34 Z" fill={f} />,
  (f) => <Path d="M16 34 L10 4 L34 14 L44 34 Z" fill={f} />,
  (f) => <Path d="M14 34 V14 H24 V4 H36 V14 H46 V34 Z" fill={f} />
];
/** The library's own type leaves out stroke settings on a group, though it honours them. */
const Part = G as React.ComponentType<{ children: React.ReactNode; transform?: string; stroke?: string; strokeWidth?: number; strokeLinejoin?: "round" }>;
type Livery = [string, string, string];
const ON_BOARD: Livery[] = [
  [CREAM, PINK, TANGERINE],
  [PINK, TANGERINE, CREAM],
  [TANGERINE, CREAM, PINK],
  [CREAM, TANGERINE, CREAM],
  [PINK, CREAM, PINK],
  [TANGERINE, PINK, CREAM]
];
const BEET = "#5A0F3A";
const ROSE = "#C2356B";
/** On pink paper the pink and cream blocks would vanish, so the same people are printed darker. */
const swap: Record<string, string> = { [CREAM]: BEET, [PINK]: ROSE, [TANGERINE]: TANGERINE };

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Set while one particular person's screens are open, when someone else on this phone has the same name. */
export const LookContext = createContext<{ name: string; seed: string } | null>(null);

export function Person({
  name,
  height,
  fallen
}: {
  name: string;
  height: number;
  /** Lying on their side: this person's phone still needs something */
  fallen?: boolean;
}) {
  const t = useAppTheme();
  const look = useContext(LookContext);
  const h = hash(`${look && look.name === name.trim() ? look.seed : name.trim()} at the table`);
  const base = ON_BOARD[h % 6];
  const ink: Livery = t.isHighContrast
    ? (base.map((c) => (c === PINK ? (t.bg === "#000000" ? "#9C9C9C" : "#6A6A6A") : c === TANGERINE ? "none" : t.ink)) as Livery)
    : t.isDark
      ? base
      : (base.map((c) => swap[c]) as Livery);
  const w = height * 0.6;
  // High contrast trades the three colors for solid, grey and hollow, so people still differ.
  const line = t.isHighContrast ? { stroke: t.ink, strokeWidth: 3, strokeLinejoin: "round" as const } : {};
  const body = (
    <Svg width={w} height={height} viewBox="0 0 60 100">
      {/* In high contrast every block is the same ink, so squeeze the ends to leave real gaps between them. */}
      <Part {...line} transform={t.isHighContrast ? "translate(2.4 9) scale(0.92 0.895)" : undefined}>{FEET[(h >>> 4) % FEET.length](ink[0])}</Part>
      <Part {...line} transform={t.isHighContrast ? "translate(2.4 3.8) scale(0.92)" : undefined}>{MIDDLES[(h >>> 9) % MIDDLES.length](ink[1])}</Part>
      <Part {...line} transform={t.isHighContrast ? "translate(2.4 2) scale(0.92 0.84)" : undefined}>{TOPS[(h >>> 14) % TOPS.length](ink[2])}</Part>
    </Svg>
  );
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={fallen ? { width: height, height: w } : undefined}
    >
      {fallen ? (
        <View style={{ position: "absolute", left: (height - w) / 2, top: (w - height) / 2, transform: [{ rotate: "-90deg" }] }}>
          {body}
        </View>
      ) : (
        body
      )}
    </View>
  );
}

/** A group standing together, shoulder to shoulder on the same line. */
export function People({
  names,
  height,
  fallen = [],
  max = 6
}: {
  names: string[];
  height: number;
  fallen?: string[];
  max?: number;
}) {
  // Whoever needs attention must never be the one who gets cut off.
  const order = [...names].sort((a, b) => Number(fallen.includes(b)) - Number(fallen.includes(a)));
  const shown = new Set(order.slice(0, max));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3 }}>
      {names
        .filter((n) => shown.has(n))
        .map((n, i) => (
          <Person key={`${n}-${i}`} name={n} height={height} fallen={fallen.includes(n)} />
        ))}
    </View>
  );
}

/** What to call someone inside a sentence: long names go down to the first part. Their full name stays by their figure. */
export function callName(name: string): string {
  const n = name.trim();
  if ([...n].length <= 14) return n;
  const first = n.split(/\s+/)[0];
  return [...first].length <= 14 ? first : `${[...first].slice(0, 12).join("")}…`;
}
