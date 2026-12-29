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
  const body = { fontSize: 15, lineHeight: 22, color: t.inkMuted };
  const heading = { fontSize: 17, fontWeight: "800" as const, color: t.ink };
  const strong = { fontWeight: "700" as const, color: t.ink };
  return (
    <ScreenShell title="Terms of Use" onBack={onBack}>
      <Text style={{ fontSize: 13, lineHeight: 19, color: t.inkSubtle }}>
        Effective December 29, 2026 · Published by Corporate Shill LLC · Online mirror: https://familyotp.com/terms
      </Text>
      <Text style={body}>
        Please read these Terms of Use carefully before using Family OTP. By checking the agreement boxes in the app or otherwise accessing or using Family OTP, you agree to be bound by these Terms and our Privacy Policy.
      </Text>

      <Card>
        <Text style={heading}>1. Acceptance of Terms and eligibility</Text>
        <Text style={body}>
          You must be at least <Text style={strong}>18 years old</Text> (or the age of majority in your jurisdiction) to accept these Terms independently. If Family OTP is installed or used by a person under 18, a <Text style={strong}>parent or legal guardian</Text> must review, accept these Terms on the minor’s behalf, configure the app (such as Limited access mode), and supervise its use. If you do not agree to these Terms, do not use Family OTP.
        </Text>
        <Text style={body}>
          When we materially update these Terms or the Privacy Policy, the app increments its required policy version and prompts users to review and re-confirm agreement before continuing.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>2. Nature of Family OTP and security limitations</Text>
        <Text style={body}>
          Family OTP is a free, offline utility designed to serve as <Text style={strong}>one supplemental layer of verification</Text>. A matching code indicates only that a device possessing a shared cryptographic key generated that code for a given time window. <Text style={strong}>A matching code does not guarantee anyone’s identity, authority, intent, honesty, or safety.</Text>
        </Text>
        <Text style={body}>
          You expressly acknowledge and understand that Family OTP <Text style={strong}>cannot stop or detect</Text>:
        </Text>
        <Text style={body}>
          • <Text style={strong}>Relayed codes:</Text> An attacker calling a trusted contact simultaneously, obtaining their live code, and repeating it to you;{"\n"}
          • <Text style={strong}>Coercion or social engineering:</Text> Someone being forced, threatened, or tricked into reading their code aloud;{"\n"}
          • <Text style={strong}>Compromised, unlocked, or stolen devices:</Text> Malware, spyware, screen-monitoring software, OS vulnerabilities, or anyone with physical access to an unlocked device;{"\n"}
          • <Text style={strong}>Shared group code exposure:</Text> Shared group codes use one shared key visible to all members of that group and are inherently less secure than isolated 1-on-1 keys; forwarded or saved 10-minute group invites can be exploited by a determined attacker who knows when the invite was sent;{"\n"}
          • <Text style={strong}>Historical message checks:</Text> Timestamped codes copied into texts or emails are not cryptographically bound to the message text and can be copied from older communications;{"\n"}
          • <Text style={strong}>Clock drift or pairing interception:</Text> Incorrect device clocks can cause valid codes to fail, and skipping the optional 6-word safety check during remote pairing leaves key swaps undetected;{"\n"}
          • <Text style={strong}>Data loss:</Text> Because cloud backups are disabled by design, losing or wiping a device without transferring keys or saving paper backups permanently removes those keys.
        </Text>
        <Text style={body}>
          For additional plain-English examples, see Limitations of Family OTP at https://familyotp.com/limitations.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>3. Assumption of risk and your responsibilities</Text>
        <Text style={body}>
          You use Family OTP entirely <Text style={strong}>at your own risk</Text> and remain solely responsible for every decision and action you take based on a matching or non-matching code, including financial transfers, gift card purchases, password resets, or disclosures of sensitive information.
        </Text>
        <Text style={body}>You agree to:</Text>
        <Text style={body}>
          • Independently hang up and call back on a previously known, trusted phone number before acting on urgent requests involving money, passwords, secrecy, or emergencies;{"\n"}
          • Keep your device protected by a passcode, Face ID, or fingerprint lock, and keep your operating system and automatic date/time settings up to date;{"\n"}
          • Use isolated 1-on-1 contacts rather than shared group codes for high-stakes verification; and{"\n"}
          • Use the app only in compliance with applicable local, state, national, and international laws.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>4. No physical safety, school pickup, or emergency use</Text>
        <Text style={body}>
          Family OTP is intended solely for <Text style={strong}>phone calls, video chats, and text/email messages</Text>. It is <Text style={strong}>not</Text> designed or approved for — and must never be relied upon for — in-person stranger verification, school pickups, childcare custody exchanges, medical or life-safety emergencies, or critical infrastructure. In any emergency, contact local emergency services directly.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>5. Open-source license and intellectual property</Text>
        <Text style={body}>
          The Family OTP application source code is licensed under the <Text style={strong}>GNU Affero General Public License v3.0 (AGPL-3.0-only)</Text> and available for inspection at https://github.com/funkhouserw/familyotp-public. Nothing in these Terms restricts your rights under the AGPL-3.0-only license with respect to the source code. “Family OTP” branding, icons, and website materials remain the property of their respective owners.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>6. Disclaimer of warranties</Text>
        <Text style={body}>
          TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, FAMILY OTP (INCLUDING THE APP, WEBSITE, SOURCE CODE, DOCUMENTATION, AND ALL UPDATES) IS PROVIDED <Text style={strong}>“AS IS”</Text> AND <Text style={strong}>“AS AVAILABLE,”</Text> WITH ALL FAULTS AND WITHOUT WARRANTY OF ANY KIND, EXPRESS, IMPLIED, OR STATUTORY. THE PUBLISHERS, AUTHORS, MAINTAINERS, AND CONTRIBUTORS EXPRESSLY DISCLAIM ALL WARRANTIES, INCLUDING BUT NOT LIMITED TO IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, TITLE, NON-INFRINGEMENT, ACCURACY, RELIABILITY, SECURITY, AND UNINTERRUPTED OR ERROR-FREE OPERATION. NO ORAL OR WRITTEN INFORMATION OR ADVICE GIVEN BY US SHALL CREATE A WARRANTY.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>7. Limitation of liability</Text>
        <Text style={body}>
          TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, IN NO EVENT SHALL CORPORATE SHILL LLC, ITS OWNERS, AFFILIATES, AUTHORS, MAINTAINERS, OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, EXEMPLARY, OR PUNITIVE DAMAGES WHATSOEVER — INCLUDING, WITHOUT LIMITATION, DAMAGES FOR FINANCIAL LOSS, FRAUD, SCAMS, IMPERSONATION, IDENTITY THEFT, UNAUTHORIZED ACCESS, COMPROMISED OR LOST KEYS, DATA LOSS, PERSONAL INJURY, OR EMOTIONAL DISTRESS — ARISING OUT OF OR RELATED TO YOUR USE OF, RELIANCE UPON, OR INABILITY TO USE FAMILY OTP, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGES AND REGARDLESS OF THE LEGAL THEORY (CONTRACT, TORT, NEGLIGENCE, STRICT LIABILITY, OR OTHERWISE).
        </Text>
        <Text style={body}>
          BECAUSE FAMILY OTP IS PROVIDED FREE OF CHARGE, TO THE FULLEST EXTENT PERMITTED BY LAW OUR TOTAL AGGREGATE LIABILITY FOR ALL CLAIMS RELATING TO FAMILY OTP SHALL NOT EXCEED <Text style={strong}>ZERO U.S. DOLLARS ($0.00)</Text> (OR THE MINIMUM AMOUNT REQUIRED BY APPLICABLE LAW WHERE A $0 CAP IS NOT ENFORCEABLE). SOME JURISDICTIONS DO NOT ALLOW CERTAIN WARRANTY DISCLAIMERS OR LIABILITY LIMITATIONS; IN THOSE JURISDICTIONS, OUR LIABILITY IS LIMITED TO THE GREATEST EXTENT PERMITTED BY LAW.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>8. Indemnification</Text>
        <Text style={body}>
          To the extent permitted by applicable law, you agree to indemnify, defend, and hold harmless Corporate Shill LLC, its owners, authors, maintainers, and contributors from and against any third-party claims, damages, losses, liabilities, and expenses (including reasonable attorneys’ fees) arising out of your misuse of Family OTP, your breach of these Terms, or your violation of any law or third-party right.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>9. Governing law, severability, and entire agreement</Text>
        <Text style={body}>
          These Terms are governed by the laws of the United States and the State of Wyoming (without regard to conflict-of-law principles), except where mandatory consumer-protection laws of your residence apply. If any provision of these Terms is held unenforceable or invalid, that provision will be enforced to the maximum extent permissible and the remaining provisions will stay in full force and effect. Failure to enforce any right does not waive that right. These Terms, together with the Privacy Policy and the AGPL-3.0-only license (as to source code), constitute the entire agreement regarding your use of Family OTP.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>10. Changes to these Terms and contact</Text>
        <Text style={body}>
          We may revise these Terms from time to time by posting an updated version at https://familyotp.com/terms with a new effective date and updating the in-app version gate so users are asked to re-accept before continuing.
        </Text>
        <Text style={body}>
          <Text style={strong}>Questions:</Text> support@familyotp.com{"\n"}
          <Text style={strong}>Security reports:</Text> security@familyotp.com
        </Text>
      </Card>
    </ScreenShell>
  );
}

export function PrivacyInfoView({ onBack }: { onBack: () => void }) {
  const t = useAppTheme();
  const body = { fontSize: 15, lineHeight: 22, color: t.inkMuted };
  const heading = { fontSize: 17, fontWeight: "800" as const, color: t.ink };
  const strong = { fontWeight: "700" as const, color: t.ink };
  return (
    <ScreenShell title="Privacy Policy" onBack={onBack}>
      <Text style={{ fontSize: 13, lineHeight: 19, color: t.inkSubtle }}>
        Effective December 29, 2026 · Applies to Family OTP (com.familyotp.app) and familyotp.com · Online mirror: https://familyotp.com/privacy
      </Text>
      <Text style={body}>
        Family OTP is built to operate completely offline. We do not collect, receive, transmit, store on a server, sell, or share any personal information.
      </Text>

      <Card>
        <Text style={heading}>1. Who we are and scope</Text>
        <Text style={body}>
          This Privacy Policy describes how Family OTP — published by Corporate Shill LLC for iOS, iPadOS, and Android (package/bundle identifier com.familyotp.app) and its companion documentation site at https://familyotp.com — handles information.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>2. Information we do not collect</Text>
        <Text style={body}>
          Family OTP contains no accounts, no registration, no backend servers, no cloud database, no analytics or telemetry SDKs, no crash-reporting SDKs, no advertising frameworks, no tracking cookies, and no device fingerprinting. Specifically, we do <Text style={strong}>not</Text> collect or receive:
        </Text>
        <Text style={body}>
          • Names, email addresses, phone numbers, or contact lists;{"\n"}
          • Cryptographic keys, pairing codes, verification codes, or backup phrases;{"\n"}
          • Photos, camera frames, or audio/video recordings;{"\n"}
          • Location data, IP addresses from app usage, advertising IDs, or usage diagnostics;{"\n"}
          • Information about who you communicate with, how often you check codes, or when the app is opened.
        </Text>
        <Text style={body}>
          Because no personal data is transmitted to us, we do not sell, rent, trade, or share personal data with any third party for any purpose.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>3. How data stays on your device</Text>
        <Text style={body}>
          All information you enter into Family OTP remains exclusively on your physical device:
        </Text>
        <Text style={body}>
          • <Text style={strong}>Pairing secrets:</Text> Generated locally on the paired devices using ephemeral X25519 key agreement and stored in hardware-backed, device-only secure storage (iOS Keychain with WHEN_UNLOCKED_THIS_DEVICE_ONLY; Android Keystore via expo-secure-store).{"\n"}
          • <Text style={strong}>Local app metadata:</Text> Display names, group names, accessibility settings, failure counters, and Terms acceptance timestamps are stored in a local on-device SQLite database.{"\n"}
          • <Text style={strong}>Optional contact photos:</Text> If you manually assign a photo to a contact, only that single chosen copy is stored inside the app’s private local directory.{"\n"}
          • <Text style={strong}>Cloud backups disabled:</Text> Android sets android:allowBackup="false", and iOS Keychain items are restricted to the device only so keys do not transfer through iCloud Backup or cloud restore.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>4. Device permissions and exact purpose</Text>
        <Text style={body}>
          • <Text style={strong}>Camera (optional):</Text> Used solely inside the app to scan Family OTP QR codes in real time on your device. Camera frames are processed in memory and are never recorded, saved, or uploaded.{"\n"}
          • <Text style={strong}>System photo picker (optional):</Text> Used only when you choose a single photo for a contact or select a temporary pairing QR screenshot someone sent you. Family OTP never requests access to your full photo library.{"\n"}
          • <Text style={strong}>Face ID, fingerprint, or device passcode (optional):</Text> Handled solely by iOS or Android to gate viewing your own outgoing codes (My codes), revealing all codes at once, displaying emergency backup phrases, or erasing all data. Family OTP never receives, stores, or transmits biometric data.{"\n"}
          • <Text style={strong}>Android network and sensitive permissions removed:</Text> Release builds for Android explicitly strip INTERNET, ACCESS_NETWORK_STATE, READ_CONTACTS, WRITE_CONTACTS, RECORD_AUDIO, SYSTEM_ALERT_WINDOW, and READ_MEDIA_IMAGES. Family OTP cannot access the internet on Android even if asked.{"\n"}
          • <Text style={strong}>Address book and microphone:</Text> Never requested on iOS, iPadOS, or Android.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>5. Sharing via QR codes, links, and messages</Text>
        <Text style={body}>
          If you choose to tap Share QR, Copy 4 sentences, Copy with time, or share a 10-minute group invite link, the operating system hands that payload to the messaging or email app <Text style={strong}>you</Text> select. Once sent outside Family OTP, that third-party app’s privacy policy governs transmission and storage. 1-on-1 pairing QR codes and sentences contain only a temporary public key (never your shared secret); shared group invites contain a 10-minute time-masked group secret.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>6. User controls and data deletion</Text>
        <Text style={body}>
          You control 100% of your data locally on your device:
        </Text>
        <Text style={body}>
          • Delete an individual person or group at any time from their screen or the ••• menu.{"\n"}
          • Permanently erase all contacts, groups, keys, settings, and photos via <Text style={strong}>Settings → Erase all data</Text> (requires device authentication and typing ERASE).{"\n"}
          • Uninstalling Family OTP removes the app and its local database from your device. (On iOS, reinstalling may surface orphaned Keychain keys; Family OTP prompts you to erase them cleanly.)
        </Text>
        <Text style={body}>
          Because we maintain no servers or accounts, there is no remote data to request, export, or delete from us.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>7. Children’s privacy (COPPA and GDPR-K)</Text>
        <Text style={body}>
          Family OTP is designed to be safe for families, including children, older adults, and shared devices. Because the app collects, stores remotely, or transmits <Text style={strong}>no personal information whatsoever</Text> from any user — including children under 13 (or under 16 in the EEA/UK) — no children’s personal data is collected under COPPA, GDPR-K, or comparable laws. When a parent or legal guardian enables Limited access mode, they configure contacts locally and lock Settings behind a local 4-digit PIN.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>8. App stores, operating systems, and website hosting</Text>
        <Text style={body}>
          • <Text style={strong}>Apple App Store and Google Play Store:</Text> When you download or update Family OTP, Apple or Google may collect purchase, download, or OS-level crash/diagnostic metrics according to your device settings and their own privacy policies. We do not receive personally identifiable data from those stores.{"\n"}
          • <Text style={strong}>Website (familyotp.com):</Text> Our static website uses no cookies, no analytics scripts, no advertising pixels, and no third-party embeds. It is hosted on Vercel, which processes standard technical HTTP request data (such as IP address and user-agent headers) solely to deliver web pages and maintain security.{"\n"}
          • <Text style={strong}>Email inquiries:</Text> If you email support@familyotp.com or security@familyotp.com, we use your email address and message solely to reply to your inquiry and do not add you to marketing lists or sell your contact information.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>9. Regional privacy rights (CCPA/CPRA, GDPR, UK GDPR)</Text>
        <Text style={body}>
          If you reside in California, other US states with consumer privacy laws, the European Economic Area, the United Kingdom, or similar jurisdictions, you may have rights to access, correct, delete, or restrict processing of personal information, and to opt out of the sale or sharing of personal information. Because Family OTP collects, sells, and shares <Text style={strong}>zero</Text> personal data on any server, there is no stored profile to access, export, or opt out of. All local data can be inspected, edited, or erased directly on your device at any time.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>10. Open-source verification</Text>
        <Text style={body}>
          You do not have to take our word for it. The source code for Family OTP is published for public audit under the GNU AGPLv3 license (AGPL-3.0-only) at https://github.com/funkhouserw/familyotp-public.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>11. Changes to this Privacy Policy</Text>
        <Text style={body}>
          If we materially update this Privacy Policy, we will post the revised version at https://familyotp.com/privacy with a new effective date and bump the in-app policy version so users are prompted to review and re-accept the updated policy and Terms of Use before continuing.
        </Text>
      </Card>

      <Card>
        <Text style={heading}>12. Contact us</Text>
        <Text style={body}>
          <Text style={strong}>General &amp; privacy questions:</Text> support@familyotp.com{"\n"}
          <Text style={strong}>Security disclosures:</Text> security@familyotp.com{"\n"}
          <Text style={strong}>Terms of Use:</Text> https://familyotp.com/terms
        </Text>
      </Card>

      <Card>
        <Text style={heading}>Open-source libraries</Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: t.inkMuted }}>
          Built with React Native, Expo, @noble/hashes, @noble/curves, react-native-svg, and qrcode (MIT / ISC licenses).
        </Text>
      </Card>
    </ScreenShell>
  );
}
