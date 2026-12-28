import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, Share, Text, useWindowDimensions, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { QrScannerBox } from "../components/QrScannerBox";
import { RealQrCode } from "../components/RealQrCode";
import { sanitizeDisplayName, timingSafeEqual } from "../core/encoding";
import { APPROVED_LIVE_PRESETS, ALLOWED_PERIODS, type LivePresetId, type RefreshPeriod } from "../core/otp";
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
import { wipeBytes } from "../core/encoding";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { pickSingleContactPhoto } from "../storage/photos";
import { usePreventScreenCapture } from "../storage/screenCapture";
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
  ScreenShell,
  SegmentedTabs,
  SheetModal
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

type Step = "tabs" | "paste" | "name" | "safety" | "mismatch" | "done";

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
  onTryCheckNow
}: {
  initialTab?: "mine" | "scan";
  replacePersonId?: string;
  replaceName?: string;
  onBack: () => void;
  onDone: () => void;
  onTryCheckNow: (person: PersonRecord) => void;
}) {
  const t = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackButtons = fontScale > 1.35 || width < 340;
  const qrSize = Math.max(168, Math.min(212, width - 96));
  const { meta, nowSec, people, usualPresetId, usualPeriodSeconds, addOrReplacePersonFromSwap } = useFamilyOtp();
  usePreventScreenCapture(meta.blockScreenshots !== false);

  const [tab, setTab] = useState<"mine" | "scan">(initialTab);
  const [step, setStep] = useState<Step>("tabs");

  const [useUsual, setUseUsual] = useState(true);
  const [myPreset, setMyPreset] = useState<LivePresetId>(usualPresetId);
  const [myPeriod, setMyPeriod] = useState<RefreshPeriod>(usualPeriodSeconds);
  const [styleSheetOpen, setStyleSheetOpen] = useState(false);

  const [clockError, setClockError] = useState<string | null>(null);
  const [session, setSession] = useState<SwapSessionV2 | null>(() => {
    try {
      return createSwapOfferV2({
        presetId: usualPresetId,
        periodSeconds: usualPeriodSeconds,
        nowSec: Math.floor(Date.now() / 1000)
      });
    } catch (e) {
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

  const [copiedText, setCopiedText] = useState(false);
  const [showSentencesBox, setShowSentencesBox] = useState(false);
  const [wordsPartOneOk, setWordsPartOneOk] = useState(false);

  const [theirRaw, setTheirRaw] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const [theirPresetLabel, setTheirPresetLabel] = useState<string>("");
  const [nameInput, setNameInput] = useState(replaceName ?? "");
  const [photoUri, setPhotoUri] = useState<string | undefined>(undefined);
  const [photoMsg, setPhotoMsg] = useState<string | null>(null);
  const [savedPerson, setSavedPerson] = useState<PersonRecord | null>(null);
  const [usedRemoteChannel, setUsedRemoteChannel] = useState(false);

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
  const suggestions = useMemo(() => suggestSentenceWords(pasteText, 5), [pasteText]);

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
    setUsedRemoteChannel(true);
    try {
      await Clipboard.setStringAsync(session.sentencePayload);
      setCopiedText(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedText(false), 3000);
    } catch {
      // Displayed on screen for manual copy
    }
  };

  const handleShareOffer = async () => {
    setUsedRemoteChannel(true);
    try {
      await Share.share({
        message: session.sentencePayload
      });
    } catch {
      // Dismissed
    }
  };

  const processTheirPayload = (raw: string, remote: boolean) => {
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
      setUsedRemoteChannel((prev) => prev || remote || decoded.source === "sentences");
      setTheirPresetLabel(formatPasscodeLine(decoded.presetId, decoded.periodSeconds));
      setStep("name");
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
    setWordsPartOneOk(false);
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

  if (step === "paste") {
    return (
      <ScreenShell
        title="Paste their 4 sentences"
        onBack={() => {
          setScanError(null);
          setStep("tabs");
        }}
        footer={
          <ActionButton label="Next" variant="primary" onPress={() => processTheirPayload(pasteText, true)} />
        }
      >
        <Text style={{ fontSize: 16, lineHeight: 22, color: t.inkMuted }}>
          Adding someone who isn’t next to you? Have them tap Copy text on their My QR code screen and send you the 4 silly sentences — that’s the text version of their QR code. Paste or type them here (capital letters and punctuation don’t matter).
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
        title="Got their code"
        onBack={() => setStep("tabs")}
        footer={
          <ActionButton label="Compare safety words" variant="primary" onPress={handleCompleteAfterName} />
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
          title="Their passcode"
          body={`They’ll prove it’s them with ${theirPresetLabel}.`}
        />
        {scanError ? <Banner kind="warn" body={scanError} /> : null}
      </ScreenShell>
    );
  }

  if (step === "safety" && completed) {
    const firstThree = completed.safetyWords.slice(0, 3);
    const lastThree = completed.safetyWords.slice(3, 6);
    return (
      <ScreenShell
        title="Same 6 words?"
        footer={
          <>
            <ActionButton
              label={wordsPartOneOk ? "All 6 words match" : "First 3 words match — show 4–6"}
              icon="ok"
              variant="primary"
              onPress={() => (wordsPartOneOk ? void handleSafetyConfirmed() : setWordsPartOneOk(true))}
            />
            <ActionButton label="Something’s different" icon="stop" variant="danger" onPress={handleSafetyMismatch} />
          </>
        }
      >
        <Text style={{ fontSize: 17, lineHeight: 24, color: t.ink }}>
          {usedRemoteChannel
            ? `Call ${nameInput.trim()} on a number you already know. Ask them to read words 1–3 first — don’t read yours first. Only reveal and read words 4–6 after theirs match.`
            : `Not standing side by side? Call ${nameInput.trim()} on a number you already know. Have them read words 1–3 first, then read words 4–6.`}
        </Text>
        <Card>
          <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>Words 1–3 (they read first)</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {firstThree.map((w, i) => (
              <Text key={`${w}-${i}`} style={{ fontSize: 23, fontWeight: "800", color: t.ink }}>
                {i + 1}. {w}
              </Text>
            ))}
          </View>
          <View style={{ height: 1, backgroundColor: t.border }} />
          <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>Words 4–6 (you read after)</Text>
          {wordsPartOneOk ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {lastThree.map((w, i) => (
                <Text key={`${w}-${i}`} style={{ fontSize: 23, fontWeight: "800", color: t.ink }}>
                  {i + 4}. {w}
                </Text>
              ))}
            </View>
          ) : (
            <Text style={{ fontSize: 15, color: t.inkMuted }}>
              Hidden until {nameInput.trim()} reads words 1–3 and you confirm they match.
            </Text>
          )}
        </Card>
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
          These words are worked out from both codes together. Nobody can fake them unless both phones got the exact same swap.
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
    return (
      <ScreenShell
        bgOverride={t.matchBg}
        footer={
          <>
            <ActionButton label={`Try checking ${savedPerson.name} now`} icon="ok" variant="primary" onPress={() => onTryCheckNow(savedPerson)} />
            <ActionButton label="Done" variant="secondary" onPress={onDone} />
          </>
        }
      >
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16 }}>
          <Avatar name={savedPerson.name} photoUri={savedPerson.photoUri} size={112} />
          <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: "800", color: t.matchInk, textAlign: "center" }}>
            You and {savedPerson.name} are set
          </Text>
          <Text style={{ fontSize: 17, lineHeight: 24, color: t.matchInk, textAlign: "center" }}>
            Both phones agree automatically. Try a real code together now while you’re both here.
          </Text>
          <Card style={{ width: "100%", marginTop: 6 }}>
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
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "bottom"]}>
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
                    Works once · {formatCountdown(secondsLeft)} left · never contains your secret
                  </Text>
                </>
              )}
            </Card>

            <Card style={{ paddingVertical: 12, paddingHorizontal: 14 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <View style={{ flex: 1, minWidth: 160 }}>
                  <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>
                    {useUsual ? "They get my usual passcode" : "They get their own passcode"}
                  </Text>
                  <Text style={{ fontSize: 14, color: t.inkMuted }}>
                    {formatPasscodeLine(myPreset, myPeriod)}
                  </Text>
                </View>
                <Chip label="Change" selected={false} onPress={() => setStyleSheetOpen(true)} />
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
                label="Share"
                icon="share"
                variant="secondary"
                disabled={isExpired}
                onPress={() => void handleShareOffer()}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label={copiedText ? "Copied!" : "Copy text"}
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
            <QrScannerBox
              height={300}
              allowPhotoImport={false}
              helperText="Scan inside Family OTP — don’t use your phone’s regular Camera app."
              onScan={(raw) => processTheirPayload(raw, false)}
            />
            {scanError ? (
              <View style={{ paddingHorizontal: 18 }}>
                <Banner kind="warn" body={scanError} />
              </View>
            ) : null}
          </ScrollView>

          <View style={{ paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, gap: 10, backgroundColor: t.bg }}>
            <Text style={{ fontSize: 14, color: t.inkMuted, textAlign: "center" }}>
              Can’t scan? Open a screenshot they sent or paste the 4 sentences.
            </Text>
            <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
              <ActionButton
                label="Open picture"
                icon="photo"
                variant="secondary"
                onPress={() => void handlePickQrImage(processTheirPayload, setScanError)}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label="Paste text"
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
        title="Passcode they’ll check"
        reduceMotion={meta.reduceMotion}
      >
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip
            label="My usual one"
            selected={useUsual}
            onPress={() => {
              setUseUsual(true);
              setMyPreset(usualPresetId);
              setMyPeriod(usualPeriodSeconds);
              regenerateSession(usualPresetId, usualPeriodSeconds);
            }}
          />
          <Chip label="Their own" selected={!useUsual} onPress={() => setUseUsual(false)} />
        </View>
        <Text style={{ fontSize: 14, color: t.inkMuted }}>
          Each person gets a different code from you, so one friend can’t use theirs to pose as you to another.
        </Text>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, marginTop: 4 }}>New code every</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALLOWED_PERIODS.map((sec) => (
            <Chip
              key={sec}
              label={formatRateShort(sec)}
              selected={myPeriod === sec}
              onPress={() => {
                setUseUsual(false);
                setMyPeriod(sec);
                regenerateSession(myPreset, sec);
              }}
            />
          ))}
        </View>
        <Text style={{ fontSize: 15, fontWeight: "700", color: t.ink, marginTop: 4 }}>What it looks like</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(APPROVED_LIVE_PRESETS as readonly LivePresetId[]).map((preset) => (
            <Chip
              key={preset}
              label={formatPresetShort(preset)}
              selected={myPreset === preset}
              onPress={() => {
                setUseUsual(false);
                setMyPreset(preset);
                regenerateSession(preset, myPeriod);
              }}
            />
          ))}
        </View>
        <ActionButton label="Done" variant="primary" onPress={() => setStyleSheetOpen(false)} style={{ marginTop: 8 }} />
      </SheetModal>
    </SafeAreaView>
  );
}

async function handlePickQrImage(
  onData: (raw: string, remote: boolean) => void,
  onError: (msg: string) => void
) {
  if (Platform.OS === "web") {
    onError("Use Paste text on web previews.");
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
    onData(data, true);
  } catch {
    onError("Could not open that picture. Try Paste text instead.");
  }
}
