import React, { useEffect, useRef, useState } from "react";
import { BackHandler, Text, TextInput, useWindowDimensions, View } from "react-native";
import { QrScannerBox } from "../components/QrScannerBox";
import { RealQrCode } from "../components/RealQrCode";
import {
  createMoveReceiverSessionV2,
  decodeMoveBundlePartV2,
  wipeMoveReceiverSessionV2,
  type MoveReceiverSessionV2
} from "../core/moveV2";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { usePreventScreenCapture } from "../storage/screenCapture";
import { ActionButton, Banner, Card, ScreenShell, SheetModal } from "../ui/controls";
import { AppIcon } from "../ui/icons";

/**
 * Old phone: authenticates -> warns -> scans new phone init QR -> steps through ALL encrypted FOTP2M. parts ->
 * requires user to TYPE the 6-digit confirm code displayed on the NEW phone before wiping old phone!
 */
export function MoveOldPhoneView({
  mockAuthResult,
  onBack,
  onWiped
}: {
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
  onWiped: () => void;
}) {
  const { meta, people, groups, exportEncryptedMoveBundle, wipeEverything } = useFamilyOtp();
  usePreventScreenCapture(meta.blockScreenshots !== false);
  const t = useAppTheme();
  const { width, height, fontScale } = useWindowDimensions();
  const stackButtons = fontScale > 1.35 || width < 340;
  const scannerHeight = Math.min(300, Math.round(height * 0.42));
  const qrSize = Math.max(170, Math.min(230, width - 92));
  const hasAnythingToMove = people.length > 0 || groups.some((g) => g.sharedCodeEnabled);

  const [step, setStep] = useState<"auth" | "scan" | "show" | "confirm-wipe" | "wiped">("auth");
  const [error, setError] = useState<string | null>(null);
  const [parts, setParts] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [confirmCode, setConfirmCode] = useState("");
  const [typedConfirm, setTypedConfirm] = useState("");
  const busyRef = useRef(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step === "confirm-wipe") {
        setError(null);
        setStep("show");
        return true;
      }
      if (step === "show") {
        setError(null);
        setStep("scan");
        return true;
      }
      if (step === "scan") {
        setError(null);
        setStep("auth");
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step]);

  const startAuth = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      const res = await requireDeviceAuth("Confirm it’s you to move all keys to your new phone", mockAuthResult);
      if (res === "authenticated") {
        setStep("scan");
      } else if (res === "no-passcode") {
        setError("Set a phone passcode in your device Settings first before moving keys.");
      } else {
        setError("Unlock canceled. Nothing was moved.");
      }
    } finally {
      busyRef.current = false;
    }
  };

  const handleScanNewPhone = async (raw: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setError(null);
    try {
      const exported = await exportEncryptedMoveBundle(raw);
      setParts(exported.parts);
      setConfirmCode(exported.confirmCode);
      setTypedConfirm("");
      setIndex(0);
      setStep("show");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not encrypt transfer bundle.");
    } finally {
      busyRef.current = false;
    }
  };

  const finishAndWipe = async () => {
    if (busyRef.current) return;
    if (typedConfirm.trim() !== confirmCode) {
      setError("Those 6 digits don’t match. Check the code on your new phone — nothing was erased.");
      return;
    }
    busyRef.current = true;
    try {
      await wipeEverything();
      setStep("wiped");
    } finally {
      busyRef.current = false;
    }
  };

  if (step === "wiped") {
    return (
      <ScreenShell
        title="This phone is empty"
        footer={<ActionButton label="Done" variant="primary" onPress={onWiped} />}
      >
        <Banner
          kind="match"
          title="Move complete"
          body="All Family OTP keys have been removed from this old phone. Only your new phone has them now."
        />
      </ScreenShell>
    );
  }

  if (step === "confirm-wipe") {
    return (
      <ScreenShell
        title="Confirm before erasing"
        onBack={() => {
          setError(null);
          setStep("show");
        }}
        footer={
          <ActionButton
            label="Erase old phone permanently"
            variant="danger"
            disabled={typedConfirm.trim().length !== 6}
            onPress={() => void finishAndWipe()}
          />
        }
      >
        <Banner
          kind="warn"
          title="Don’t erase until your new phone shows all your people"
          body="Type the 6-digit code shown on your new phone’s green confirmation screen to prove the transfer succeeded."
        />
        <TextInput
          value={typedConfirm}
          onChangeText={(v) => {
            setTypedConfirm(v.replace(/\D/g, "").slice(0, 6));
            setError(null);
          }}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="6-digit code from new phone"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="6-digit confirmation code from new phone"
          style={{
            minHeight: 56,
            borderRadius: 16,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 16,
            fontSize: 24,
            fontVariant: ["tabular-nums"],
            color: t.ink,
            textAlign: "center"
          }}
        />
        {error ? <Banner kind="stop" body={error} /> : null}
      </ScreenShell>
    );
  }

  if (step === "show" && parts.length > 0) {
    const isLast = index === parts.length - 1;
    return (
      <ScreenShell
        title={`Part ${index + 1} of ${parts.length}`}
        onBack={() => setStep("scan")}
        footer={
          <>
            <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
              <ActionButton
                label="Previous"
                variant="secondary"
                disabled={index === 0}
                onPress={() => setIndex((i) => Math.max(0, i - 1))}
                style={stackButtons ? undefined : { flex: 1 }}
              />
              <ActionButton
                label="Next part"
                variant="primary"
                disabled={isLast}
                onPress={() => setIndex((i) => Math.min(parts.length - 1, i + 1))}
                style={stackButtons ? undefined : { flex: 1 }}
              />
            </View>
            {isLast ? (
              <ActionButton
                label="My new phone scanned all parts"
                variant="danger"
                onPress={() => {
                  setError(null);
                  setStep("confirm-wipe");
                }}
              />
            ) : (
              <Text style={{ fontSize: 13, color: t.inkMuted, textAlign: "center" }}>
                Step through every part before erasing this phone.
              </Text>
            )}
          </>
        }
      >
        <Banner
          kind="stop"
          title="Never show these QR codes on a video call"
          body="Anyone who records or scans these parts gets all of your keys immediately."
        />
        <Card style={{ alignItems: "center", paddingVertical: 16 }}>
          <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 16 }}>
            <RealQrCode value={parts[index]} size={qrSize} label={`Encrypted transfer part ${index + 1} of ${parts.length}`} />
          </View>
          <Text style={{ fontSize: 13, color: t.inkMuted, textAlign: "center" }}>
            Encrypted strictly for your new phone — no plaintext secret in this QR. Contact photos stay on this old phone.
          </Text>
        </Card>
      </ScreenShell>
    );
  }

  if (step === "scan") {
    return (
      <ScreenShell title="Scan your new phone" onBack={onBack}>
        <Text style={{ fontSize: 16, color: t.inkMuted }}>
          On your new phone, open Family OTP and tap “Move from old phone”. Scan the code it shows.
        </Text>
        <View style={{ marginHorizontal: -18 }}>
          <QrScannerBox
            height={scannerHeight}
            helperText="Point the camera at your new phone."
            onScan={(raw) => void handleScanNewPhone(raw)}
          />
        </View>
        {error ? <Banner kind="warn" body={error} /> : null}
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Move to a new phone"
      onBack={onBack}
      footer={
        <ActionButton
          label="Continue"
          icon="lock"
          variant="primary"
          disabled={!hasAnythingToMove}
          onPress={() => void startAuth()}
        />
      }
    >
      {!hasAnythingToMove ? (
        <Banner
          kind="info"
          title="Nothing to move yet"
          body="There are no people or shared groups on this phone to move. Add someone first before moving to a new phone."
        />
      ) : null}
      <Banner
        kind="warn"
        title="True move — not a copy"
        body="This moves your keys to your new phone and permanently removes them from this phone once you confirm. Never do this because a caller asked you to."
      />
      <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
        Keep both phones side by side. Your old phone encrypts everything strictly for your new phone before showing any QR code. Optional contact photos stay on this old phone so the QR transfer stays fast.
      </Text>
      {error ? <Banner kind="warn" body={error} /> : null}
    </ScreenShell>
  );
}

/** New phone: shows ephemeral FOTP2M0. init QR -> scans encrypted FOTP2M. parts -> displays 6-digit confirm code. */
export function MoveNewPhoneView({
  onBack,
  onDone
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const { meta, nowSec, importEncryptedMoveBundle } = useFamilyOtp();
  usePreventScreenCapture(meta.blockScreenshots !== false);
  const t = useAppTheme();
  const { width, height } = useWindowDimensions();
  const scannerHeight = Math.min(300, Math.round(height * 0.42));
  const qrSize = Math.max(170, Math.min(220, width - 92));

  const [session, setSession] = useState<MoveReceiverSessionV2>(() => createMoveReceiverSessionV2());
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    return () => {
      wipeMoveReceiverSessionV2(sessionRef.current);
    };
  }, []);

  const importingRef = useRef(false);
  const activeBundleIdRef = useRef<string | null>(null);
  const scannedRef = useRef<Map<number, string>>(new Map());
  const [step, setStep] = useState<"show-init" | "scan" | "done">("show-init");
  const [scanned, setScanned] = useState<Map<number, string>>(() => new Map());
  const [totalExpected, setTotalExpected] = useState<number | null>(null);
  const [confirmCode, setConfirmCode] = useState("");
  const [movedCount, setMovedCount] = useState(0);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (leaveConfirmOpen) {
        setLeaveConfirmOpen(false);
        return true;
      }
      if (step === "scan") {
        setStep("show-init");
        return true;
      }
      if (step === "done") {
        setLeaveConfirmOpen(true);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [step, leaveConfirmOpen]);

  const resetTransferSession = () => {
    wipeMoveReceiverSessionV2(sessionRef.current);
    setSession(createMoveReceiverSessionV2());
    scannedRef.current = new Map();
    setScanned(new Map());
    setTotalExpected(null);
    activeBundleIdRef.current = null;
    importingRef.current = false;
    setError(null);
    setStep("show-init");
  };

  const handleScanPart = async (raw: string) => {
    if (importingRef.current) return;
    setError(null);
    try {
      const part = decodeMoveBundlePartV2(raw);
      let base = scannedRef.current;
      if (activeBundleIdRef.current && activeBundleIdRef.current !== part.bundleId) {
        base = new Map();
      }
      activeBundleIdRef.current = part.bundleId;
      const next = new Map(base);
      next.set(part.part, raw);
      scannedRef.current = next;
      setScanned(next);
      setTotalExpected(part.total);

      if (next.size === part.total) {
        importingRef.current = true;
        const res = await importEncryptedMoveBundle([...next.values()], session);
        importingRef.current = false;
        if (!res.ok) {
          setError(res.error ?? "Transfer failed.");
          if (session.finalized) {
            wipeMoveReceiverSessionV2(session);
            setSession(createMoveReceiverSessionV2());
            scannedRef.current = new Map();
            setScanned(new Map());
            setTotalExpected(null);
            activeBundleIdRef.current = null;
            setStep("show-init");
          }
          return;
        }
        setConfirmCode(res.confirmCode ?? "");
        setMovedCount(res.movedPeopleCount ?? 0);
        setStep("done");
      }
    } catch (e) {
      importingRef.current = false;
      setError(e instanceof Error ? e.message : "Could not read that QR code.");
    }
  };

  if (step === "done") {
    const spokenCode = confirmCode.split("").join(" ");
    return (
      <ScreenShell
        title="Everyone is here"
        bgOverride={t.matchBg}
        footer={<ActionButton label="Open my list" variant="primary" onPress={() => setLeaveConfirmOpen(true)} />}
      >
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16 }}>
          <AppIcon name="ok" size={64} color={t.matchInk} strokeWidth={3} />
          <Text style={{ fontSize: 20, fontWeight: "700", color: t.matchInk, textAlign: "center" }}>
            Type this code on your old phone to confirm and erase it:
          </Text>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.6}
            accessibilityLabel={`Confirmation code: ${spokenCode}`}
            style={{ width: "100%", textAlign: "center", fontSize: 48, fontWeight: "800", color: t.matchInk, fontVariant: ["tabular-nums"] }}
          >
            {confirmCode}
          </Text>
          <Text style={{ fontSize: 16, color: t.matchInk, textAlign: "center" }}>
            Moved {movedCount} {movedCount === 1 ? "person" : "people"}.
          </Text>
        </View>
        <SheetModal
          visible={leaveConfirmOpen}
          onClose={() => setLeaveConfirmOpen(false)}
          title="Entered the 6-digit code on your old phone?"
          reduceMotion={meta.reduceMotion}
        >
          <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
            Once you leave this screen, this 6-digit code cannot be shown again. Make sure you typed {spokenCode} into your old phone first.
          </Text>
          <ActionButton
            label="Yes, I entered it — open my list"
            variant="primary"
            onPress={() => {
              setLeaveConfirmOpen(false);
              onDone();
            }}
          />
          <ActionButton
            label="Stay here"
            variant="secondary"
            onPress={() => setLeaveConfirmOpen(false)}
          />
        </SheetModal>
      </ScreenShell>
    );
  }

  if (step === "scan") {
    const missingParts: number[] = [];
    if (totalExpected) {
      for (let i = 1; i <= totalExpected; i++) {
        if (!scanned.has(i)) missingParts.push(i);
      }
    }
    return (
      <ScreenShell title="Scan encrypted QR parts" onBack={() => setStep("show-init")}>
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 16, color: t.inkMuted }}>
          {totalExpected
            ? `Scanned ${scanned.size} of ${totalExpected} parts.${missingParts.length > 0 && missingParts.length <= 4 ? ` Missing: ${missingParts.join(", ")}.` : ""}`
            : "Scan part 1 from your old phone."}
          {` (${Math.max(0, Math.floor((session.expiresAtSec - nowSec) / 60))}m left)`}
        </Text>
        <View style={{ marginHorizontal: -18 }}>
          <QrScannerBox
            height={scannerHeight}
            helperText="Point at the QR code on your old phone."
            onScan={(raw) => void handleScanPart(raw)}
          />
        </View>
        {error ? (
          <View style={{ gap: 10 }}>
            <Banner kind="warn" body={error} />
            <ActionButton label="Start over" variant="secondary" onPress={resetTransferSession} />
          </View>
        ) : null}
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      title="Receive from old phone"
      onBack={onBack}
      footer={
        <ActionButton
          label="Old phone scanned it — scan parts"
          icon="camera"
          variant="primary"
          onPress={() => setStep("scan")}
        />
      }
    >
      <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
        On your old phone, open Settings → Move to a new phone, and scan this temporary code.
      </Text>
      {error ? <Banner kind="warn" body={error} /> : null}
      <Card style={{ alignItems: "center", paddingVertical: 20 }}>
        <View style={{ padding: 10, backgroundColor: "#FFFFFF", borderRadius: 16 }}>
          <RealQrCode value={session.initQr} size={qrSize} label="New phone transfer receiving QR code" />
        </View>
        <Text style={{ fontSize: 13, color: t.inkMuted, textAlign: "center" }}>
          Public receiving key only — safe to show your old phone.
        </Text>
      </Card>
    </ScreenShell>
  );
}
