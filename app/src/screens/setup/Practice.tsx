import React, { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { CheckScreen } from "../../app/views/checking/CheckScreen";
import { Matched, Mismatch } from "../../app/views/checking/Outcomes";
import { HOW, HugeCode } from "../../app/views/checking/shared";
import { deriveLiveCode, type LiveCodeValue, type LivePresetId, type RefreshPeriod } from "../../core/otp";
import { Block, Foot, GUTTER, Head, T, Tone } from "../../ui";
import { call, useBoard, useRoom, type Seat } from "./shared";

const SECRET = new Uint8Array(32).fill(0x42);
const SCOPE = "30000000-0000-4000-8000-000000000001";
const SPEAKER = "40000000-0000-4000-8000-000000000001";
const TRIES = 2;

/** A real code, skipping any that repeats a piece: "yellow circle" twice is a confusing first go. */
function firstEasyCode(presetId: LivePresetId, periodSeconds: RefreshPeriod, from: number): LiveCodeValue {
  const at = (counter: number) => deriveLiveCode({ secret: SECRET, scopeId: SCOPE, speakerId: SPEAKER, periodSeconds, presetId, counter });
  for (let c = from; c < from + 200; c++) {
    const code = at(c);
    const said = code.spoken.match(/[A-Za-z0-9]+/g) ?? [];
    if (new Set(said).size === said.length) return code;
  }
  return at(from);
}

/** How the pretend caller says it: "Blue square, green triangle, yellow star." or "4 7 2 9." */
function outLoud(code: LiveCodeValue): string {
  const d = code.digits;
  // The spaces inside a half never break, so "4 8 2" stays on one line.
  const half = (x: string) => x.split("").join("\u00a0");
  const said = d
    ? d.length > 4
      ? `${half(d.slice(0, d.length / 2))}, ${half(d.slice(d.length / 2))}`
      : half(d)
    : (code.words?.join(", ") ?? code.spoken).toLowerCase();
  return `\u201C${said.charAt(0).toUpperCase()}${said.slice(1)}.\u201D`;
}

/** A pretend call on the real check screen, with a made-up code. */
export function Practice({
  me,
  caller,
  period,
  mine,
  onDone,
  onBack
}: {
  me: string;
  caller: Seat;
  /** How the owner says their own code. With it, practice ends on a look at the other half: being the caller. */
  mine?: LivePresetId;
  period: RefreshPeriod;
  onDone: () => void;
  onBack: () => void;
}) {
  // The code holds still while you practice, and is a new one each time you start over.
  const [counter, setCounter] = useState(() => Math.floor(Date.now() / 1000 / period));
  const code = useMemo(() => firstEasyCode(caller.presetId, period, counter), [counter, period, caller.presetId]);
  const [misses, setMisses] = useState(0);
  const [same, setSame] = useState(false);
  const [turn, setTurn] = useState(false);
  const next = mine ? () => setTurn(true) : onDone;
  const answer = (ok: boolean) => (ok ? setSame(true) : setMisses((n) => n + 1));

  /** Back from either ending is a fresh practice call with a new code. */
  const again = () => {
    setSame(false);
    setMisses(0);
    setCounter((c) => c + 1000);
  };

  if (turn && mine) return <YourTurn name={caller.name} code={firstEasyCode(mine, period, counter + 7)} onNext={onDone} onBack={() => setTurn(false)} />;
  if (same) return <PracticeSame name={caller.name} myName={me} code={code} onNext={next} onBack={again} />;
  if (misses >= TRIES) return <PracticeDifferent name={caller.name} myName={me} onNext={next} onBack={again} />;
  // The key clears the board, and covers the words again, for the second try.
  return <PracticeCheck key={`${counter}-${misses}`} caller={caller} code={code} missed={misses > 0} onAnswer={answer} onSkip={onDone} onBack={onBack} />;
}

export function PracticeCheck({
  caller,
  code,
  missed,
  startWith,
  startUncovered,
  onAnswer,
  onSkip,
  onBack
}: {
  caller: Seat;
  code: LiveCodeValue;
  missed?: boolean;
  /** Stories only */
  startWith?: string;
  startUncovered?: boolean;
  onAnswer: (same: boolean) => void;
  onSkip: () => void;
  onBack: () => void;
}) {
  return (
    <CheckScreen
      name={caller.name}
      presetId={code.presetId}
      triesLeft={missed ? 1 : TRIES}
      missed={missed}
      covered={HOW[code.presetId].kind === "words"}
      expected={code}
      callerSays={outLoud(code)}
      startWith={startWith}
      startUncovered={startUncovered}
      onCheck={(canonical) => onAnswer(canonical === code.canonical)}
      onAnswer={onAnswer}
      onGiveUp={() => onAnswer(false)}
      onSkip={onSkip}
      onBack={onBack}
    />
  );
}

/* ---------------------------------------------------------------- Answers */

// The real endings, so pink and tangerine already mean something the first time they matter.
export function PracticeSame({ name, myName, code, onNext, onBack }: { name: string; myName: string; code: LiveCodeValue; onNext: () => void; onBack: () => void }) {
  return <Matched name={name} myName={myName} heard={{ presetId: code.presetId, canonical: code.canonical }} onBack={onBack} onDone={onNext} doneLabel="Finish practice" />;
}

export function PracticeDifferent({ name, myName, onNext, onBack }: { name: string; myName: string; onNext: () => void; onBack: () => void }) {
  return <Mismatch name={name} myName={myName} onBack={onBack} onDone={onNext} doneLabel="Finish practice" />;
}

/** What Home calls the button that shows your own code. */
const ON_HOME = "I’m calling";

/** The other half, at a glance: when you are the one calling, you read yours out. */
export function YourTurn({ name, code, onNext, onBack }: { name: string; code: LiveCodeValue; onNext: () => void; onBack: () => void }) {
  const { h } = useRoom();
  const lit = useBoard().surface;
  return (
    <Tone tone="board" fill bottom="foot">
      <Head title={`When you call ${call(name)}`} onBack={onBack} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <HugeCode code={code} min={Math.max(170, Math.min(300, h - 390))} />
        <View style={{ backgroundColor: lit, paddingHorizontal: GUTTER, paddingVertical: h < 600 ? 12 : 20, gap: 6 }}>
          <T size="lead" bold>
            They’ll ask for your code, and you read it out.
          </T>
          <T quiet>
            This one’s made up. Your real one is on the first screen, under {`\u201C${ON_HOME}\u201D`}.
          </T>
        </View>
      </ScrollView>
      <Foot>
        <Block label="Got it" onPress={onNext} />
      </Foot>
    </Tone>
  );
}
