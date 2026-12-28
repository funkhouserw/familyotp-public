import React, { useEffect, useRef, useState } from "react";
import { BackHandler, ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from "react-native";
import type { LivePresetId, RefreshPeriod } from "../../../core/otp";
import type { ColorShapeValue } from "../../../design/palette";
import type { ScopeMeta } from "../../../state/store";
import { resolveThemeTokens } from "../../../design/theme";
import { GUTTER, Head, People, Person, Piece, T, Tap, Tone, useAppTheme } from "../../../ui";

/** Pages inside a view: the phone's own back button steps out of the page before it leaves the view. */
export function usePhoneBack(on: boolean, back: () => void) {
  const latest = useRef(back);
  latest.current = back;
  useEffect(() => {
    if (!on) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      latest.current();
      return true;
    });
    return () => sub.remove();
  }, [on]);
}

/** Board colors, for a component that renders its own board screen and so sits outside it. */
export function useBoard() {
  const t = useAppTheme();
  return resolveThemeTokens(t.theme, t.cvd, "board");
}

export function useWidth(start = 350): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(start);
  return [w, (e) => setW(Math.round(e.nativeEvent.layout.width))];
}

/**
 * Sizes for words that must fit a space. The phone multiplies every size by its own text setting, so divide
 * by it first. `big` means there is no longer room for words beside a figure.
 */
export function useFit() {
  const { fontScale = 1, height } = useWindowDimensions();
  const fs = Math.max(1, fontScale);
  const fit = (text: string, width: number, max: number, min = 16) => {
    const longest = Math.max(1, ...text.split(/[\s-]+/).map((x) => [...x].length));
    return Math.max(min / fs, Math.min(max, Math.floor(width / (longest * 0.62) / fs)));
  };
  // On a short phone, or with big text, the picture gives way so the words that matter stay on screen.
  const pic = (full: number) => Math.round(full * (height < 620 || fs >= 1.35 ? 0.42 : height < 700 ? 0.6 : 1));
  return { fs, big: fs >= 1.35, short: height < 700, tiny: height < 620, fit, pic };
}

/** Everyone but me, across every group and pair, each name once. */
export function everyoneElse(scopes: ScopeMeta[]): string[] {
  const seen = new Map<string, string>();
  for (const s of scopes)
    for (const m of s.members) if (m.memberId !== s.myMemberId) seen.set(m.name.trim().toLowerCase(), m.name);
  return [...seen.values()];
}

export function othersIn(scope: ScopeMeta) {
  return scope.members.filter((m) => m.memberId !== scope.myMemberId);
}

export function namesNeedingSomething(scope: ScopeMeta): string[] {
  const ids = [...(scope.unpairedMemberIds ?? []), ...(scope.pendingPairUpdate ? othersIn(scope).map((m) => m.memberId) : scope.updatePendingMemberIds)];
  return scope.members.filter((m) => ids.includes(m.memberId)).map((m) => m.name);
}

/** People whose phone has never scanned the first QR code */
export function neverPaired(scope: ScopeMeta) {
  return othersIn(scope).filter((m) => scope.unpairedMemberIds?.includes(m.memberId));
}

/** One line for a list: what is unfinished, the worst of it first. Null when nothing is. */
export function sayUnfinished(scope: ScopeMeta): string | null {
  const fresh = neverPaired(scope).map((m) => m.name);
  if (fresh.length) return scope.kind === "pair" ? "Not paired yet" : `${listNames(fresh, 2)} ${fresh.length > 1 ? "aren’t" : "isn’t"} paired yet`;
  const down = namesNeedingSomething(scope);
  if (!down.length) return null;
  const many = down.length > 1;
  return `${listNames(down, 2)} ${scope.needsRepair ? (many ? "need to pair again" : "needs to pair again") : many ? "need to scan a new QR code" : "needs to scan a new QR code"}`;
}

/** "Mom", "Mom and Leo", "Mom, Leo and Priya" */
export function listNames(names: string[], max = 12): string {
  const some = names.length > max ? [...names.slice(0, max - 1), `${names.length - max + 1} more`] : names;
  return some.length < 2 ? (some[0] ?? "") : `${some.slice(0, -1).join(", ")} and ${some[some.length - 1]}`;
}

/* ------------------------------------------------------- how it is said */

export const PERIODS: ReadonlyArray<{ value: RefreshPeriod; short: string; every: string }> = [
  { value: 30, short: "30 seconds", every: "every 30 seconds" },
  { value: 60, short: "1 minute", every: "every minute" },
  { value: 120, short: "2 minutes", every: "every 2 minutes" },
  { value: 300, short: "5 minutes", every: "every 5 minutes" }
];
export const sayEvery = (p: RefreshPeriod) => PERIODS.find((x) => x.value === p)?.every ?? `every ${p} seconds`;
export const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Sample = { pieces?: Array<Partial<ColorShapeValue>>; text?: string };
export const WAYS: ReadonlyArray<{ id: LivePresetId; says: string; note?: string; sample: Sample }> = [
  {
    id: "cs_kid_3@v1",
    says: "Colors and shapes",
    note: "Easy set",
    sample: { pieces: [{ color: "red", shape: "circle" }, { color: "blue", shape: "square" }, { color: "yellow", shape: "star" }] }
  },
  {
    id: "cs_std_3@v1",
    says: "Colors and shapes",
    note: "Bigger set",
    sample: { pieces: [{ color: "orange", shape: "heart" }, { color: "black", shape: "diamond" }, { color: "green", shape: "triangle" }] }
  },
  {
    id: "s_only_5@v1",
    says: "5 shapes",
    note: "No colors to name",
    sample: { pieces: [{ shape: "star" }, { shape: "circle" }, { shape: "heart" }, { shape: "square" }, { shape: "triangle" }] }
  },
  {
    id: "c_only_5@v1",
    says: "5 colors",
    note: "No shapes to name",
    sample: { pieces: [{ color: "green" }, { color: "red" }, { color: "yellow" }, { color: "blue" }, { color: "red" }] }
  },
  { id: "n_4@v1", says: "4 numbers", sample: { text: "48 21" } },
  { id: "n_6@v1", says: "6 numbers", sample: { text: "482 913" } },
  { id: "w_2@v1", says: "2 words", sample: { text: "maple rocket" } },
  { id: "w_3@v1", says: "3 words", sample: { text: "maple rocket teapot" } }
];
export function sayWay(presetId: string): string {
  switch (presetId) {
    case "cs_kid_3@v1":
      return "colors and shapes, easy set";
    case "cs_std_3@v1":
      return "colors and shapes, bigger set";
    default:
      return WAYS.find((w) => w.id === presetId)?.says ?? "a code";
  }
}

/** What each way of saying a code looks like, laid out on the board. Board ground only. */
export function WayPicker({ label, value, onChange }: { label: string; value: string | undefined; onChange: (id: LivePresetId) => void }) {
  const t = useAppTheme();
  const { big } = useFit();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ gap: 4 }}>
      {WAYS.map((w) => {
        const on = w.id === value;
        const n = w.sample.pieces?.length ?? 0;
        return (
          <Tap key={w.id} label={w.note ? `${w.says}. ${w.note}` : w.says} role="radio" checked={on} selected={on} onPress={() => onChange(w.id)}>
            <View
              style={{
                flexDirection: big ? "column" : "row",
                alignItems: big ? "flex-start" : "center",
                minHeight: 84,
                gap: 14,
                marginRight: 12,
                paddingLeft: GUTTER,
                paddingRight: 24,
                paddingVertical: 8,
                backgroundColor: on ? t.surface : "transparent",
                borderTopRightRadius: 42,
                borderBottomRightRadius: 42,
                borderWidth: t.isHighContrast ? 2 : 0,
                borderLeftWidth: 0,
                borderColor: on ? t.ink : "transparent"
              }}
            >
              <View style={{ width: big ? undefined : 172, flexDirection: "row", gap: n > 3 ? 4 : 8 }}>
                {w.sample.pieces ? (
                  w.sample.pieces.map((p, i) => <Piece key={i} {...p} size={n > 3 ? 31 : 52} />)
                ) : (
                  <T size="name" tabular>
                    {w.sample.text}
                  </T>
                )}
              </View>
              <View style={{ flex: big ? undefined : 1, minWidth: 0 }}>
                <T bold>{w.says}</T>
                {on ? <T size="small">{w.note ? `${w.note}, picked` : "Picked"}</T> : w.note ? <T size="small" quiet>{w.note}</T> : null}
              </View>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

/* --------------------------------------------------------------- layout */

/** Board on top with someone standing on its edge, paper underneath. The whole thing scrolls. */
export function Split({
  title,
  note,
  onBack,
  top,
  gap = 28,
  foot,
  children
}: {
  title?: string;
  note?: string;
  onBack?: () => void;
  top: React.ReactNode;
  gap?: number;
  foot?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Tone tone="sheet" fill>
      <Tone tone="board">
        <Head title={title} note={note} onBack={onBack} />
      </Tone>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
        <Tone tone="board">{top}</Tone>
        <View style={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: 24, paddingBottom: 40, gap }}>{children}</View>
      </ScrollView>
      {foot}
    </Tone>
  );
}

/** Undo the side margin, for things that run edge to edge. */
export function Bleed({ children, gap = 12, grow }: { children: React.ReactNode; gap?: number; /** Take whatever height is left */ grow?: boolean }) {
  return <View style={{ marginHorizontal: -GUTTER, gap, flexGrow: grow ? 1 : 0 }}>{children}</View>;
}

/** A crowd as big as the space allows. More than six go in two rows, each on its own line. */
export function Crowd({ names, fallen = [], width, max = 170 }: { names: string[]; fallen?: string[]; width: number; max?: number }) {
  const t = useAppTheme();
  const rows = names.length > 6 ? [names.slice(0, Math.ceil(names.length / 2)), names.slice(Math.ceil(names.length / 2))] : [names];
  const units = (r: string[]) => r.reduce((s, n) => s + (fallen.includes(n) ? 1 : 0.6), 0);
  const h = Math.min(rows.length > 1 ? Math.min(max, 110) : max, ...rows.map((r) => (width - 3 * (r.length - 1)) / units(r)));
  return (
    <View style={{ gap: 14 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ borderBottomWidth: i < rows.length - 1 ? 4 : 0, borderBottomColor: t.surfaceMuted }}>
          <People names={r} height={Math.floor(h)} fallen={fallen} max={12} />
        </View>
      ))}
    </View>
  );
}

/** One person or one group, standing on a line with the name in a solid block when picked. */
export function Lineup<V extends string>({
  label,
  options,
  value,
  onChange
}: {
  label: string;
  options: ReadonlyArray<{ value: V; label: string; names: string[]; fallen?: string[] }>;
  value: V | undefined;
  onChange: (v: V) => void;
}) {
  const t = useAppTheme();
  const { big } = useFit();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12 }}>
      {options.map((o) => {
        const on = o.value === value;
        const h = o.names.length > 1 ? 54 : options.length <= 6 ? 100 : 76;
        return (
          <Tap key={o.value} label={o.label} role="radio" checked={on} selected={on} onPress={() => onChange(o.value)} style={{ flexGrow: 1, flexBasis: big ? "100%" : "32%", maxWidth: "100%" }}>
            <View style={{ flexGrow: 1, justifyContent: "flex-end", alignItems: "center" }}>
              {o.names.length > 1 ? <People names={o.names} height={h} max={3} fallen={o.fallen} /> : <Person name={o.names[0] ?? o.label} height={h} fallen={o.fallen?.includes(o.names[0])} />}
              <View
                style={{
                  alignSelf: "stretch",
                  minHeight: 48,
                  justifyContent: "center",
                  paddingHorizontal: 6,
                  paddingVertical: 8,
                  backgroundColor: on ? t.accent : t.surfaceMuted,
                  borderWidth: t.isHighContrast ? 2 : 0,
                  borderColor: t.ink
                }}
              >
                <T bold center color={on ? t.accentInk : t.ink}>
                  {o.label}
                </T>
              </View>
            </View>
          </Tap>
        );
      })}
    </View>
  );
}

/** "Not the same, try once more." Cream, edge to edge, so it is never taken for a color in a code or for "Hang up." */
export function NotIt({ title, children }: { title: string; children?: string }) {
  const t = useAppTheme();
  return (
    <View accessibilityRole="alert" style={{ marginHorizontal: -GUTTER, backgroundColor: t.accent, paddingHorizontal: GUTTER, paddingVertical: 16, gap: 2 }}>
      <T size="name" color={t.accentInk}>
        {title}
      </T>
      {children ? <T color={t.accentInk}>{children}</T> : null}
    </View>
  );
}

/** Something just happened. Said once, at the top, out loud for screen readers. */
export function Told({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <View accessibilityLiveRegion="polite">
      <T size="lead" bold>
        {children}
      </T>
    </View>
  );
}
