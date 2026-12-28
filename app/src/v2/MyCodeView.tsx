import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import {
  formatLiteralCodeWithTime,
  getSecondsRemaining,
  type LiveCodeValue,
  type LivePresetId,
  type RefreshPeriod
} from "../core/otp";
import { failedLately } from "../app/views/checking/failures";
import { COLOR_BY_ID, SHAPE_BY_ID } from "../design/palette";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { usePreventScreenCapture } from "../storage/screenCapture";
import type { PersonRecord } from "../storage/vault";
import { Avatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  CodeTokenSvg,
  formatPasscodeLine,
  formatRateShort,
  ListRow,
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

/** My passcode directory (C8, S15): usual people first, custom-passcode people highlighted. */
export function MyCodesListView({
  onBack,
  onSelectPerson,
  onEditDefaults
}: {
  onBack: () => void;
  onSelectPerson: (person: PersonRecord) => void;
  onEditDefaults: () => void;
}) {
  const t = useAppTheme();
  const { people, usualPresetId, usualPeriodSeconds } = useFamilyOtp();
  const [search, setSearch] = useState("");
  const active = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people
      .filter((p) => p.status === "active" && (!q || p.name.toLowerCase().includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, search]);
  const totalActive = people.filter((p) => p.status === "active").length;
  const custom = active.filter((p) => !p.usesMyUsualStyle);
  const usual = active.filter((p) => p.usesMyUsualStyle);

  return (
    <ScreenShell title="My passcode" onBack={onBack}>
      <Banner
        kind="warn"
        title="Did they call you?"
        body="Get their code first. Only read yours after you’re sure who you’re talking to — or when you placed the call yourself."
      />

      {totalActive > 8 ? (
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search people"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Search people"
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

      <Card>
        <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
          My usual style for new people
        </Text>
        <Text style={{ fontSize: 17, fontWeight: "700", color: t.ink }}>
          {formatPasscodeLine(usualPresetId, usualPeriodSeconds)}
        </Text>
        <ActionButton label="Change default style" variant="secondary" onPress={onEditDefaults} />
      </Card>

      {custom.length > 0 ? (
        <>
          <SectionLabel>Different passcode</SectionLabel>
          <View style={{ marginHorizontal: -18 }}>
            {custom.map((p) => (
              <ListRow
                key={p.id}
                leading={<Avatar name={p.name} photoUri={p.photoUri} size={48} />}
                title={p.name}
                subtitle={formatPasscodeLine(p.myPresetId as LivePresetId, p.myPeriodSeconds as RefreshPeriod)}
                trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                onPress={() => onSelectPerson(p)}
              />
            ))}
          </View>
        </>
      ) : null}

      {usual.length > 0 ? (
        <>
          <SectionLabel>Everyone else</SectionLabel>
          <View style={{ marginHorizontal: -18 }}>
            {usual.map((p) => (
              <ListRow
                key={p.id}
                leading={<Avatar name={p.name} photoUri={p.photoUri} size={48} />}
                title={p.name}
                subtitle={formatPasscodeLine(p.myPresetId as LivePresetId, p.myPeriodSeconds as RefreshPeriod)}
                trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                onPress={() => onSelectPerson(p)}
              />
            ))}
          </View>
        </>
      ) : null}

      {active.length === 0 ? (
        <Text style={{ fontSize: 16, color: t.inkMuted }}>
          Add someone first to get a live passcode for them.
        </Text>
      ) : null}
    </ScreenShell>
  );
}

/** Single-person live passcode display with "New code coming — wait" warning in final 5s (§3.3). */
export function MySingleCodeView({
  person,
  mockAuthResult,
  onBack,
  onDone,
  onCheckTheirCode
}: {
  person: PersonRecord;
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
  const [revealed, setRevealed] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const authBusyRef = useRef(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  usePreventScreenCapture(revealed && meta.blockScreenshots !== false);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        setRevealed(false);
      }
    });
    return () => {
      sub.remove();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleReveal = async () => {
    if (authBusyRef.current) return;
    authBusyRef.current = true;
    setAuthMsg(null);
    try {
      const res = await requireDeviceAuth(`Confirm it’s you to show your code for ${person.name}`, mockAuthResult);
      if (res === "authenticated") {
        setRevealed(true);
      } else if (res === "no-passcode") {
        setAuthMsg("Set a phone passcode or Face ID/fingerprint in your phone’s Settings first so nobody holding an unlocked phone can show your code.");
      } else {
        setAuthMsg("Canceled — your code stays hidden.");
      }
    } finally {
      authBusyRef.current = false;
    }
  };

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
        <Avatar name={person.name} photoUri={person.photoUri} size={56} />
        <Text style={{ flex: 1, fontSize: 16, lineHeight: 22, color: t.inkMuted }}>
          Whoever called goes first. Did {person.name} call you? Ask for their code first.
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
              : `Confirm it’s you with Face ID, fingerprint, or your phone passcode to show your code. Only read it if you called ${person.name} yourself — or already checked theirs.`}
          </Text>
          {authMsg ? <Banner kind="warn" body={authMsg} /> : null}
          <ActionButton
            label={recentFail ? "I placed a new call — unlock my code" : `Unlock & show my code`}
            icon="lock"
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
