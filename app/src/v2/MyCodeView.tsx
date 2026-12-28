import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  formatLiteralCodeWithTime,
  getSecondsRemaining,
  type LiveCodeValue,
  type RefreshPeriod
} from "../core/otp";
import { failedLately } from "../app/views/checking/failures";
import { COLOR_BY_ID, SHAPE_BY_ID } from "../design/palette";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { usePreventScreenCapture } from "../storage/screenCapture";
import type { GroupRecord, PersonRecord } from "../storage/vault";
import { Avatar, GroupAvatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  CodeTokenSvg,
  formatRateShort,
  LiveCodeStrip,
  ScreenShell,
  SectionLabel
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

function renderFormattedCode(
  code: LiveCodeValue,
  opts: { large?: boolean; showPatterns?: boolean; showLabels?: boolean; ink: string; muted: string }
) {
  if (code.digits) {
    const grouped =
      code.digits.length === 6
        ? `${code.digits.slice(0, 3)} ${code.digits.slice(3)}`
        : `${code.digits.slice(0, 2)} ${code.digits.slice(2)}`;
    return (
      <Text
        selectable
        numberOfLines={1}
        adjustsFontSizeToFit
        maxFontSizeMultiplier={1.6}
        accessibilityLabel={`Your code is ${grouped.split("").join(" ")}`}
        style={{
          width: "100%",
          fontSize: opts.large ? 64 : 52,
          fontWeight: "800",
          letterSpacing: 2,
          fontVariant: ["tabular-nums"],
          color: opts.ink,
          textAlign: "center"
        }}
      >
        {grouped}
      </Text>
    );
  }
  if (code.words) {
    return (
      <View style={{ gap: 6, alignItems: "center", width: "100%" }}>
        {code.words.map((w, idx) => (
          <Text
            key={`${w}-${idx}`}
            selectable
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.6}
            style={{
              maxWidth: "100%",
              fontSize: opts.large ? 48 : 38,
              fontWeight: "800",
              color: opts.ink
            }}
          >
            {w}
          </Text>
        ))}
      </View>
    );
  }
  if (code.colorShapes) {
    return (
      <View style={{ gap: 14 }}>
        {code.colorShapes.map((pair, idx) => (
          <View
            key={idx}
            accessible
            accessibilityLabel={`${COLOR_BY_ID[pair.color].label} ${SHAPE_BY_ID[pair.shape].label}`}
            style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
          >
            <CodeTokenSvg color={pair.color} shape={pair.shape} size={opts.large ? 76 : 64} showPatterns={opts.showPatterns} />
            {opts.showLabels !== false ? (
              <Text style={{ fontSize: 24, fontWeight: "700", color: opts.ink }}>
                {COLOR_BY_ID[pair.color].label} {SHAPE_BY_ID[pair.shape].label}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  }
  if (code.colors) {
    return (
      <View style={{ gap: 12 }}>
        {code.colors.map((c, idx) => (
          <View
            key={idx}
            accessible
            accessibilityLabel={COLOR_BY_ID[c].label}
            style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
          >
            <CodeTokenSvg color={c} shape="square" size={52} showPatterns={opts.showPatterns} />
            {opts.showLabels !== false ? (
              <Text style={{ fontSize: 22, fontWeight: "700", color: opts.ink }}>
                {COLOR_BY_ID[c].label}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  }
  if (code.shapes) {
    return (
      <View style={{ gap: 12 }}>
        {code.shapes.map((s, idx) => (
          <View
            key={idx}
            accessible
            accessibilityLabel={SHAPE_BY_ID[s].label}
            style={{ flexDirection: "row", alignItems: "center", gap: 16 }}
          >
            <CodeTokenSvg shape={s} size={52} showPatterns={false} />
            {opts.showLabels !== false ? (
              <Text style={{ fontSize: 22, fontWeight: "700", color: opts.ink }}>
                {SHAPE_BY_ID[s].label}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  }
  return null;
}

/** My codes directory: unlock once per foreground session, show all live outgoing codes immediately. */
export function MyCodesListView({
  unlocked,
  onUnlocked,
  onLock,
  mockAuthResult,
  onBack,
  onSelectPerson,
  onSelectGroup
}: {
  unlocked?: boolean;
  onUnlocked?: () => void;
  onLock?: () => void;
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
  onSelectPerson: (person: PersonRecord) => void;
  onSelectGroup?: (group: GroupRecord) => void;
}) {
  const t = useAppTheme();
  const { people, groups, meta, nowSec, getPersonLiveCode, getGroupLiveCode, getPersonRetriesLeft } = useFamilyOtp();
  const [search, setSearch] = useState("");
  const [localUnlocked, setLocalUnlocked] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const authBusyRef = useRef(false);
  const autoPromptedRef = useRef(false);

  const isUnlocked = unlocked !== undefined ? unlocked : localUnlocked;
  usePreventScreenCapture(isUnlocked && meta.blockScreenshots !== false);

  const handleUnlock = useCallback(async () => {
    if (authBusyRef.current) return;
    authBusyRef.current = true;
    setAuthMsg(null);
    try {
      const res = await requireDeviceAuth("Confirm it’s you to show your live codes", mockAuthResult);
      if (res === "authenticated") {
        setLocalUnlocked(true);
        onUnlocked?.();
      } else if (res === "no-passcode") {
        setAuthMsg("Set a phone passcode or Face ID/fingerprint in your phone’s Settings first so nobody holding an unlocked phone can view your codes.");
      } else {
        setAuthMsg("Canceled — your codes stay hidden.");
      }
    } finally {
      authBusyRef.current = false;
    }
  }, [mockAuthResult, onUnlocked]);

  useEffect(() => {
    if (isUnlocked || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    void handleUnlock();
  }, [isUnlocked, handleUnlock]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        setLocalUnlocked(false);
      }
    });
    return () => sub.remove();
  }, []);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const q = search.trim().toLowerCase();

  const totalActive = useMemo(() => people.filter((p) => p.status === "active").length, [people]);

  const sharedGroups = useMemo(
    () =>
      groups
        .filter((g) => g.sharedCodeEnabled && (!q || g.name.toLowerCase().includes(q)))
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
    [groups, q]
  );

  const active = useMemo(
    () =>
      people
        .filter((p) => p.status === "active" && (!q || p.name.toLowerCase().includes(q)))
        .sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
    [people, q]
  );

  return (
    <ScreenShell
      title="My codes"
      onBack={onBack}
      headerRight={
        isUnlocked && onLock ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Lock my codes"
            onPress={() => {
              setLocalUnlocked(false);
              onLock();
            }}
            style={({ pressed }) => ({
              minHeight: 40,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 14,
              borderRadius: 999,
              backgroundColor: t.surface,
              borderWidth: t.isHighContrast ? 2 : 1,
              borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
              opacity: pressed ? 0.78 : 1
            })}
          >
            <AppIcon name="lock" size={15} color={t.ink} />
            <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Lock</Text>
          </Pressable>
        ) : undefined
      }
    >
      {!isUnlocked ? (
        <Card style={{ gap: 12, paddingVertical: 20 }}>
          <Text style={{ fontSize: 16, lineHeight: 22, color: t.ink }}>
            Unlock once to see your live codes for everyone. They stay unlocked until you leave the app.
          </Text>
          {authMsg ? <Banner kind="warn" body={authMsg} /> : null}
          <ActionButton
            label="Unlock my codes"
            icon="lock"
            variant="primary"
            onPress={() => void handleUnlock()}
          />
        </Card>
      ) : (
        <>
          <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
            Every person gets their own unique code so nobody else can reuse it. Only read yours if you called first.
          </Text>

          {totalActive > 8 ? (
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search people or groups"
              placeholderTextColor={t.inkSubtle}
              accessibilityLabel="Search people or groups"
              style={{
                minHeight: 48,
                borderRadius: 24,
                backgroundColor: t.surface,
                borderWidth: t.isHighContrast ? 2 : 1,
                borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                paddingHorizontal: 16,
                fontSize: 16,
                color: t.ink
              }}
            />
          ) : null}

          {sharedGroups.length > 0 ? (
            <>
              <SectionLabel>Shared groups</SectionLabel>
              <View style={{ marginHorizontal: -18 }}>
                {sharedGroups.map((g) => {
                  const memberAvatars = g.memberIds
                    .map((id) => peopleById.get(id))
                    .filter((p): p is PersonRecord => Boolean(p))
                    .map((p) => ({ name: p.name, photoUri: p.photoUri }));
                  const groupCode = getGroupLiveCode(g.id);
                  const secsLeft = g.sharedPeriodSeconds
                    ? getSecondsRemaining(nowSec, g.sharedPeriodSeconds as RefreshPeriod)
                    : 0;
                  return (
                    <Pressable
                      key={g.id}
                      accessibilityRole="button"
                      onPress={() => onSelectGroup?.(g)}
                      style={({ pressed }) => ({
                        minHeight: 72,
                        paddingHorizontal: 18,
                        paddingVertical: 10,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        backgroundColor: pressed ? t.surfaceMuted : "transparent",
                        borderBottomWidth: t.isHighContrast ? 1 : 0,
                        borderBottomColor: t.border
                      })}
                    >
                      <GroupAvatar members={memberAvatars} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: t.ink, flexShrink: 1 }}>
                            {g.name}
                          </Text>
                          <Text numberOfLines={1} style={{ fontSize: 13, color: t.inkMuted, flexShrink: 1 }}>
                            · Shared group code
                          </Text>
                          {g.pinned ? <AppIcon name="pin" size={16} color={t.inkSubtle} /> : null}
                        </View>
                        {groupCode ? (
                          <LiveCodeStrip
                            code={groupCode}
                            secondsRemaining={secsLeft}
                            variant="row"
                            showPatterns={meta.highContrastPatterns !== false}
                            showLabels={meta.alwaysShowSpokenLabels !== false}
                            extraLarge={meta.extraLargeCodes}
                          />
                        ) : null}
                      </View>
                      <AppIcon name="next" size={18} color={t.inkSubtle} />
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {active.length > 0 ? (
            <>
              {sharedGroups.length > 0 ? <SectionLabel>People</SectionLabel> : null}
              <View style={{ marginHorizontal: -18 }}>
                {active.map((p) => {
                  const recentFail = failedLately(p.name, nowSec, p.id) || getPersonRetriesLeft(p.id) <= 0;
                  const code = recentFail ? null : getPersonLiveCode(p.id, "me");
                  const secsLeft = getSecondsRemaining(nowSec, p.myPeriodSeconds as RefreshPeriod);
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      onPress={() => onSelectPerson(p)}
                      style={({ pressed }) => ({
                        minHeight: 72,
                        paddingHorizontal: 18,
                        paddingVertical: 10,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 14,
                        backgroundColor: pressed ? t.surfaceMuted : "transparent",
                        borderBottomWidth: t.isHighContrast ? 1 : 0,
                        borderBottomColor: t.border
                      })}
                    >
                      <Avatar name={p.name} photoUri={p.photoUri} size={48} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: t.ink, flexShrink: 1 }}>
                            {p.name}
                          </Text>
                          {p.pinned ? <AppIcon name="pin" size={16} color={t.inkSubtle} /> : null}
                        </View>
                        {recentFail ? (
                          <Text style={{ fontSize: 14, fontWeight: "700", color: t.danger, marginTop: 2 }}>
                            Check just failed — tap for warning
                          </Text>
                        ) : code ? (
                          <LiveCodeStrip
                            code={code}
                            secondsRemaining={secsLeft}
                            variant="row"
                            showPatterns={meta.highContrastPatterns !== false}
                            showLabels={meta.alwaysShowSpokenLabels !== false}
                            extraLarge={meta.extraLargeCodes}
                          />
                        ) : (
                          <Text style={{ fontSize: 14, color: t.inkMuted, marginTop: 2 }}>
                            No active key
                          </Text>
                        )}
                      </View>
                      <AppIcon name="next" size={18} color={t.inkSubtle} />
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {active.length === 0 && sharedGroups.length === 0 ? (
            <Text style={{ fontSize: 16, color: t.inkMuted }}>
              {q ? "No matching people or shared groups." : "Add someone first to get a live passcode for them."}
            </Text>
          ) : null}
        </>
      )}
    </ScreenShell>
  );
}

/** Single-person live passcode display with "New code coming — wait" warning in final 5s (§3.3). */
export function MySingleCodeView({
  person,
  unlocked,
  onUnlocked,
  mockAuthResult,
  onBack,
  onDone,
  onCheckTheirCode
}: {
  person: PersonRecord;
  unlocked?: boolean;
  onUnlocked?: () => void;
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
  onDone: () => void;
  onCheckTheirCode?: () => void;
}) {
  const t = useAppTheme();
  const { nowSec, meta, getPersonLiveCode, getPersonRetriesLeft } = useFamilyOtp();
  const code = getPersonLiveCode(person.id, "me");
  const period = person.myPeriodSeconds as RefreshPeriod;
  const remaining = getSecondsRemaining(nowSec, period);
  const almostChanging = remaining <= 5;
  const recentFail = failedLately(person.name, nowSec, person.id) || getPersonRetriesLeft(person.id) <= 0;
  const [localRevealed, setLocalRevealed] = useState(false);
  const [recentFailOverride, setRecentFailOverride] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const authBusyRef = useRef(false);
  const autoPromptedRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sessionUnlocked = unlocked !== undefined ? unlocked : localRevealed;
  const revealed = recentFail ? recentFailOverride : sessionUnlocked;
  usePreventScreenCapture(revealed && meta.blockScreenshots !== false);

  const handleReveal = useCallback(async () => {
    if (recentFail && sessionUnlocked) {
      setRecentFailOverride(true);
      return;
    }
    if (authBusyRef.current) return;
    authBusyRef.current = true;
    setAuthMsg(null);
    try {
      const res = await requireDeviceAuth(`Confirm it’s you to show your code for ${person.name}`, mockAuthResult);
      if (res === "authenticated") {
        setLocalRevealed(true);
        onUnlocked?.();
        if (recentFail) setRecentFailOverride(true);
      } else if (res === "no-passcode") {
        setAuthMsg("Set a phone passcode or Face ID/fingerprint in your phone’s Settings first so nobody holding an unlocked phone can show your code.");
      } else {
        setAuthMsg("Canceled — your code stays hidden.");
      }
    } finally {
      authBusyRef.current = false;
    }
  }, [recentFail, sessionUnlocked, person.name, mockAuthResult, onUnlocked]);

  useEffect(() => {
    if (revealed || recentFail || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    void handleReveal();
  }, [revealed, recentFail, handleReveal]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        setLocalRevealed(false);
        setRecentFailOverride(false);
      }
    });
    return () => {
      sub.remove();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyWithTime = async () => {
    if (!code) return;
    const utcOffsetMinutes = -new Date(nowSec * 1000).getTimezoneOffset();
    const text = formatLiteralCodeWithTime({ code, unixSeconds: nowSec, utcOffsetMinutes });
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 3000);
    } catch {
      // Clipboard optional
    }
  };

  return (
    <ScreenShell
      title={`For ${person.name}`}
      onBack={onBack}
      footer={
        <>
          {revealed && onCheckTheirCode ? (
            <ActionButton
              label={`Now check ${person.name}’s code`}
              icon="ok"
              variant="secondary"
              onPress={onCheckTheirCode}
            />
          ) : null}
          <ActionButton label="Done" variant="primary" onPress={onDone} />
        </>
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={person.name} photoUri={person.photoUri} size={48} />
        <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: t.inkMuted }}>
          Only read your code if you called {person.name} first — or already checked theirs.
        </Text>
      </View>

      {recentFail ? (
        <Banner
          kind="stop"
          title={`${person.name}’s code just failed`}
          body="Do NOT read your code to this caller. Scammers ask for yours when they can’t pass a check. Hang up and call them yourself."
        />
      ) : null}

      {!revealed ? (
        <Card style={{ gap: 12, paddingVertical: 20 }}>
          <Text style={{ fontSize: 16, lineHeight: 22, color: t.ink }}>
            {recentFail
              ? "Your code is hidden for safety. Only reveal it if you placed a brand-new call yourself."
              : "Unlock once with Face ID, fingerprint, or your phone passcode to view your codes until you leave the app."}
          </Text>
          {authMsg ? <Banner kind="warn" body={authMsg} /> : null}
          <ActionButton
            label={recentFail ? "I placed a new call — show my code" : "Unlock & show my code"}
            icon={recentFail && sessionUnlocked ? "ok" : "lock"}
            variant={recentFail ? "danger" : "primary"}
            onPress={() => void handleReveal()}
          />
        </Card>
      ) : (
        <>
          {almostChanging ? (
            <Banner
              kind="warn"
              title="New code coming — wait"
              body={`Switching in ${remaining}s. Wait for the next one before reading it out.`}
            />
          ) : null}

          <Card style={{ alignItems: "center", paddingVertical: 28, gap: 16 }}>
            {code ? (
              renderFormattedCode(code, {
                large: meta.extraLargeCodes,
                showPatterns: meta.highContrastPatterns !== false,
                showLabels: meta.alwaysShowSpokenLabels !== false,
                ink: t.ink,
                muted: t.inkMuted
              })
            ) : (
              <Text style={{ fontSize: 17, color: t.inkMuted }}>No active key for {person.name}.</Text>
            )}
            {code ? (
              <ActionButton
                label={copied ? "Copied with time!" : "Copy with time (for email/text)"}
                icon="copy"
                variant="secondary"
                onPress={() => void handleCopyWithTime()}
              />
            ) : null}
          </Card>

          <Text
            accessibilityLiveRegion={remaining === 10 || remaining === 5 ? "polite" : "none"}
            style={{ fontSize: 15, color: t.inkMuted, textAlign: "center", fontVariant: ["tabular-nums"] }}
          >
            {remaining}s left · changes every {formatRateShort(period)}
          </Text>
          <Text style={{ fontSize: 13, color: t.inkSubtle, textAlign: "center" }}>
            If it’s about money, call back first.
          </Text>
        </>
      )}
    </ScreenShell>
  );
}
