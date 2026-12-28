import React, { useEffect, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useFamilyOtp } from "../../../state/store";
import { Block, Cut, Keypad, Land, Screen, T, Track, useAppTheme } from "../../../ui";
import Svg from "react-native-svg";
import type { AppRoute } from "../types";
import { NotIt, useFit, useWidth } from "./bits";

/** Four places. A plain disc lands on each as it is filled, so nobody can read the number over a shoulder. */
function PinPlaces({ filled }: { filled: number }) {
  const t = useAppTheme();
  return (
    <View accessibilityLabel={`${filled} of 4 numbers in`} accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 8 }}>
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={{ flex: 1, height: 74, alignItems: "center", justifyContent: "flex-end", borderBottomWidth: 6, borderBottomColor: i === filled ? t.ink : t.surfaceMuted }}>
          {i < filled ? (
            <Land from={-24}>
              <Svg width={62} height={62} viewBox="0 0 100 98">
                <Cut shape="circle" fill={t.ink} />
              </Svg>
            </Land>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function LiveSetPinView({ after, back, onGo }: { after?: AppRoute; back?: AppRoute; onGo: (r: AppRoute) => void }) {
  const { setParentPin, setChildMode, hasParentPin } = useFamilyOtp();
  const [step, setStep] = useState<"new" | "confirm">("new");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (step === "new") {
      setStep("confirm");
      setError(null);
      return;
    }
    if (first !== second) {
      setError("Those two don’t match. Try the second one again.");
      setSecond("");
      return;
    }
    const wasChange = hasParentPin;
    await setParentPin(first);
    if (!wasChange) await setChildMode(true);
    onGo(after ?? { name: "settings" });
  };

  return (
    <PinPage
      title={step === "new" ? "Pick 4 numbers" : "Same 4 again"}
      line={step === "new" ? "Ones a child won’t guess. You’ll need them to open Settings." : "Just to check you typed it right."}
      error={error}
      value={step === "new" ? first : second}
      onChange={(v) => {
        setError(null);
        (step === "new" ? setFirst : setSecond)(v);
      }}
      action={step === "new" ? "Next" : hasParentPin ? "Save the new PIN" : "Turn on Child Mode"}
      onSubmit={() => void submit()}
      onBack={() => {
        if (step === "confirm") {
          setStep("new");
          setSecond("");
          setError(null);
        } else {
          onGo(back ?? after ?? { name: "settings" });
        }
      }}
    />
  );
}

export function LivePinGateView({ next, onGo }: { next: AppRoute; onGo: (r: AppRoute) => void }) {
  const { checkParentPin, meta, nowSec } = useFamilyOtp();
  const [pin, setPin] = useState("");
  const [wrong, setWrong] = useState(false);
  const wait = Math.min(60, Math.max(0, (meta.pinLockedUntilSec ?? 0) - nowSec));

  const tryIt = async () => {
    if (wait > 0) return;
    const res = await checkParentPin(pin);
    if (res.ok) {
      onGo(next);
      return;
    }
    setPin("");
    setWrong(res.lockoutSeconds <= 0);
  };

  if (wait > 0) return <PinWait seconds={wait} total={waitLength(meta.pinFailedAttempts)} onBack={() => onGo({ name: "home" })} />;
  return (
    <PinPage
      title="Grown-ups only"
      line="Put in the 4-number PIN to open Settings."
      error={wrong ? "Not that one. Try again." : null}
      value={pin}
      onChange={(v) => {
        setWrong(false);
        setPin(v);
      }}
      action="Open"
      onSubmit={() => void tryIt()}
      onBack={() => onGo({ name: "home" })}
      forgot
    />
  );
}

/** Same steps the store uses for its delays, for drawing the track. */
function waitLength(fails: number): number {
  return fails <= 3 ? 5 : fails === 4 ? 15 : fails === 5 ? 30 : 60;
}

export function PinPage({
  title,
  line,
  error,
  value,
  onChange,
  action,
  onSubmit,
  onBack,
  forgot
}: {
  title: string;
  line: string;
  error?: string | null;
  value: string;
  onChange: (v: string) => void;
  action: string;
  onSubmit: () => void;
  onBack: () => void;
  forgot?: boolean;
}) {
  const small = useWindowDimensions().height < 620;
  return (
    <Screen tone="board" onBack={onBack} title={title} gap={small ? 4 : 20} foot={<Block label={action} disabled={value.length < 4} onPress={onSubmit} />}>
      {error ? <NotIt title={error} /> : <T size={small ? "body" : "lead"}>{line}</T>}
      <View style={{ flexGrow: 1, justifyContent: "flex-end", gap: small ? 8 : 28 }}>
        <PinPlaces filled={value.length} />
        <Keypad onDigit={(d) => value.length < 4 && onChange(value + d)} onDelete={() => onChange(value.slice(0, -1))} onClear={() => onChange("")} />
      </View>
      {forgot ? <T quiet>Forgot it? Nobody can reset it for you. You’d have to clear this app in the phone’s own settings and pair everyone again.</T> : null}
    </Screen>
  );
}

export function PinWait({ seconds, total, onBack }: { seconds: number; total: number; onBack: () => void }) {
  const [w, onLayout] = useWidth();
  const { fs } = useFit();
  return (
    <Screen tone="board" onBack={onBack} title="Too many tries">
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "center", gap: 20 }}>
        <T size={Math.min(220, w / 1.3 / fs)} bold tabular style={{ lineHeight: Math.min(220, w / 1.3 / fs) * 0.96, letterSpacing: -8 }} accessibilityLabel={`${seconds} seconds to wait`}>
          {seconds}
        </T>
        <Track left={seconds} total={Math.max(total, seconds)} height={28} notches={Math.min(30, Math.max(total, seconds))} />
        <T size="name">seconds, then you can try again.</T>
        <T quiet>Each wrong guess makes the wait longer, up to a minute.</T>
      </View>
    </Screen>
  );
}
