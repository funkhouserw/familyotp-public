import React, { useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, Pressable, Switch, Text, TextInput, View } from "react-native";
import { useCameraPermissions } from "expo-camera";
import { ALLOWED_PERIODS, APPROVED_LIVE_PRESETS, type LivePresetId } from "../core/otp";
import { useAppTheme, type AppearanceSetting } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import {
  ActionButton,
  Banner,
  Card,
  Chip,
  formatPresetShort,
  formatRateShort,
  ListRow,
  ScreenShell,
  SectionLabel,
  SheetModal
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

export function SettingsView({
  mockAuthResult,
  onBack,
  onEnableChildMode,
  onChangeParentPin,
  onMoveOldPhone,
  onMoveNewPhone,
  onHowItWorks,
  onClockCheck,
  onPractice,
  onKidSafety,
  onPrivacy,
  onTerms,
  onOpenNewGroup,
  onEditGroup,
  onWiped
}: {
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
  onEnableChildMode: () => void;
  onChangeParentPin: () => void;
  onMoveOldPhone: () => void;
  onMoveNewPhone: () => void;
  onHowItWorks?: () => void;
  onClockCheck: () => void;
  onPractice: () => void;
  onKidSafety: () => void;
  onPrivacy: () => void;
  onTerms?: () => void;
  onOpenNewGroup: () => void;
  onEditGroup: (groupId: string) => void;
  onWiped: () => void;
}) {
  const t = useAppTheme();
  const {
    meta,
    groups,
    hasParentPin,
    usualPresetId,
    usualPeriodSeconds,
    setDefaultDisplayName,
    setUsualPasscode,
    setAppearance,
    setExtraLargeCodes,
    setReduceMotion,
    setCheckMode,
    setChildMode,
    setGlobalPrefs,
    wipeEverything
  } = useFamilyOtp();

  const [cameraPerm, , getCameraPerm] = useCameraPermissions();
  const [liveCameraPerm, setLiveCameraPerm] = useState(cameraPerm);
  const [eraseAuthMsg, setEraseAuthMsg] = useState<string | null>(null);
  const [passcodeStatus, setPasscodeStatus] = useState<"checking" | "set" | "missing" | "unknown">("checking");
  const [nameDraft, setNameDraft] = useState(meta.defaultDisplayName ?? "");
  const [nameSaved, setNameSaved] = useState(false);
  const [nameErr, setNameErr] = useState<string | null>(null);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseWord, setEraseWord] = useState("");
  const nameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (nameTimerRef.current) clearTimeout(nameTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setLiveCameraPerm(cameraPerm);
  }, [cameraPerm]);

  useEffect(() => {
    let alive = true;
    const refreshPermissions = async () => {
      if (Platform.OS === "web") {
        if (alive) setPasscodeStatus("unknown");
        return;
      }
      try {
        const cam = await getCameraPerm();
        if (alive) setLiveCameraPerm(cam);
      } catch {
        // Ignore
      }
      try {
        const LocalAuth = await import("expo-local-authentication");
        const level = await LocalAuth.getEnrolledLevelAsync();
        if (!alive) return;
        setPasscodeStatus(level === LocalAuth.SecurityLevel.NONE ? "missing" : "set");
      } catch {
        if (alive) setPasscodeStatus("unknown");
      }
    };
    void refreshPermissions();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refreshPermissions();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [getCameraPerm]);

  const appearances: Array<{ key: AppearanceSetting; label: string }> = [
    { key: "system", label: "System" },
    { key: "light", label: "Light" },
    { key: "dark", label: "Dark" },
    { key: "high-contrast", label: "High contrast" }
  ];

  const handleSaveProfileName = async () => {
    setNameErr(null);
    try {
      await setDefaultDisplayName(nameDraft);
      setNameSaved(true);
      if (nameTimerRef.current) clearTimeout(nameTimerRef.current);
      nameTimerRef.current = setTimeout(() => setNameSaved(false), 2000);
    } catch (e) {
      setNameSaved(false);
      setNameErr(e instanceof Error ? e.message : "Could not save name.");
    }
  };

  const handleErase = async () => {
    if (eraseWord.trim().toUpperCase() !== "ERASE") return;
    setEraseAuthMsg(null);
    const auth = await requireDeviceAuth("Confirm it’s you to erase all Family OTP data", mockAuthResult);
    if (auth !== "authenticated" && auth !== "no-passcode") {
      setEraseAuthMsg("Unlock canceled — nothing was erased.");
      return;
    }
    await wipeEverything();
    setEraseOpen(false);
    onWiped();
  };

  const openPhoneSettings = () => {
    if (Platform.OS === "web") return;
    void Linking.openSettings();
  };

  return (
    <ScreenShell title="Settings" onBack={onBack}>
      <SectionLabel>Your profile (optional)</SectionLabel>
      <Card>
        <Text style={{ fontSize: 14, color: t.inkMuted }}>
          Only shown on this phone and inside text/email stamps you create. Never shared in QR codes.
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <TextInput
            value={nameDraft}
            onChangeText={(v) => {
              setNameDraft(v);
              setNameSaved(false);
              setNameErr(null);
            }}
            placeholder="Your first name or initial"
            placeholderTextColor={t.inkSubtle}
            accessibilityLabel="Your display name"
            style={{
              flex: 1,
              minWidth: 160,
              minHeight: 48,
              borderRadius: 14,
              backgroundColor: t.bg,
              borderWidth: t.isHighContrast ? 2 : 1,
              borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
              paddingHorizontal: 14,
              fontSize: 16,
              color: t.ink
            }}
          />
          <Chip
            label={nameSaved ? "Saved" : "Save"}
            selected={nameSaved}
            onPress={() => void handleSaveProfileName()}
          />
        </View>
        {nameErr ? <Banner kind="warn" body={nameErr} /> : null}
      </Card>

      <SectionLabel>Default format for new people</SectionLabel>
      <Card>
        <Text style={{ fontSize: 14, color: t.inkMuted }}>
          Starting format and refresh rate when you add someone new. Every contact still gets their own unique code.
        </Text>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink }}>Refresh rate</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALLOWED_PERIODS.map((sec) => (
            <Chip
              key={sec}
              label={formatRateShort(sec)}
              selected={usualPeriodSeconds === sec}
              onPress={() => void setUsualPasscode({ presetId: usualPresetId, periodSeconds: sec })}
            />
          ))}
        </View>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink }}>Format</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(APPROVED_LIVE_PRESETS as readonly LivePresetId[]).map((preset) => (
            <Chip
              key={preset}
              label={formatPresetShort(preset)}
              selected={usualPresetId === preset}
              onPress={() => void setUsualPasscode({ presetId: preset, periodSeconds: usualPeriodSeconds })}
            />
          ))}
        </View>
      </Card>

      <SectionLabel>Manage groups</SectionLabel>
      <View style={{ marginHorizontal: -18 }}>
        {groups.map((g) => (
          <ListRow
            key={g.id}
            leading={<AppIcon name="group" size={22} color={t.ink} />}
            title={g.name}
            subtitle={`${g.memberIds.length} ${g.memberIds.length === 1 ? "person" : "people"} · tap to edit`}
            trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
            onPress={() => onEditGroup(g.id)}
          />
        ))}
        <ListRow
          leading={<AppIcon name="plus" size={22} color={t.ink} />}
          title="New group"
          subtitle="Organize your list (doesn’t change codes)"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onOpenNewGroup}
        />
      </View>

      <SectionLabel>Appearance</SectionLabel>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {appearances.map((a) => (
          <Chip
            key={a.key}
            label={a.label}
            selected={(meta.appearance ?? "system") === a.key}
            onPress={() => void setAppearance(a.key)}
          />
        ))}
      </View>

      <SectionLabel>Limited access &amp; accessibility</SectionLabel>
      <Card>
        <SwitchRow
          label="Limited access mode"
          subtitle={hasParentPin ? "Simple photo layout, locked behind a 4-digit Settings PIN" : "Sets a 4-digit Settings PIN first"}
          value={meta.childMode}
          onChange={(next) => {
            if (next) onEnableChildMode();
            else void setChildMode(false);
          }}
        />
        {hasParentPin ? (
          <ActionButton
            label="Change Settings PIN"
            icon="lock"
            variant="secondary"
            onPress={onChangeParentPin}
          />
        ) : null}
        <SwitchRow
          label="Hidden mode (all contacts)"
          subtitle="Off by default. Turn on to hide every contact’s code until you type what they read out."
          value={Boolean(meta.defaultBlindCheck)}
          onChange={(next) => void setGlobalPrefs({ defaultBlindCheck: next })}
        />
        <SwitchRow
          label="Limited access mode: Hidden mode"
          subtitle="On by default in Limited access mode so a caller can’t fish for the code. Regular contacts show directly unless Hidden mode is turned on."
          value={meta.childModeBlindCheck !== false}
          onChange={(next) => void setGlobalPrefs({ childModeBlindCheck: next })}
        />
        <SwitchRow
          label="Extra-large codes"
          subtitle="Bigger digits, words, and shapes"
          value={meta.extraLargeCodes}
          onChange={(next) => void setExtraLargeCodes(next)}
        />
        <SwitchRow
          label="Always show spoken labels"
          subtitle="Text names under colors and shapes"
          value={meta.alwaysShowSpokenLabels !== false}
          onChange={(next) => void setGlobalPrefs({ alwaysShowSpokenLabels: next })}
        />
        <SwitchRow
          label="Fill patterns for color-blindness"
          subtitle="Stripes, dots, and bars inside every color"
          value={meta.highContrastPatterns !== false}
          onChange={(next) => void setGlobalPrefs({ highContrastPatterns: next })}
        />
        <SwitchRow
          label="Haptics"
          subtitle="Gentle tap feedback"
          value={meta.hapticsEnabled !== false}
          onChange={(next) => void setGlobalPrefs({ hapticsEnabled: next })}
        />
        <SwitchRow
          label="Reduce motion"
          subtitle="Minimal transitions"
          value={meta.reduceMotion}
          onChange={(next) => void setReduceMotion(next)}
        />
      </Card>

      <SectionLabel>Security & phone settings</SectionLabel>
      <Card>
        <SwitchRow
          label="Require phone unlock to open"
          subtitle={
            passcodeStatus === "missing"
              ? "Set a phone passcode in OS Settings first to use app lock"
              : "Off by default so checking stays one tap"
          }
          value={Boolean(meta.appLockEnabled) && passcodeStatus !== "missing"}
          onChange={(next) => {
            if (next && passcodeStatus === "missing") return;
            void setGlobalPrefs({ appLockEnabled: next });
          }}
        />
        <SwitchRow
          label="Block screenshots on QR & backup"
          subtitle="On by default (blocks screenshots, AirPlay, and screen share on iOS and Android)"
          value={meta.blockScreenshots !== false}
          onChange={(next) => void setGlobalPrefs({ blockScreenshots: next })}
        />
        <View style={{ height: 1, backgroundColor: t.border }} />
        <StatusLine
          label="Phone passcode / biometrics"
          value={
            passcodeStatus === "set"
              ? "Enabled"
              : passcodeStatus === "missing"
                ? "Not set (needed for backup phrases & Move)"
                : passcodeStatus === "checking"
                  ? "Checking…"
                  : "Available on device"
          }
          good={passcodeStatus === "set"}
        />
        <StatusLine
          label="Camera permission"
          value={
            liveCameraPerm?.granted
              ? "Allowed"
              : liveCameraPerm?.canAskAgain === false
                ? "Turned off — enable in Phone Settings"
                : "Asked when scanning"
          }
          good={Boolean(liveCameraPerm?.granted)}
        />
        <ActionButton
          label="Open phone Settings"
          subtitle="Camera, Face ID/passcode, and Automatic Date & Time"
          icon="settings"
          variant="secondary"
          onPress={openPhoneSettings}
        />
      </Card>

      <SectionLabel>Tools & help</SectionLabel>
      <View style={{ marginHorizontal: -18 }}>
        {onHowItWorks ? (
          <ListRow
            leading={<AppIcon name="question" size={22} color={t.ink} />}
            title="How it works"
            subtitle="Quick 5-step guide to Family OTP"
            trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
            onPress={onHowItWorks}
          />
        ) : null}
        <ListRow
          leading={<AppIcon name="phone" size={22} color={t.ink} />}
          title="Move to a new phone"
          subtitle="Encrypted true move from this phone"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onMoveOldPhone}
        />
        <ListRow
          leading={<AppIcon name="camera" size={22} color={t.ink} />}
          title="Receive from an old phone"
          subtitle="Pull everyone over onto this phone"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onMoveNewPhone}
        />
        <ListRow
          leading={<AppIcon name="clock" size={22} color={t.ink} />}
          title="Clock & timezone check"
          subtitle="Compare phone time with UTC (offline)"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onClockCheck}
        />
        <ListRow
          leading={<AppIcon name="ok" size={22} color={t.ink} />}
          title="Practice call"
          subtitle="Safe fake code drill"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onPractice}
        />
        <ListRow
          leading={<AppIcon name="shield" size={22} color={t.ink} />}
          title="Safety guide"
          subtitle="Honest limits & Kidpower guidance"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onKidSafety}
        />
        <ListRow
          leading={<AppIcon name="lock" size={22} color={t.ink} />}
          title="Privacy promise & licenses"
          subtitle="Zero accounts, zero tracking, offline"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onPrivacy}
        />
        {onTerms ? (
          <ListRow
            leading={<AppIcon name="text" size={22} color={t.ink} />}
            title="Terms of use & disclaimer"
            subtitle="Limits of checking & responsibilities"
            trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
            onPress={onTerms}
          />
        ) : null}
        <ListRow
          leading={<AppIcon name="trash" size={22} color={t.danger} />}
          title="Erase all data"
          danger
          onPress={() => {
            setEraseWord("");
            setEraseAuthMsg(null);
            setEraseOpen(true);
          }}
        />
      </View>

      <SheetModal visible={eraseOpen} onClose={() => setEraseOpen(false)} title="Erase everything?" reduceMotion={meta.reduceMotion}>
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          This permanently deletes all people, groups, and keys on this phone. Type ERASE to confirm.
        </Text>
        <TextInput
          value={eraseWord}
          onChangeText={setEraseWord}
          autoCapitalize="characters"
          placeholder="Type ERASE"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Type ERASE to confirm"
          style={{
            minHeight: 50,
            borderRadius: 14,
            backgroundColor: t.bg,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 14,
            fontSize: 17,
            color: t.ink
          }}
        />
        {eraseAuthMsg ? <Banner kind="warn" body={eraseAuthMsg} /> : null}
        <ActionButton
          label="Erase all data"
          variant="danger"
          disabled={eraseWord.trim().toUpperCase() !== "ERASE"}
          onPress={() => void handleErase()}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={() => setEraseOpen(false)} />
      </SheetModal>
    </ScreenShell>
  );
}

function StatusLine({ label, value, good }: { label: string; value: string; good?: boolean }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, paddingVertical: 2 }}>
      <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink, flex: 1 }}>{label}</Text>
      <Text style={{ fontSize: 13, fontWeight: "700", color: good ? t.safe : t.inkMuted, textAlign: "right", flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  );
}

function SwitchRow({
  label,
  subtitle,
  value,
  onChange
}: {
  label: string;
  subtitle?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  const t = useAppTheme();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={subtitle ? `${label}. ${subtitle}` : label}
      accessibilityState={{ checked: value }}
      style={({ pressed }) => ({
        minHeight: 52,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingVertical: 6,
        opacity: pressed ? 0.78 : 1
      })}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>{label}</Text>
        {subtitle ? <Text style={{ fontSize: 13, color: t.inkMuted }}>{subtitle}</Text> : null}
      </View>
      <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants">
        <Switch
          value={value}
          onValueChange={onChange}
          accessible={false}
          importantForAccessibility="no"
          trackColor={{ false: t.switchTrackOff, true: t.switchTrackOn }}
          thumbColor={value ? t.switchThumbOn : t.switchThumbOff}
        />
      </View>
    </Pressable>
  );
}

export function SetParentPinView({
  onSaved,
  onBack,
  enableChildModeAfter = true
}: {
  onSaved: () => void;
  onBack: () => void;
  enableChildModeAfter?: boolean;
}) {
  const t = useAppTheme();
  const { setParentPin, setChildMode } = useFamilyOtp();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setError(null);
    if (!/^\d{4}$/.test(pin)) {
      setError("Enter a 4-digit PIN.");
      return;
    }
    if (pin !== confirm) {
      setError("PINs don’t match.");
      return;
    }
    await setParentPin(pin);
    if (enableChildModeAfter) await setChildMode(true);
    onSaved();
  };

  return (
    <ScreenShell
      title={enableChildModeAfter ? "Set a Settings PIN" : "Change Settings PIN"}
      onBack={onBack}
      footer={
        <ActionButton
          label={enableChildModeAfter ? "Turn on Limited access mode" : "Save new PIN"}
          variant="primary"
          onPress={() => void save()}
        />
      }
    >
      <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
        This 4-digit PIN keeps Settings locked while Limited access mode is turned on.
      </Text>
      <TextInput
        value={pin}
        onChangeText={setPin}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        placeholder="4-digit PIN"
        placeholderTextColor={t.inkSubtle}
        accessibilityLabel="New 4-digit PIN"
        style={{
          minHeight: 54,
          borderRadius: 16,
          backgroundColor: t.surface,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
          paddingHorizontal: 16,
          fontSize: 22,
          color: t.ink
        }}
      />
      <TextInput
        value={confirm}
        onChangeText={setConfirm}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        placeholder="Confirm PIN"
        placeholderTextColor={t.inkSubtle}
        accessibilityLabel="Confirm 4-digit PIN"
        style={{
          minHeight: 54,
          borderRadius: 16,
          backgroundColor: t.surface,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
          paddingHorizontal: 16,
          fontSize: 22,
          color: t.ink
        }}
      />
      {error ? <Banner kind="warn" body={error} /> : null}
    </ScreenShell>
  );
}

export function ParentPinGateView({
  mockAuthResult,
  onUnlocked,
  onBack
}: {
  mockAuthResult?: DeviceAuthResult;
  onUnlocked: () => void;
  onBack: () => void;
}) {
  const t = useAppTheme();
  const { checkParentPin } = useFamilyOtp();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const busyRef = useRef(false);

  const check = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      const res = await checkParentPin(pin);
      if (res.ok) onUnlocked();
      else {
        setPin("");
        setError(
          res.lockoutSeconds > 0
            ? `Wrong PIN. Wait ${res.lockoutSeconds} seconds and try again.`
            : "Wrong PIN. Try again."
        );
      }
    } finally {
      busyRef.current = false;
    }
  };

  const unlockWithDevice = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      const res = await requireDeviceAuth("Unlock Family OTP Settings", mockAuthResult);
      if (res === "authenticated") onUnlocked();
      else if (res === "no-passcode") {
        setError("No phone passcode is set. Set one in your phone’s Settings to use unlock recovery.");
      } else {
        setError("Unlock canceled.");
      }
    } finally {
      busyRef.current = false;
    }
  };

  return (
    <ScreenShell
      title="Unlock Settings"
      onBack={onBack}
      footer={
        <>
          <ActionButton label="Unlock" variant="primary" onPress={() => void check()} />
          <ActionButton
            label="Forgot PIN? Unlock with Face ID / passcode"
            icon="lock"
            variant="secondary"
            onPress={() => void unlockWithDevice()}
          />
        </>
      }
    >
      <Text style={{ fontSize: 16, color: t.inkMuted }}>
        Enter your 4-digit Settings PIN to continue.
      </Text>
      <TextInput
        value={pin}
        onChangeText={setPin}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        autoFocus
        placeholder="4-digit PIN"
        placeholderTextColor={t.inkSubtle}
        accessibilityLabel="Enter 4-digit PIN"
        style={{
          minHeight: 56,
          borderRadius: 16,
          backgroundColor: t.surface,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
          paddingHorizontal: 16,
          fontSize: 24,
          color: t.ink
        }}
      />
      {error ? <Banner kind="warn" body={error} /> : null}
    </ScreenShell>
  );
}

export function ClockCheckView({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  const { nowSec } = useFamilyOtp();
  const now = new Date(nowSec * 1000);
  const offsetMin = -now.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const hh = String(Math.floor(Math.abs(offsetMin) / 60)).padStart(2, "0");
  const mm = String(Math.abs(offsetMin) % 60).padStart(2, "0");
  return (
    <ScreenShell
      title="Clock check"
      onBack={onBack}
      footer={
        <ActionButton
          label="Open phone Settings"
          icon="settings"
          variant="secondary"
          onPress={() => {
            if (Platform.OS !== "web") void Linking.openSettings();
          }}
        />
      }
    >
      <Card>
        <Text style={{ fontSize: 14, fontWeight: "700", color: t.inkSubtle }}>LOCAL TIME</Text>
        <Text style={{ fontSize: 26, fontWeight: "800", color: t.ink, fontVariant: ["tabular-nums"] }}>
          {now.toLocaleTimeString()}
        </Text>
        <Text style={{ fontSize: 14, fontWeight: "700", color: t.inkSubtle, marginTop: 6 }}>UTC</Text>
        <Text style={{ fontSize: 20, fontWeight: "700", color: t.ink, fontVariant: ["tabular-nums"] }}>
          {now.toISOString().slice(11, 19)} UTC ({sign}{hh}:{mm})
        </Text>
      </Card>
      <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
        Family OTP works completely offline, so it can’t verify your clock against the internet. Turn on “Set Automatically” in your phone’s Date & Time settings if codes stop matching someone you trust.
      </Text>
    </ScreenShell>
  );
}

export function KidSafetyGuideView({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  return (
    <ScreenShell title="Safety guide" onBack={onBack}>
      <Banner
        kind="warn"
        title="Calls, video, and texts only"
        body="Never use Family OTP for school pickups or strangers in person (Kidpower safety principle)."
      />
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>What this stops</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          Voice clones, deepfake video calls, and direct reflection attacks (“prove it’s you first!”). Each person has their own isolated key, so nobody can pretend to be you to someone else.
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>Make it a normal habit</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          Use codes on ordinary calls, not just emergencies. That way asking never feels rude and problems show up early. Whoever called goes first: if you call someone, offer right away — “Hi, it’s me, want my code?”
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>What this cannot stop</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          • Relayed codes: if a scammer calls your real friend at the same moment and repeats their live code to you, it will match.{"\n"}
          • Someone being forced: if someone is pressured into reading their code out loud, the code will still match.{"\n"}
          • Unlocked or stolen phones: anyone holding an unlocked phone can view codes unless protected by Face ID, fingerprint, or a passcode.{"\n\n"}
          If a call involves money, passwords, or secrecy, hang up and call back on the number you already have.
        </Text>
      </Card>
    </ScreenShell>
  );
}

export function TermsView({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  return (
    <ScreenShell title="Terms of Use" onBack={onBack}>
      <Text style={{ fontSize: 13, color: t.inkSubtle }}>
        Effective December 28, 2026
      </Text>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>Not proof of identity or safety</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          A matching code only shows that a device holding a shared key produced that code for that time window. It is not proof of someone’s identity, intent, or safety, and Family OTP cannot stop every scam or unauthorized access.
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>Known security limits &amp; assumption of risk</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          Family OTP cannot stop relayed codes, coercion, someone being tricked into reading a code aloud, unlocked, stolen, or compromised devices, shared-group leaks, or drifted phone clocks. Always hang up and call back on a number you already saved before sending money, buying gift cards, or sharing passwords or private information.
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>Children, elders &amp; physical safety</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          Family OTP is for phone calls, video chats, and texts only — never use it for school pickups, emergencies, or strangers in person. If you set up Family OTP or Limited access mode for a child or dependent, you confirm you are their parent or legal guardian and are responsible for configuring and supervising its use.
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>No warranty &amp; limitation of liability</Text>
        <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkMuted }}>
          Family OTP is provided “AS IS” and “AS AVAILABLE,” without warranties of any kind, express or implied, including merchantability, fitness for a particular purpose, or non-infringement. To the maximum extent permitted by applicable law, the authors, maintainers, and contributors are not liable for any direct, indirect, incidental, special, consequential, or punitive damages, fraud losses, or unauthorized access arising out of your use of or inability to use the app. Licensed under GNU AGPLv3 (AGPL-3.0-only).
        </Text>
      </Card>
    </ScreenShell>
  );
}

export function PrivacyInfoView({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  return (
    <ScreenShell title="Privacy promise" onBack={onBack}>
      <Card>
        <Text style={{ fontSize: 18, fontWeight: "800", color: t.ink }}>Offline by construction</Text>
        <Text style={{ fontSize: 15, lineHeight: 23, color: t.inkMuted }}>
          • Zero accounts, zero servers, zero cloud sync.{"\n"}
          • Zero analytics, zero ads, zero tracking SDKs.{"\n"}
          • 1-on-1 pairing QR codes and 4 sentences never contain your secret key (two-way X25519).{"\n"}
          • Optional shared group invites carry a 10-minute time-masked group secret for convenience — rotate a group code if an invite leaks.{"\n"}
          • Android release builds strip the INTERNET permission entirely.{"\n"}
          • Contact photos are picked one at a time — Family OTP never reads your address book.{"\n"}
          • Local metadata and photos are excluded from iCloud and Android backups.
        </Text>
      </Card>
      <Card>
        <Text style={{ fontSize: 17, fontWeight: "800", color: t.ink }}>Open-source software</Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: t.inkMuted }}>
          Built with React Native, Expo, @noble/hashes, @noble/curves, react-native-svg, and qrcode (MIT / ISC licenses).
        </Text>
      </Card>
    </ScreenShell>
  );
}
