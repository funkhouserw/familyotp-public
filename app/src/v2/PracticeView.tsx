import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAppTheme } from "../design/theme";
import { ActionButton, Banner, Card, ScreenShell } from "../ui/controls";
import { AppIcon } from "../ui/icons";

/** Throwaway practice drill — teaches both matching and hanging up on a wrong code. */
export function PracticeView({ onDone }: { onDone: () => void }) {
  const t = useAppTheme();
  const [step, setStep] = useState<"intro" | "good" | "bad" | "done">("intro");
  const [typed, setTyped] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const push = (d: string, expectCode: string, onNext: () => void) => {
    if (submittingRef.current || typed.length >= 4) return;
    setNote(null);
    const next = typed + d;
    setTyped(next);
    if (next.length >= 4) {
      submittingRef.current = true;
      timerRef.current = setTimeout(() => {
        submittingRef.current = false;
        if (expectCode === "4821" && next !== "4821") {
          setTyped("");
          setNote("Try typing 4821 to practice a matching code.");
          return;
        }
        setTyped("");
        onNext();
      }, 180);
    }
  };

  if (step === "done") {
    return (
      <ScreenShell
        bgOverride={t.matchBg}
        footer={<ActionButton label="Finish practice" variant="primary" onPress={onDone} />}
      >
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 14 }}>
          <AppIcon name="ok" size={64} color={t.matchInk} strokeWidth={3} />
          <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800", color: t.matchInk, textAlign: "center" }}>
            You’ve got the hang of it
          </Text>
          <Text style={{ fontSize: 17, lineHeight: 24, color: t.matchInk, textAlign: "center" }}>
            Real calls use private codes that change automatically. If someone won’t give a code, hang up and call them yourself.
          </Text>
        </View>
      </ScreenShell>
    );
  }

  if (step === "good" || step === "bad") {
    const isGood = step === "good";
    return (
      <ScreenShell title={isGood ? "Practice 1: right code" : "Practice 2: wrong code"} onBack={onDone}>
        <Banner
          kind={isGood ? "match" : "warn"}
          title={isGood ? "Pretend caller says: 48 21" : "Pretend caller says: 99 99"}
          body={isGood ? "Type 4821 below to see a match." : "Type any wrong code (like 9999) below to practice hanging up."}
        />
        {note ? <Banner kind="info" body={note} /> : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          {[0, 1, 2, 3].map((i) => (
            <View
              key={i}
              style={{
                flex: 1,
                minHeight: 60,
                borderRadius: 14,
                backgroundColor: t.surface,
                borderWidth: i === typed.length ? 3 : t.isHighContrast ? 2 : 1,
                borderColor: i === typed.length ? t.ink : t.isHighContrast ? t.borderStrong : t.controlBorder,
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 6
              }}
            >
              <Text style={{ fontSize: 28, fontWeight: "800", color: t.ink }}>{typed[i] ?? ""}</Text>
            </View>
          ))}
        </View>
        <View style={{ gap: 8 }}>
          {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "DEL"]].map((row, ri) => (
            <View key={ri} style={{ flexDirection: "row", gap: 8 }}>
              {row.map((k, ki) =>
                !k ? (
                  <View key={ki} style={{ flex: 1 }} />
                ) : (
                  <Pressable
                    key={ki}
                    accessibilityRole="button"
                    accessibilityLabel={k === "DEL" ? "Delete" : k}
                    onPress={() =>
                      k === "DEL"
                        ? setTyped((s) => s.slice(0, -1))
                        : push(k, isGood ? "4821" : "WRONG", () => setStep(isGood ? "bad" : "done"))
                    }
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 58,
                      borderRadius: 16,
                      backgroundColor: t.surface,
                      borderWidth: t.isHighContrast ? 2 : 1,
                      borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                      alignItems: "center",
                      justifyContent: "center",
                      opacity: pressed ? 0.72 : 1
                    })}
                  >
                    {k === "DEL" ? (
                      <AppIcon name="del" size={22} color={t.ink} />
                    ) : (
                      <Text style={{ fontSize: 24, fontWeight: "700", color: t.ink }}>{k}</Text>
                    )}
                  </Pressable>
                )
              )}
            </View>
          ))}
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Practice call"
      onBack={onDone}
      footer={<ActionButton label="Start practice" variant="primary" onPress={() => setStep("good")} />}
    >
      <Card>
        <Text style={{ fontSize: 18, fontWeight: "700", color: t.ink }}>
          Try safely with a fake code
        </Text>
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          You’ll type one matching code and one wrong code so the real moment feels calm and familiar. Nothing is saved.
        </Text>
      </Card>
    </ScreenShell>
  );
}
