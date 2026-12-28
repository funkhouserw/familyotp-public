import React, { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useAppTheme } from "../design/theme";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { ActionButton, Banner, Card, ScreenShell } from "../ui/controls";
import { AppIcon, type AppIconName } from "../ui/icons";

interface TourSlide {
  icon: AppIconName;
  title: string;
  body: string;
  note?: string;
  warn?: string;
}

const TOUR_SLIDES: TourSlide[] = [
  {
    icon: "plus",
    title: "Add codes with friends & family",
    body: "Swap a temporary QR code (in person or as a shared image) or 4 silly sentences. Each person gets their own unique secret on your phones — no account, no cloud, completely offline.",
    note: "Pick numbers, words, or colors & shapes, and choose how often they change."
  },
  {
    icon: "shield",
    title: "Confirm it’s really them",
    body: "Whoever called goes first. When someone calls, tap their name to check their code. When you call them, tap My codes (unlocks once per session) to read yours.",
    note: "Works for phone calls, video calls, Zoom, and timestamped texts or emails."
  },
  {
    icon: "group",
    title: "Works with groups too",
    body: "Turn on one shared cycling code for a family chat or friend group. Tap ••• on any group to invite people with a 10-minute QR or link, check an older code, or rotate it.",
    warn: "Group codes are less secure than 1-on-1 codes because everyone in the group shares one key. Use 1-on-1 codes for money or high-stakes calls."
  },
  {
    icon: "lock",
    title: "Limited access & Hidden mode",
    body: "Turn on Limited access mode in Settings for kids, older relatives, or anyone who wants big photo buttons with Settings locked behind a 4-digit PIN. Turn on Hidden mode if you’d rather type what a caller says before seeing their code.",
    note: "For calls, video, and texts only — never strangers in person."
  }
];

function IntroTour({
  mode,
  initialStep = 0,
  isTermsUpdate = false,
  onAcceptTerms,
  onPractice,
  onOpenTerms,
  onOpenPrivacy,
  onBack
}: {
  mode: "welcome" | "help";
  initialStep?: number;
  isTermsUpdate?: boolean;
  onAcceptTerms?: () => void;
  onPractice: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onBack?: () => void;
}) {
  const t = useAppTheme();
  const [step, setStep] = useState(Math.max(0, Math.min(4, initialStep)));
  const [riskAgreed, setRiskAgreed] = useState(false);
  const [termsAgreed, setTermsAgreed] = useState(false);
  const canContinue = riskAgreed && termsAgreed;
  const total = 5;
  const isLast = step === total - 1;
  const slide = isLast
    ? {
        icon: "key" as AppIconName,
        title: mode === "welcome" ? "Before you start" : "That’s the basics",
        body:
          mode === "welcome"
            ? isTermsUpdate
              ? "We updated our Terms of Use or Privacy Policy. Please review and confirm before continuing."
              : "Family OTP is a free, offline tool — please review these limits before using it."
            : "You can revisit this guide anytime from Settings, or try a safe practice call to rehearse before a real call."
      }
    : TOUR_SLIDES[step];

  return (
    <ScreenShell
      onBack={mode === "help" ? onBack : undefined}
      title={mode === "help" ? "How it works" : undefined}
      headerRight={
        mode === "welcome" && !isLast ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Skip intro to Terms and Privacy"
            onPress={() => setStep(total - 1)}
            style={({ pressed }) => ({
              minHeight: 44,
              justifyContent: "center",
              paddingHorizontal: 14,
              borderRadius: 999,
              opacity: pressed ? 0.65 : 1
            })}
          >
            <Text style={{ fontSize: 16, fontWeight: "700", color: t.inkMuted }}>Skip</Text>
          </Pressable>
        ) : undefined
      }
      footer={
        isLast ? (
          mode === "welcome" ? (
            <>
              <ActionButton
                label="I agree & continue"
                icon="ok"
                variant="primary"
                disabled={!canContinue}
                onPress={onAcceptTerms ?? (() => undefined)}
              />
              {initialStep < total - 1 ? (
                <ActionButton label="Back" variant="secondary" onPress={() => setStep(step - 1)} />
              ) : null}
            </>
          ) : (
            <>
              <ActionButton label="Done" variant="primary" onPress={onBack ?? (() => undefined)} />
              <ActionButton label="Try a practice call" variant="secondary" onPress={onPractice} />
              <ActionButton label="Back" variant="ghost" onPress={() => setStep(step - 1)} />
            </>
          )
        ) : (
          <>
            <ActionButton label="Next" variant="primary" onPress={() => setStep(step + 1)} />
            {step > 0 ? (
              <ActionButton label="Back" variant="secondary" onPress={() => setStep(step - 1)} />
            ) : null}
          </>
        )
      }
    >
      <View style={{ flex: 1, justifyContent: "center", gap: 18, paddingVertical: 12 }}>
        {/* Progress indicator */}
        {!(mode === "welcome" && initialStep >= total - 1) ? (
          <View
            accessible
            accessibilityLabel={`Step ${step + 1} of ${total}`}
            style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {Array.from({ length: total }).map((_, idx) => {
                const active = idx === step;
                return (
                  <View
                    key={idx}
                    style={{
                      width: active ? 24 : 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: active ? t.ink : t.borderStrong
                    }}
                  />
                );
              })}
            </View>
            <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, fontVariant: ["tabular-nums"] }}>
              {step + 1} / {total}
            </Text>
          </View>
        ) : null}

        <Card style={{ gap: 16, paddingVertical: 24, paddingHorizontal: 20 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 20,
              backgroundColor: t.surfaceMuted,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: t.isHighContrast ? 2 : 1,
              borderColor: t.isHighContrast ? t.borderStrong : t.border
            }}
          >
            <AppIcon name={slide.icon} size={32} color={t.ink} />
          </View>

          <View style={{ gap: 10 }}>
            <Text
              accessibilityRole="header"
              style={{ fontSize: 28, lineHeight: 33, fontWeight: "800", letterSpacing: -0.6, color: t.ink }}
            >
              {slide.title}
            </Text>
            <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
              {slide.body}
            </Text>
            {"note" in slide && slide.note ? (
              <Text style={{ fontSize: 15, lineHeight: 22, color: t.inkSubtle }}>
                {slide.note}
              </Text>
            ) : null}
          </View>

          {"warn" in slide && slide.warn ? (
            <Banner kind="warn" body={slide.warn} />
          ) : null}

          {mode === "welcome" && isLast ? (
            <View style={{ gap: 14 }}>
              <Text style={{ fontSize: 14, lineHeight: 21, color: t.inkMuted }}>
                • A matching code only shows a device with the shared key generated it — not proof of identity, intent, or safety.{"\n"}
                • Cannot stop relayed calls, coercion, unlocked/stolen phones, or shared-group leaks. Always call back on a known number before sending money or sensitive info.{"\n"}
                • For calls, video, and texts only — never use for school pickups or strangers in person.{"\n"}
                • 100% offline with zero data collected, provided “as is” without warranties.
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
                {onOpenTerms ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={onOpenTerms}
                    style={{ minHeight: 40, justifyContent: "center" }}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, textDecorationLine: "underline" }}>
                      Read Terms of Use
                    </Text>
                  </Pressable>
                ) : null}
                {onOpenPrivacy ? (
                  <Pressable
                    accessibilityRole="link"
                    onPress={onOpenPrivacy}
                    style={{ minHeight: 40, justifyContent: "center" }}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, textDecorationLine: "underline" }}>
                      Read Privacy Policy
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={{ height: 1, backgroundColor: t.border }} />

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: riskAgreed }}
                onPress={() => setRiskAgreed((prev) => !prev)}
                style={({ pressed }) => ({
                  minHeight: 52,
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 12,
                  paddingVertical: 4,
                  opacity: pressed ? 0.78 : 1
                })}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    marginTop: 1,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: riskAgreed ? t.ink : t.borderStrong,
                    backgroundColor: riskAgreed ? t.ink : t.surface,
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  {riskAgreed ? <AppIcon name="ok" size={16} color={t.bg} strokeWidth={3} /> : null}
                </View>
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: t.ink }}>
                  I understand that Family OTP is just one layer of security and does not guarantee anyone’s identity, safety, or protection against scams. I am using it at my own risk.
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: termsAgreed }}
                onPress={() => setTermsAgreed((prev) => !prev)}
                style={({ pressed }) => ({
                  minHeight: 52,
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 12,
                  paddingVertical: 4,
                  opacity: pressed ? 0.78 : 1
                })}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    marginTop: 1,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: termsAgreed ? t.ink : t.borderStrong,
                    backgroundColor: termsAgreed ? t.ink : t.surface,
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  {termsAgreed ? <AppIcon name="ok" size={16} color={t.bg} strokeWidth={3} /> : null}
                </View>
                <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: t.ink }}>
                  I am at least 18 years old (or a parent/legal guardian agreeing on behalf of a minor), and I have read and agree to the Terms of Use and Privacy Policy.
                </Text>
              </Pressable>
            </View>
          ) : null}
        </Card>
      </View>
    </ScreenShell>
  );
}

/** Optional 5-card welcome tour ending with mandatory one-time Terms & Privacy agreement. */
export function WelcomeView({
  initialStep = 0,
  isTermsUpdate = false,
  onAcceptTerms,
  onPractice,
  onOpenTerms,
  onOpenPrivacy
}: {
  initialStep?: number;
  isTermsUpdate?: boolean;
  onAcceptTerms?: () => void;
  onPractice: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}) {
  return (
    <IntroTour
      mode="welcome"
      initialStep={initialStep}
      isTermsUpdate={isTermsUpdate}
      onAcceptTerms={onAcceptTerms}
      onPractice={onPractice}
      onOpenTerms={onOpenTerms}
      onOpenPrivacy={onOpenPrivacy}
    />
  );
}

/** Reusable 5-card guide reachable anytime from Settings → Tools & help. */
export function HowItWorksView({
  onBack,
  onPractice
}: {
  onBack: () => void;
  onPractice: () => void;
}) {
  return <IntroTour mode="help" onBack={onBack} onPractice={onPractice} />;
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

export function StorageErrorScreen({
  message,
  onRetry,
  onErase
}: {
  message: string;
  onRetry: () => void;
  onErase: () => void;
}) {
  const t = useAppTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);
  return (
    <ScreenShell
      title="Could not open saved data"
      footer={
        <>
          <ActionButton label="Try again" icon="refresh" variant="primary" onPress={onRetry} />
          <ActionButton label="Erase and start fresh" variant="danger" onPress={() => setConfirmOpen(true)} />
        </>
      }
    >
      <Banner kind="stop" title="Saved data could not be read" body={message} />
      <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
        Try reopening first. If the problem keeps happening, you can erase saved data on this phone and add people again.
      </Text>
      {confirmOpen ? (
        <Card>
          <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink }}>
            Confirm erasing everything on this phone?
          </Text>
          <ActionButton
            label="Yes, erase and start fresh"
            variant="danger"
            onPress={() => {
              setConfirmOpen(false);
              onErase();
            }}
          />
          <ActionButton label="Cancel" variant="secondary" onPress={() => setConfirmOpen(false)} />
        </Card>
      ) : null}
    </ScreenShell>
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
