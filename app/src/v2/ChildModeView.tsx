import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getSecondsRemaining, type LivePresetId, type RefreshPeriod } from "../core/otp";
import {
  COLOR_BY_ID,
  KID_COLORS,
  KID_SHAPES,
  OTP_COLORS,
  OTP_SHAPES,
  SHAPE_BY_ID,
  type ColorId,
  type ShapeId
} from "../design/palette";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import type { PersonRecord } from "../storage/vault";
import { failedLately, forgetFailure, rememberFailure, rememberMiss } from "../app/views/checking/failures";
import { Avatar } from "../ui/avatars";
import { CodeTokenSvg, hapticTap, LiveCodeStrip, tokenAccessibilityLabel } from "../ui/controls";
import { AppIcon } from "../ui/icons";

/**
 * Child Mode (C12, S17, Decision #3, F19):
 *   - Zero-reading big round faces + "Don't know" stop button
 *   - ONE big bottom picture button with STATIC symbols (NEVER shows a live or fake code on Home!)
 *   - Tapping the bottom button asks which grown-up they called first, then shows THAT grown-up's real code
 *   - Supports picture presets (cs_kid_3, cs_std_3, c_only_5, s_only_5) AND digit keypad fallback
 *   - Wired to persisted retry counts + 15-min failure memory
 */
export function ChildModeView({
  onOpenSettings
}: {
  onOpenSettings: () => void;
}) {
  const t = useAppTheme();
  const { people, meta, nowSec, getPersonLiveCode, verifyPersonCode, getPersonRetriesLeft, lockPersonCurrentWindow } = useFamilyOtp();
  const active = people
    .filter((p) => p.status === "active")
    .sort((a, b) => (a.pinned === b.pinned ? a.name.localeCompare(b.name) : a.pinned ? -1 : 1));
  const haptics = meta.hapticsEnabled !== false;
  const showPatterns = meta.highContrastPatterns !== false;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = selectedId ? active.find((p) => p.id === selectedId) ?? null : null;
  const [tokens, setTokens] = useState<Array<{ color?: ColorId; shape?: ShapeId }>>([]);
  const [digits, setDigits] = useState("");
  const [pendingColor, setPendingColor] = useState<ColorId | null>(null);
  const [state, setState] = useState<"home" | "check" | "pick-mine" | "mine" | "matched" | "retry" | "stop">("home");
  const submittingRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // M7: Clear partial check inputs when the TOTP window rolls over.
  const selectedPeriod = (selected?.theirPeriodSeconds as RefreshPeriod | undefined) ?? 60;
  const currentWindow = Math.floor(nowSec / selectedPeriod);
  const prevWindowRef = useRef<number>(currentWindow);
  useEffect(() => {
    if (prevWindowRef.current !== currentWindow) {
      prevWindowRef.current = currentWindow;
      if (timerRef.current) clearTimeout(timerRef.current);
      submittingRef.current = false;
      if (state === "check") {
        setTokens([]);
        setDigits("");
        setPendingColor(null);
      }
    }
  }, [currentWindow, state]);

  const resetHome = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    submittingRef.current = false;
    setSelectedId(null);
    setTokens([]);
    setDigits("");
    setPendingColor(null);
    setState("home");
  };

  // M6: Android hardware Back returns to Child Mode Home from sub-screens instead of exiting app.
  useEffect(() => {
    if (state === "home") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      resetHome();
      return true;
    });
    return () => sub.remove();
  }, [state]);

  const openPersonForCheck = (p: PersonRecord) => {
    const retries = getPersonRetriesLeft(p.id);
    if (retries <= 0 || failedLately(p.name, nowSec, p.id)) {
      setSelectedId(p.id);
      setState("stop");
      return;
    }
    setSelectedId(p.id);
    setTokens([]);
    setDigits("");
    setPendingColor(null);
    submittingRef.current = false;
    setState("check");
  };

  const submitCanonical = (p: PersonRecord, canonical: string) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    timerRef.current = setTimeout(() => {
      const res = verifyPersonCode(p.id, canonical);
      submittingRef.current = false;
      if (res.status === "matched") {
        forgetFailure(p.name, p.id);
        void hapticTap(haptics, "success");
        setState("matched");
        return;
      }
      const cross = rememberMiss(p.name, nowSec, p.id);
      void hapticTap(haptics, "warning");
      if (res.status === "locked-mismatch" || cross === "hang-up") {
        rememberFailure(p.name, nowSec, p.id);
        lockPersonCurrentWindow(p.id);
        setState("stop");
      } else {
        setTokens([]);
        setDigits("");
        setPendingColor(null);
        setState("retry");
      }
    }, 150);
  };

  if (state === "matched" && selected) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.matchBg, padding: 20 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 22, paddingVertical: 12 }}>
          <Avatar name={selected.name} photoUri={selected.photoUri} size={170} />
          <View style={{ width: 80, height: 80, borderRadius: 40, backgroundColor: t.matchInk, alignItems: "center", justifyContent: "center" }}>
            <AppIcon name="ok" size={44} color={t.matchBg} strokeWidth={3} />
          </View>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ fontSize: 34, fontWeight: "800", color: t.matchInk, textAlign: "center" }}>
            Same code!
          </Text>
        </ScrollView>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <Pressable
            onPress={resetHome}
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            style={({ pressed }) => ({
              width: 88,
              height: 88,
              borderRadius: 44,
              backgroundColor: t.surface,
              borderWidth: t.isHighContrast ? 2 : 1,
              borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.76 : 1
            })}
          >
            <AppIcon name="back" size={42} color={t.ink} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (state === "stop") {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.stopBg, padding: 20 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 24, paddingVertical: 12 }}>
          <AppIcon name="stop" size={140} color={t.stopInk} />
          <Text accessibilityRole="header" accessibilityLiveRegion="assertive" style={{ fontSize: 34, fontWeight: "800", color: t.stopInk, textAlign: "center" }}>
            Hang up and call back another way.
          </Text>
        </ScrollView>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <Pressable
            onPress={resetHome}
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            style={({ pressed }) => ({
              width: 88,
              height: 88,
              borderRadius: 44,
              backgroundColor: t.onStopBtnBg,
              borderWidth: t.isHighContrast ? 2 : 0,
              borderColor: t.borderStrong,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.76 : 1
            })}
          >
            <AppIcon name="back" size={42} color={t.onStopBtnInk} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (state === "retry" && selected) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.warnBg, padding: 20 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 24, paddingVertical: 12 }}>
          <AppIcon name="rewind" size={120} color={t.warnInk} />
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ fontSize: 32, fontWeight: "800", color: t.warnInk, textAlign: "center" }}>
            Try one more time
          </Text>
        </ScrollView>
        <View style={{ alignItems: "center", paddingTop: 12 }}>
          <Pressable
            onPress={() => setState("check")}
            accessibilityRole="button"
            accessibilityLabel="Try again"
            style={({ pressed }) => ({
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: t.accent,
              borderWidth: t.isHighContrast ? 2 : 0,
              borderColor: t.borderStrong,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.76 : 1
            })}
          >
            <AppIcon name="rewind" size={46} color={t.accentInk} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (state === "pick-mine") {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, justifyContent: "space-between", padding: 18 }}>
        <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: "800", color: t.ink, textAlign: "center", marginTop: 12 }}>
          Who did you call?
        </Text>
        <Text style={{ fontSize: 16, color: t.inkMuted, textAlign: "center", marginBottom: 8 }}>
          Only show your code to someone you called first.
        </Text>
        <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around", rowGap: 18, paddingVertical: 12 }}>
          {active.map((p) => (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`Show my code for ${p.name}`}
              onPress={() => {
                setSelectedId(p.id);
                setState("mine");
              }}
              style={({ pressed }) => ({ width: "46%", alignItems: "center", gap: 8, opacity: pressed ? 0.76 : 1 })}
            >
              <Avatar name={p.name} photoUri={p.photoUri} size={116} />
              <Text style={{ fontSize: 20, fontWeight: "800", color: t.ink, textAlign: "center" }}>{p.name}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable
          onPress={resetHome}
          accessibilityRole="button"
          accessibilityLabel="Back to everyone"
          style={({ pressed }) => ({
            height: 70,
            borderRadius: 35,
            backgroundColor: t.accent,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.76 : 1
          })}
        >
          <AppIcon name="back" size={38} color={t.accentInk} />
        </Pressable>
      </SafeAreaView>
    );
  }

  if (state === "mine" && selected) {
    const code = getPersonLiveCode(selected.id, "me");
    const showLabels = meta.alwaysShowSpokenLabels !== false;
    const recentFail = failedLately(selected.name, nowSec, selected.id) || getPersonRetriesLeft(selected.id) <= 0;
    const myRemaining = getSecondsRemaining(nowSec, selected.myPeriodSeconds as RefreshPeriod);
    if (recentFail) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: t.stopBg, padding: 20 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: "center", justifyContent: "center", gap: 20, paddingVertical: 12 }}>
            <AppIcon name="stop" size={120} color={t.stopInk} />
            <Text accessibilityRole="header" accessibilityLiveRegion="assertive" style={{ fontSize: 30, fontWeight: "800", color: t.stopInk, textAlign: "center" }}>
              Do NOT tell {selected.name} your code right now. Hang up and call back.
            </Text>
          </ScrollView>
          <View style={{ gap: 12, paddingTop: 12 }}>
            <Pressable
              onPress={resetHome}
              accessibilityRole="button"
              accessibilityLabel="Back to everyone"
              style={({ pressed }) => ({
                height: 74,
                borderRadius: 37,
                backgroundColor: t.onStopBtnBg,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.76 : 1
              })}
            >
              <AppIcon name="back" size={40} color={t.onStopBtnInk} />
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, padding: 20 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 16, paddingVertical: 12 }}>
          <View style={{ alignItems: "center", gap: 6 }}>
            <Avatar name={selected.name} photoUri={selected.photoUri} size={72} />
            <Text style={{ fontSize: 16, fontWeight: "700", color: t.inkMuted, textAlign: "center" }}>
              Only tell {selected.name} if you called first
            </Text>
          </View>
          {myRemaining <= 5 ? (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={{
                backgroundColor: t.warnBg,
                borderRadius: 16,
                paddingVertical: 10,
                paddingHorizontal: 16,
                borderWidth: t.isHighContrast ? 2 : 0,
                borderColor: t.borderStrong
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: "800", color: t.warnInk, textAlign: "center" }}>
                New code coming — wait ({myRemaining}s)
              </Text>
            </View>
          ) : null}
          <View style={{ alignItems: "center", justifyContent: "center", gap: 14, width: "100%" }}>
            {code?.colorShapes?.map((tok, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={tokenAccessibilityLabel(tok.color, tok.shape)}
                style={{ alignItems: "center", gap: 4 }}
              >
                <CodeTokenSvg color={tok.color} shape={tok.shape} size={110} showPatterns={showPatterns} />
                {showLabels ? (
                  <Text style={{ fontSize: 20, fontWeight: "700", color: t.ink }}>
                    {COLOR_BY_ID[tok.color].label} {SHAPE_BY_ID[tok.shape].label}
                  </Text>
                ) : null}
              </View>
            ))}
            {code?.colors?.map((c, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={COLOR_BY_ID[c].label}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <CodeTokenSvg color={c} shape="square" size={76} showPatterns={showPatterns} />
                {showLabels ? (
                  <Text style={{ fontSize: 22, fontWeight: "700", color: t.ink }}>{COLOR_BY_ID[c].label}</Text>
                ) : null}
              </View>
            ))}
            {code?.shapes?.map((s, i) => (
              <View
                key={i}
                accessible
                accessibilityLabel={SHAPE_BY_ID[s].label}
                style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
              >
                <CodeTokenSvg shape={s} size={76} showPatterns={false} />
                {showLabels ? (
                  <Text style={{ fontSize: 22, fontWeight: "700", color: t.ink }}>{SHAPE_BY_ID[s].label}</Text>
                ) : null}
              </View>
            ))}
            {code?.digits ? (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.6}
                style={{ width: "100%", textAlign: "center", fontSize: 60, fontWeight: "800", color: t.ink, fontVariant: ["tabular-nums"] }}
              >
                {code.digits.length === 6 ? `${code.digits.slice(0, 3)} ${code.digits.slice(3)}` : `${code.digits.slice(0, 2)} ${code.digits.slice(2)}`}
              </Text>
            ) : null}
            {code?.words?.map((w, i) => (
              <Text
                key={`${w}-${i}`}
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.6}
                style={{ maxWidth: "100%", fontSize: 44, fontWeight: "800", color: t.ink }}
              >
                {w}
              </Text>
            ))}
          </View>
        </ScrollView>
        <View style={{ paddingTop: 12 }}>
          <Pressable
            onPress={resetHome}
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            style={({ pressed }) => ({
              height: 74,
              borderRadius: 37,
              backgroundColor: t.accent,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.76 : 1
            })}
          >
            <AppIcon name="back" size={40} color={t.accentInk} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (state === "check" && selected) {
    const useBlindCheck =
      meta.childModeBlindCheck !== false ||
      Boolean(meta.defaultBlindCheck) ||
      Boolean(selected.requireBlindCheck);
    if (!useBlindCheck) {
      const theirCode = getPersonLiveCode(selected.id, "them");
      const secsLeft = getSecondsRemaining(nowSec, selected.theirPeriodSeconds as RefreshPeriod);
      const showLabels = meta.alwaysShowSpokenLabels !== false;
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, padding: 20 }}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 18, paddingVertical: 12 }}>
            <View style={{ alignItems: "center", gap: 8 }}>
              <Avatar name={selected.name} photoUri={selected.photoUri} size={96} />
              <Text accessibilityRole="header" style={{ fontSize: 24, fontWeight: "800", color: t.ink, textAlign: "center" }}>
                {selected.name}’s code
              </Text>
            </View>
            <LiveCodeStrip
              code={theirCode}
              secondsRemaining={secsLeft}
              variant="card"
              showPatterns={showPatterns}
              showLabels={showLabels}
              extraLarge
            />
          </ScrollView>
          <View style={{ paddingTop: 12 }}>
            <Pressable
              onPress={resetHome}
              accessibilityRole="button"
              accessibilityLabel="Back to everyone"
              style={({ pressed }) => ({
                height: 74,
                borderRadius: 37,
                backgroundColor: t.accent,
                alignItems: "center",
                justifyContent: "center",
                opacity: pressed ? 0.76 : 1
              })}
            >
              <AppIcon name="back" size={40} color={t.accentInk} />
            </Pressable>
          </View>
        </SafeAreaView>
      );
    }

    const preset = selected.theirPresetId as LivePresetId;
    const isDigits = preset === "n_4@v1" || preset === "n_6@v1";
    const isWords = preset === "w_2@v1" || preset === "w_3@v1";
    const isColorOnly = preset === "c_only_5@v1";
    const isShapeOnly = preset === "s_only_5@v1";
    const isColorShape = preset === "cs_kid_3@v1" || preset === "cs_std_3@v1";
    const targetLen =
      preset === "n_4@v1" ? 4 : preset === "n_6@v1" ? 6 : isColorOnly || isShapeOnly ? 5 : 3;

    if (isWords) {
      return (
        <SafeAreaView style={{ flex: 1, backgroundColor: t.warnBg, alignItems: "center", justifyContent: "center", padding: 24, gap: 22 }}>
          <AppIcon name="question" size={96} color={t.warnInk} />
          <Text style={{ fontSize: 28, fontWeight: "800", color: t.warnInk, textAlign: "center" }}>
            Ask someone you trust to check {selected.name}’s word code.
          </Text>
          <Pressable
            onPress={resetHome}
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: t.surface, alignItems: "center", justifyContent: "center" }}
          >
            <AppIcon name="back" size={42} color={t.ink} />
          </Pressable>
        </SafeAreaView>
      );
    }

    const colorList = preset === "cs_kid_3@v1" ? KID_COLORS : OTP_COLORS;
    const shapeList = preset === "cs_kid_3@v1" ? KID_SHAPES : OTP_SHAPES;

    const pushToken = (tok: { color?: ColorId; shape?: ShapeId }) => {
      if (submittingRef.current || tokens.length >= targetLen) return;
      void hapticTap(haptics, "light");
      const next = [...tokens, tok];
      setTokens(next);
      setPendingColor(null);
      if (next.length >= targetLen) {
        const canonical = next
          .map((x) => (isColorOnly ? x.color : isShapeOnly ? x.shape : `${x.color}:${x.shape}`))
          .join("|");
        submitCanonical(selected, canonical);
      }
    };

    const pushDigit = (d: string) => {
      if (submittingRef.current || digits.length >= targetLen) return;
      void hapticTap(haptics, "light");
      const next = digits + d;
      setDigits(next);
      if (next.length >= targetLen) {
        submitCanonical(selected, next);
      }
    };

    const enteredSummary = isDigits
      ? `Entered ${digits.length} of ${targetLen}: ${digits.split("").join(" ")}`
      : `Entered ${tokens.length} of ${targetLen}: ${tokens.map((x) => tokenAccessibilityLabel(x.color, x.shape)).join(", ")}`;

    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: t.bg, padding: 18 }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "space-between", gap: 16, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 14 }}>
            <Avatar name={selected.name} photoUri={selected.photoUri} size={86} />
            <View
              accessible
              accessibilityLabel={enteredSummary}
              accessibilityLiveRegion="polite"
              style={{ flexDirection: "row", gap: 8, width: "100%" }}
            >
              {Array.from({ length: targetLen }).map((_, i) => {
                const tok = tokens[i];
                const isNext = isDigits ? i === digits.length : i === tokens.length;
                return (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      minHeight: 72,
                      borderRadius: 16,
                      backgroundColor: t.surface,
                      borderWidth: isNext ? 3 : t.isHighContrast ? 2 : 1,
                      borderColor: isNext ? t.ink : t.isHighContrast ? t.borderStrong : t.controlBorder,
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    {isDigits ? (
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        maxFontSizeMultiplier={1.4}
                        style={{ fontSize: 32, fontWeight: "800", color: t.ink }}
                      >
                        {digits[i] ?? ""}
                      </Text>
                    ) : tok ? (
                      <CodeTokenSvg color={tok.color} shape={tok.shape} size={isColorOnly || isShapeOnly ? 36 : 52} showPatterns={showPatterns} />
                    ) : i === tokens.length && pendingColor ? (
                      <CodeTokenSvg color={pendingColor} shape="circle" size={30} showPatterns={showPatterns} />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>

          {isDigits ? (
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
                        onPress={() => (k === "DEL" ? setDigits((v) => v.slice(0, -1)) : pushDigit(k))}
                        style={({ pressed }) => ({
                          flex: 1,
                          minHeight: 62,
                          borderRadius: 18,
                          backgroundColor: t.surface,
                          borderWidth: t.isHighContrast ? 2 : 1,
                          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: pressed ? 0.72 : 1
                        })}
                      >
                        {k === "DEL" ? (
                          <AppIcon name="del" size={26} color={t.ink} />
                        ) : (
                          <Text style={{ fontSize: 28, fontWeight: "800", color: t.ink }}>{k}</Text>
                        )}
                      </Pressable>
                    )
                  )}
                </View>
              ))}
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, justifyContent: "center" }}>
                {isColorOnly || (isColorShape && !pendingColor)
                  ? colorList.map((c) => (
                      <Pressable
                        key={c.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${c.label} (${c.patternLabel})`}
                        onPress={() => {
                          if (isColorOnly) pushToken({ color: c.id });
                          else {
                            void hapticTap(haptics, "light");
                            setPendingColor(c.id);
                          }
                        }}
                        style={({ pressed }) => ({
                          width: "47%",
                          minHeight: 86,
                          borderRadius: 20,
                          backgroundColor: t.surface,
                          borderWidth: t.isHighContrast ? 2 : 1,
                          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: pressed ? 0.72 : 1
                        })}
                      >
                        <CodeTokenSvg color={c.id} shape="square" size={52} showPatterns={showPatterns} />
                      </Pressable>
                    ))
                  : shapeList.map((s) => (
                      <Pressable
                        key={s.id}
                        accessibilityRole="button"
                        accessibilityLabel={tokenAccessibilityLabel(isShapeOnly ? undefined : pendingColor ?? undefined, s.id)}
                        onPress={() => pushToken(isShapeOnly ? { shape: s.id } : { color: pendingColor!, shape: s.id })}
                        style={({ pressed }) => ({
                          width: "47%",
                          minHeight: 86,
                          borderRadius: 20,
                          backgroundColor: t.surface,
                          borderWidth: t.isHighContrast ? 2 : 1,
                          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: pressed ? 0.72 : 1
                        })}
                      >
                        <CodeTokenSvg
                          color={isShapeOnly ? undefined : pendingColor ?? undefined}
                          shape={s.id}
                          size={56}
                          showPatterns={showPatterns}
                        />
                      </Pressable>
                    ))}
              </View>
              {(tokens.length > 0 || pendingColor) ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Undo last picture"
                  onPress={() => {
                    if (pendingColor) setPendingColor(null);
                    else setTokens((prev) => prev.slice(0, -1));
                  }}
                  style={({ pressed }) => ({
                    minHeight: 56,
                    borderRadius: 20,
                    backgroundColor: t.surface,
                    borderWidth: t.isHighContrast ? 2 : 1,
                    borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: pressed ? 0.72 : 1
                  })}
                >
                  <AppIcon name="del" size={28} color={t.ink} />
                </Pressable>
              ) : null}
            </View>
          )}
        </ScrollView>

        <View style={{ paddingTop: 10 }}>
          <Pressable
            onPress={resetHome}
            accessibilityRole="button"
            accessibilityLabel="Back to everyone"
            style={({ pressed }) => ({
              height: 66,
              borderRadius: 33,
              backgroundColor: t.accent,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.76 : 1
            })}
          >
            <AppIcon name="back" size={36} color={t.accentInk} />
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // --- Child Mode Home: Big faces + "Don't know" + STATIC big bottom picture button (C12) ---
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 14,
          paddingTop: 22,
          paddingBottom: 16,
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-around",
          rowGap: 18,
          flexGrow: 1
        }}
      >
        {active.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={p.name}
            onPress={() => openPersonForCheck(p)}
            style={{ width: "46%", alignItems: "center", gap: 8 }}
          >
            <Avatar name={p.name} photoUri={p.photoUri} size={126} />
            <Text style={{ fontSize: 21, fontWeight: "800", color: t.ink, textAlign: "center" }}>
              {p.name}
            </Text>
          </Pressable>
        ))}

        {/* F19: Big "I don't know this person" button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="I don’t know this person"
          onPress={() => setState("stop")}
          style={{ width: "46%", alignItems: "center", gap: 8 }}
        >
          <View
            style={{
              width: 126,
              height: 126,
              borderRadius: 63,
              backgroundColor: t.stopBg,
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <AppIcon name="question" size={60} color={t.stopInk} />
          </View>
          <Text style={{ fontSize: 18, fontWeight: "800", color: t.ink, textAlign: "center" }}>
            Don’t know
          </Text>
        </Pressable>
      </ScrollView>

      {/* C12: ONE big bottom picture button with generic static icon (NEVER shows a live code on Home!) */}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingBottom: 18, paddingTop: 6 }}>
        <Pressable
          onPress={() => setState("pick-mine")}
          accessibilityRole="button"
          accessibilityLabel="Show my code to someone I called"
          style={{
            flex: 1,
            height: 100,
            borderRadius: 30,
            backgroundColor: t.accent,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 14
          }}
        >
          <AppIcon name="key" size={44} color={t.accentInk} />
          <AppIcon name="person" size={38} color={t.accentInk} />
        </Pressable>

        <Pressable
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Settings (PIN required)"
          style={({ pressed }) => ({
            width: 52,
            height: 52,
            borderRadius: 26,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.76 : 1
          })}
        >
          <AppIcon name="lock" size={22} color={t.ink} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}
