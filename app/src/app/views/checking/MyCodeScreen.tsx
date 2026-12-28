import React from "react";
import { View } from "react-native";
import type { LiveCodeValue } from "../../../core/otp";
import { callName, GUTTER, Screen, T, Track, sayTime, useAppTheme } from "../../../ui";
import { HugeCode, sayLeft, useFit, useWidth } from "./shared";

export interface MyCodeScreenProps {
  /** Leave out when it is just two people */
  group?: string;
  /** What this phone calls the group */
  localName?: string;
  /** The other person, when it is just two */
  other?: string;
  code: LiveCodeValue | null;
  kid?: boolean;
  /** Child Mode, straight after a match: the one person this is for */
  to?: string;
  left: number;
  total: number;
  onBack: () => void;
}

/** Too little time to say a whole code. Nobody should start on one now. */
const TOO_LATE = 5;

export function MyCodeScreen({ group, localName, other, code, kid, to, left, total, onBack }: MyCodeScreenProps) {
  if (left <= TOO_LATE) return <WaitForNext left={left} kid={kid} onBack={onBack} />;
  const mine = localName?.trim() || group;
  const others = mine && group && mine !== group ? ` Others call it ${group}.` : "";
  const note = kid ? (to ? `Just for ${callName(to)}, on this call. Never for a stranger.` : "Only for a grown-up you called. Never for a stranger.") : `Your code for ${mine ?? other ?? "the two of you"}.${others}\nIf they called you, check them first.`;
  return (
    <Screen tone="board" title="Say this out loud" note={note} onBack={onBack} bleed gap={0}>
      {code ? <HugeCode code={code} min={360} /> : <T style={{ paddingHorizontal: GUTTER }}>There’s no code here yet.</T>}
      <View style={{ paddingHorizontal: GUTTER, paddingTop: 12, gap: 8, marginBottom: -8 }}>
        <T bold tabular>
          {`${sayLeft(left)}, then it changes`}
        </T>
        <Track left={left} total={total} height={20} />
      </View>
    </Screen>
  );
}

/** The code is gone. What is left are the seconds themselves, one thick bar each, taken away one at a time. */
function WaitForNext({ left, kid, onBack }: { left: number; kid?: boolean; onBack: () => void }) {
  return (
    <Screen tone="board" onBack={onBack} bleed gap={0}>
      <Bars left={left} kid={kid} />
    </Screen>
  );
}

function Bars({ left, kid }: { left: number; kid?: boolean }) {
  const t = useAppTheme();
  const fit = useFit();
  const [w, onLayout] = useWidth();
  const tail = "Halfway through the old one? Start again with the new one.";
  return (
    <View onLayout={onLayout} accessibilityRole="alert" style={{ flex: 1, marginTop: -12, marginBottom: -32 }}>
      {w ? (
        <>
          <View style={{ paddingHorizontal: GUTTER, paddingBottom: 20 }}>
            <T size={fit.lines(["Wait"], (w - 2 * GUTTER) * 1.1, 150)} bold accessibilityRole="header">
              Wait
            </T>
            <T size="name" tabular accessibilityLabel={`New code in ${sayTime(left)}`}>
              {`New code in ${left}`}
            </T>
          </View>
          {Array.from({ length: TOO_LATE }, (_, i) => (
            <View key={i} style={{ flexGrow: 1, flexShrink: 0, minHeight: 34, marginBottom: 8, backgroundColor: TOO_LATE - i <= left ? t.accent : t.surfaceMuted }} />
          ))}
          <View style={{ paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: 24 }}>{kid ? null : <T size="lead" bold>{tail}</T>}</View>
        </>
      ) : null}
    </View>
  );
}
