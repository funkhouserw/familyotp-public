import React, { useState } from "react";
import { ScrollView, View, useWindowDimensions, type ViewStyle } from "react-native";
import type { LivePresetId } from "../../../core/otp";
import { ThemeProvider } from "../../../design/theme";
import { Arrow, Block, GUTTER, Land, Pair, Person, Piece, Plain, Screen, T, Tap, Tone, sayPiece, callName, useAppTheme } from "../../../ui";
import { HangWords, PhoneBlock, SameWords, sameSize, useAlarm } from "./marks";
import { Fill, HOW, PASSED_ON, moneyWarning, readPieces, useFit, useWidth } from "./shared";

/** What the person tapped in, when it matched. Never anything else. */
export interface Heard {
  presetId: LivePresetId;
  canonical: string;
}

/* ----------------------------------------------------------------- Matched */

/** One row of the proof: who or what it came from, said in words, and the code itself. No name means this phone. */
function Side({ name, label, heard, height, w, delay }: { name?: string; label: string; heard: Heard; height: number; w: number; delay: number }) {
  const t = useAppTheme();
  const fit = useFit();
  const { kind, count } = HOW[heard.presetId];
  const room = w - height * 0.6 - 12;
  const pieces = kind !== "digits" && kind !== "words" ? readPieces(kind, heard.canonical) : [];
  const tall = height - 24;
  const size = Math.min(tall, (room - 6 * (count - 1)) / count);
  const text = kind === "digits" ? heard.canonical : "";
  return (
    <View
      accessible
      accessibilityLabel={`${label} ${pieces.length ? pieces.map(sayPiece).join(", ") : text.split("").join(" ")}`}
      style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}
    >
      {name ? <Person name={name} height={height} /> : <PhoneBlock height={height} color={t.ink} hole={t.surfaceMuted} />}
      <View style={{ flex: 1, minHeight: height, justifyContent: "space-between" }}>
        <T size="small" bold>
          {label}
        </T>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-end" }}>
          {pieces.map((p, i) => (
            <Land key={i} delay={delay + i * 80}>
              <Piece {...p} size={size} />
            </Land>
          ))}
          {text ? (
            <T size={fit.lines([text], room, tall * 0.95)} bold tabular style={{ letterSpacing: 2 }}>
              {text}
            </T>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export interface MatchedProps {
  name: string;
  myName: string;
  heard?: Heard;
  kid?: boolean;
  onBack: () => void;
  onDone: () => void;
  doneLabel?: string;
  onShowMine?: () => void;
}

export function Matched(p: MatchedProps) {
  return p.kid ? <KidMatched {...p} /> : <AdultMatched {...p} />;
}

/** A match is always on pink, day or night, so it can never be mistaken for "Hang up." across a room. */
export function Paper({ style, children }: { style: ViewStyle; children: React.ReactNode }) {
  const t = useAppTheme();
  if (t.isHighContrast) return <Tone tone="sheet" style={style}>{children}</Tone>;
  return (
    <View style={style}>
      <ThemeProvider theme="light" tone="sheet" cvd={t.cvd}>
        {children}
      </ThemeProvider>
    </View>
  );
}

function BackOnly({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  return (
    <Tap label="Back" onPress={onBack} style={{ width: 48, height: 48, marginLeft: 12, marginTop: 12 }}>
      <Arrow color={t.ink} />
    </Tap>
  );
}

/** Back, and the verdict with its equals sign. On a small phone they share a line. */
function SameHead({ onBack, compact, min, below }: { onBack: () => void; compact: boolean; min: number; below?: (w: number, h: number) => React.ReactNode }) {
  const left = compact ? 68 : GUTTER;
  return (
    <>
      {compact ? (
        <View style={{ position: "absolute", left: 0, top: 0, zIndex: 1 }}>
          <BackOnly onBack={onBack} />
        </View>
      ) : (
        <BackOnly onBack={onBack} />
      )}
      <Fill min={min}>
        {(w, h) => {
          const size = Math.min(sameSize(w - left), h / (below ? 2.8 : 2));
          return (
            <View style={{ flex: 1, justifyContent: below ? "flex-start" : "center", paddingLeft: left, paddingTop: compact ? 10 : 0 }}>
              <SameWords w={w - left} size={size} />
              {below ? <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>{below(w, h - size * 2)}</View> : null}
            </View>
          );
        }}
      </Fill>
    </>
  );
}

/** Whoever you checked, and the phone that did the checking */
function ThemAndPhone({ name, height }: { name: string; height: number }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end" }}>
      <Land from={-40} turn={-5}>
        <Person name={name} height={height} />
      </Land>
      <Land from={-40} delay={200} turn={5}>
        <PhoneBlock height={height * 0.86} color={t.ink} hole={t.bg} />
      </Land>
    </View>
  );
}

function AdultMatched({ name, heard, onBack, onDone, doneLabel = "Done", onShowMine }: MatchedProps) {
  // The warning about money has to be on screen without scrolling, even on a small phone.
  const { height: tall, width } = useWindowDimensions();
  const small = tall < 620;
  const fit = useFit();
  const short = fit.tight;
  const large = fit.fontScale >= 1.5;
  const sides = heard ? <SidePair name={name} heard={heard} height={small ? 54 : short ? 70 : 96} /> : null;
  const warn = moneyWarning(name);
  return (
    <Screen
      tone="board"
      top="paper"
      bleed
      gap={0}
      foot={
        <>
          <Block label={doneLabel} big={!short} onPress={onDone} />
          {onShowMine ? (
            <Pair>
              <Plain label="They want my code too" onPress={onShowMine} style={{ flexShrink: 1 }} />
            </Pair>
          ) : null}
        </>
      }
    >
      <Paper style={{ marginTop: -12, flexGrow: 1 }}>
        <SameHead
          onBack={onBack}
          compact={small || large}
          min={heard ? (small || large ? 124 : short ? 130 : 210) : small || large ? 200 : short ? 220 : 300}
          below={heard ? undefined : (_, h) => <ThemAndPhone name={name} height={Math.max(48, Math.min(h - 8, 260))} />}
        />
      </Paper>
      <View style={{ paddingHorizontal: GUTTER, paddingTop: small ? 10 : 20, marginBottom: small ? -24 : -12, gap: small ? 10 : 20 }}>
        {/* With large text everything cannot fit at once, and the warning matters more than the proof. */}
        {large ? null : sides}
        <View style={{ gap: 2 }}>
          <T size={small ? "small" : "body"}>{PASSED_ON}</T>
          <T size={small ? 20 : fit.sentence(warn, Math.min(width, 430) - 2 * GUTTER, 26, 5)} bold>
            {warn}
          </T>
        </View>
        {large ? sides : null}
      </View>
    </Screen>
  );
}

function SidePair({ name, heard, height }: { name: string; heard: Heard; height: number }) {
  const [w, onLayout] = useWidth();
  return (
    <View onLayout={onLayout} style={{ gap: 12 }}>
      {w ? (
        <>
          <Side name={name} label={`${callName(name)} said`} heard={heard} height={height} w={w} delay={0} />
          <Side label="Your phone expected" heard={heard} height={height} w={w} delay={280} />
        </>
      ) : null}
    </View>
  );
}

/** For someone who cannot read yet: the caller, the phone, and the same pieces under both. */
function KidMatched({ name, heard, onBack, onDone, doneLabel = "Okay", onShowMine }: MatchedProps) {
  const { tight } = useFit();
  return (
    <Screen
      tone="board"
      top="paper"
      bleed
      gap={0}
      foot={
        <>
          <Block label={doneLabel} big={!tight} onPress={onDone} />
          {onShowMine ? <Block label="Show mine" kind="second" onPress={onShowMine} /> : null}
        </>
      }
    >
      <Paper style={{ marginTop: -12, marginBottom: heard ? 0 : -32, flexGrow: 1 }}>
        <SameHead
          onBack={onBack}
          compact={tight}
          min={tight ? 216 : 330}
          below={(_, h) => <ThemAndPhone name={name} height={Math.max(60, Math.min(h - 10, 270))} />}
        />
      </Paper>
      {heard ? <Twins heard={heard} name={name} /> : null}
    </Screen>
  );
}

function Twins({ heard, name }: { heard: Heard; name: string }) {
  const { px, tight, fontScale } = useFit();
  const { kind, count } = HOW[heard.presetId];
  const things = kind === "digits" ? heard.canonical.split("") : readPieces(kind, heard.canonical);
  const label = 26 * fontScale;
  return (
    <Fill min={(tight ? (count > 3 ? 220 : 160) : count > 4 ? 270 : 230) + label} style={{ marginBottom: -32, flexGrow: 0 }}>
      {(w, h) => {
        const size = Math.min((h - label - 20) / count - 6, w / 2 - 40);
        return (
          <View style={{ flex: 1, flexDirection: "row", paddingTop: 6 }}>
            {[`${callName(name)} said`, "Your phone"].map((who, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={`${who} ${things.map((x) => (typeof x === "string" ? x : sayPiece(x))).join(", ")}`}
                style={{ flex: 1, alignItems: "center", gap: 6 }}
              >
                <T size="small" bold numberOfLines={1}>
                  {who}
                </T>
                {things.map((x, j) => (
                  <Land key={j} delay={250 + j * 110 + i * 40}>
                    {typeof x === "string" ? (
                      <T size={px(size)} bold tabular style={{ lineHeight: px(size) }}>
                        {x}
                      </T>
                    ) : (
                      <Piece {...x} size={size} />
                    )}
                  </Land>
                ))}
              </View>
            ))}
          </View>
        );
      }}
    </Fill>
  );
}

/* ------------------------------------------------------------- Not matched */

export interface MismatchProps {
  name: string;
  myName: string;
  kid?: boolean;
  onBack: () => void;
  onDone: () => void;
  doneLabel?: string;
  onBackup?: () => void;
  onClocks?: () => void;
  /** Told when they say they have hung up, for whoever keeps track of the steps */
  onHungUp?: () => void;
  /** Open on the second step, for coming back to it */
  startAfter?: boolean;
}

export function Mismatch(p: MismatchProps) {
  const [hungUp, setHungUp] = useState(Boolean(p.startAfter));
  if (p.kid) return <KidMismatch {...p} />;
  return hungUp ? <CallThem {...p} /> : <HangUp onBack={p.onBack} onHungUp={() => {
    setHungUp(true);
    p.onHungUp?.();
  }} />;
}

/** The only full tangerine screen in the app: the two words, the handset going down, and the way on. */
export function HangUp(p: { why?: string; onBack: () => void; onHungUp: () => void }) {
  const edge = useAppTheme().isHighContrast ? "ground" : "alert";
  return (
    <Tone tone="board" fill top={edge} bottom={edge}>
      <Shout {...p} />
    </Tone>
  );
}

function Shout({ why = "That code doesn’t match.", onBack, onHungUp }: { why?: string; onBack: () => void; onHungUp: () => void }) {
  const { ground, ink, frame } = useAlarm();
  const fit = useFit();
  const { height } = useWindowDimensions();
  const [w, onLayout] = useWidth();
  const size = Math.min((w - 28 - 2 * frame) / 2.3, height * 0.23);
  return (
    <View onLayout={onLayout} style={{ flex: 1, backgroundColor: ground, borderWidth: frame, borderColor: ink }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", paddingBottom: 20 }}>
        <View>
          <Tap label="Back" onPress={onBack} style={{ width: 48, height: 48, marginLeft: 12, marginTop: 12 }}>
            <Arrow color={ink} />
          </Tap>
          <T size="name" color={ink} style={{ paddingHorizontal: GUTTER, paddingTop: 8 }}>
            {why}
          </T>
        </View>
        {w ? (
          <View style={{ marginLeft: 10 }}>
            <HangWords w={w - 26 - 2 * frame} size={size} />
          </View>
        ) : null}
        <T size="name" color={ink} style={{ paddingHorizontal: GUTTER }}>
          You don’t have to say why.
        </T>
      </ScrollView>
      <View style={{ paddingBottom: 28 }}>
        <Block label="I hung up" big={!fit.tight} kind={frame ? "main" : "second"} onPress={onHungUp} />
      </View>
    </View>
  );
}

/** The person you do know, on their own shelf, and what to do about it underneath. */
function CallThem({ name, onBack, onDone, doneLabel = "Done", onBackup, onClocks }: MismatchProps) {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const line = `Now call ${name} on the number you already have.`;
  return (
    <Screen
      tone="board"
      top="lit"
      bleed
      gap={0}
      foot={
        <>
          <Block label={doneLabel} big={!fit.tight} onPress={onDone} />
          {onBackup || onClocks ? (
            <Pair>
              {onClocks ? <Plain label="Check the clocks" onPress={onClocks} /> : null}
              {onBackup ? <Plain label="Backup phrase" onPress={onBackup} /> : null}
            </Pair>
          ) : null}
        </>
      }
    >
      <Lit>
        <BackOnly onBack={onBack} />
        <Fill min={130}>
          {(wide, h) => (
            <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 0, right: 0, alignItems: "center" }}>
              <Land from={-40} turn={3}>
                <Person name={name} height={Math.min(h + 36, wide * 1.1)} />
              </Land>
            </View>
          )}
        </Fill>
      </Lit>
      <View onLayout={onLayout} style={{ paddingHorizontal: GUTTER, paddingTop: 18, gap: 8, marginBottom: -12 }}>
        <T size={fit.sentence(line, w - 2 * GUTTER, fit.tight ? 32 : 40, 5)} bold accessibilityRole="header">
          {line}
        </T>
        <T size="lead">Not the number that just called you.</T>
      </View>
    </Screen>
  );
}

function Lit({ children }: { children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ marginTop: -12, flexGrow: 1, flexShrink: 0, backgroundColor: t.isHighContrast ? t.bg : t.surface, borderBottomWidth: t.isHighContrast ? 4 : 0, borderBottomColor: t.ink }}>
      {children}
    </View>
  );
}

/** For someone who cannot read yet: put the phone down, and go to somebody tall. */
function KidMismatch({ myName, onBack, onDone, doneLabel = "I found a grown-up" }: MismatchProps) {
  const edge = useAppTheme().isHighContrast ? "ground" : "alert";
  const { tight } = useFit();
  return (
    <Screen tone="board" top={edge} bleed gap={0} foot={<Block label={doneLabel} big={!tight} onPress={onDone} />}>
      <KidShout onBack={onBack} />
      <Fill min={150} style={{ marginBottom: -32 }}>
        {(w, h) => {
          const arrow = w * 0.2;
          const tall = Math.min(h - 14, (w - 2 * GUTTER - arrow - 20) / 0.86);
          return (
            <View style={{ position: "absolute", bottom: 0, left: GUTTER, right: GUTTER, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
              <Person name={myName} height={tall * 0.43} />
              <View style={{ paddingBottom: tall * 0.08 }}>
                <ThatWay size={arrow} />
              </View>
              <Person name="A grown-up" height={tall} />
            </View>
          );
        }}
      </Fill>
    </Screen>
  );
}

function KidShout({ onBack }: { onBack: () => void }) {
  const { ground, ink, frame } = useAlarm();
  const fit = useFit();
  const { height } = useWindowDimensions();
  const [w, onLayout] = useWidth();
  const size = Math.min((w - 32) / 2.6, height * (fit.tight ? 0.13 : 0.16));
  return (
    <View onLayout={onLayout} accessibilityRole="alert" style={{ marginTop: -12, backgroundColor: ground, borderWidth: frame, borderColor: ink, paddingBottom: 16, gap: fit.tight ? 0 : 8 }}>
      <Tap label="Back" onPress={onBack} style={{ width: 48, height: 48, marginLeft: 12, marginTop: 12 }}>
        <Arrow color={ink} />
      </Tap>
      <View style={{ paddingHorizontal: GUTTER, gap: 10 }}>
        <HangWords w={w - 2 * GUTTER - 2 * frame} size={size} />
        <T size={fit.sentence("Go find a grown-up.", w - 2 * GUTTER, 30, 2)} bold color={ink}>
          Go find a grown-up.
        </T>
      </View>
    </View>
  );
}

function ThatWay({ size }: { size: number }) {
  const t = useAppTheme();
  return <Arrow size={size} color={t.ink} turn={180} />;
}
