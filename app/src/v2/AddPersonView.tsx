import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Platform, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { QrScannerBox } from "../components/QrScannerBox";
import { RealQrCode } from "../components/RealQrCode";
import { shareQrImageNative } from "../components/shareQrImage";
import { sanitizeDisplayName, timingSafeEqual, wipeBytes } from "../core/encoding";
import {
  ALLOWED_PERIODS,
  APPROVED_LIVE_PRESETS,
  getSecondsRemaining,
  type LivePresetId,
  type RefreshPeriod
} from "../core/otp";
import { suggestSentenceWords } from "../core/sentences";
import {
  completeSymmetricSwapV2,
  createSwapOfferV2,
  decodeSwapOfferV2,
  SwapV2Error,
  wipeSwapSessionV2,
  type CompletedSwapV2,
  type SwapSessionV2
} from "../core/swapV2";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { pickSingleContactPhoto } from "../storage/photos";
import type { PersonRecord } from "../storage/vault";
import { Avatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  Chip,
  formatPasscodeLine,
  formatPresetShort,
  formatRateShort,
  IconButton,
  LiveCodeStrip,
  ScreenShell,
  SegmentedTabs,
  SheetModal
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

type Step = "tabs" | "share-yours" | "paste" | "name" | "safety" | "mismatch" | "done";

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, "0");
  return `${m}:${rem}`;
}

export function AddPersonView({
  initialTab = "mine",
  replacePersonId,
  replaceName,
  onBack,
  onDone,
  onTryCheckNow,
  onShowMyCode
}: {
  initialTab?: "mine" | "scan";
  replacePersonId?: string;
  replaceName?: string;
  onBack: () => void;
  onDone: () => void;
  onTryCheckNow: (person: PersonRecord) => void;
  onShowMyCode?: (person: PersonRecord) => void;
}) {
  const t = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackButtons = fontScale > 1.35 || width < 340;
  const qrSize = Math.max(168, Math.min(212, width - 96));
  const {
    meta,
    nowSec,
    people,
    usualPresetId,
    usualPeriodSeconds,
    addOrReplacePersonFromSwap,
    getPersonLiveCode
  } = useFamilyOtp();

  // Note: 1-on-1 FOTP2 pairing QR codes hold only a 10-min ephemeral public key (never a secret),
  // so screenshots and native image sharing are intentionally allowed here.

  const [tab, setTab] = useState<"mine" | "scan">(initialTab);
  const [step, setStep] = useState<Step>("tabs");

  const [useUsual, setUseUsual] = useState(true);
  const [myPreset, setMyPreset] = useState<LivePresetId>(usualPresetId);
  const [myPeriod, setMyPeriod] = useState<RefreshPeriod>(usualPeriodSeconds);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);
  const [draftPreset, setDraftPreset] = useState<LivePresetId>(usualPresetId);
  const [draftPeriod, setDraftPeriod] = useState<RefreshPeriod>(usualPeriodSeconds);
  const [nameBackStep, setNameBackStep] = useState<"tabs" | "share-yours">("share-yours");

  const [clockError, setClockError] = useState<string | null>(null);
  const [session, setSession] = useState<SwapSessionV2 | null>(() => {
    try {
      return createSwapOfferV2({
        presetId: usualPresetId,
        periodSeconds: usualPeriodSeconds,
        nowSec: Math.floor(Date.now() / 1000)
      });
    } catch {
      return null;
    }
  });
  const sessionRef = useRef<SwapSessionV2 | null>(session);
  sessionRef.current = session;
  const savingRef = useRef(false);

  const [completed, setCompleted] = useState<CompletedSwapV2 | null>(null);
  const completedRef = useRef<CompletedSwapV2 | null>(null);
  completedRef.current = completed;
  const savedRef = useRef(false);

  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!session && !clockError) {
      setClockError("Your phone’s date looks wrong. Check Date & Time in your phone’s Settings before adding someone.");
    }
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (sessionRef.current) wipeSwapSessionV2(sessionRef.current);
      if (!savedRef.current && completedRef.current) {
        wipeBytes(completedRef.current.secret);
      }
    };
  }, []);

  const [sharedMine, setSharedMine] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [showSentencesBox, setShowSentencesBox] = useState(false);

  const [theirRaw, setTheirRaw] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [theirPresetLabel, setTheirPresetLabel] = useState<string>("");
  const [nameInput, setNameInput] = useState(replaceName ?? "");
  const [photoUri, setPhotoUri] = useState<string | undefined>(undefined);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [savedPerson, setSavedPerson] = useState<PersonRecord | null>(null);

  const regenerateSession = (nextPreset: LivePresetId, nextPeriod: RefreshPeriod) => {
    if (sessionRef.current) wipeSwapSessionV2(sessionRef.current);
    try {
      const fresh = createSwapOfferV2({
        presetId: nextPreset,
        periodSeconds: nextPeriod,
        nowSec: Math.floor(Date.now() / 1000)
      });
      setSession(fresh);
      setClockError(null);
      setCopiedText(false);
      setSharedMine(false);
      setScanError(null);
    } catch (e) {
      setSession(null);
      setClockError(
        e instanceof Error
          ? e.message
          : "Your phone’s date looks wrong. Check Date & Time in Settings."
      );
    }
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (styleSheetOpen) {
        setStyleSheetOpen(false);
        return true;
      }
      if (step === "paste" || step === "share-yours") {
        setScanError(null);
        setStep("tabs");
        return true;
      }
      if (step === "name") {
        setScanError(null);
        setStep(nameBackStep);
        return true;
      }
      if (step === "safety") {
        setStep("name");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step, nameBackStep, styleSheetOpen]);

  if (!session) {
    return (
      <ScreenShell
        title="Check your phone’s clock"
        onBack={onBack}
        footer={
          <>
            <ActionButton label="Try again" variant="primary" onPress={() => regenerateSession(myPreset, myPeriod)} />
            <ActionButton label="Back" variant="secondary" onPress={onBack} />
          </>
        }
      >
        <Banner
          kind="warn"
          title="Date looks wrong"
          body={clockError ?? "Check your phone’s date and time in Settings, then try again."}
        />
      </ScreenShell>
    );
  }

  const secondsLeft = Math.max(0, session.expiresAtSec - nowSec);
  const isExpired = secondsLeft === 0;
  const myPresetLabel = formatPasscodeLine(myPreset, myPeriod);
  const suggestions = suggestSentenceWords(pasteText, 5);

  const applySuggestion = (word: string) => {
    const trailingSpace = /\s$/.test(pasteText);
    if (trailingSpace || !pasteText.trim()) {
      setPasteText(`${pasteText}${word} `);
    } else {
      const m = pasteText.search(/\S+$/);
      const start = m >= 0 ? m : pasteText.length;
      setPasteText(`${pasteText.slice(0, start)}${word} `);
    }
  };

  const handleCopySentences = async () => {
    setShowSentencesBox(true);
    setSharedMine(true);
    try {
      await Clipboard.setStringAsync(session.sentencePayload);
      setCopiedText(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedText(false), 3000);
    } catch {
      // Displayed on screen for manual copy
    }
  };

  const handleShareQr = async () => {
    const result = await shareQrImageNative({
      qrPayload: session.qrPayload,
      fallbackMessage: session.sentencePayload,
      filename: "familyotp-pairing-qr.png",
      dialogTitle: "Share Family OTP pairing QR code"
    });
    if (result === "unavailable") {
      setShowSentencesBox(true);
    } else {
      setSharedMine(true);
    }
  };

  const processTheirPayload = (raw: string) => {
    setScanError(null);
    const now = Math.floor(Date.now() / 1000);
    if (now > session.expiresAtSec) {
      setScanError("Your own code expired after 10 minutes. Tap My QR code to make a fresh one first.");
      return;
    }
    const clean = raw.trim();
    if (!clean) {
      setScanError("Scan a QR code or paste the 4 sentences first.");
      return;
    }
    try {
      const decoded = decodeSwapOfferV2(clean, now);
      if (timingSafeEqual(session.ephemeralPublicKey, decoded.publicKey)) {
        setScanError("That’s your own code. Scan the other person’s phone instead.");
        return;
      }
      setTheirRaw(clean);
      setTheirPresetLabel(formatPasscodeLine(decoded.presetId, decoded.periodSeconds));
      // Prevent the 2-phone deadlock: never discard your own QR before the other phone has received it.
      if (!sharedMine) {
        setNameBackStep("share-yours");
        setStep("share-yours");
      } else {
        setNameBackStep("tabs");
        setStep("name");
      }
    } catch (e) {
      if (e instanceof SwapV2Error) setScanError(e.message);
      else setScanError("Could not read that code. Ask them to share a fresh one.");
    }
  };

  const handleCompleteAfterName = () => {
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setScanError("Enter what you call them on this phone.");
      return;
    }
    try {
      sanitizeDisplayName(trimmed, 40);
    } catch (e) {
      setScanError(e instanceof Error ? e.message : "Use a shorter name (up to 40 letters).");
      return;
    }
    if (!replacePersonId) {
      const dup = people.some((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase());
      if (dup) {
        setScanError(`You already have someone named “${trimmed}”. Add a last initial so you can’t mix them up.`);
        return;
      }
    }
    setScanError(null);
    try {
      const res = completeSymmetricSwapV2({
        session,
        theirRaw,
        nowSec: Math.floor(Date.now() / 1000)
      });
      setCompleted(res);
      setStep("safety");
    } catch (e) {
      setScanError(e instanceof Error ? e.message : "Could not finish pairing. Make a fresh code.");
      setStep("tabs");
    }
  };

  const handlePickPhoto = async () => {
    setPhotoMsg(null);
    const res = await pickSingleContactPhoto();
    if (res.status === "picked" && res.photoUri) setPhotoUri(res.photoUri);
    else if (res.status === "too-large") setPhotoMsg("That photo is too large — try a smaller one.");
    else if (res.status === "denied") setPhotoMsg("Photo permission declined — a simple icon will be used instead.");
  };

  const handleSafetyConfirmed = async () => {
    if (!completed || savingRef.current) return;
    savingRef.current = true;
    try {
      const saved = await addOrReplacePersonFromSwap({
        name: sanitizeDisplayName(nameInput.trim(), 40),
        photoUri,
        pairId: completed.pairId,
        secret: completed.secret,
        mySpeakerId: completed.mySpeakerId,
        theirSpeakerId: completed.theirSpeakerId,
        myPresetId: completed.myPresetId,
        myPeriodSeconds: completed.myPeriodSeconds,
        theirPresetId: completed.theirPresetId,
        theirPeriodSeconds: completed.theirPeriodSeconds,
        usesMyUsualStyle: useUsual,
        replacePersonId
      });
      savedRef.current = true;
      setSavedPerson(saved);
      setStep("done");
    } catch (e) {
      wipeBytes(completed.secret);
      setCompleted(null);
      setTheirRaw("");
      regenerateSession(myPreset, myPeriod);
      setScanError(e instanceof Error ? e.message : "Could not save contact. Please try again.");
      setStep("tabs");
    } finally {
      savingRef.current = false;
    }
  };

  const handleSafetyMismatch = () => {
    wipeSwapSessionV2(session);
    if (completed) wipeBytes(completed.secret);
    setCompleted(null);
    setTheirRaw("");
    setStep("mismatch");
  };

  if (step === "share-yours") {
    return (
      <ScreenShell
        title="Got their code — now share yours"
        onBack={() => {
          setTab("mine");
          setStep("tabs");
        }}
        footer={
          <>
            <ActionButton
              label="They got my code — continue"
              icon="ok"
              variant="primary"
              onPress={() => {
                setSharedMine(true);
                setNameBackStep("share-yours");
                setStep("name");
              }}
            />
            <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
              <ActionButton
                label="Share QR"
                icon="share"
                variant="secondary"
                disabled={isExpired}
                onPress={() => void handleShareQr()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label={copiedText ? "Copied!" : "Copy 4 sentences"}
                icon="copy"
                variant="secondary"
                disabled={isExpired}
                onPress={() => void handleCopySentences()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
            </View>
          </>
        }
      >
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          Both phones need each other’s 10-minute code so your secret never sits inside a QR code. Hold this up for them to scan, or send it below.
        </Text>

        <Card style={{ alignItems: "center", paddingVertical: 14, gap: 8 }}>
          {isExpired ? (
            <View style={{ minHeight: 200, justifyContent: "center", alignItems: "center", gap: 12 }}>
              <AppIcon name="clock" size={44} color={t.warnInk} />
              <Text style={{ fontSize: 18, fontWeight: "700", color: t.ink, textAlign: "center" }}>
                This code expired
              </Text>
              <ActionButton
                label="Make a fresh code"
                icon="refresh"
                variant="primary"
                onPress={() => regenerateSession(myPreset, myPeriod)}
              />
            </View>
          ) : (
            <>
              <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 16 }}>
                <RealQrCode value={session.qrPayload} size={qrSize} label="My one-time pairing QR code" />
              </View>
              <Text style={{ fontSize: 13, fontWeight: "600", color: t.inkMuted, textAlign: "center" }}>
                Works once · {formatCountdown(secondsLeft)} left · safe to screenshot or share
              </Text>
            </>
          )}
        </Card>

        {showSentencesBox ? (
          <Card style={{ padding: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
              {copiedText ? "Copied — send these 4 sentences" : "Text version (4 sentences)"}
            </Text>
            <Text selectable style={{ fontSize: 14, lineHeight: 20, color: t.ink }}>
              {session.sentencePayload}
            </Text>
          </Card>
        ) : null}
      </ScreenShell>
    );
  }

  if (step === "paste") {
    return (
      <ScreenShell
        title="Paste their 4 sentences"
        onBack={() => {
          setScanError(null);
          setStep("tabs");
        }}
        footer={
          <ActionButton label="Next" variant="primary" onPress={() => processTheirPayload(pasteText)} />
        }
      >
        <Text style={{ fontSize: 16, lineHeight: 22, color: t.inkMuted }}>
          Can’t scan a QR code? Have them tap Copy 4 sentences on their screen and send them to you. Paste or type them here — capital letters and punctuation don’t matter.
        </Text>
        <TextInput
          value={pasteText}
          onChangeText={(v) => {
            setPasteText(v);
            setScanError(null);
          }}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Seven brave wombats borrow a yellow lantern near four quiet canyons..."
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Their 4 sentences"
          style={{
            minHeight: 150,
            borderRadius: 18,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            padding: 16,
            fontSize: 17,
            lineHeight: 24,
            color: t.ink,
            textAlignVertical: "top"
          }}
        />
        {pasteText.trim().length > 0 && suggestions.length > 0 ? (
          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: "600", color: t.inkMuted }}>
              Typing by hand? Next word suggestions:
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {suggestions.map((w) => (
                <Chip key={w} label={w} selected={false} onPress={() => applySuggestion(w)} />
              ))}
            </View>
          </View>
        ) : null}
        {scanError ? <Banner kind="warn" body={scanError} /> : null}
      </ScreenShell>
    );
  }

  if (step === "name") {
    return (
      <ScreenShell
        title="Name this contact"
        onBack={() => setStep(nameBackStep)}
        footer={
          <>
            <ActionButton label="Next" variant="primary" onPress={handleCompleteAfterName} />
            <ActionButton
              label="Show my QR code again"
              variant="secondary"
              onPress={() => setStep("share-yours")}
            />
          </>
        }
      >
        <View style={{ alignItems: "center", gap: 10, paddingVertical: 6 }}>
          <Avatar name={nameInput || "?"} photoUri={photoUri} size={96} />
          <ActionButton
            label={photoUri ? "Change photo" : "Add a photo (optional)"}
            icon="photo"
            variant="secondary"
            onPress={() => void handlePickPhoto()}
          />
          {photoMsg ? (
            <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, color: t.inkMuted, textAlign: "center" }}>
              {photoMsg}
            </Text>
          ) : null}
        </View>
        <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>What do you call them?</Text>
        <TextInput
          value={nameInput}
          onChangeText={(v) => {
            setNameInput(v);
            setScanError(null);
          }}
          placeholder="Name (stays on your phone)"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Name"
          autoFocus={!replaceName}
          style={{
            minHeight: 54,
            borderRadius: 16,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 16,
            fontSize: 18,
            color: t.ink
          }}
        />
        <Banner
          kind="info"
          title="Passcode settings"
          body={`Their passcode: ${theirPresetLabel}\nYour passcode for them: ${myPresetLabel}`}
        />
        {scanError ? <Banner kind="warn" body={scanError} /> : null}
      </ScreenShell>
    );
  }

  if (step === "safety" && completed) {
    const contactName = nameInput.trim() || "them";
    return (
      <ScreenShell
        title="One-time pairing check (optional)"
        footer={
          <>
            <ActionButton
              label="Words match — finish"
              icon="ok"
              variant="primary"
              onPress={() => void handleSafetyConfirmed()}
            />
            <ActionButton
              label="Skip check & finish"
              variant="secondary"
              onPress={() => void handleSafetyConfirmed()}
            />
            <ActionButton
              label="Words don’t match — cancel"
              icon="stop"
              variant="danger"
              onPress={handleSafetyMismatch}
            />
          </>
        }
      >
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.ink }}>
          This is not your passcode. If you sent QR screenshots or sentences over text, call {contactName} on a number you know and check that both phones show these same 6 words to confirm nobody swapped your messages in transit.
        </Text>
        <Card>
          <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
            One-time 6 words
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 12, columnGap: 16 }}>
            {completed.safetyWords.map((w, i) => (
              <Text key={`${w}-${i}`} style={{ fontSize: 22, fontWeight: "800", color: t.ink, minWidth: "42%" }}>
                {i + 1}. {w}
              </Text>
            ))}
          </View>
        </Card>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
          If you’re standing side by side scanning each other’s screens, or just want to test your first real passcode right away, you can skip this check.
        </Text>
      </ScreenShell>
    );
  }

  if (step === "mismatch") {
    return (
      <ScreenShell
        title="The words don’t match"
        bgOverride={t.stopBg}
        footer={<ActionButton label="Done" variant="on-stop" onPress={onDone} />}
      >
        <View style={{ flex: 1, justifyContent: "center", gap: 18 }}>
          <AppIcon name="stop" size={76} color={t.stopInk} />
          <Text style={{ fontSize: 20, lineHeight: 28, color: t.stopInk, fontWeight: "600" }}>
            Nothing was saved. Someone may have swapped a QR code or sentence on the way.
          </Text>
          <Text style={{ fontSize: 16, lineHeight: 23, color: t.stopInk }}>
            Tell {nameInput.trim() || "them"} to stop too. Wait, call them directly on a number you know, and both make brand-new codes.
          </Text>
        </View>
      </ScreenShell>
    );
  }

  if (step === "done" && savedPerson) {
    const liveCode = getPersonLiveCode(savedPerson.id, "them");
    const liveSecsLeft = getSecondsRemaining(nowSec, savedPerson.theirPeriodSeconds as RefreshPeriod);
    return (
      <ScreenShell
        bgOverride={t.matchBg}
        footer={
          <>
            <ActionButton
              label={`Try checking ${savedPerson.name} now`}
              icon="ok"
              variant="primary"
              onPress={() => onTryCheckNow(savedPerson)}
            />
            {onShowMyCode ? (
              <ActionButton
                label={`Show my code for ${savedPerson.name}`}
                icon="lock"
                variant="secondary"
                onPress={() => onShowMyCode(savedPerson)}
              />
            ) : null}
            <ActionButton label="Done" variant={onShowMyCode ? "ghost" : "secondary"} onPress={onDone} />
          </>
        }
      >
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16 }}>
          <Avatar name={savedPerson.name} photoUri={savedPerson.photoUri} size={96} />
          <Text accessibilityRole="header" style={{ fontSize: 28, fontWeight: "800", color: t.matchInk, textAlign: "center" }}>
            You and {savedPerson.name} are set!
          </Text>
          {liveCode ? (
            <Card style={{ width: "100%", alignItems: "center", gap: 10 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase", textAlign: "center" }}>
                Try it out now — {savedPerson.name}’s code
              </Text>
              <LiveCodeStrip
                code={liveCode}
                secondsRemaining={liveSecsLeft}
                variant="card"
                showPatterns={meta.highContrastPatterns !== false}
                showLabels={meta.alwaysShowSpokenLabels !== false}
                extraLarge={meta.extraLargeCodes}
              />
              <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted, textAlign: "center" }}>
                Ask {savedPerson.name} to open your name and read their code — it should match what’s shown above.
              </Text>
            </Card>
          ) : null}
          <Card style={{ width: "100%" }}>
            <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>
              Make it a normal habit
            </Text>
            <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
              Use it on ordinary calls, not just emergencies. When you call {savedPerson.name}, offer first: “Hi, it’s {meta.defaultDisplayName?.trim() || "me"}, want my code?”
            </Text>
          </Card>
        </View>
      </ScreenShell>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "bottom", "left", "right"]}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 10,
          gap: 10
        }}
      >
        <IconButton icon="back" label="Back" onPress={onBack} />
        <SegmentedTabs
          tabs={[
            { key: "mine", label: "My QR code" },
            { key: "scan", label: "Scan theirs" }
          ]}
          value={tab}
          onChange={(next) => {
            setTab(next);
            setScanError(null);
          }}
        />
      </View>

      {tab === "mine" ? (
        <>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 16, gap: 12 }}>
            <Text style={{ fontSize: 15, lineHeight: 21, color: t.inkMuted, textAlign: "center" }}>
              Step 1 of 2 — Let them scan this QR (or send it), then scan theirs.
            </Text>

            <Card style={{ alignItems: "center", paddingVertical: 14, gap: 8 }}>
              {isExpired ? (
                <View style={{ minHeight: 200, justifyContent: "center", alignItems: "center", gap: 12 }}>
                  <AppIcon name="clock" size={44} color={t.warnInk} />
                  <Text style={{ fontSize: 18, fontWeight: "700", color: t.ink, textAlign: "center" }}>
                    This code expired
                  </Text>
                  <ActionButton
                    label="Make a fresh code"
                    icon="refresh"
                    variant="primary"
                    onPress={() => regenerateSession(myPreset, myPeriod)}
                  />
                </View>
              ) : (
                <>
                  <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 16 }}>
                    <RealQrCode value={session.qrPayload} size={qrSize} label="My one-time pairing QR code" />
                  </View>
                  <Text style={{ fontSize: 13, fontWeight: "600", color: t.inkMuted, textAlign: "center" }}>
                    Works once · {formatCountdown(secondsLeft)} left · safe to screenshot or share (no secret inside)
                  </Text>
                </>
              )}
            </Card>

            <Card style={{ paddingVertical: 12, paddingHorizontal: 14 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 160 }}>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>
                    Your code style for them
                  </Text>
                  <Text style={{ fontSize: 14, color: t.inkMuted }}>
                    {myPresetLabel}
                  </Text>
                </View>
                <Chip
                  label="Change"
                  selected={false}
                  onPress={() => {
                    setDraftPreset(myPreset);
                    setDraftPeriod(myPeriod);
                    setStyleSheetOpen(true);
                  }}
                />
              </View>
            </Card>

            {showSentencesBox ? (
              <Card style={{ padding: 12 }}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
                  {copiedText ? "Copied — send these 4 sentences" : "Text version (4 sentences)"}
                </Text>
                <Text selectable style={{ fontSize: 14, lineHeight: 20, color: t.ink }}>
                  {session.sentencePayload}
                </Text>
              </Card>
            ) : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, gap: 10, backgroundColor: t.bg }}>
            <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
              <ActionButton
                label="Share QR"
                icon="share"
                variant="secondary"
                disabled={isExpired}
                onPress={() => void handleShareQr()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label={copiedText ? "Copied!" : "Copy 4 sentences"}
                icon="copy"
                variant="secondary"
                disabled={isExpired}
                onPress={() => void handleCopySentences()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
            </View>
            <ActionButton
              label="Now scan theirs"
              icon="camera"
              variant="primary"
              onPress={() => {
                setTab("scan");
                setScanError(null);
              }}
            />
          </View>
        </>
      ) : (
        <>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16, gap: 12 }}>
            <Text style={{ fontSize: 15, lineHeight: 21, color: t.inkMuted, textAlign: "center", paddingHorizontal: 18 }}>
              Step 2 of 2 — Scan their QR code, open a QR screenshot they sent, or paste their 4 sentences.
            </Text>
            <QrScannerBox
              height={300}
              allowPhotoImport={false}
              helperText="Scan inside Family OTP — don’t use your phone’s regular Camera app."
              onScan={(raw) => processTheirPayload(raw)}
            />
            {scanError ? (
              <View style={{ paddingHorizontal: 18 }}>
                <Banner kind="warn" body={scanError} />
              </View>
            ) : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, gap: 10, backgroundColor: t.bg }}>
            <Text style={{ fontSize: 14, color: t.inkMuted, textAlign: "center" }}>
              Can’t scan? Open a QR screenshot they sent or paste the 4 sentences.
            </Text>
            <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
              <ActionButton
                label="Open QR photo"
                icon="photo"
                variant="secondary"
                onPress={() => void handlePickQrImage(processTheirPayload, setScanError)}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label="Paste 4 sentences"
                icon="text"
                variant="primary"
                onPress={() => {
                  setScanError(null);
                  setStep("paste");
                }}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </>
      )}

      <SheetModal
        visible={styleSheetOpen}
        onClose={() => setStyleSheetOpen(false)}
        title="Code style for this person"
        reduceMotion={meta.reduceMotion}
      >
        {sharedMine ? (
          <Banner
            kind="warn"
            body="Saving changes creates a new QR code. If they already scanned your previous QR, share or scan the new one."
          />
        ) : null}
        <Text style={{ fontSize: 14, color: t.inkMuted }}>
          Every person gets their own unique code so one contact can’t impersonate you to another. Changing format or refresh rate only affects this person.
        </Text>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, marginTop: 4 }}>New code every</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALLOWED_PERIODS.map((sec) => (
            <Chip
              key={sec}
              label={formatRateShort(sec)}
              selected={draftPeriod === sec}
              onPress={() => setDraftPeriod(sec)}
            />
          ))}
        </View>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, marginTop: 4 }}>What it looks like</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(APPROVED_LIVE_PRESETS as readonly LivePresetId[]).map((preset) => (
            <Chip
              key={preset}
              label={formatPresetShort(preset)}
              selected={draftPreset === preset}
              onPress={() => setDraftPreset(preset)}
            />
          ))}
        </View>
        <ActionButton
          label="Done"
          variant="primary"
          onPress={() => {
            const changed = draftPreset !== myPreset || draftPeriod !== myPeriod;
            const matchesDefault = draftPreset === usualPresetId && draftPeriod === usualPeriodSeconds;
            setUseUsual(matchesDefault);
            setMyPreset(draftPreset);
            setMyPeriod(draftPeriod);
            if (changed) regenerateSession(draftPreset, draftPeriod);
            setStyleSheetOpen(false);
          }}
          style={{ marginTop: 8 }}
        />
      </SheetModal>
    </SafeAreaView>
  );
}

async function handlePickQrImage(
  onData: (raw: string) => void,
  onError: (msg: string) => void
) {
  if (Platform.OS === "web") {
    onError("Use Paste 4 sentences on web previews.");
    return;
  }
  try {
    const ImagePicker = await import("expo-image-picker");
    const Camera = await import("expo-camera");
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 1,
      allowsEditing: false
    });
    if (picked.canceled || !picked.assets?.length) return;
    const results = await Camera.scanFromURLAsync(picked.assets[0].uri, ["qr"]);
    const data = results?.[0]?.data?.trim();
    if (!data) {
      onError("No QR code found in that picture. Ask for a clearer screenshot or paste the 4 sentences.");
      return;
    }
    onData(data);
  } catch {
    onError("Could not open that picture. Try Paste 4 sentences instead.");
  }
}
