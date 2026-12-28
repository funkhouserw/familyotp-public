import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import type { LiveCodeValue, LivePresetId } from "../../../core/otp";
import {
  COLOR_BY_ID,
  KID_COLORS,
  KID_SHAPES,
  OTP_COLORS,
  OTP_SHAPES,
  SHAPE_BY_ID,
  type ColorId,
  type ShapeId
} from "../../../design/palette";
import {
  callName,
  Block,
  Digits,
  GUTTER,
  InkSheet,
  Keypad,
  Land,
  Arrow,
  Pair,
  Person,
  Piece,
  Place,
  Plain,
  Screen,
  T,
  Tap,
  sayPiece,
  useAppTheme
} from "../../../ui";
import { Loop } from "./marks";
import { Mismatch } from "./Outcomes";
import { AskHead, Fill, HOW, HugeCode, ReadBack, readPieces, sayLeft, useFit, useWidth, type Said } from "./shared";

export interface CheckScreenProps {
  name: string;
  /** What everyone in it calls the group, so the caller knows where to look. Leave out when it is just two people. */
  group?: string;
  /** What this phone calls the group, when that is different */
  localName?: string;
  presetId: LivePresetId;
  /** Child Mode: bigger, and almost no words */
  kid?: boolean;
  big?: boolean;
  left?: number;
  total?: number;
  triesLeft: number;
  /** The last try did not match */
  missed?: boolean;
  /** Words, and the "show me" setting, are compared by ear against a covered code */
  covered?: boolean;
  expected?: LiveCodeValue | null;
  /** The covered code changed before they had finished */
  justChanged?: boolean;
  /** This person's phone may still have the old key */
  mayNeedUpdate?: boolean;
  /** Practice only: what the pretend caller says, in place of the ask */
  callerSays?: string;
  /** Practice only: leave without finishing */
  onSkip?: () => void;
  /** Goes up by one every time the code changes */
  turn?: number;
  /** Just after a change the last code still counts, so a finished one can still be checked */
  lastCodeStillGood?: boolean;
  /** The person holding this phone, for the child's picture */
  myName?: string;
  /** Goes up by one to sweep the board clean */
  round?: number;
  /** Stories only */
  startWith?: string;
  startUncovered?: boolean;
  onCheck: (canonical: string) => void;
  onAnswer: (same: boolean) => void;
  onBack: () => void;
  onBackup?: () => void;
  /** After a miss: give up on this caller now */
  onHangUp?: () => void;
  onClocks?: () => void;
  /** Leaving the out-of-tries answer, when that is somewhere other than back */
  onGiveUp?: () => void;
}

const ORDER = ["First", "Second", "Third", "Fourth", "Fifth"];

export function CheckScreen(p: CheckScreenProps) {
  // Out of tries means the call is over, and there is nothing here to try again.
  if (p.triesLeft === 0) {
    return <Mismatch name={p.name} myName={p.myName ?? "Me"} kid={p.kid} onBack={p.onBack} onDone={p.onGiveUp ?? p.onBack} onBackup={p.onBackup} onClocks={p.onClocks} />;
  }
  if (p.covered) return <Covered {...p} />;
  return <Board key={p.round ?? 0} {...p} />;
}

/**
 * Sweeps the board when the code changes, because what was half entered belonged to the old one.
 * A finished code stays as long as the last one still counts, and goes when it would only cost a try.
 */
function useCodeChange(p: CheckScreenProps, inPlace: number, full: boolean, sweep: () => void): boolean {
  const { turn, lastCodeStillGood } = p;
  const began = useRef(turn);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (inPlace === 0) {
      began.current = turn;
      return;
    }
    if (began.current === turn) {
      setFresh(false);
      return;
    }
    if (full && lastCodeStillGood) return;
    began.current = turn;
    sweep();
    setFresh(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn, lastCodeStillGood, inPlace, full]);
  return fresh;
}

/* ---------------------------------------------------------------- The ask */

function Ask(p: CheckScreenProps & { full?: boolean; fresh?: boolean; /** Next to a number pad there is less room for words */ pad?: boolean }) {
  const { tight, tiny } = useFit();
  const name = callName(p.name);
  const time = { left: p.left, total: p.total };

  if (p.full) {
    const check = `Is this what ${name} said?`;
    const change = p.kid ? undefined : "Tap one to change it.";
    return <AskHead {...time} onBack={p.onBack} who={p.name} text={p.callerSays ?? check} under={p.callerSays ? `${check} ${change ?? ""}`.trim() : change} />;
  }
  if (p.missed && p.kid) return <TryAgain {...p} />;
  if (p.missed) {
    // No hints here about which code they might be looking at: that hands a stranger their excuse.
    const again = p.fresh ? `The code changed. Ask ${name} to start again.` : `Ask ${name} once more.`;
    return (
      <AskHead
        {...time}
        alert
        onBack={p.onBack}
        text={p.callerSays ? `That doesn’t match. ${p.callerSays}` : "The last code didn’t match. One try left."}
        under={p.callerSays ? "One try left." : tiny ? (p.fresh ? "The code changed. Start again." : "Don’t help. Not sure? Hang up.") : `${again} Don’t help them. If you’re not sure, hang up.`}
      />
    );
  }
  const update = p.mayNeedUpdate ? (p.kid ? `Not working? A grown-up can update ${name}’s phone.` : `${name}’s phone might need to scan a new QR code.`) : undefined;
  return (
    <AskHead
      {...time}
      onBack={p.onBack}
      who={p.pad && tight && !p.kid ? undefined : p.name}
      figure={p.kid ? 116 : 84}
      fallen={p.mayNeedUpdate}
      text={
        p.fresh
          ? p.kid
            ? "The code changed. Start again."
            : `The code changed. Ask ${name} to start again.`
          : (p.callerSays ?? (p.kid ? `Tap what ${name} says` : `Ask ${name} to read out the ${p.group ? `${p.group} ` : ""}code`))
      }
      under={update ?? (p.callerSays ? `Practice call. This is ${name} talking.` : p.kid || p.fresh ? undefined : `The code’s on ${name}’s phone, not yours.${p.localName && !tight ? `\nOn your phone this group is called ${p.localName}.` : ""}`)}
    />
  );
}

/** For someone who cannot read: a cream band right across the top, with one big arrow going back to the start. */
function TryAgain(p: CheckScreenProps) {
  const t = useAppTheme();
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const line = "That doesn’t match. Try again.";
  return (
    <View accessibilityRole="alert" style={{ flexDirection: "row", alignItems: "center", backgroundColor: t.accent, paddingLeft: 12, paddingRight: GUTTER, paddingVertical: 12, gap: 8, marginBottom: 6 }}>
      <Tap label="Back" onPress={p.onBack} style={{ width: 48, height: 48, alignSelf: "flex-start" }}>
        <Arrow color={t.accentInk} />
      </Tap>
      <View onLayout={onLayout} style={{ flex: 1 }}>
        <T size={fit.sentence(line, w, 32, 4)} bold color={t.accentInk} accessibilityRole="header">
          {line}
        </T>
      </View>
      <Loop size={fit.tight ? 84 : 116} color={t.accentInk} />
    </View>
  );
}

const changesIn = (s: number) => `Changes in ${sayLeft(s)}`;

/** What is left once the board is laid out: the time in words, and the way out if their phone is dead. */
function Under({ left, onBackup, onHangUp, onSkip, kid }: { left?: number; onBackup?: () => void; /** Takes the place of the backup phrase */ onHangUp?: () => void; onSkip?: () => void; kid?: boolean }) {
  if (kid || (left === undefined && !onBackup && !onHangUp && !onSkip)) return null;
  return (
    <Pair>
      {onHangUp ? <Plain label="Hang up" onPress={onHangUp} /> : onBackup ? <Plain label="Backup phrase" onPress={onBackup} /> : null}
      {onSkip ? <Plain label="Skip practice" onPress={onSkip} /> : null}
      {left !== undefined ? (
        <View style={{ minHeight: 48, justifyContent: "center" }}>
          <T bold tabular accessibilityLabel={changesIn(left)}>
            {`${sayLeft(left)} left`}
          </T>
        </View>
      ) : null}
    </Pair>
  );
}

/* -------------------------------------------------------------- The board */

function Board(p: CheckScreenProps) {
  return HOW[p.presetId].kind === "digits" ? <DigitBoard {...p} /> : <PieceBoard {...p} />;
}

function DigitBoard(p: CheckScreenProps) {
  const { count } = HOW[p.presetId];
  const [digits, setDigits] = useState(p.startWith ?? "");
  const [w, setW] = useState(390);
  const more = count - digits.length;
  // On a small phone the keys matter more than the extras, so those sit between the words and the places.
  const fit = useFit();
  const short = fit.tight;
  const fresh = useCodeChange(p, digits.length, more === 0, () => setDigits(""));
  const under = <Under left={p.left} onBackup={p.onBackup} onHangUp={p.missed ? p.onHangUp : undefined} onSkip={p.onSkip} kid={p.kid} />;
  return (
    <Screen
      tone="board"
      top={p.missed ? "cream" : undefined}
      bleed
      gap={0}
      scroll={false}
      foot={
        <>
          <Block label={more ? `${more} more to go` : "Check it"} big={!short} disabled={more > 0} onPress={() => p.onCheck(digits)} />
          {short ? null : under}
        </>
      }
    >
      {/* Only the words scroll. The places and every key stay on screen, however long the name is. */}
      <ScrollView style={{ marginTop: -12, flexGrow: short ? 1 : 0, flexShrink: 1 }}>
        <Ask {...p} pad fresh={fresh} missed={p.missed} />
      </ScrollView>
      {short ? <View style={{ flexShrink: 0 }}>{under}</View> : null}
      <View
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={{ flexGrow: short ? 0 : 1, flexShrink: 0, justifyContent: "center", paddingHorizontal: GUTTER, paddingVertical: short ? 6 : 12 }}
      >
        <Digits value={digits} length={count} size={fit.px(Math.min(fit.tiny ? 30 : short ? 36 : count === 4 ? 96 : 68, Math.floor((w - 60) / count / 0.62)))} />
      </View>
      <View style={{ flexShrink: 0, paddingBottom: short ? 6 : 12 }}>
        <Keypad
          onDigit={(d) => setDigits((v) => (v.length < count ? v + d : v))}
          onDelete={() => setDigits((v) => v.slice(0, -1))}
          onClear={() => setDigits("")}
        />
      </View>
    </Screen>
  );
}

function PieceBoard(p: CheckScreenProps) {
  const { kind, count } = HOW[p.presetId];
  const [placed, setPlaced] = useState<Array<Said | null>>(() => {
    const start = p.startWith ? readPieces(kind, p.startWith) : [];
    return Array.from({ length: count }, (_, i) => start[i] ?? null);
  });
  const [ink, setInk] = useState<ColorId | null>(null);
  const at = placed.indexOf(null);
  const full = at < 0;
  const both = kind === "pieces";
  const { tight } = useFit();

  const put = (piece: Said) => {
    setPlaced((all) => {
      const i = all.indexOf(null);
      return i < 0 ? all : all.map((x, j) => (j === i ? piece : x));
    });
    setInk(null);
  };
  const clear = (i: number) => {
    if (placed[i]) setPlaced((all) => all.map((x, j) => (j === i ? null : x)));
    setInk(null);
  };
  const fresh = useCodeChange(p, placed.filter(Boolean).length + (ink ? 1 : 0), full, () => {
    setPlaced(Array.from({ length: count }, () => null));
    setInk(null);
  });
  const canonical = () =>
    placed.map((x) => (kind === "colors" ? x!.color : kind === "shapes" ? x!.shape : `${x!.color}:${x!.shape}`)).join("|");

  const simple = p.presetId === "cs_kid_3@v1";
  const colors = simple ? KID_COLORS : OTP_COLORS;
  const shapes = simple ? KID_SHAPES : OTP_SHAPES;
  const choosingColor = kind === "colors" || (both && !ink);

  const prompt = both
    ? ink
      ? `${COLOR_BY_ID[ink].label} what?`
      : `${ORDER[at]} color`
    : `${ORDER[at]} ${kind === "colors" ? "color" : "shape"}`;

  return (
    <Screen
      tone="board"
      top={p.missed && !full ? "cream" : undefined}
      bleed
      gap={0}
      foot={
        full ? (
          <>
            <Block label={p.kid ? "Check" : "Check it"} big={!tight} onPress={() => p.onCheck(canonical())} />
            <Under left={tight ? undefined : p.left} onSkip={p.onSkip} kid={p.kid} />
          </>
        ) : undefined
      }
    >
      <View style={{ marginTop: -12 }}>
        <Ask {...p} full={full} fresh={fresh} missed={p.missed} />
      </View>
      {full ? null : <Places placed={placed} at={at} ink={ink} big={p.kid} onClear={clear} />}
      {full ? (
        <View style={{ flexGrow: 1, flexShrink: 0, marginBottom: -32 }}>
          <ReadBack pieces={placed as Said[]} min={count * 50} onTake={clear} />
        </View>
      ) : (
        <>
          {p.kid ? (
            <View style={{ height: 10 }} />
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: GUTTER, minHeight: 48 }}>
              <T size={26} bold accessibilityLiveRegion="polite">
                {prompt}
              </T>
              {ink ? <Plain label={`Not ${COLOR_BY_ID[ink].label.toLowerCase()}`} onPress={() => setInk(null)} /> : null}
            </View>
          )}
          {choosingColor ? (
            <Inks colors={colors.map((c) => c.id)} big={p.kid || p.big} onPick={(c) => (both ? setInk(c) : put({ color: c }))} />
          ) : (
            <Shapes shapes={shapes.map((s) => s.id)} ink={ink ?? undefined} big={p.kid || p.big} onPick={(shape) => put(both ? { color: ink!, shape } : { shape })} />
          )}
          <View style={{ marginBottom: -24 }}>
            <Under left={p.left} onBackup={p.onBackup} onHangUp={p.missed ? p.onHangUp : undefined} onSkip={p.onSkip} kid={p.kid} />
          </View>
        </>
      )}
    </Screen>
  );
}

/** The places the code goes in, filling from the left. Tap a piece to take it out again. */
function Places({
  placed,
  at,
  ink,
  big,
  onClear
}: {
  placed: Array<Said | null>;
  at: number;
  ink: ColorId | null;
  big?: boolean;
  onClear: (i: number) => void;
}) {
  const t = useAppTheme();
  const n = placed.length;
  const [w, onLayout] = useWidth();
  const { px, tight } = useFit();
  const side = n === 5 ? 4 : big ? 8 : GUTTER;
  const gap = n === 5 ? 2 : 10;
  const cell = Math.max(0, (w - side * 2 - gap * (n - 1)) / n);
  // On a small phone the things to press come first.
  const size = tight ? Math.min(cell, 66) : cell;
  return (
    <View onLayout={onLayout} style={{ flexDirection: "row", gap, paddingHorizontal: side, paddingTop: 14, minHeight: 90 }}>
      {w
        ? placed.map((x, i) => {
            const wet = !x && i === at && ink;
            const said = x ? sayPiece(x) : wet ? `${COLOR_BY_ID[ink].label}...` : "";
            return (
              <Tap
                key={i}
                label={x ? `${ORDER[i]} piece, ${said}. Take it out` : wet ? `${said} Take it out` : `${ORDER[i]} place, empty`}
                disabled={!x && !wet}
                onPress={() => onClear(i)}
                style={{ width: cell }}
              >
                <View style={{ alignItems: "center", gap: 2 }}>
                  {x ? (
                    <Land key={said}>
                      <Piece {...x} size={size} />
                    </Land>
                  ) : (
                    <Place size={size} color={wet ? ink : undefined} />
                  )}
                  <T size={Math.min(16, px(cell / 3.85))} bold center style={{ minHeight: 22, letterSpacing: n === 5 ? -0.3 : 0 }}>
                    {said}
                  </T>
                  {!x && i === at && !wet ? <View style={{ position: "absolute", top: size + 2, height: 6, width: size * 0.7, backgroundColor: t.ink }} /> : null}
                </View>
              </Tap>
            );
          })
        : null}
    </View>
  );
}

/** Sheets of ink that fill the rest of the phone. */
function Inks({ colors, big, onPick }: { colors: ColorId[]; big?: boolean; onPick: (c: ColorId) => void }) {
  const t = useAppTheme();
  const cols = colors.length > 4 ? 3 : 2;
  const { fontScale, px, tight } = useFit();
  return (
    <Fill min={(tight ? 160 : 200) + 56 * (fontScale - 1)}>
      {(w, h) => {
        const rowH = h / (colors.length / cols);
        const name = (big ? 32 : 28) * fontScale;
        const cell = w / cols;
        return (
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {colors.map((c) => (
              <Tap key={c} label={COLOR_BY_ID[c].label} onPress={() => onPick(c)} style={{ width: cell - 0.01, height: rowH }}>
                <View style={{ height: rowH - name - 4, overflow: "hidden", borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
                  <InkSheet color={c} height={rowH - name - 4} />
                </View>
                <T size={Math.min(big ? 24 : 20, px(cell / 4))} bold center>
                  {COLOR_BY_ID[c].label}
                </T>
              </Tap>
            ))}
          </View>
        );
      }}
    </Fill>
  );
}

/** Every shape, already in the color you picked. */
function Shapes({ shapes, ink, big, onPick }: { shapes: ShapeId[]; ink?: ColorId; big?: boolean; onPick: (s: ShapeId) => void }) {
  const { fontScale, px, tight } = useFit();
  return (
    <Fill min={(tight ? 160 : 200) + 56 * (fontScale - 1)}>
      {(w, h) => {
        const name = (big ? 32 : 28) * fontScale;
        const fit = (n: number) => Math.min(w / n - 14, h / Math.ceil(shapes.length / n) - name - 12);
        const cols = shapes.length > 4 && fit(3) >= fit(2) ? 3 : 2;
        const rowH = h / Math.ceil(shapes.length / cols);
        const cell = w / cols;
        const size = fit(cols);
        return (
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {shapes.map((s) => (
              <Tap key={s} label={sayPiece({ color: ink, shape: s })} onPress={() => onPick(s)} style={{ width: cell - 0.01, height: rowH }} innerStyle={{ alignItems: "center", justifyContent: "center" }}>
                <Piece color={ink} shape={s} size={size} />
                <T size={Math.min(big ? 24 : 20, px(cell / 4))} bold center>
                  {SHAPE_BY_ID[s].label}
                </T>
              </Tap>
            ))}
          </View>
        );
      }}
    </Fill>
  );
}

/* --------------------------------------------------- Covered until it is heard */

function Covered(p: CheckScreenProps) {
  const [open, setOpen] = useState(Boolean(p.startUncovered));
  const { kind, count } = HOW[p.presetId];
  const slabs = kind === "digits" ? 2 : count;

  // A new code goes face down again: whatever they said belonged to the old one.
  const code = p.expected?.canonical;
  const [seen, setSeen] = useState(code);
  const [swapped, setSwapped] = useState(false);
  if (code !== seen) {
    setSeen(code);
    // The very first code arriving is not a change.
    if (seen) {
      setSwapped(true);
      setOpen(false);
    }
  }

  const { tight } = useFit();
  const again = (
    <Pair>
      <Plain label="Cover it again" onPress={() => setOpen(false)} />
      {p.onSkip ? <Plain label="Skip practice" onPress={p.onSkip} /> : null}
    </Pair>
  );

  if (open && p.expected) {
    return (
      <Screen
        tone="board"
        bleed
        gap={0}
        foot={
          <>
            <Block label="Yes, the same" onPress={() => p.onAnswer(true)} />
            <Block label="No, it’s different" kind="second" onPress={() => p.onAnswer(false)} />
            {tight ? null : again}
          </>
        }
      >
        <View style={{ marginTop: -12 }}>
          <AskHead text={`Don’t read this out. Is it what ${callName(p.name)} said?`} under={p.callerSays} onBack={p.onBack} who={tight ? undefined : p.name} left={p.left} total={p.total} />
        </View>
        <View style={{ flex: 1, marginBottom: -26 }}>
          <HugeCode code={p.expected} min={228} inRows />
        </View>
        {tight ? <View style={{ paddingTop: 34, marginBottom: -20 }}>{again}</View> : null}
      </Screen>
    );
  }

  const line = p.justChanged || swapped ? `The code just changed. Ask ${callName(p.name)} for the new one.` : `Let ${callName(p.name)} say it first.`;
  return (
    <Screen
      tone="board"
      top={p.missed ? "cream" : undefined}
      bleed
      gap={0}
      foot={
        <>
          <Block
            label="I heard it, show me"
            big={!tight}
            onPress={() => {
              setSwapped(false);
              setOpen(true);
            }}
          />
          <Under left={p.left} onBackup={p.onBackup} onHangUp={p.missed ? p.onHangUp : undefined} onSkip={p.onSkip} kid={p.kid} />
        </>
      }
    >
      <View style={{ marginTop: -12 }}>
        <Ask {...p} />
      </View>
      <Slabs line={line} count={slabs} />
    </Screen>
  );
}

/** The code, face down. What to do first is written on the back of it. */
function Slabs({ line, count }: { line: string; count: number }) {
  const t = useAppTheme();
  const fit = useFit();
  const [w, onLayout] = useWidth();
  return (
    <View onLayout={onLayout} style={{ flexGrow: 1, flexShrink: 0, paddingBottom: 14, marginBottom: -32 }}>
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          accessible
          accessibilityLabel={i ? "Covered" : `${line} The code is covered.`}
          style={{
            flexGrow: i === 0 ? 2 : 1,
            flexShrink: 0,
            minHeight: i ? 34 : 110,
            marginTop: i ? 8 : 14,
            marginRight: [0, 56, 24, 76, 40][i],
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 0,
            borderLeftWidth: 0,
            borderColor: t.ink,
            justifyContent: "flex-end",
            paddingHorizontal: GUTTER,
            paddingVertical: 14
          }}
        >
          {i === 0 && w ? (
            <T size={fit.sentence(line, w - 2 * GUTTER, count > 3 || fit.tight ? 36 : 52, count > 3 ? 2 : 3)} bold>
              {line}
            </T>
          ) : null}
        </View>
      ))}
    </View>
  );
}
