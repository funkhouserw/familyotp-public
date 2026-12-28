import React from "react";
import { View } from "react-native";
import { ALLOWED_PERIODS, type LiveCodeValue, type LivePresetId, type RefreshPeriod } from "../../core/otp";
import { HugeCode } from "../../app/views/checking/shared";
import { Block, GUTTER, Pair, Piece, Plain, Screen, T, Tap, useAppTheme } from "../../ui";
import { WAYS, call, sayPeriod, useBoard, useFit, useRoom, type Seat } from "./shared";

export const EXAMPLES: Record<LivePresetId, Partial<LiveCodeValue>> = {
  "cs_kid_3@v1": {
    colorShapes: [
      { color: "blue", shape: "square" },
      { color: "green", shape: "triangle" },
      { color: "yellow", shape: "star" }
    ]
  },
  "cs_std_3@v1": {
    colorShapes: [
      { color: "red", shape: "heart" },
      { color: "orange", shape: "diamond" },
      { color: "black", shape: "circle" }
    ]
  },
  "s_only_5@v1": { shapes: ["circle", "square", "triangle", "star", "heart"] },
  "c_only_5@v1": { colors: ["red", "blue", "yellow", "green", "orange"] },
  "n_4@v1": { digits: "4729" },
  "n_6@v1": { digits: "482917" },
  "w_2@v1": { words: ["maple", "lantern"] },
  "w_3@v1": { words: ["maple", "lantern", "river"] }
};

type Kind = "Colors and shapes" | "Numbers" | "Words";
const KINDS: Array<{ label: Kind; all: Array<{ id: LivePresetId; label: string }> }> = [
  {
    label: "Colors and shapes",
    all: [
      { id: "cs_kid_3@v1", label: "Easy set" },
      { id: "cs_std_3@v1", label: "Bigger set" },
      { id: "s_only_5@v1", label: "Only shapes" },
      { id: "c_only_5@v1", label: "Only colors" }
    ]
  },
  { label: "Numbers", all: [{ id: "n_4@v1", label: "Four numbers" }, { id: "n_6@v1", label: "Six numbers" }] },
  { label: "Words", all: [{ id: "w_2@v1", label: "Two words" }, { id: "w_3@v1", label: "Three words" }] }
];

function Swatch({ kind, size }: { kind: Kind; size: number }) {
  if (kind === "Colors and shapes") {
    return (
      <View style={{ flexDirection: "row", gap: 4 }}>
        <Piece color="red" shape="circle" size={size} />
        <Piece color="blue" shape="square" size={size} />
      </View>
    );
  }
  return (
    <T size={kind === "Words" ? 24 : 32} bold tabular>
      {kind === "Words" ? "owl" : "47"}
    </T>
  );
}

/** How many lines some words take, near enough to plan the page before it is drawn. */
function linesOf(text: string, width: number, px: number): number {
  let lines = 1;
  let used = 0;
  for (const word of text.split(" ")) {
    const long = [...word].length * px * 0.56;
    if (used && used + px * 0.28 + long > width) {
      lines++;
      used = long;
    } else used += (used ? px * 0.28 : 0) + long;
  }
  return lines;
}

export function HowTheySayIt({
  seat,
  isMe,
  onPick,
  onNext,
  onRename,
  onRemove,
  also,
  onBack
}: {
  seat: Seat;
  isMe?: boolean;
  onPick: (p: LivePresetId) => void;
  onNext: () => void;
  onRename?: () => void;
  onRemove?: () => void;
  /** One more quiet choice under the main one */
  also?: { label: string; onPress: () => void };
  onBack: () => void;
}) {
  const t = useBoard();
  const { w, h } = useRoom();
  const way = WAYS[seat.presetId];
  const name = call(seat.name);
  const { scale, large, whole } = useFit();
  const short = whole(name);
  const title = isMe ? "How will you say\u00a0yours?" : `How will ${short ? name : "they"} say\u00a0it?`;
  const action = isMe ? "I\u2019ll say it like this" : `${short ? name : "They"} can say this`;
  // Little room: the ways go on top, and the sample gets exactly what is left, so all of it shows.
  const tabsFirst = h < 700;
  const inRow = scale <= 1.1;
  const kind = KINDS.find((k) => k.all.some((x) => x.id === seat.presetId)) ?? KINDS[0];
  const tabH = tabsFirst ? 80 : 104;
  const five = way.says.startsWith("Five");
  // Five things need the height more than the quiet actions do, so on a small phone those move below the sample.
  const more = Boolean(onRename || onRemove || also);
  const below = tabsFirst && five;
  const left = h - (more && !below ? 60 : 0) - (25 + 34 * linesOf(title, w - 88, 30)) - 8 - tabH - 60 - (80 + 27 * linesOf(action, w - 76, 24));
  const words = 20 + 24 * linesOf(way.suits, w - GUTTER * 2, 18);
  const min = large ? 340 : tabsFirst ? Math.max(110, left - words >= (five ? 230 : 160) ? left - words : left) : 290;
  const extras = more ? (
      <Pair>
        {onRename ? <Plain label="Rename" onPress={onRename} /> : null}
        {onRemove ? <Plain label="Remove" onPress={onRemove} /> : null}
        {also ? <Plain label={also.label} onPress={also.onPress} style={{ maxWidth: "100%" }} /> : null}
      </Pair>
    ) : null;
  const tabs = (
    <View style={{ marginTop: tabsFirst && inRow ? 0 : 12, marginBottom: tabsFirst && inRow ? 0 : -32 }}>
      <View accessibilityRole="radiogroup" accessibilityLabel="Ways to say a code" style={{ flexDirection: inRow ? "row" : "column" }}>
        {KINDS.map((k) => {
          const on = k === kind;
          return (
            <Tap key={k.label} label={k.label} role="radio" checked={on} selected={on} onPress={() => (on ? undefined : onPick(k.all[0].id))} style={inRow ? { flex: 1 } : undefined}>
              <View
                style={{
                  minHeight: inRow ? tabH : 64,
                  flexDirection: inRow ? "column" : "row",
                  alignItems: "center",
                  justifyContent: inRow ? "space-between" : "flex-start",
                  gap: inRow ? 0 : 16,
                  paddingTop: 8,
                  paddingBottom: 6,
                  paddingHorizontal: inRow ? 6 : GUTTER,
                  backgroundColor: on ? t.surface : t.surfaceMuted
                }}
              >
                {inRow ? (
                  <View style={{ height: tabsFirst ? 28 : 40, justifyContent: "center" }}>
                    <Swatch kind={k.label} size={tabsFirst ? 24 : 34} />
                  </View>
                ) : null}
                <View style={inRow ? { minHeight: 38, justifyContent: "center" } : undefined}>
                  <T size={inRow ? "small" : "body"} bold={on} center={inRow} style={inRow ? { lineHeight: 19 } : undefined}>
                    {k.label}
                  </T>
                </View>
              </View>
            </Tap>
          );
        })}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={`Kinds of ${kind.label.toLowerCase()}`} style={{ flexDirection: inRow ? "row" : "column", backgroundColor: t.surface }}>
        {kind.all.map((x) => {
          const on = x.id === seat.presetId;
          return (
            <Tap key={x.id} label={x.label} role="radio" checked={on} selected={on} onPress={() => (on ? undefined : onPick(x.id))} style={inRow ? { flex: 1 } : undefined}>
              <View
                style={{
                  minHeight: 60,
                  justifyContent: "center",
                  alignItems: inRow ? "center" : "flex-start",
                  paddingHorizontal: inRow ? 8 : GUTTER,
                  borderBottomWidth: inRow ? 8 : 0,
                  borderLeftWidth: inRow || !on ? 0 : 12,
                  borderColor: on ? t.ink : t.surface
                }}
              >
                <T size={inRow ? "small" : "body"} bold={on} center={inRow} style={inRow ? { lineHeight: 19 } : undefined}>
                  {x.label}
                </T>
              </View>
            </Tap>
          );
        })}
      </View>
    </View>
  );
  return (
    <Screen
      tone="board"
      title={title}
      onBack={onBack}
      bleed
      gap={0}
      foot={
        <>
          <Block label={action} onPress={onNext} />
          {below ? null : extras}
        </>
      }
    >
      <View style={{ height: 8, marginTop: -12, backgroundColor: t.surfaceMuted }} />
      {tabsFirst && inRow ? tabs : null}
      <HugeCode key={seat.presetId} code={{ presetId: seat.presetId, canonical: "", spoken: "", ...EXAMPLES[seat.presetId] } as LiveCodeValue} min={min} />
      <View style={{ paddingHorizontal: GUTTER, paddingTop: tabsFirst ? 10 : 12, minHeight: tabsFirst ? 0 : 76 }}>
        <T size={tabsFirst ? "body" : "lead"} bold>
          {way.suits}
        </T>
      </View>
      {below ? extras : null}
      {tabsFirst && inRow ? null : tabs}
    </Screen>
  );
}

const ABOUT: Record<RefreshPeriod, string> = {
  30: "Fast. You have to be quick.",
  60: "Fine for most calls.",
  120: "Good for children and older people.",
  300: "Plenty of time."
};

/** Each notch is half a minute, so the wait can be seen and not only read. */
export function HowOften({
  period,
  slowReader,
  group,
  onPick,
  onDone,
  onBack
}: {
  period: RefreshPeriod;
  /** Someone here uses colors and shapes */
  slowReader?: string;
  group?: boolean;
  onPick: (p: RefreshPeriod) => void;
  onDone: () => void;
  onBack: () => void;
}) {
  return (
    <Screen title="A new code every" onBack={onBack} bleed gap={0} foot={<Block label="Done" onPress={onDone} />}>
      {ALLOWED_PERIODS.map((p) => (
        <Length key={p} p={p} on={p === period} onPress={() => onPick(p)} />
      ))}
      <View style={{ paddingHorizontal: GUTTER, paddingTop: 20, minHeight: 92, marginBottom: -12 }}>
        <T bold={Boolean(slowReader && period < 120)}>
          {slowReader && period < 120
            ? `Two minutes or more is easier for ${slowReader}. The code can change halfway through saying it.`
            : group
              ? "This goes for everyone in the group."
              : "This goes for both of you."}
        </T>
      </View>
    </Screen>
  );
}

function Length({ p, on, onPress }: { p: RefreshPeriod; on: boolean; onPress: () => void }) {
  const t = useAppTheme();
  const ink = on ? t.accentInk : t.ink;
  const name = p === 60 ? "1 minute" : sayPeriod(p);
  return (
    <Tap label={`${name}. ${ABOUT[p]}`} role="radio" checked={on} selected={on} onPress={onPress} style={{ flexGrow: 1 }}>
      <View style={{ flexGrow: 1, minHeight: 104, justifyContent: "center", gap: 8, backgroundColor: on ? t.accent : t.bg, paddingHorizontal: GUTTER, paddingVertical: 12, borderBottomWidth: on ? 0 : 4, borderBottomColor: t.surfaceMuted }}>
        <View style={{ flexDirection: "row", gap: 4 }}>
          {Array.from({ length: 10 }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 14, backgroundColor: i < p / 30 ? ink : "transparent" }} />
          ))}
        </View>
        <View>
          <T size="name" color={ink}>
            {name}
          </T>
          <T quiet color={on ? ink : undefined}>
            {ABOUT[p]}
          </T>
        </View>
      </View>
    </Tap>
  );
}
