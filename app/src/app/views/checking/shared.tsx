import React, { useState } from "react";
import { View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import type { LiveCodeValue, LivePresetId } from "../../../core/otp";
import { COLOR_BY_ID, SHAPE_BY_ID, type ColorId, type ColorShapeValue, type ShapeId } from "../../../design/palette";
import { Arrow, GUTTER, InkSheet, Land, Person, Piece, T, Tap, Track, callName, sayPiece, useAppTheme } from "../../../ui";

/* ------------------------------------------------------------ How it is said */

export type Kind = "pieces" | "colors" | "shapes" | "digits" | "words";

export const HOW: Record<LivePresetId, { kind: Kind; count: number }> = {
  "cs_kid_3@v1": { kind: "pieces", count: 3 },
  "cs_std_3@v1": { kind: "pieces", count: 3 },
  "c_only_5@v1": { kind: "colors", count: 5 },
  "s_only_5@v1": { kind: "shapes", count: 5 },
  "n_4@v1": { kind: "digits", count: 4 },
  "n_6@v1": { kind: "digits", count: 6 },
  "w_2@v1": { kind: "words", count: 2 },
  "w_3@v1": { kind: "words", count: 3 }
};

export type Said = Partial<ColorShapeValue>;

/** Reads "red:circle|blue:star", "red|blue" or "circle|star" back into pieces. */
export function readPieces(kind: Kind, canonical: string): Said[] {
  return canonical.split("|").map((p) => {
    if (kind === "colors") return { color: p as ColorId };
    if (kind === "shapes") return { shape: p as ShapeId };
    const [color, shape] = p.split(":");
    return { color: color as ColorId, shape: shape as ShapeId };
  });
}

/* ----------------------------------------------------------------- Measuring */

/** Fills the space that is left and tells its children how big that is, so pieces can be as large as they fit. */
export function Fill({
  min,
  style,
  children
}: {
  min: number;
  style?: StyleProp<ViewStyle>;
  children: (w: number, h: number) => React.ReactNode;
}) {
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  return (
    <View
      style={[{ flexGrow: 1, flexShrink: 0, flexBasis: min }, style]}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setBox((b) => (b && Math.abs(b.w - w) < 1 && Math.abs(b.h - h) < 1 ? b : { w, h }));
      }}
    >
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>{box ? children(box.w, box.h) : null}</View>
    </View>
  );
}

/**
 * Sizes that are worked out from the room there is. The phone's text size is multiplied in by the system
 * afterwards, so every size handed to <T> has it divided out again. Gabarito ExtraBold runs about 0.585em a letter.
 */
export function useFit() {
  const { fontScale = 1, height } = useWindowDimensions();
  const fit = (lines: string[], width: number) => width / (Math.max(1, ...lines.map((l) => [...l].length)) * 0.585);
  return {
    fontScale,
    /** Little room to spare: a small phone, or a big text setting */
    tight: height < 700 || fontScale >= 1.5,
    /** The very smallest phones, or text so big that they might as well be */
    tiny: height < 620 || fontScale >= 1.5,
    /** Any size worked out in real pixels */
    px: (n: number) => Math.floor((n / fontScale) * 10) / 10,
    /** Largest size at which every line fits the width */
    lines: (lines: string[], width: number, max: number, min = 21) => Math.max(min, Math.min(max, Math.floor(fit(lines, width)))) / fontScale,
    /** A sentence with somebody's name in it: smaller as it gets longer, never smaller than reading text, never a broken word */
    sentence: (text: string, width: number, max: number, lines = 4) => {
      const byLength = Math.floor((width * lines) / (0.62 * Math.max(1, [...text].length)));
      const wanted = Math.max(21, Math.min(max, byLength)) * Math.min(fontScale, 1.3);
      return Math.min(Math.max(wanted, 18 * fontScale), Math.max(16, fit(text.split(/[\s-]+/), width))) / fontScale;
    }
  };
}

export function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(e.nativeEvent.layout.width)];
}

/** The one thing to remember after any match, a stamp or a backup phrase: it says whose code it was, not what they want. */
export function moneyWarning(name: string): string {
  const who = callName(name);
  return `If ${who} wants money or a password, hang up and call ${who} yourself.`;
}

/** Why the money warning is there at all, after a code that did match */
export const PASSED_ON = "A scammer could be repeating the real code.";

/** "1 min 43 sec" */
export function sayLeft(s: number): string {
  if (s < 60) return `${s} sec`;
  return s % 60 ? `${Math.floor(s / 60)} min ${s % 60} sec` : `${s / 60} min`;
}

/* ---------------------------------------------------------------------- Head */

/**
 * The top of a check. The sentence says what to ask, the person stands on the line, and the line itself
 * is the clock: one notch goes for every slice of time.
 */
export function AskHead({
  text,
  under,
  who,
  fallen,
  figure = 84,
  onBack,
  alert,
  left,
  total,
  children
}: {
  text: string;
  under?: string;
  who?: string;
  fallen?: boolean;
  figure?: number;
  onBack: () => void;
  /** A cream band with dark ink: that did not match, try once more. Never orange, which is a code color. */
  alert?: boolean;
  left?: number;
  total?: number;
  children?: React.ReactNode;
}) {
  const t = useAppTheme();
  const [w, setW] = useState(230);
  const fit = useFit();
  const ink = alert ? t.accentInk : t.ink;
  const roomy = fit.fontScale < 1.5;
  return (
    <View>
      <View
        accessibilityRole={alert ? "alert" : undefined}
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 8,
          paddingLeft: 12,
          paddingRight: 16,
          paddingTop: 12,
          backgroundColor: alert ? t.accent : undefined
        }}
      >
        <Tap label="Back" onPress={onBack} style={{ width: 48, height: 48 }}>
          <Arrow color={ink} />
        </Tap>
        <View style={{ flex: 1, minWidth: 0, paddingTop: 6, paddingBottom: 14, gap: 4 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          <T size={fit.sentence(text, w, alert && fit.tiny ? 24 : 30)} bold color={ink} accessibilityRole="header">
            {text}
          </T>
          {under ? (
            <T quiet={!alert} color={alert ? ink : undefined}>
              {under}
            </T>
          ) : null}
          {children}
        </View>
        {who && roomy ? (
          <View style={{ alignSelf: "flex-end" }}>
            <Person name={who} height={figure} fallen={fallen} />
          </View>
        ) : null}
      </View>
      {alert ? <View style={{ height: 6 }} /> : null}
      {left !== undefined && total ? <Track left={left} total={total} height={10} notches={24} /> : <View style={{ height: 6, backgroundColor: t.surfaceMuted }} />}
    </View>
  );
}

/* ------------------------------------------------------------ A code, huge */

const TWO_LINES = (s: string) => s.replace(" ", "\n");

/** A code as big as the space allows: one row for every thing you say, read from the top down. */
export function HugeCode({ code, min = 300, inRows }: { code: LiveCodeValue; min?: number; /** One plain line for each piece, for checking against what you heard */ inRows?: boolean }) {
  const t = useAppTheme();
  const fit = useFit();
  const { fontScale } = fit;
  const { kind } = HOW[code.presetId];

  if (kind === "digits") {
    const d = code.digits ?? "";
    const half = d.length / 2;
    const lines = [d.slice(0, half), d.slice(half)];
    return (
      <Fill min={min}>
        {(w, h) => {
          const size = Math.floor(Math.min((w - 2 * GUTTER) / (half * 0.62), h / 2 / 0.98) / fontScale);
          return (
            <View accessible accessibilityLabel={d.split("").join(" ")} style={{ flex: 1, justifyContent: "space-evenly", paddingHorizontal: GUTTER }}>
              {lines.map((l, i) => (
                <Land key={`${l}-${i}`} delay={i * 90} turn={2} from={-24}>
                  <View style={{ flexDirection: "row" }}>
                    {l.split("").map((x, j) => (
                      <View key={j} style={{ flex: 1, alignItems: "center" }}>
                        <T size={size} bold tabular style={{ lineHeight: Math.round(size * 0.98), letterSpacing: 0 }}>
                          {x}
                        </T>
                      </View>
                    ))}
                  </View>
                </Land>
              ))}
            </View>
          );
        }}
      </Fill>
    );
  }

  if (kind === "words") {
    const words = code.words ?? [];
    return (
      <Fill min={min}>
        {(w, h) => (
          <View style={{ flex: 1 }}>
            {words.map((word, i) => (
              <View
                key={`${word}-${i}`}
                style={{
                  flex: 1,
                  justifyContent: "flex-end",
                  paddingHorizontal: GUTTER,
                  paddingBottom: 6,
                  borderBottomWidth: 6,
                  borderBottomColor: t.surfaceMuted
                }}
              >
                <Land delay={i * 90} turn={2}>
                  <T size={Math.min(fit.lines([word], w - 2 * GUTTER, 150), fit.px(h / words.length / 1.15))} bold>
                    {word}
                  </T>
                </Land>
              </View>
            ))}
          </View>
        )}
      </Fill>
    );
  }

  if (kind === "colors") {
    const colors = code.colors ?? [];
    return (
      <Fill min={min}>
        {(w, h) => {
          const row = h / colors.length;
          return colors.map((c, i) => (
            <Land key={`${c}-${i}`} delay={i * 60} turn={0}>
              <View accessible accessibilityLabel={COLOR_BY_ID[c].label} style={{ height: row, flexDirection: "row", alignItems: "center", gap: 18 }}>
                <View style={{ width: w * 0.52, height: row - 8, overflow: "hidden", borderWidth: t.isHighContrast ? 2 : 0, borderLeftWidth: 0, borderColor: t.ink }}>
                  <InkSheet color={c} height={row - 8} />
                </View>
                <T size={fit.lines(["Yellow"], w * 0.48 - 38, Math.min(44, row * 0.7), 16)} bold>
                  {COLOR_BY_ID[c].label}
                </T>
              </View>
            </Land>
          ));
        }}
      </Fill>
    );
  }

  const pieces: Said[] = kind === "shapes" ? (code.shapes ?? []).map((shape) => ({ shape })) : code.colorShapes ?? [];
  if (inRows) return <ReadBack pieces={pieces} min={min} />;
  return (
    <Fill min={min}>
      {(w, h) => {
        const row = h / pieces.length;
        // Side to side needs tall rows. With less room the names would run together, so it becomes a plain list.
        if (kind === "pieces" && row < 150) return <PieceLines pieces={pieces} w={w} h={h} />;
        const size = Math.min(row - 10, w * 0.54);
        // "diamond" is the widest of these words, at 3.8 times the letter size; the rest stay under 3.3.
        const widest = pieces.some((p) => p.shape === "diamond") ? 3.8 : 3.3;
        const name = Math.max(21, Math.min(50, Math.floor((w - size - 46) / widest))) / fontScale;
        return pieces.map((p, i) => {
          const right = i % 2 === 1;
          return (
            <View
              key={`${sayPiece(p)}-${i}`}
              accessible
              accessibilityLabel={sayPiece(p)}
              style={{ height: row, flexDirection: right ? "row-reverse" : "row", alignItems: "center", gap: 18, paddingHorizontal: 14 }}
            >
              <Land delay={i * 90}>
                <Piece {...p} size={size} />
              </Land>
              <T size={name} bold style={{ textAlign: right ? "right" : "left", flexShrink: 1 }}>
                {kind === "shapes" ? SHAPE_BY_ID[p.shape!].label : TWO_LINES(sayPiece(p))}
              </T>
            </View>
          );
        });
      }}
    </Fill>
  );
}


const PLACE = ["First", "Second", "Third", "Fourth", "Fifth"];

/** One line a piece, each on its own shelf. With `onTake`, pressing a line takes that piece out again. */
function PieceLines({ pieces, w, h, onTake }: { pieces: Said[]; w: number; h: number; onTake?: (i: number) => void }) {
  const t = useAppTheme();
  const { px } = useFit();
  const row = h / pieces.length;
  const size = Math.min(row - 16, w * 0.34);
  const longest = Math.max(...pieces.map((p) => sayPiece(p).length));
  const name = px(Math.min(46, row * 0.6, (w - size - 2 * GUTTER - 16) / (longest * 0.54)));
  return pieces.map((p, i) => {
    const said = sayPiece(p);
    const line = (
      <View style={{ height: row, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: GUTTER, borderBottomWidth: i < pieces.length - 1 ? 4 : 0, borderBottomColor: t.surfaceMuted }}>
        <Land delay={onTake ? 0 : i * 90}>
          <Piece {...p} size={size} />
        </Land>
        <T size={name} bold style={{ flex: 1 }}>
          {said}
        </T>
      </View>
    );
    return onTake ? (
      <Tap key={i} label={`${PLACE[i]} piece, ${said}. Take it out`} onPress={() => onTake(i)}>
        {line}
      </Tap>
    ) : (
      <View key={i} accessible accessibilityLabel={said}>
        {line}
      </View>
    );
  });
}

export function ReadBack({ pieces, min, onTake }: { pieces: Said[]; min: number; onTake?: (i: number) => void }) {
  return <Fill min={min}>{(w, h) => <PieceLines pieces={pieces} w={w} h={h} onTake={onTake} />}</Fill>;
}
