import React, { useEffect, useRef, useState } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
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
import { forgetFailure, rememberFailure, rememberMiss } from "../app/views/checking/failures";
import { Avatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  CodeTokenSvg,
  formatAddedRecency,
  hapticTap,
  ListRow,
  ScreenShell,
  tokenAccessibilityLabel
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

type Outcome = "checking" | "matched" | "retry" | "hang-up";

/** Guard shown after 2 recent failures across the 15-min window (A5, F4). */
export function WhoMadeThisCallView({
  person,
  onTheyCalled,
  onICalled,
  onBack
}: {
  person: PersonRecord;
  onTheyCalled: () => void;
  onICalled: () => void;
  onBack: () => void;
}) {
  return (
    <ScreenShell
      title="Who made this call?"
      onBack={onBack}
      footer={
        <>
          <ActionButton label="They called me" variant="danger" onPress={onTheyCalled} />
          <ActionButton label={`I called ${person.name} myself`} variant="secondary" onPress={onICalled} />
        </>
      }
    >
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        <Avatar name={person.name} photoUri={person.photoUri} size={92} />
      </View>
      <Banner
        kind="warn"
        title={`${person.name}’s code was just wrong`}
        body="A new code doesn’t fix a failed check. If they called you, hang up — even if it’s a second call or a different excuse."
      />
    </ScreenShell>
  );
}

/** Anti-leak live code checking for ALL 8 presets (S12–S16, S21). */
export function CheckView({
  person,
  onBack,
  onDone,
  onOpenClock,
  onOpenBackup,
  onCheckOther,
  onProveItsMe
}: {
  person: PersonRecord;
  onBack: () => void;
  onDone: () => void;
  onOpenClock: () => void;
  onOpenBackup: () => void;
  onCheckOther: (other: PersonRecord) => void;
  onProveItsMe?: () => void;
}) {
  const t = useAppTheme();
  const { fontScale, width } = useWindowDimensions();
  const { nowSec, meta, people, getPersonLiveCode, verifyPersonCode, getPersonRetriesLeft, lockPersonCurrentWindow } = useFamilyOtp();
  const preset = person.theirPresetId as LivePresetId;
  const period = person.theirPeriodSeconds as RefreshPeriod;
  const remaining = getSecondsRemaining(nowSec, period);
  const windowCounter = Math.floor(nowSec / period);
  const retriesLeft = getPersonRetriesLeft(person.id);
  const haptics = meta.hapticsEnabled !== false;
  const showPatterns = meta.highContrastPatterns !== false;
  const showLabels = meta.alwaysShowSpokenLabels !== false;
  const extraLarge = meta.extraLargeCodes;
  const stackTileLabels = width < 350 || fontScale > 1.4;
  const singleColTiles = width < 360 && fontScale >= 1.6;

  const [outcome, setOutcome] = useState<Outcome>(retriesLeft <= 0 ? "hang-up" : "checking");
  const [noCodeReason, setNoCodeReason] = useState(false);

  // Entry buffers + double-submit / unmount safety guards
  const [digits, setDigits] = useState("");
  const [tokens, setTokens] = useState<Array<{ color?: ColorId; shape?: ShapeId }>>([]);
  const [pendingColor, setPendingColor] = useState<ColorId | null>(null);
  const [wordsRevealed, setWordsRevealed] = useState(false);
  const [lastWindow, setLastWindow] = useState(windowCounter);
  const [rotatedNotice, setRotatedNotice] = useState(false);
  const submittingRef = useRef(false);
  const submitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
    };
  }, []);

  // Auto-re-cover words & clear partial input on code rotation
  useEffect(() => {
    if (windowCounter !== lastWindow) {
      if (submitTimerRef.current) clearTimeout(submitTimerRef.current);
      const hadInput = digits.length > 0 || tokens.length > 0 || pendingColor !== null || wordsRevealed;
      submittingRef.current = false;
      setLastWindow(windowCounter);
      setWordsRevealed(false);
      setDigits("");
      setTokens([]);
      setPendingColor(null);
      if (hadInput && outcome === "checking") {
        setRotatedNotice(true);
      }
    }
  }, [windowCounter, lastWindow, digits.length, tokens.length, pendingColor, wordsRevealed, outcome]);

  const otherTrusted = people.filter((p) => p.status === "active" && p.id !== person.id).slice(0, 3);

  const submitCanonical = (canonical: string) => {
    const res = verifyPersonCode(person.id, canonical);
    submittingRef.current = false;
    if (res.status === "matched") {
      forgetFailure(person.name, person.id);
      void hapticTap(haptics, "success");
      setOutcome("matched");
      return;
    }
    const crossCheck = rememberMiss(person.name, nowSec, person.id);
    void hapticTap(haptics, "warning");
    if (res.status === "locked-mismatch" || crossCheck === "hang-up") {
      rememberFailure(person.name, nowSec, person.id);
      lockPersonCurrentWindow(person.id);
      setOutcome("hang-up");
    } else {
      setDigits("");
      setTokens([]);
      setPendingColor(null);
      setOutcome("retry");
    }
  };

  if (outcome === "matched") {
    return (
      <ScreenShell
        bgOverride={t.matchBg}
        footer={
          <>
            {onProveItsMe ? (
              <ActionButton
                label={`Now show my code for ${person.name}`}
                icon="key"
                variant="secondary"
                onPress={onProveItsMe}
              />
            ) : null}
            <ActionButton label="Done" variant="primary" onPress={onDone} />
          </>
        }
      >
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 18 }}>
          <View style={{ position: "relative" }}>
            <Avatar name={person.name} photoUri={person.photoUri} size={130} />
            <View
              style={{
                position: "absolute",
                right: -4,
                bottom: -4,
                width: 48,
                height: 48,
                borderRadius: 24,
                backgroundColor: t.matchInk,
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <AppIcon name="ok" size={26} color={t.matchBg} strokeWidth={3} />
            </View>
          </View>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 32, fontWeight: "800", color: t.matchInk, textAlign: "center" }}
          >
            The code matches
          </Text>
          <Text style={{ fontSize: 17, lineHeight: 25, color: t.matchInk, textAlign: "center", fontWeight: "600" }}>
            If it’s about money, call back first.
          </Text>
          <Text style={{ fontSize: 15, lineHeight: 22, color: t.matchInk, textAlign: "center" }}>
            Someone could have tricked {person.name} into reading out their code live.
          </Text>
        </View>
      </ScreenShell>
    );
  }

  if (outcome === "retry") {
    return (
      <ScreenShell
        title={`That’s not ${person.name}’s code`}
        onBack={onBack}
        footer={
          <>
            <ActionButton label="Try once more" variant="primary" onPress={() => setOutcome("checking")} />
            <ActionButton
              label="I hung up"
              variant="secondary"
              onPress={() => {
                rememberFailure(person.name, nowSec, person.id);
                lockPersonCurrentWindow(person.id);
                onDone();
              }}
            />
          </>
        }
      >
        <Banner
          kind="warn"
          title="1 retry left"
          body="Ask them to read it again. Don’t give any hints. If you get a story or excuse instead of a code, hang up."
        />
      </ScreenShell>
    );
  }

  if (outcome === "hang-up") {
    return (
      <ScreenShell
        title={noCodeReason ? `${person.name} couldn’t give a code` : "That didn’t match"}
        onBack={onBack}
        footer={<ActionButton label="Done" variant="primary" onPress={onDone} />}
      >
        <Banner
          kind="warn"
          title={noCodeReason ? `Call ${person.name} back on their usual number.` : `That didn’t match. Call ${person.name} back on their usual number.`}
          body="You don’t have to explain why. Call the number you already have — not this caller’s number."
        />

        {noCodeReason ? (
          <Card>
            <Text style={{ fontSize: 15, fontWeight: "800", color: t.ink }}>
              Hang up and reach them another way
            </Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
              If someone claims their phone died or they can’t give a code, end this call first. Call their usual saved number or check in with another trusted contact.
            </Text>
          </Card>
        ) : (
          <Card>
            <Text style={{ fontSize: 15, fontWeight: "800", color: t.ink }}>
              Could there be an innocent reason?
            </Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
              Misheard digits, a phone clock that’s off by minutes, or one side being re-added can happen on normal calls — still call {person.name} back on their usual number to be sure.
            </Text>
            <ActionButton label="Clock check" icon="clock" variant="secondary" onPress={onOpenClock} />
          </Card>
        )}

        {otherTrusted.length > 0 ? (
          <Card>
            <Text style={{ fontSize: 15, fontWeight: "800", color: t.ink }}>
              If {person.name} doesn’t answer, check someone else:
            </Text>
            {otherTrusted.map((o) => (
              <ListRow
                key={o.id}
                leading={<Avatar name={o.name} photoUri={o.photoUri} size={40} />}
                title={o.name}
                trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                onPress={() => onCheckOther(o)}
              />
            ))}
          </Card>
        ) : null}
      </ScreenShell>
    );
  }

  // --- Checking Screen (all 8 presets) ---
  const isDigits = preset === "n_4@v1" || preset === "n_6@v1";
  const isWords = preset === "w_2@v1" || preset === "w_3@v1";
  const isColorShape = preset === "cs_kid_3@v1" || preset === "cs_std_3@v1";
  const isColorOnly = preset === "c_only_5@v1";
  const isShapeOnly = preset === "s_only_5@v1";
  const targetLen =
    preset === "n_4@v1"
      ? 4
      : preset === "n_6@v1"
        ? 6
        : isColorOnly || isShapeOnly
          ? 5
          : preset === "w_2@v1"
            ? 2
            : 3;

  const useCovered = isWords;
  const expectedCode = useCovered ? getPersonLiveCode(person.id, "them") : null;

  const pushDigit = (d: string) => {
    if (submittingRef.current || digits.length >= targetLen) return;
    void hapticTap(haptics, "light");
    const next = digits + d;
    setDigits(next);
    if (next.length >= targetLen) {
      submittingRef.current = true;
      submitTimerRef.current = setTimeout(() => submitCanonical(next), 120);
    }
  };

  const pushToken = (tok: { color?: ColorId; shape?: ShapeId }) => {
    if (submittingRef.current || tokens.length >= targetLen) return;
    void hapticTap(haptics, "light");
    const next = [...tokens, tok];
    setTokens(next);
    setPendingColor(null);
    if (next.length >= targetLen) {
      submittingRef.current = true;
      const canonical = next
        .map((x) => (isColorOnly ? x.color : isShapeOnly ? x.shape : `${x.color}:${x.shape}`))
        .join("|");
      submitTimerRef.current = setTimeout(() => submitCanonical(canonical), 150);
    }
  };

  const colorList = preset === "cs_kid_3@v1" ? KID_COLORS : OTP_COLORS;
  const shapeList = preset === "cs_kid_3@v1" ? KID_SHAPES : OTP_SHAPES;

  return (
    <ScreenShell
      title={person.name}
      onBack={onBack}
      headerRight={<Avatar name={person.name} photoUri={person.photoUri} size={44} />}
      footer={
        <ActionButton
          label="They can’t give me a code"
          variant="ghost"
          onPress={() => {
            setNoCodeReason(true);
            rememberFailure(person.name, nowSec, person.id);
            lockPersonCurrentWindow(person.id);
            setOutcome("hang-up");
          }}
        />
      }
    >
      <Text accessibilityRole="header" style={{ fontSize: 26, fontWeight: "800", color: t.ink, letterSpacing: -0.4 }}>
        Say “Read me your code.”
      </Text>
      {remaining <= 5 ? (
        <Banner kind="warn" body={`New code in ${remaining}s — wait for the next one before checking.`} />
      ) : rotatedNotice ? (
        <Banner kind="info" body="Code refreshed — ask them to read the new one." />
      ) : null}
      {formatAddedRecency(person.pairedAtSec, nowSec) ? (
        <Banner
          kind="warn"
          body={`${formatAddedRecency(person.pairedAtSec, nowSec)}. Not sure it’s them? Call the number you already had.`}
        />
      ) : null}
      <Text style={{ fontSize: 16, color: t.inkMuted }}>
        {useCovered
          ? "Don’t reveal it until they’ve said it out loud."
          : `${isDigits ? "Type" : "Tap"} what they say. Don’t help.`}
      </Text>

      {useCovered ? (
        <View style={{ gap: 12 }}>
          {wordsRevealed && expectedCode ? (
            <>
              <Card style={{ alignItems: "center", paddingVertical: 24, gap: 12, width: "100%" }}>
                {expectedCode.words?.map((w, idx) => (
                  <Text
                    key={`${w}-${idx}`}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.6}
                    style={{ maxWidth: "100%", fontSize: extraLarge ? 48 : 38, fontWeight: "800", color: t.ink }}
                  >
                    {w}
                  </Text>
                ))}
                {expectedCode.digits ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    maxFontSizeMultiplier={1.6}
                    style={{ width: "100%", textAlign: "center", fontSize: extraLarge ? 56 : 46, fontWeight: "800", color: t.ink, fontVariant: ["tabular-nums"] }}
                  >
                    {expectedCode.digits.length === 6
                      ? `${expectedCode.digits.slice(0, 3)} ${expectedCode.digits.slice(3)}`
                      : `${expectedCode.digits.slice(0, 2)} ${expectedCode.digits.slice(2)}`}
                  </Text>
                ) : null}
                {expectedCode.colorShapes?.map((cs, idx) => (
                  <View
                    key={idx}
                    accessible
                    accessibilityLabel={tokenAccessibilityLabel(cs.color, cs.shape)}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                  >
                    <CodeTokenSvg color={cs.color} shape={cs.shape} size={extraLarge ? 64 : 52} showPatterns={showPatterns} />
                    {showLabels ? (
                      <Text style={{ fontSize: 20, fontWeight: "700", color: t.ink }}>
                        {COLOR_BY_ID[cs.color].label} {SHAPE_BY_ID[cs.shape].label}
                      </Text>
                    ) : null}
                  </View>
                ))}
                {expectedCode.colors?.map((c, idx) => (
                  <View
                    key={idx}
                    accessible
                    accessibilityLabel={COLOR_BY_ID[c].label}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                  >
                    <CodeTokenSvg color={c} shape="square" size={extraLarge ? 56 : 46} showPatterns={showPatterns} />
                    {showLabels ? (
                      <Text style={{ fontSize: 20, fontWeight: "700", color: t.ink }}>
                        {COLOR_BY_ID[c].label}
                      </Text>
                    ) : null}
                  </View>
                ))}
                {expectedCode.shapes?.map((s, idx) => (
                  <View
                    key={idx}
                    accessible
                    accessibilityLabel={SHAPE_BY_ID[s].label}
                    style={{ flexDirection: "row", alignItems: "center", gap: 12 }}
                  >
                    <CodeTokenSvg shape={s} size={extraLarge ? 56 : 46} showPatterns={false} />
                    {showLabels ? (
                      <Text style={{ fontSize: 20, fontWeight: "700", color: t.ink }}>
                        {SHAPE_BY_ID[s].label}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </Card>
              <ActionButton
                label="That’s what they said"
                icon="ok"
                variant="primary"
                onPress={() => {
                  forgetFailure(person.name, person.id);
                  setOutcome("matched");
                }}
              />
              <ActionButton
                label="They said something else"
                icon="stop"
                variant="danger"
                onPress={() => {
                  rememberFailure(person.name, nowSec, person.id);
                  lockPersonCurrentWindow(person.id);
                  setOutcome("hang-up");
                }}
              />
            </>
          ) : (
            <Pressable
              onPress={() => setWordsRevealed(true)}
              accessibilityRole="button"
              accessibilityLabel="They said it. Show me the code."
              style={({ pressed }) => ({
                minHeight: 168,
                borderRadius: 22,
                backgroundColor: t.accent,
                alignItems: "center",
                justifyContent: "center",
                padding: 20,
                opacity: pressed ? 0.78 : 1
              })}
            >
              <Text style={{ fontSize: 21, fontWeight: "800", color: t.accentInk, textAlign: "center" }}>
                They said it. Show me.
              </Text>
            </Pressable>
          )}
        </View>
      ) : (
        <>
          {/* Entry slots */}
          <View
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={
              isDigits
                ? `Entered ${digits.length} of ${targetLen}: ${digits.split("").join(" ")}`
                : `Entered ${tokens.length} of ${targetLen}: ${tokens.map((x) => tokenAccessibilityLabel(x.color, x.shape)).join(", ")}`
            }
            style={{ flexDirection: "row", gap: 8 }}
          >
            {Array.from({ length: targetLen }).map((_, i) => {
              const isNext = isDigits ? i === digits.length : i === tokens.length;
              const tok = tokens[i];
              return (
                <View
                  key={i}
                  style={{
                    flex: 1,
                    minHeight: isDigits ? 62 : 70,
                    borderRadius: 14,
                    backgroundColor: t.surface,
                    borderWidth: isNext ? 3 : t.isHighContrast ? 2 : 1,
                    borderColor: isNext ? t.ink : t.isHighContrast ? t.borderStrong : t.controlBorder,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingVertical: 6
                  }}
                >
                  {isDigits ? (
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      maxFontSizeMultiplier={1.4}
                      style={{ fontSize: extraLarge ? 36 : 30, fontWeight: "800", color: t.ink, fontVariant: ["tabular-nums"] }}
                    >
                      {digits[i] ?? ""}
                    </Text>
                  ) : tok ? (
                    <CodeTokenSvg color={tok.color} shape={tok.shape} size={isColorOnly || isShapeOnly ? 32 : 42} showPatterns={showPatterns} />
                  ) : isNext && pendingColor ? (
                    <CodeTokenSvg color={pendingColor} shape="circle" size={26} showPatterns={showPatterns} />
                  ) : null}
                </View>
              );
            })}
          </View>

          {isDigits ? (
            <View style={{ gap: 8, marginTop: 4 }}>
              {[["1", "2", "3"], ["4", "5", "6"], ["7", "8", "9"], ["", "0", "DEL"]].map((row, ri) => (
                <View key={ri} style={{ flexDirection: "row", gap: 8 }}>
                  {row.map((key, ki) => {
                    if (!key) return <View key={ki} style={{ flex: 1 }} />;
                    if (key === "DEL") {
                      return (
                        <Pressable
                          key={ki}
                          accessibilityRole="button"
                          accessibilityLabel="Delete last digit"
                          onPress={() => setDigits((d) => d.slice(0, -1))}
                          style={({ pressed }) => ({
                            flex: 1,
                            minHeight: 60,
                            borderRadius: 16,
                            backgroundColor: t.surface,
                            borderWidth: t.isHighContrast ? 2 : 1,
                            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                            alignItems: "center",
                            justifyContent: "center",
                            opacity: pressed ? 0.72 : 1
                          })}
                        >
                          <AppIcon name="del" size={24} color={t.ink} />
                        </Pressable>
                      );
                    }
                    return (
                      <Pressable
                        key={ki}
                        accessibilityRole="button"
                        accessibilityLabel={key}
                        onPress={() => pushDigit(key)}
                        style={({ pressed }) => ({
                          flex: 1,
                          minHeight: 60,
                          borderRadius: 16,
                          backgroundColor: t.surface,
                          borderWidth: t.isHighContrast ? 2 : 1,
                          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                          alignItems: "center",
                          justifyContent: "center",
                          opacity: pressed ? 0.72 : 1
                        })}
                      >
                        <Text style={{ fontSize: 26, fontWeight: "700", color: t.ink }}>{key}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {isColorShape ? (
                <Text accessibilityLiveRegion="polite" style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>
                  {pendingColor
                    ? `Pick the ${COLOR_BY_ID[pendingColor].label.toLowerCase()} shape`
                    : `Pick color #${tokens.length + 1}`}
                </Text>
              ) : null}

              {isColorOnly || (isColorShape && !pendingColor) ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {colorList.map((c) => (
                    <Pressable
                      key={c.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${c.label} (${c.patternLabel})`}
                      onPress={() => (isColorOnly ? pushToken({ color: c.id }) : setPendingColor(c.id))}
                      style={({ pressed }) => ({
                        width: singleColTiles ? "100%" : "47%",
                        minHeight: 74,
                        borderRadius: 16,
                        backgroundColor: t.surface,
                        borderWidth: t.isHighContrast ? 2 : 1,
                        borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                        flexDirection: stackTileLabels ? "column" : "row",
                        alignItems: "center",
                        justifyContent: stackTileLabels ? "center" : "flex-start",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        gap: 8,
                        opacity: pressed ? 0.75 : 1
                      })}
                    >
                      <CodeTokenSvg color={c.id} shape="square" size={38} showPatterns={showPatterns} />
                      {showLabels ? (
                        <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink, flexShrink: 1 }}>{c.label}</Text>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                  {shapeList.map((s) => (
                    <Pressable
                      key={s.id}
                      accessibilityRole="button"
                      accessibilityLabel={tokenAccessibilityLabel(isShapeOnly ? undefined : pendingColor ?? undefined, s.id)}
                      onPress={() => pushToken(isShapeOnly ? { shape: s.id } : { color: pendingColor!, shape: s.id })}
                      style={({ pressed }) => ({
                        width: singleColTiles ? "100%" : "47%",
                        minHeight: 76,
                        borderRadius: 16,
                        backgroundColor: t.surface,
                        borderWidth: t.isHighContrast ? 2 : 1,
                        borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                        flexDirection: stackTileLabels ? "column" : "row",
                        alignItems: "center",
                        justifyContent: stackTileLabels ? "center" : "flex-start",
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        gap: 8,
                        opacity: pressed ? 0.75 : 1
                      })}
                    >
                      <CodeTokenSvg
                        color={isShapeOnly ? undefined : pendingColor ?? undefined}
                        shape={s.id}
                        size={40}
                        showPatterns={showPatterns}
                      />
                      {showLabels ? (
                        <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink, flexShrink: 1 }}>{s.label}</Text>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              )}

              {(tokens.length > 0 || pendingColor) ? (
                <ActionButton
                  label="Undo last tap"
                  variant="ghost"
                  onPress={() => {
                    if (pendingColor) setPendingColor(null);
                    else setTokens((prev) => prev.slice(0, -1));
                  }}
                />
              ) : null}
            </View>
          )}
        </>
      )}

      <Text
        accessibilityLiveRegion={remaining === 10 ? "polite" : "none"}
        style={{ fontSize: 13, color: t.inkSubtle, textAlign: "center", fontVariant: ["tabular-nums"] }}
      >
        {remaining}s left
      </Text>
    </ScreenShell>
  );
}
