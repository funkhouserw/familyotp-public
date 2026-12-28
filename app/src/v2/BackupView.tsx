import React, { useEffect, useRef, useState } from "react";
import { AppState, Text, TextInput, View } from "react-native";
import { autocompleteWords } from "../core/otp";
import { rememberFailure } from "../app/views/checking/failures";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { usePreventScreenCapture } from "../storage/screenCapture";
import type { PersonRecord } from "../storage/vault";
import { ActionButton, Banner, Card, Chip, ScreenShell, SectionLabel, SheetModal } from "../ui/controls";

/** Per-person one-time backup phrases (S22, §3.6, Q4). Device auth required to reveal your own. */
export function BackupView({
  person,
  mockAuthResult,
  onBack
}: {
  person: PersonRecord;
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
}) {
  const {
    meta,
    nowSec,
    getPersonOwnBackupPhrases,
    getPersonBackupAttemptsLeft,
    checkPersonBackupPhrase,
    burnPersonBackupSlot
  } = useFamilyOtp();
  usePreventScreenCapture(meta.blockScreenshots !== false);
  const t = useAppTheme();

  const [candidate, setCandidate] = useState("");
  const [checkMsg, setCheckMsg] = useState<{ kind: "match" | "warn" | "stop"; text: string } | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [confirmBurnSlot, setConfirmBurnSlot] = useState<number | null>(null);
  const checkingRef = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") {
        setRevealed(false);
      }
    });
    return () => sub.remove();
  }, []);

  const attemptsLeft = getPersonBackupAttemptsLeft(person.id);
  const theirUnusedSlots = 3 - person.backupBurnedTheirSlots.length;
  const myPhrases = revealed ? getPersonOwnBackupPhrases(person.id) : [];
  const lastWord = candidate.trim().split(/\s+/).pop() ?? "";
  const suggestions =
    person.backupFormat === "words4" && lastWord.length >= 2 && !/\s$/.test(candidate)
      ? autocompleteWords(lastWord, 4)
      : [];

  const handleReveal = async () => {
    setAuthMsg(null);
    const res = await requireDeviceAuth("Confirm it’s you to view your backup phrases", mockAuthResult);
    if (res === "authenticated") {
      setRevealed(true);
    } else if (res === "no-passcode") {
      setAuthMsg("Set a phone passcode in device Settings first before revealing backup phrases.");
    } else {
      setAuthMsg("Canceled. Phrases stay hidden.");
    }
  };

  const handleCheck = async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setCheckMsg(null);
    try {
      const res = await checkPersonBackupPhrase(person.id, candidate);
      if (res.matched) {
        setCandidate("");
        setCheckMsg({
          kind: "match",
          text: `Matched slot #${res.matchedSlot}. That slot is now marked used on this phone — remind ${person.name} to cross it off.`
        });
      } else if (res.attemptsLeft === 0) {
        rememberFailure(person.name, nowSec, person.id);
        setCheckMsg({
          kind: "stop",
          text: "Too many wrong tries. Hang up and wait until you reach them another way."
        });
      } else {
        setCheckMsg({
          kind: "warn",
          text: `Didn’t match any unused backup phrase. ${res.attemptsLeft} tries left.`
        });
      }
    } finally {
      checkingRef.current = false;
    }
  };

  return (
    <ScreenShell title="Backup phrases" onBack={onBack}>
      <Banner
        kind="info"
        body={`Ask for ${person.name}’s backup phrase if their phone is dead. Never read your own phrases to an unexpected caller.`}
      />

      {attemptsLeft === 0 ? (
        <Banner
          kind="stop"
          title="Locked after 3 wrong tries"
          body={`Re-add ${person.name} safely after calling them back on a number you know to reset backup phrases.`}
        />
      ) : null}

      <SectionLabel>Check {person.name}’s phrase</SectionLabel>
      <Text style={{ fontSize: 14, color: theirUnusedSlots <= 0 ? t.danger : t.inkMuted }}>
        {theirUnusedSlots <= 0
          ? `All 3 of ${person.name}’s backup phrases have been used. Re-add them in person or by callback to make fresh ones.`
          : `${theirUnusedSlots} of 3 unused phrases left for ${person.name}.`}
      </Text>
      <TextInput
        value={candidate}
        onChangeText={setCandidate}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={person.backupFormat === "words4" ? "Enter 4 words they read out" : "Enter 6 digits they read out"}
        placeholderTextColor={t.inkSubtle}
        accessibilityLabel={`Backup phrase from ${person.name}`}
        style={{
          minHeight: 54,
          borderRadius: 16,
          backgroundColor: t.surface,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
          paddingHorizontal: 16,
          fontSize: 17,
          color: t.ink
        }}
      />
      {suggestions.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {suggestions.map((w) => (
            <Chip
              key={w}
              label={w}
              selected={false}
              onPress={() => {
                const idx = candidate.lastIndexOf(" ");
                setCandidate(`${idx >= 0 ? candidate.slice(0, idx + 1) : ""}${w} `);
              }}
            />
          ))}
        </View>
      ) : null}
      <ActionButton
        label={`Check phrase (${attemptsLeft} left)`}
        variant="primary"
        disabled={attemptsLeft === 0 || !candidate.trim()}
        onPress={() => void handleCheck()}
      />
      {checkMsg ? <Banner kind={checkMsg.kind} body={checkMsg.text} /> : null}

      <SectionLabel>Your own phrases (write on paper)</SectionLabel>
      {!revealed ? (
        <Card>
          <Text style={{ fontSize: 15, color: t.inkMuted }}>
            Hidden until you unlock with your phone passcode or biometrics.
          </Text>
          <ActionButton label="Show my backup phrases" icon="lock" onPress={() => void handleReveal()} />
          {authMsg ? <Banner kind="warn" body={authMsg} /> : null}
        </Card>
      ) : (
        <Card>
          {myPhrases.map((slot) => (
            <View
              key={slot.slot}
              style={{
                gap: 6,
                paddingVertical: 6,
                borderBottomWidth: slot.slot < 3 ? 1 : 0,
                borderBottomColor: t.border
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <Text style={{ fontSize: 14, fontWeight: "700", color: t.inkSubtle }}>
                  #{slot.slot} {slot.burned ? "(used)" : ""}
                </Text>
                {!slot.burned ? (
                  <Chip
                    label="Mark used"
                    selected={false}
                    onPress={() => setConfirmBurnSlot(slot.slot)}
                  />
                ) : null}
              </View>
              <Text
                accessibilityLabel={slot.burned ? `${slot.phrase} (already used)` : slot.phrase}
                style={{
                  fontSize: 18,
                  fontWeight: "800",
                  color: t.ink,
                  opacity: slot.burned ? 0.5 : 1,
                  textDecorationLine: slot.burned ? "line-through" : "none"
                }}
              >
                {slot.phrase}
              </Text>
            </View>
          ))}
          <Text style={{ fontSize: 13, color: t.inkMuted }}>
            To get a fresh set of backup phrases that stays in sync on both phones, add each other again from {person.name}’s page (“Change format or refresh rate”).
          </Text>
        </Card>
      )}

      <SheetModal
        visible={confirmBurnSlot !== null}
        onClose={() => setConfirmBurnSlot(null)}
        title={`Mark phrase #${confirmBurnSlot ?? ""} as used?`}
        reduceMotion={meta.reduceMotion}
      >
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          Once marked as used, this backup phrase cannot be undone on this phone.
        </Text>
        <ActionButton
          label="Yes, mark as used"
          variant="danger"
          onPress={() => {
            const slot = confirmBurnSlot;
            setConfirmBurnSlot(null);
            if (slot !== null) void burnPersonBackupSlot(person.id, "me", slot);
          }}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={() => setConfirmBurnSlot(null)} />
      </SheetModal>
    </ScreenShell>
  );
}
