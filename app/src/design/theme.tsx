import React, { createContext, useContext, useMemo } from "react";
import { Platform, StatusBar, useColorScheme, View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";

/**
 * Family OTP v3.1 — Calm Warm-Neutral, WCAG 2.2 AA Design System
 *
 * Zero green-to-white gradients. Restful, plain, and legible under stress:
 *   - Light: warm paper ground (#F7F6F3), crisp white cards (#FFFFFF), stone muted (#ECEAE4), charcoal ink (#18181B)
 *   - Dark: calm neutral charcoal (#111214), elevated cards (#1B1D21), crisp off-white ink (#F4F4F6)
 *   - High-Contrast: pure black/white with explicit 2px structural borders
 *
 * Semantic Match (green), Caution (amber), and Stop (red) are reserved strictly for outcome banners/screens.
 * Code colors (OTP_COLORS in palette.ts) stay strictly reserved for visual verification tokens.
 */

export type StyleDirection = "airy" | "tactile" | "studio";
export type AppTheme = "light" | "dark" | "high-contrast";
export type AppearanceSetting = "system" | AppTheme;
export type CvdMode = "normal" | "protanopia" | "deuteranopia" | "tritanopia" | "grayscale";
export type ToneName = "sheet" | "board";

export interface HexSet {
  bg: string;
  surface: string;
  surfaceMuted: string;
  surfaceSubtle: string;
  border: string;
  borderStrong: string;
  /** High-contrast boundary (>=3:1 against bg & surface) for interactive controls (WCAG 1.4.11). */
  controlBorder: string;
  /** Accessible Switch track/thumb tokens (distinct ON vs OFF in all themes including HC). */
  switchTrackOff: string;
  switchThumbOff: string;
  switchTrackOn: string;
  switchThumbOn: string;
  /** Secondary button surface/ink placed on red stopBg screens. */
  onStopBtnBg: string;
  onStopBtnInk: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  accent: string;
  accentSoft: string;
  accentInk: string;
  safe: string;
  safeSoft: string;
  caution: string;
  cautionSoft: string;
  danger: string;
  dangerSoft: string;
  /** Semantic outcome & control tokens */
  matchBg: string;
  matchInk: string;
  warnBg: string;
  warnInk: string;
  stopBg: string;
  stopInk: string;
  chipBg: string;
  chipInk: string;
  chipActiveBg: string;
  chipActiveInk: string;
}

export interface ThemeTokens extends HexSet {
  theme: AppTheme;
  cvd: CvdMode;
  tone: ToneName;
  isDark: boolean;
  isHighContrast: boolean;
  cardClass: string;
  mutedPanelClass: string;
  inputClass: string;
}

export const PLUM = "#18181B";
export const CREAM = "#FFFFFF";
export const PINK = "#E9ECEF";
export const TANGERINE = "#B45309";

const LIGHT_SET: HexSet = {
  bg: "#F7F6F3",
  surface: "#FFFFFF",
  surfaceMuted: "#ECEAE4",
  surfaceSubtle: "#F2F0EB",
  border: "#DDD9D0",
  borderStrong: "#18181B",
  controlBorder: "#75726B",
  switchTrackOff: "#75726B",
  switchThumbOff: "#FFFFFF",
  switchTrackOn: "#1E242B",
  switchThumbOn: "#FFFFFF",
  onStopBtnBg: "#FFFFFF",
  onStopBtnInk: "#18181B",
  ink: "#18181B",
  inkMuted: "#4B5563",
  inkSubtle: "#52525B",
  accent: "#1E242B",
  accentSoft: "#E9ECEF",
  accentInk: "#FFFFFF",
  safe: "#0F5132",
  safeSoft: "#E7F5EC",
  caution: "#78350F",
  cautionSoft: "#FEF3C7",
  danger: "#991B1B",
  dangerSoft: "#FEE2E2",
  matchBg: "#E7F5EC",
  matchInk: "#0F5132",
  warnBg: "#FEF3C7",
  warnInk: "#78350F",
  stopBg: "#B42318",
  stopInk: "#FFFFFF",
  chipBg: "#FFFFFF",
  chipInk: "#18181B",
  chipActiveBg: "#1E242B",
  chipActiveInk: "#FFFFFF"
};

const DARK_SET: HexSet = {
  bg: "#111214",
  surface: "#1B1D21",
  surfaceMuted: "#272A30",
  surfaceSubtle: "#16181C",
  border: "#383C44",
  borderStrong: "#F4F4F6",
  controlBorder: "#7C828D",
  switchTrackOff: "#7C828D",
  switchThumbOff: "#111214",
  switchTrackOn: "#F4F4F6",
  switchThumbOn: "#111214",
  onStopBtnBg: "#FFFFFF",
  onStopBtnInk: "#18181B",
  ink: "#F4F4F6",
  inkMuted: "#C4C7CE",
  inkSubtle: "#A9AEB7",
  accent: "#F4F4F6",
  accentSoft: "#272A30",
  accentInk: "#111214",
  safe: "#86EFAC",
  safeSoft: "#143020",
  caution: "#FDE68A",
  cautionSoft: "#3B2708",
  danger: "#FCA5A5",
  dangerSoft: "#3E1515",
  matchBg: "#143522",
  matchInk: "#BBF7D0",
  warnBg: "#3D2A09",
  warnInk: "#FEF08A",
  stopBg: "#B42318",
  stopInk: "#FFFFFF",
  chipBg: "#1B1D21",
  chipInk: "#F4F4F6",
  chipActiveBg: "#F4F4F6",
  chipActiveInk: "#111214"
};

const HC_LIGHT_SET: HexSet = {
  bg: "#FFFFFF",
  surface: "#FFFFFF",
  surfaceMuted: "#EAEAEA",
  surfaceSubtle: "#F4F4F4",
  border: "#000000",
  borderStrong: "#000000",
  controlBorder: "#000000",
  switchTrackOff: "#595959",
  switchThumbOff: "#FFFFFF",
  switchTrackOn: "#000000",
  switchThumbOn: "#FFFFFF",
  onStopBtnBg: "#FFFFFF",
  onStopBtnInk: "#000000",
  ink: "#000000",
  inkMuted: "#000000",
  inkSubtle: "#1A1A1A",
  accent: "#000000",
  accentSoft: "#E6E6E6",
  accentInk: "#FFFFFF",
  safe: "#000000",
  safeSoft: "#E6F4EA",
  caution: "#000000",
  cautionSoft: "#FFF4CC",
  danger: "#990000",
  dangerSoft: "#FEE2E2",
  matchBg: "#E6F4EA",
  matchInk: "#000000",
  warnBg: "#FFF4CC",
  warnInk: "#000000",
  stopBg: "#8B0000",
  stopInk: "#FFFFFF",
  chipBg: "#FFFFFF",
  chipInk: "#000000",
  chipActiveBg: "#000000",
  chipActiveInk: "#FFFFFF"
};

const HC_DARK_SET: HexSet = {
  bg: "#000000",
  surface: "#141414",
  surfaceMuted: "#262626",
  surfaceSubtle: "#0D0D0D",
  border: "#FFFFFF",
  borderStrong: "#FFFFFF",
  controlBorder: "#FFFFFF",
  switchTrackOff: "#767676",
  switchThumbOff: "#000000",
  switchTrackOn: "#FFFFFF",
  switchThumbOn: "#000000",
  onStopBtnBg: "#FFFFFF",
  onStopBtnInk: "#000000",
  ink: "#FFFFFF",
  inkMuted: "#FFFFFF",
  inkSubtle: "#F0F0F0",
  accent: "#FFFFFF",
  accentSoft: "#262626",
  accentInk: "#000000",
  safe: "#FFFFFF",
  safeSoft: "#12301E",
  caution: "#FFFFFF",
  cautionSoft: "#3B2800",
  danger: "#FFFFFF",
  dangerSoft: "#5C0000",
  matchBg: "#12301E",
  matchInk: "#FFFFFF",
  warnBg: "#3B2800",
  warnInk: "#FFFFFF",
  stopBg: "#7A0000",
  stopInk: "#FFFFFF",
  chipBg: "#000000",
  chipInk: "#FFFFFF",
  chipActiveBg: "#FFFFFF",
  chipActiveInk: "#000000"
};

export const HEX: Record<AppTheme, Record<ToneName, HexSet>> = {
  light: {
    sheet: LIGHT_SET,
    board: LIGHT_SET
  },
  dark: {
    sheet: DARK_SET,
    board: DARK_SET
  },
  "high-contrast": {
    sheet: HC_LIGHT_SET,
    board: HC_DARK_SET
  }
};

export function resolveEffectiveTheme(
  pref: AppearanceSetting | undefined,
  systemScheme: "light" | "dark" | null | undefined
): AppTheme {
  if (!pref || pref === "system") {
    return systemScheme === "dark" ? "dark" : "light";
  }
  return pref;
}

export function resolveThemeTokens(
  theme: AppTheme = "light",
  cvd: CvdMode = "normal",
  tone: ToneName = "sheet"
): ThemeTokens {
  const isHighContrast = theme === "high-contrast";
  const edge = isHighContrast ? "border-2 border-ink" : "";
  const set = HEX[theme][tone];
  return {
    ...set,
    theme,
    cvd,
    tone,
    isDark: theme === "dark" || (isHighContrast && tone === "board"),
    isHighContrast,
    cardClass: `bg-surface ${edge}`,
    mutedPanelClass: `bg-surface-muted ${edge}`,
    inputClass: `bg-surface text-ink border border-hairline`
  };
}

function triplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${n >> 16} ${(n >> 8) & 255} ${n & 255}`;
}

function varStyle(t: ThemeTokens): Record<string, string> | undefined {
  const raw: Record<string, string> = {
    "--fotp-canvas": triplet(t.bg),
    "--fotp-surface": triplet(t.surface),
    "--fotp-surface-muted": triplet(t.surfaceMuted),
    "--fotp-surface-subtle": triplet(t.surfaceSubtle),
    "--fotp-hairline": triplet(t.border),
    "--fotp-hairline-strong": triplet(t.borderStrong),
    "--fotp-ink": triplet(t.ink),
    "--fotp-ink-muted": triplet(t.inkMuted),
    "--fotp-ink-subtle": triplet(t.inkSubtle),
    "--fotp-accent": triplet(t.accent),
    "--fotp-accent-soft": triplet(t.accentSoft),
    "--fotp-accent-ink": triplet(t.accentInk),
    "--fotp-safe": triplet(t.safe),
    "--fotp-safe-soft": triplet(t.safeSoft),
    "--fotp-caution": triplet(t.caution),
    "--fotp-caution-soft": triplet(t.cautionSoft),
    "--fotp-danger": triplet(t.danger),
    "--fotp-danger-soft": triplet(t.dangerSoft)
  };
  if (Platform.OS === "web") return raw;
  return undefined;
}

const ThemeContext = createContext<ThemeTokens>(resolveThemeTokens());

export function ThemeProvider({
  theme = "light",
  cvd = "normal",
  tone = "sheet",
  children
}: {
  theme?: AppTheme;
  cvd?: CvdMode;
  tone?: ToneName;
  children: React.ReactNode;
}) {
  const tokens = useMemo(() => resolveThemeTokens(theme, cvd, tone), [theme, cvd, tone]);
  return (
    <ThemeContext.Provider value={tokens}>
      <View style={[{ flex: 1, backgroundColor: tokens.bg }, varStyle(tokens) as never]}>
        <StatusBar barStyle={isPaleHex(tokens.bg) ? "dark-content" : "light-content"} />
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

/** Auto-resolves AppearanceSetting ("system" | "light" | "dark" | "high-contrast") via OS scheme. */
export function useResolvedAppTheme(pref?: AppearanceSetting): AppTheme {
  const systemScheme = useColorScheme();
  return resolveEffectiveTheme(pref, systemScheme);
}

export type Edge = "ground" | "lit" | "alert" | "cream" | "paper" | "board" | "foot";

function edgeColor(edge: Edge, t: ThemeTokens): string {
  if (edge === "lit") return t.surface;
  if (edge === "alert") return t.warnBg;
  if (edge === "cream") return t.accent;
  if (edge === "paper") return t.bg;
  if (edge === "board") return t.bg;
  return edge === "foot" ? t.surface : t.bg;
}

export function isPaleHex(hex: string): boolean {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r * 0.299 + g * 0.587 + b * 0.114 > 140;
}

function isPale(hex: string): boolean {
  return isPaleHex(hex);
}

export function Tone({
  tone,
  fill = false,
  top = "ground",
  bottom = "ground",
  style,
  children
}: {
  tone: ToneName;
  fill?: boolean;
  top?: Edge;
  bottom?: Edge;
  style?: React.ComponentProps<typeof View>["style"];
  children: React.ReactNode;
}) {
  const parent = useContext(ThemeContext);
  const tokens = useMemo(() => resolveThemeTokens(parent.theme, parent.cvd, tone), [parent.theme, parent.cvd, tone]);
  const insets = useContext(SafeAreaInsetsContext);
  const topColor = edgeColor(top, tokens);
  return (
    <ThemeContext.Provider value={tokens}>
      <View style={[fill ? { flex: 1 } : null, { backgroundColor: tokens.bg }, varStyle(tokens) as never, style]}>
        {fill ? <StatusBar barStyle={isPale(topColor) ? "dark-content" : "light-content"} /> : null}
        {fill && insets?.top ? <View style={{ height: insets.top, backgroundColor: topColor }} /> : null}
        {children}
        {fill && insets?.bottom ? <View style={{ height: insets.bottom, backgroundColor: edgeColor(bottom, tokens) }} /> : null}
      </View>
    </ThemeContext.Provider>
  );
}

export function useAppTheme(): ThemeTokens {
  return useContext(ThemeContext);
}
