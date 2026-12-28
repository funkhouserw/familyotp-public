import { describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({
  Platform: { OS: "ios" },
  StatusBar: () => null,
  View: () => null,
  useColorScheme: () => "light"
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaInsetsContext: { Provider: () => null }
}));
import { HEX, type AppTheme, type ToneName } from "../theme";

function linearize(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const AVATAR_TINTS = ["#FDE68A", "#BFDBFE", "#FBCFE8", "#DDD6FE", "#FED7AA", "#BBF7D0"];

describe("WCAG 2.2 AA contrast verification", () => {
  const themes: AppTheme[] = ["light", "dark", "high-contrast"];
  const tones: ToneName[] = ["sheet", "board"];

  for (const theme of themes) {
    for (const tone of tones) {
      it(`${theme}/${tone} meets >= 4.5:1 on all text/background pairs`, () => {
        const s = HEX[theme][tone];
        const pairs: Array<[string, string, string]> = [
          ["ink on bg", s.ink, s.bg],
          ["ink on surface", s.ink, s.surface],
          ["ink on surfaceMuted", s.ink, s.surfaceMuted],
          ["ink on accentSoft", s.ink, s.accentSoft],
          ["inkMuted on bg", s.inkMuted, s.bg],
          ["inkMuted on surface", s.inkMuted, s.surface],
          ["inkMuted on surfaceMuted", s.inkMuted, s.surfaceMuted],
          ["inkSubtle on bg", s.inkSubtle, s.bg],
          ["inkSubtle on surface", s.inkSubtle, s.surface],
          ["accentInk on accent", s.accentInk, s.accent],
          ["safe on surface", s.safe, s.surface],
          ["safe on safeSoft", s.safe, s.safeSoft],
          ["caution on cautionSoft", s.caution, s.cautionSoft],
          ["danger on dangerSoft", s.danger, s.dangerSoft],
          ["danger on bg", s.danger, s.bg],
          ["danger on surface", s.danger, s.surface],
          ["matchInk on matchBg", s.matchInk, s.matchBg],
          ["warnInk on warnBg", s.warnInk, s.warnBg],
          ["stopInk on stopBg", s.stopInk, s.stopBg],
          ["onStopBtnInk on onStopBtnBg", s.onStopBtnInk, s.onStopBtnBg],
          ["chipInk on chipBg", s.chipInk, s.chipBg],
          ["chipActiveInk on chipActiveBg", s.chipActiveInk, s.chipActiveBg]
        ];
        for (const [label, fg, bg] of pairs) {
          const ratio = contrastRatio(fg, bg);
          expect(ratio, `${theme}/${tone} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
        }
      });

      it(`${theme}/${tone} meets WCAG 1.4.11 >= 3:1 on interactive borders & Switch states`, () => {
        const s = HEX[theme][tone];
        expect(s.switchTrackOff, `${theme}/${tone} switchTrackOff must differ from switchTrackOn`).not.toBe(
          s.switchTrackOn
        );
        const nonTextPairs: Array<[string, string, string, number]> = [
          ["controlBorder on bg", s.controlBorder, s.bg, 3.0],
          ["controlBorder on surface", s.controlBorder, s.surface, 3.0],
          ["switchTrackOff on surface", s.switchTrackOff, s.surface, 3.0],
          ["switchThumbOff on switchTrackOff", s.switchThumbOff, s.switchTrackOff, 3.0],
          ["switchThumbOn on switchTrackOn", s.switchThumbOn, s.switchTrackOn, 4.5],
          ["onStopBtnBg on stopBg", s.onStopBtnBg, s.stopBg, 3.0]
        ];
        for (const [label, fg, bg, min] of nonTextPairs) {
          const ratio = contrastRatio(fg, bg);
          expect(ratio, `${theme}/${tone} ${label}: ${fg} on ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(min);
        }
      });
    }
  }

  it("all avatar initial tints achieve >= 7:1 contrast with dark ink #18181B", () => {
    for (const tint of AVATAR_TINTS) {
      expect(contrastRatio("#18181B", tint), tint).toBeGreaterThanOrEqual(7.0);
    }
  });
});
