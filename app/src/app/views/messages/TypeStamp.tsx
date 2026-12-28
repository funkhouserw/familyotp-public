import React, { useState } from "react";
import { View } from "react-native";
import { Block, callName, Digits, Field, Foot, GUTTER, Keypad, Person, Pick, Say, Screen, T, Tap, useAppTheme } from "../../../ui";
import { listNames, Split, useBoard, useFit, usePhoneBack, useWidth } from "../settings/bits";
import type { StampAnswer } from "./Messages";
import { readTime, type TypedStamp } from "./typedStamp";

export interface Sender {
  name: string;
  me?: boolean;
  /** Set when no phone of theirs has ever joined, so nothing from them could match: where to pair */
  pairFirst?: string;
}

/** Everything typed so far, kept by the page above so that coming back from an answer loses nothing. */
export interface Draft {
  step: "who" | "numbers" | "when" | "compare";
  who: string;
  code: string;
  /** Days from today */
  day: number;
  time: string;
  half: "am" | "pm" | null;
}
export const NEW_DRAFT: Draft = { step: "who", who: "", code: "", day: 0, time: "", half: null };

const two = (n: number) => String(n).padStart(2, "0");
const dayFrom = (nowSec: number, add: number) => {
  const d = new Date(nowSec * 1000);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + add);
};
/** Exactly how the stamp writes it, so it can be matched by eye */
const asPrinted = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const sayMonthDay = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric" });
const sayNear = (nowSec: number, add: number) => (add === 0 ? "Today" : add === -1 ? "Yesterday" : add === 1 ? "Tomorrow here" : dayFrom(nowSec, add).toLocaleDateString("en-US", { weekday: "long" }));

function readDraft(d: Draft, nowSec: number): { stamp: TypedStamp; clock: string } | null {
  const t = readTime(d.time);
  if (!t) return null;
  const plain = t.hour >= 1 && t.hour <= 12;
  const hour = plain && d.half ? (t.hour % 12) + (d.half === "pm" ? 12 : 0) : t.hour;
  const on = dayFrom(nowSec, d.day);
  return {
    stamp: { name: d.who, code: d.code, year: on.getFullYear(), month: on.getMonth() + 1, day: on.getDate(), hour, minute: t.minute },
    clock: `${hour % 12 || 12}:${two(t.minute)} ${hour < 12 ? "am" : "pm"}`
  };
}

/** A stamp read off somebody's message: who, the numbers, when. One thing at a time, picked from what they can see. */
export function TypeStamp({
  senders,
  draft,
  onDraft,
  nowSec,
  onCheck,
  onAnswer,
  onPair,
  onBack,
  compared = ""
}: {
  senders: Sender[];
  draft: Draft;
  onDraft: (d: Draft) => void;
  nowSec: number;
  /** An answer, or a sentence about why there is none */
  onCheck: (s: TypedStamp) => Promise<StampAnswer | string>;
  onAnswer: (a: StampAnswer) => void;
  onPair: (scopeId: string) => void;
  onBack: () => void;
  compared?: string;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [held, setHeld] = useState<{ answer: StampAnswer; key: string } | null>(null);
  const [seen, setSeen] = useState(compared);
  const set = (patch: Partial<Draft>) => {
    setProblem(null);
    onDraft({ ...draft, ...patch });
  };
  const back = () => {
    if (draft.step === "who") onBack();
    else set({ step: draft.step === "numbers" ? "who" : draft.step === "when" ? "numbers" : "when" });
  };
  usePhoneBack(true, back);

  const read = readDraft(draft, nowSec);
  const check = async () => {
    if (!read) return;
    const key = JSON.stringify(read.stamp);
    const got = await onCheck(read.stamp);
    if (typeof got === "string") setProblem(got);
    // One wrong tap looks the same as a wrong stamp, so nobody is warned off before they have looked again.
    else if ((got.kind === "wrong" || got.kind === "future") && seen !== key) {
      setHeld({ answer: got, key });
      set({ step: "compare" });
    } else onAnswer(got);
  };

  if (draft.step === "who") return <WhoseName nowSec={nowSec} senders={senders} onBack={back} onPick={(s) => (s.pairFirst ? onPair(s.pairFirst) : set({ who: s.name, step: "numbers" }))} />;
  if (draft.step === "numbers") return <TheNumbers who={draft.who} code={draft.code} onCode={(code) => set({ code })} onNext={() => set({ step: "when" })} onBack={back} />;
  if (draft.step === "compare")
    return (
      <Compare
        who={draft.who}
        code={draft.code}
        day={sayMonthDay(dayFrom(nowSec, draft.day))}
        printed={`${asPrinted(dayFrom(nowSec, draft.day))} ${read ? `${two(read.stamp.hour)}:${two(read.stamp.minute)}` : ""}`}
        clock={read?.clock ?? ""}
        onFix={(step) => set({ step })}
        onSame={() => {
          if (!held) {
            // Came back to this page after leaving it, so ask again rather than remember an answer.
            void check();
            return;
          }
          setSeen(held.key);
          onAnswer(held.answer);
        }}
        onBack={back}
      />
    );
  return <WhenMade draft={draft} nowSec={nowSec} clock={read?.clock ?? null} problem={problem} onDraft={set} onCheck={() => void check()} onBack={back} />;
}

/* ----------------------------------------------------------------- who */

function WhoseName({ nowSec, senders, onPick, onBack }: { nowSec: number; senders: Sender[]; onPick: (s: Sender) => void; onBack: () => void }) {
  const [w, onLayout] = useWidth();
  const { fit, big } = useFit();
  const t = useBoard();
  const across = big ? 1 : senders.length <= 6 ? 2 : 3;
  const tall = senders.length <= 4 ? 190 : across === 2 ? 140 : 116;
  const each = Math.floor((w - 12 * (across - 1)) / across);
  const waiting = senders.filter((s) => s.pairFirst).map((s) => callName(s.name));
  return (
    <Screen tone="board" title="Copy the stamp" onBack={onBack}>
      <StampPicture nowSec={nowSec} />
      <T size="title" accessibilityRole="header">
        Whose name is on it?
      </T>
      <View onLayout={onLayout} style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 20 }}>
        {senders.map((s) => (
          <Tap key={s.name} label={s.pairFirst ? `${s.name}, not paired yet` : s.me ? `${s.name}, that’s you` : s.name} onPress={() => onPick(s)} style={{ width: each }}>
            <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
              <View style={{ alignItems: "center", borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
                <Person name={s.name} height={Math.min(tall, each * (s.pairFirst ? 0.9 : 1.5))} fallen={Boolean(s.pairFirst)} />
              </View>
              <T size={fit(s.name, each, 24)} bold center style={{ paddingTop: 6 }}>
                {s.name}
              </T>
              {s.me || s.pairFirst ? (
                <T size="small" center>
                  {s.me ? "That’s you" : "Not paired yet"}
                </T>
              ) : null}
            </View>
          </Tap>
        ))}
      </View>
      {waiting.length > 0 ? <T quiet>{listNames(waiting)} can’t make a stamp this phone recognizes until you pair.</T> : null}
    </Screen>
  );
}

/** A stamp as it looks at the end of a text, with the three parts to copy marked. */
function StampPicture({ nowSec }: { nowSec: number }) {
  const t = useBoard();
  const mark = { backgroundColor: t.accent, color: t.accentInk } as const;
  return (
    <View
      accessible
      accessibilityLabel="A stamp looks like this: Family OTP, a name, 6 or 8 numbers, then a day and a time."
      style={{ gap: 12 }}
    >
      <T size="lead">It looks like this, at the end of the text. You need the three marked parts.</T>
      <View style={{ backgroundColor: t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomRightRadius: 24, padding: 16, marginRight: 24 }}>
        <T size="lead" style={{ lineHeight: 34 }}>
          Family OTP (Smiths ·{" "}
          <T size="lead" bold style={mark}>
            {"\u00A0Rosa\u00A0"}
          </T>
          ):{" "}
          <T size="lead" bold style={mark}>
            {"\u00A0482\u00A0913\u00A0"}
          </T>{" "}
          —{" "}
          <T size="lead" bold style={mark}>
            {`\u00A0${asPrinted(dayFrom(nowSec, 0)).replace(/-/g, "\u2011")} 15:18\u00A0`}
          </T>{" "}
          +01:00
        </T>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------- numbers */

function TheNumbers({ who, code, onCode, onNext, onBack }: { who: string; code: string; onCode: (c: string) => void; onNext: () => void; onBack: () => void }) {
  const { short, tiny } = useFit();
  return (
    <Screen
      tone="board"
      title="Which numbers?"
      onBack={onBack}
      gap={tiny ? 8 : 16}
      foot={<Block label="Next" disabled={code.length !== 6 && code.length !== 8} onPress={onNext} />}
    >
      <T size={tiny ? "body" : "lead"}>Right after {callName(who)}’s name there are 6 or 8 of them.</T>
      <View style={{ flexGrow: 1, justifyContent: "flex-end", gap: tiny ? 8 : 24 }}>
        <Digits value={code} length={code.length > 6 ? 8 : 6} size={short ? 40 : 52} />
        <Keypad onDigit={(d) => code.length < 8 && onCode(code + d)} onDelete={() => onCode(code.slice(0, -1))} onClear={() => onCode("")} />
      </View>
    </Screen>
  );
}

/* ---------------------------------------------------------------- when */

/** The day over the time, each as people say it and as big as it goes, with the stamp's own way of writing it close by. */
function WhenMade({
  draft,
  nowSec,
  clock,
  problem,
  onDraft,
  onCheck,
  onBack
}: {
  draft: Draft;
  nowSec: number;
  clock: string | null;
  problem: string | null;
  onDraft: (p: Partial<Draft>) => void;
  onCheck: () => void;
  onBack: () => void;
}) {
  const { fit, big, short, tiny } = useFit();
  const [w, onLayout] = useWidth();
  const board = useBoard();
  const t = useAppTheme();
  const time = readTime(draft.time);
  const needsHalf = Boolean(time && time.hour >= 1 && time.hour <= 12);
  const full = draft.time.replace(/\D/g, "").length >= 4;
  const on = dayFrom(nowSec, draft.day);
  const max = tiny ? 52 : short ? 64 : 88;
  const step = (label: string, by: number, off: boolean) => (
    <Tap label={label} disabled={off} onPress={() => onDraft({ day: draft.day + by })} style={{ flex: big ? undefined : 1 }}>
      <View style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: 14, backgroundColor: board.surface, borderWidth: board.isHighContrast ? 2 : 0, borderColor: board.ink, opacity: off ? 0.45 : 1 }}>
        <T bold>{label}</T>
      </View>
    </Tap>
  );
  return (
    <Split
      title="When was it made?"
      onBack={onBack}
      gap={tiny ? 8 : 16}
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingTop: tiny ? 0 : 12, paddingBottom: 20, gap: tiny ? 10 : 16 }}>
          <View onLayout={onLayout} accessibilityLiveRegion="polite">
            <T size="lead">{sayNear(nowSec, draft.day)}</T>
            <T size={fit(sayMonthDay(on), w, max)} bold>
              {sayMonthDay(on)}
            </T>
            <T size="lead" tabular>
              {asPrinted(on)} on the stamp
            </T>
          </View>
          <View style={{ flexDirection: big ? "column" : "row", gap: 4 }}>
            {step("Day before", -1, false)}
            {/* Tomorrow is possible: it may already be the next day where they are. */}
            {step("Day after", 1, draft.day >= 1)}
          </View>
        </View>
      }
      foot={
        <Foot>
          <Block label="Check it" disabled={!clock} onPress={onCheck} />
        </Foot>
      }
    >
      <T size={fit("12:59 pm", w, max)} bold tabular color={clock ? undefined : t.inkSubtle} accessibilityLiveRegion="polite" accessibilityLabel={clock ?? "No time yet"}>
        {clock ?? "0:00"}
      </T>
      <Field
        label="The time on the stamp"
        value={draft.time}
        onChangeText={(v) => {
          const d = v.replace(/\D/g, "").slice(0, 4);
          onDraft({ time: v.includes(":") || d.length < 4 ? v.slice(0, 5) : `${d.slice(0, 2)}:${d.slice(2)}`, half: null });
        }}
        keyboardType="number-pad"
        error={full && !time ? "That’s not a real time. Look at it again." : null}
        hint={draft.time ? undefined : "Copy it as it is, even if it says 15 or 20."}
      />
      {needsHalf ? (
        <Pick
          label="Morning or afternoon"
          value={draft.half ?? (time!.hour === 12 ? "pm" : "am")}
          onChange={(half) => onDraft({ half })}
          options={[
            { value: "am", label: "Morning, am" },
            { value: "pm", label: "Later, pm" }
          ]}
        />
      ) : null}
      {problem ? <Say kind="alert">{problem}</Say> : null}
    </Split>
  );
}

/* ------------------------------------------------------------- compare */

/** What they put in, as big as it goes, before anybody is told not to reply. Every part can be fixed. */
function Compare({
  who,
  code,
  day,
  printed,
  clock,
  onFix,
  onSame,
  onBack
}: {
  who: string;
  code: string;
  day: string;
  /** Day and time the way the stamp writes them */
  printed: string;
  clock: string;
  onFix: (step: Draft["step"]) => void;
  onSame: () => void;
  onBack: () => void;
}) {
  const [w, onLayout] = useWidth();
  const { fit, tiny, short, big } = useFit();
  const half = code.length / 2;
  const h = tiny ? 84 : short ? 110 : 170;
  const beside = big ? w : w - h * 0.62 - 12;
  return (
    <Split
      title="Same as the message?"
      onBack={onBack}
      gap={tiny ? 8 : 20}
      top={
        <Tap label={`Name, ${who}. Change it`} onPress={() => onFix("who")}>
          <View style={{ paddingHorizontal: GUTTER }}>
            {tiny ? null : <T size="lead">These don’t match yet. Look at the message again.</T>}
            <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, paddingTop: 12 }}>
              <View style={{ width: beside, paddingBottom: 16 }}>
                <T size={fit(who, beside, 56)} bold>
                  {who}
                </T>
                <Change />
              </View>
              {big ? null : <Person name={who} height={h} />}
            </View>
          </View>
        </Tap>
      }
      foot={
        <Foot>
          <Block label="Yes, exactly the same" onPress={onSame} />
        </Foot>
      }
    >
      <View onLayout={onLayout}>
        <Tap label={`Numbers, ${code.split("").join(" ")}. Change them`} onPress={() => onFix("numbers")}>
          <T size={fit("0".repeat(code.length + 1), w, 96)} bold tabular>
            {`${code.slice(0, half)}\u00A0${code.slice(half)}`}
          </T>
          <Change />
        </Tap>
      </View>
      <Tap label={`${day}, ${clock}. Written ${printed}. Change it`} onPress={() => onFix("when")}>
        <T size={fit("September", w, tiny ? 32 : 48)} bold>
          {day}, {clock}
        </T>
        <T size="lead" tabular>
          {printed} on the stamp
        </T>
        <Change />
      </Tap>
    </Split>
  );
}

function Change() {
  return (
    <T bold style={{ textDecorationLine: "underline", paddingTop: 2 }}>
      Change
    </T>
  );
}
