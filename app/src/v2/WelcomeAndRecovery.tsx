import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAppTheme } from "../design/theme";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { ActionButton, Banner, Card, ScreenShell } from "../ui/controls";
import { AppIcon } from "../ui/icons";

/** Single calm welcome screen — zero explanation slides, zero "what do they call you?" (C1, C11, S5). */
export function WelcomeView({
  onAddSomeone,
  onMoveOldPhone,
  onPractice,
  onOpenTerms
}: {
  onAddSomeone: () => void;
  onMoveOldPhone: () => void;
  onPractice: () => void;
  onOpenTerms?: () => void;
}) {
  const t = useAppTheme();
  return (
    <ScreenShell
      footer={
        <>
          <ActionButton label="Add someone" icon="plus" variant="primary" onPress={onAddSomeone} />
          <ActionButton label="Move from old phone" icon="phone" variant="secondary" onPress={onMoveOldPhone} />
          <ActionButton label="Try a practice call" variant="ghost" onPress={onPractice} />
          {onOpenTerms ? (
            <Pressable
              accessibilityRole="link"
              onPress={onOpenTerms}
              style={{ paddingVertical: 4, alignItems: "center" }}
            >
              <Text style={{ fontSize: 12, color: t.inkSubtle, textAlign: "center" }}>
                By using Family OTP, you agree to the{" "}
                <Text style={{ textDecorationLine: "underline", color: t.inkMuted }}>Terms &amp; disclaimer</Text>.
              </Text>
            </Pressable>
          ) : null}
        </>
      }
    >
      <View style={{ flex: 1, justifyContent: "center", gap: 22, paddingVertical: 32 }}>
        <View
          style={{
            width: 84,
            height: 84,
            borderRadius: 26,
            backgroundColor: t.surfaceMuted,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.border
          }}
        >
          <AppIcon name="shield" size={44} color={t.ink} />
        </View>
        <View style={{ gap: 12 }}>
          <Text
            accessibilityRole="header"
            style={{ fontSize: 38, lineHeight: 42, fontWeight: "800", letterSpacing: -0.9, color: t.ink }}
          >
            Is it really them?
          </Text>
          <Text style={{ fontSize: 19, lineHeight: 27, color: t.inkMuted }}>
            Scammers can copy a voice. They don’t have the code on your friend’s, coworker’s, or family member’s phone.
          </Text>
          <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkSubtle }}>
            For calls, video, and texts — never strangers in person. No account. Works offline.
          </Text>
        </View>
      </View>
    </ScreenShell>
  );
}

export function OpeningScreen() {
  const t = useAppTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: "center", justifyContent: "center", gap: 14 }}>
      <AppIcon name="shield" size={40} color={t.ink} />
      <Text style={{ fontSize: 17, fontWeight: "600", color: t.inkMuted }}>Opening Family OTP…</Text>
    </View>
  );
}

export function GhostKeychainScreen({
  onKeep,
  onErase
}: {
  onKeep: () => void;
  onErase: () => void;
}) {
  const t = useAppTheme();
  return (
    <ScreenShell
      title="Saved codes found"
      footer={
        <>
          <ActionButton label="Erase and start fresh" variant="primary" onPress={onErase} />
          <ActionButton label="Keep old keys anyway" variant="secondary" onPress={onKeep} />
        </>
      }
    >
      <Banner
        kind="warn"
        title="Found old keys from before reinstalling"
        body="When the app was removed, contact names and settings were erased with it, so those old keys can no longer be matched to anyone on your list."
      />
      <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
        The cleanest fix is to erase them and add people again.
      </Text>
    </ScreenShell>
  );
}

export function MissingKeysScreen({
  names,
  onMove,
  onErase
}: {
  names: string[];
  onMove: () => void;
  onErase: () => void;
}) {
  const t = useAppTheme();
  return (
    <ScreenShell
      title="Codes didn’t transfer"
      footer={
        <>
          <ActionButton label="Move from my old phone" icon="phone" variant="primary" onPress={onMove} />
          <ActionButton label="Erase and start fresh" variant="danger" onPress={onErase} />
        </>
      }
    >
      <Banner
        kind="warn"
        title="Your saved people are here, but their keys aren’t"
        body="Keys stay locked to the phone that made them. If you still have your old phone, move everyone over now. Otherwise, erase and add people again."
      />
      {names.length > 0 ? (
        <Card>
          <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink }}>Affected entries</Text>
          <Text style={{ fontSize: 15, color: t.inkMuted, lineHeight: 22 }}>{names.join(", ")}</Text>
        </Card>
      ) : null}
    </ScreenShell>
  );
}

export function AppLockGate({
  mockAuthResult,
  onUnlocked
}: {
  mockAuthResult?: DeviceAuthResult;
  onUnlocked: () => void;
}) {
  const t = useAppTheme();
  const [error, setError] = useState<string | null>(null);
  const unlock = async () => {
    setError(null);
    const res = await requireDeviceAuth("Unlock Family OTP", mockAuthResult);
    if (res === "authenticated") onUnlocked();
    else if (res === "no-passcode") {
      // Never lock a user permanently out if they later disabled their OS passcode.
      onUnlocked();
    } else {
      setError("Could not unlock. Try again.");
    }
  };
  return (
    <ScreenShell footer={<ActionButton label="Unlock" icon="lock" variant="primary" onPress={() => void unlock()} />}>
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16 }}>
        <View
          style={{
            width: 80,
            height: 80,
            borderRadius: 40,
            backgroundColor: t.accentSoft,
            alignItems: "center",
            justifyContent: "center"
          }}
        >
          <AppIcon name="lock" size={38} color={t.ink} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "800", color: t.ink, textAlign: "center" }}>
          Family OTP is locked
        </Text>
        <Text style={{ fontSize: 16, color: t.inkMuted, textAlign: "center" }}>
          Use your face, fingerprint, or phone passcode to open your list.
        </Text>
        {error ? <Banner kind="warn" body={error} /> : null}
      </View>
    </ScreenShell>
  );
}
