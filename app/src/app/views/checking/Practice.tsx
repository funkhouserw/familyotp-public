import React, { useMemo, useState } from "react";
import { View } from "react-native";
import { deriveLiveCode, type LiveCodeValue } from "../../../core/otp";
import { Block, GUTTER, Land, Person, Plain, Screen, T, Tone } from "../../../ui";
import { CheckScreen } from "./CheckScreen";
import { Matched, Mismatch, Paper, type Heard } from "./Outcomes";
import { Fill, PASSED_ON, moneyWarning, useFit, useWidth } from "./shared";

/** A throwaway key that belongs to nobody. Practice never reads or writes anything real. */
const DRILL_SECRET = new Uint8Array(32).fill(0x55);
const DRILL_SCOPE = "90000000-0000-4000-8000-000000000001";
const DRILL_SPEAKER = "90000000-0000-4000-8000-000000000002";
const PRESET = "cs_kid_3@v1" as const;
const PAT = "Pat";

export type PracticeStep = "intro" | "call-1" | "check-1" | "same" | "call-2" | "check-2" | "hang-up" | "end";

function drillCode(counter: number): LiveCodeValue {
  return deriveLiveCode({ secret: DRILL_SECRET, scopeId: DRILL_SCOPE, speakerId: DRILL_SPEAKER, periodSeconds: 120, presetId: PRESET, counter });
}

/** "Red circle, blue star, green square" */
function spoken(code: LiveCodeValue): string {
  const s = code.spoken.toLowerCase();
  return s[0].toUpperCase() + s.slice(1);
}

export function PracticeScreen({
  nowSec,
  kid,
  big,
  myName,
  startAt = "intro",
  onLeave
}: {
  nowSec: number;
  kid?: boolean;
  big?: boolean;
  myName: string;
  /** Stories only */
  startAt?: PracticeStep;
  onLeave: () => void;
}) {
  const [step, setStep] = useState<PracticeStep>(startAt);
  const [round, setRound] = useState(0);
  const [missed, setMissed] = useState(false);
  const [heard, setHeard] = useState<Heard>();

  // The codes stay put for the whole practice, so nobody has to race a clock while learning.
  const [counter] = useState(() => Math.floor(nowSec / 120));
  const { right, wrong } = useMemo(() => {
    const real = drillCode(counter);
    const others: LiveCodeValue[] = [];
    for (let i = 1; others.length < 2; i++) {
      const c = drillCode(counter + i);
      if (c.canonical !== real.canonical && c.canonical !== others[0]?.canonical) others.push(c);
    }
    return { right: real, wrong: others };
  }, [counter]);

  const go = (next: PracticeStep) => {
    setMissed(false);
    setRound((r) => r + 1);
    setStep(next);
  };

  const check = (canonical: string) => {
    if (canonical === right.canonical) {
      setHeard({ presetId: PRESET, canonical });
      go("same");
    } else if (missed && step === "check-2") {
      go("hang-up");
    } else {
      setMissed(true);
      setRound((r) => r + 1);
    }
  };

  switch (step) {
    case "intro":
      return (
        <Screen
          tone="sheet"
          onBack={onLeave}
          title="Practice"
          bleed
          foot={<Block label="Start" big onPress={() => go("call-1")} />}
        >
          <View style={{ paddingHorizontal: GUTTER, gap: 12 }}>
            <T size="title" accessibilityRole="header">
              Pat is going to call you twice
            </T>
            <T size="lead">Pat’s made up, and so is the code. This won’t change anything on your phone.</T>
          </View>
          <Fill min={220} style={{ marginBottom: -32 }}>
            {(w, h) => (
              <View style={{ flex: 1, flexDirection: "row", justifyContent: "space-evenly", alignItems: "flex-end" }}>
                {[0, 1].map((i) => (
                  <Land key={i} from={-40} turn={i ? -4 : 4} delay={i * 260}>
                    <Person name={PAT} height={Math.min(h - 8, (w / 2 - 14) / 0.6)} />
                  </Land>
                ))}
              </View>
            )}
          </Fill>
        </Screen>
      );

    case "call-1":
      return (
        <Call
          key="1"
          heading="Pat is calling"
          line={`“Hi, it’s Pat. Can you pick me up later?”`}
          onAsk={() => go("check-1")}
          onLeave={onLeave}
        />
      );

    case "call-2":
      return (
        <Pushy
          key="2"
          heading="Pat is calling again"
          line={`“It’s Pat. I’m in trouble and I need money right now.”`}
          onAsk={() => go("check-2")}
          onLeave={onLeave}
        />
      );

    case "check-1":
    case "check-2": {
      const code = step === "check-1" ? right : wrong[missed ? 1 : 0];
      return (
        <CheckScreen
          round={round}
          name={PAT}
          group="Practice"
          presetId={PRESET}
          kid={kid}
          big={big}
          triesLeft={missed ? 1 : 2}
          missed={missed}
          callerSays={step === "check-2" && missed ? `“Oh. Try ${spoken(code).toLowerCase()}.”` : `“${spoken(code)}.”`}
          onCheck={check}
          onAnswer={() => undefined}
          onBack={onLeave}
        />
      );
    }

    case "same":
      return (
        <Matched name={PAT} myName={myName} heard={heard ?? { presetId: PRESET, canonical: right.canonical }} kid={kid} onBack={onLeave} onDone={() => go("call-2")} doneLabel="Next call" />
      );

    case "hang-up":
      return <Mismatch name={PAT} myName={myName} kid={kid} onBack={onLeave} onDone={() => go("end")} doneLabel="Finish" />;

    default:
      return (
        <Screen
          tone="board"
          top="paper"
          bleed
          gap={0}
          foot={
            <>
              <Block label="Done" big onPress={onLeave} />
              <View style={{ paddingHorizontal: GUTTER }}>
                <Plain label="Practice again" onPress={() => go("call-1")} />
              </View>
            </>
          }
        >
          <Ending />
        </Screen>
      );
  }
}

/** The app plays the caller, leaning in from the edge. What they say is all you would have to go on. */
function Call({ heading, line, onAsk, onLeave }: { heading: string; line: string; onAsk: () => void; onLeave: () => void }) {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  return (
    <Screen tone="board" title={heading} note="Practice call" onBack={onLeave} bleed gap={0} foot={<Block label="Ask for the code" big={!fit.tight} onPress={onAsk} />}>
      <Fill min={150} style={{ overflow: "hidden" }}>
        {(wide, h) => {
          const tall = Math.min(h * 1.5, wide * 1.5);
          return (
            <View style={{ position: "absolute", top: Math.max(0, (h - tall * 0.7) / 2), right: -tall * 0.1 }}>
              <Land from={-40} turn={-4}>
                <View style={{ transform: [{ rotate: "-12deg" }] }}>
                  <Person name={PAT} height={tall} />
                </View>
              </Land>
            </View>
          );
        }}
      </Fill>
      <View onLayout={onLayout} style={{ paddingHorizontal: GUTTER, paddingTop: 18, marginBottom: -8 }}>
        <T size={fit.sentence(line, w - 2 * GUTTER, 44, 4)} bold>
          {line}
        </T>
      </View>
    </Screen>
  );
}

/** The one who wants money now. Nobody to look at, only somebody talking over you. */
function Pushy({ heading, line, onAsk, onLeave }: { heading: string; line: string; onAsk: () => void; onLeave: () => void }) {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  return (
    <Screen tone="board" title={heading} note="Practice call" onBack={onLeave} bleed gap={0} foot={<Block label="Ask for the code" big={!fit.tight} onPress={onAsk} />}>
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: GUTTER }}>
        <T size={fit.sentence(line, w - 2 * GUTTER, 66, fit.tight ? 6 : 9)} bold>
          {line}
        </T>
      </View>
    </Screen>
  );
}

/** The two answers, one on each ground, the way they looked a minute ago. */
function Ending() {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const size = fit.lines(["Different"], w - 2 * GUTTER, fit.tight ? 40 : 66);
  const half = { flexGrow: 1, justifyContent: "flex-end" as const, paddingHorizontal: GUTTER, paddingTop: fit.tight ? 14 : 20, paddingBottom: fit.tight ? 14 : 24, gap: fit.tight ? 4 : 8 };
  return (
    <View onLayout={onLayout} style={{ flexGrow: 1, marginTop: -12, marginBottom: -32 }}>
      <Paper style={{ flexGrow: 1 }}>
        <View style={half}>
          <T size={size} bold accessibilityRole="header">
            {"Same\ncode?"}
          </T>
          <T size="lead">{`Carry on. ${fit.tiny ? "" : `${PASSED_ON} `}${moneyWarning(PAT)}`}</T>
        </View>
      </Paper>
      <Tone tone="board" style={half}>
        <T size={size} bold accessibilityRole="header">
          {"Different\ncode?"}
        </T>
        <T size="lead">Hang up. Then call them on the number you already have.</T>
      </Tone>
    </View>
  );
}
