import React from "react";
import { View } from "react-native";
import { Block, GUTTER, Pair, Plain, Screen, T, Track, callName, useAppTheme } from "../../../ui";
import { Handset } from "./marks";
import { Mismatch } from "./Outcomes";
import { Fill, sayLeft, useFit, useWidth } from "./shared";

export type ReopenedStep = "which" | "hang-up" | "call" | "wait";

export interface ReopenedProps {
  name: string;
  myName: string;
  kid?: boolean;
  step: ReopenedStep;
  onStep: (s: ReopenedStep) => void;
  /** Until the code changes and this person can be checked again */
  left: number;
  total: number;
  onBack: () => void;
  onBackup?: () => void;
  onClocks?: () => void;
}

/**
 * Coming back to someone whose code did not match, before it has changed. Either the same caller is still
 * talking, or you have done as you were told and called the real one. Nothing here can check a code.
 */
export function Reopened(p: ReopenedProps) {
  if (p.kid) return <Mismatch kid name={p.name} myName={p.myName} onBack={p.onBack} onDone={p.onBack} />;
  if (p.step === "hang-up" || p.step === "call") {
    return (
      <Mismatch
        key={p.step}
        name={p.name}
        myName={p.myName}
        startAfter={p.step === "call"}
        onHungUp={() => p.onStep("call")}
        onBack={() => p.onStep("which")}
        onDone={p.onBack}
        onBackup={p.onBackup}
        onClocks={p.onClocks}
      />
    );
  }
  return p.step === "wait" ? <WaitWithThem {...p} /> : <WhichCall {...p} />;
}

function WhichCall({ name, onStep, onBack }: ReopenedProps) {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const who = callName(name);
  const ask = "Are you still on the call where the code didn’t match?";
  return (
    <Screen
      tone="board"
      onBack={onBack}
      bleed
      gap={0}
      foot={
        <>
          <Block label="Yes, the same call" big={!fit.tight} onPress={() => onStep("hang-up")} />
          <Block label={`No, I called ${who} myself`} kind="second" big={!fit.tight} onPress={() => onStep("wait")} />
        </>
      }
    >
      <Fill min={fit.fontScale >= 1.5 ? 0 : fit.tight ? 84 : 110}>{(wide, h) => (h > 50 ? <OffTheHook width={Math.min(wide * 0.8, (h - 12) / 0.62)} /> : null)}</Fill>
      <View onLayout={onLayout} style={{ paddingHorizontal: GUTTER, paddingTop: 20, gap: 8, marginBottom: -8 }}>
        <T size={fit.sentence(ask, w - 2 * GUTTER, fit.tight ? 30 : 40, 5)} bold accessibilityRole="header">
          {ask}
        </T>
        <T size="lead">{`This is about the last code for ${who}.`}</T>
      </View>
    </Screen>
  );
}

function OffTheHook({ width }: { width: number }) {
  const t = useAppTheme();
  return (
    <View style={{ position: "absolute", left: GUTTER, bottom: 0 }}>
      <Handset width={Math.max(0, width)} color={t.ink} hole={t.bg} lifted />
    </View>
  );
}

/** What makes this safe comes first and biggest. How long it takes comes after. */
function WaitWithThem({ name, left, total, onStep, onClocks }: ReopenedProps) {
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const who = callName(name);
  const line = `Only stay on if you dialed ${who}’s number yourself.`;
  return (
    <Screen
      tone="board"
      onBack={() => onStep("which")}
      bleed
      gap={0}
      foot={
        <>
          <Block label={`${who} called me`} kind="second" big={!fit.tight} onPress={() => onStep("hang-up")} />
          {onClocks ? (
            <Pair>
              <Plain label="Check the clocks" onPress={onClocks} />
            </Pair>
          ) : null}
        </>
      }
    >
      <View onLayout={onLayout} style={{ flexGrow: 1, paddingHorizontal: GUTTER, gap: 10, paddingBottom: 16 }}>
        <T size={fit.sentence(line, w - 2 * GUTTER, fit.tight ? 32 : 48, 6)} bold accessibilityRole="header">
          {line}
        </T>
        <T size={fit.tight ? 22 : "name"} bold>{`Did ${who} call you? Hang up.`}</T>
      </View>
      <View style={{ paddingHorizontal: GUTTER, gap: 4, paddingBottom: 14 }}>
        <T size={fit.lines(["00 min 00 s"], w - 2 * GUTTER, 60)} bold tabular accessibilityLabel={sayLeft(left)}>
          {sayLeft(left)}
        </T>
        <T size="lead">{`Then there’s a new code and you can check ${who} again. Just wait here.`}</T>
      </View>
      <View style={{ marginBottom: -32 }}>
        <Track left={left} total={total} height={fit.tight ? 20 : 40} notches={24} />
      </View>
    </Screen>
  );
}
