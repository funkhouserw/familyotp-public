import React, { useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";
import {
  parseAsyncSnippet,
  parseLiteralMessageSnippet,
  verifyAsyncStamp,
  verifyLiteralCodeAtTimestamp,
  type LivePresetId,
  type RefreshPeriod
} from "../core/otp";
import { wipeBytes } from "../core/encoding";
import { GROUP_SHARED_SPEAKER_ID } from "../core/groupInvite";
import { findStamps } from "../app/views/messages/findStamps";
import { readTime, ZONES } from "../app/views/messages/typedStamp";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import {
  ActionButton,
  Banner,
  Card,
  Chip,
  formatPasscodeLine,
  ListRow,
  ScreenShell,
  SectionLabel,
  SegmentedTabs,
  SheetModal
} from "../ui/controls";

function localDateStr(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function localOffsetStr(unixSec: number): string {
  const min = -new Date(unixSec * 1000).getTimezoneOffset();
  const sign = min < 0 ? "-" : "+";
  const hh = String(Math.floor(Math.abs(min) / 60)).padStart(2, "0");
  const mm = String(Math.abs(min) % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

function offsetMinutesToStr(min: number): string {
  const sign = min < 0 ? "-" : "+";
  const hh = String(Math.floor(Math.abs(min) / 60)).padStart(2, "0");
  const mm = String(Math.abs(min) % 60).padStart(2, "0");
  return `${sign}${hh}:${mm}`;
}

function placeholderForPreset(presetId: LivePresetId): string {
  switch (presetId) {
    case "n_4@v1":
      return "12 34";
    case "n_6@v1":
      return "482 910";
    case "w_2@v1":
      return "acorn lantern";
    case "w_3@v1":
      return "acorn lantern harbor";
    case "cs_kid_3@v1":
    case "cs_std_3@v1":
      return "Red Circle, Blue Star, Yellow Triangle";
    case "c_only_5@v1":
      return "Red, Blue, Yellow, Green, Red";
    case "s_only_5@v1":
      return "Circle, Square, Star, Triangle, Circle";
  }
}

type TargetChoice =
  | { kind: "person"; id: string; name: string; presetId: LivePresetId; periodSeconds: RefreshPeriod }
  | { kind: "group"; id: string; name: string; presetId: LivePresetId; periodSeconds: RefreshPeriod };

/**
 * Literal-code older-timestamp checker (replaces the separate 6/8-digit stamp format):
 *   - Checks the sender's ACTUAL live code (or shared group code) at any past date & time
 *   - Allows ±1 window grace (so "sent at 7:56, arrived at 7:58" matches cleanly)
 *   - Still accepts legacy `Family OTP (...)` snippets if pasted
 *   - Always includes "If it’s about money, call back first."
 */
export function MessagesView({
  initialPersonId,
  initialGroupId,
  onBack
}: {
  initialPersonId?: string;
  initialGroupId?: string;
  onBack: () => void;
}) {
  const t = useAppTheme();
  const { people, groups, meta, nowSec, getPersonSecret, getGroupSecret } = useFamilyOtp();

  const choices = useMemo<TargetChoice[]>(() => {
    const out: TargetChoice[] = [];
    for (const p of people) {
      if (p.status !== "active") continue;
      out.push({
        kind: "person",
        id: p.id,
        name: p.name,
        presetId: p.theirPresetId as LivePresetId,
        periodSeconds: p.theirPeriodSeconds as RefreshPeriod
      });
    }
    for (const g of groups) {
      if (!g.sharedCodeEnabled || !g.sharedPresetId || !g.sharedPeriodSeconds) continue;
      out.push({
        kind: "group",
        id: g.id,
        name: g.name,
        presetId: g.sharedPresetId as LivePresetId,
        periodSeconds: g.sharedPeriodSeconds as RefreshPeriod
      });
    }
    return out;
  }, [people, groups]);

  const defaultKey = initialGroupId
    ? `group:${initialGroupId}`
    : initialPersonId
      ? `person:${initialPersonId}`
      : choices[0]
        ? `${choices[0].kind}:${choices[0].id}`
        : "";

  const [selectedKey, setSelectedKey] = useState(defaultKey);
  const selected = choices.find((c) => `${c.kind}:${c.id}` === selectedKey) ?? choices[0] ?? null;

  const [checkTab, setCheckTab] = useState<"paste" | "manual">("paste");
  const [pasteInput, setPasteInput] = useState("");
  const [manualDate, setManualDate] = useState(() => localDateStr(nowSec));
  const [manualTime, setManualTime] = useState("");
  const [manualOffset, setManualOffset] = useState(() => localOffsetStr(nowSec));
  const [manualCode, setManualCode] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [result, setResult] = useState<{
    kind: "match" | "warn" | "stop";
    title: string;
    body: string;
  } | null>(null);

  const checkAgainstTarget = async (opts: {
    target: TargetChoice;
    codeText: string;
    offsetsToTry: string[];
    dateStr: string;
    timeStr: string;
    explicitUnixSec?: number;
  }) => {
    const { target, codeText, offsetsToTry, dateStr, timeStr, explicitUnixSec } = opts;
    const person = target.kind === "person" ? people.find((p) => p.id === target.id) : undefined;
    const secret =
      target.kind === "person" ? await getPersonSecret(target.id) : await getGroupSecret(target.id);
    if (!secret) {
      setResult({
        kind: "warn",
        title: "No active key",
        body: `Add ${target.name} again (or rotate the group code) before checking older codes.`
      });
      return;
    }

    const candidatesSec: Array<{ unixSec: number; off: string }> = [];
    if (explicitUnixSec !== undefined) {
      candidatesSec.push({ unixSec: explicitUnixSec, off: offsetsToTry[0] ?? localOffsetStr(nowSec) });
    } else {
      const [y, mo, dd] = dateStr.split("-").map(Number);
      const [hh, mi] = timeStr.split(":").map(Number);
      for (const off of offsetsToTry) {
        const m = /^([+-])(\d{2}):(\d{2})$/.exec(off.trim());
        if (!m) continue;
        const sign = m[1] === "-" ? -1 : 1;
        const oh = Number(m[2]);
        const om = Number(m[3]);
        if (oh > 14 || om > 59) continue;
        const offsetMin = sign * (oh * 60 + om);
        const d = new Date(Date.UTC(y, mo - 1, dd, hh, mi, 0));
        if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== dd) continue;
        candidatesSec.push({ unixSec: Math.floor(d.getTime() / 1000) - offsetMin * 60, off });
      }
      if (candidatesSec.length === 0) {
        wipeBytes(secret);
        setResult({
          kind: "warn",
          title: "Invalid date or UTC offset",
          body: "Use YYYY-MM-DD, HH:MM, and an offset like -08:00 (or leave offset blank)."
        });
        return;
      }
    }

    try {
      let ownMatched = false;
      let sawFuture = false;
      let sawBadFormat = false;

      for (const { unixSec, off } of candidatesSec) {
        if (target.kind === "person" && person) {
          const own = verifyLiteralCodeAtTimestamp({
            secret,
            scopeId: person.id,
            speakerId: person.mySpeakerId,
            presetId: person.myPresetId as LivePresetId,
            periodSeconds: person.myPeriodSeconds as RefreshPeriod,
            candidateRaw: codeText,
            stampUnixSeconds: unixSec,
            nowSec
          });
          if (own.status === "matched") ownMatched = true;
          if (own.status === "future-refused") sawFuture = true;

          const check = verifyLiteralCodeAtTimestamp({
            secret,
            scopeId: person.id,
            speakerId: person.theirSpeakerId,
            presetId: person.theirPresetId as LivePresetId,
            periodSeconds: person.theirPeriodSeconds as RefreshPeriod,
            candidateRaw: codeText,
            stampUnixSeconds: unixSec,
            nowSec
          });
          if (check.status === "bad-format") sawBadFormat = true;
          if (check.status === "future-refused") {
            sawFuture = true;
            continue;
          }
          if (check.status === "matched") {
            setResult({
              kind: check.staleWarning ? "warn" : "match",
              title: `That matched ${person.name}’s code (${check.ageLabel})`,
              body: `If it’s about money, call back first. Matched for ${dateStr} ${timeStr} ${off}. Older codes can be copied, and a match isn’t tied to the message wording.`
            });
            return;
          }
        } else {
          const check = verifyLiteralCodeAtTimestamp({
            secret,
            scopeId: target.id,
            speakerId: GROUP_SHARED_SPEAKER_ID,
            presetId: target.presetId,
            periodSeconds: target.periodSeconds,
            candidateRaw: codeText,
            stampUnixSeconds: unixSec,
            nowSec
          });
          if (check.status === "bad-format") sawBadFormat = true;
          if (check.status === "future-refused") {
            sawFuture = true;
            continue;
          }
          if (check.status === "matched") {
            setResult({
              kind: check.staleWarning ? "warn" : "match",
              title: `That matched ${target.name}’s group code (${check.ageLabel})`,
              body: `If it’s about money, call back first. Matched for ${dateStr} ${timeStr} ${off}. Shared group codes prove someone in the group had that code — not who typed the message.`
            });
            return;
          }
        }
      }

      if (ownMatched && person) {
        setResult({
          kind: "warn",
          title: "That’s your own code reflected back",
          body: `Don’t rely on this message. Call ${person.name} back on their usual number.`
        });
      } else if (sawFuture) {
        setResult({
          kind: "warn",
          title: "Timestamp is in the future",
          body: "Check the date, time, and UTC offset. If it’s about money, call back first."
        });
      } else if (sawBadFormat) {
        setResult({
          kind: "warn",
          title: "Check the code format",
          body: `${target.name} uses ${formatPasscodeLine(target.presetId, target.periodSeconds)}. Example: ${placeholderForPreset(target.presetId)}.`
        });
      } else {
        setResult({
          kind: "warn",
          title: `That didn’t match ${target.name}’s code`,
          body: `Double-check the date, time, and code — or call ${target.name} back on their usual number.`
        });
      }
    } finally {
      wipeBytes(secret);
    }
  };

  const handleCheckPaste = async () => {
    const raw = pasteInput.trim();
    if (!raw) {
      setResult({ kind: "warn", title: "Paste a message first", body: "Copy the email or text containing the code and time." });
      return;
    }
    if (!selected) {
      setResult({ kind: "warn", title: "Choose who you’re checking", body: "Pick a person or shared group first." });
      return;
    }

    // 1. Try literal-code snippet ("482 910 — 2026-12-24 08:17 -08:00")
    const literal = parseLiteralMessageSnippet(raw);
    if (literal) {
      await checkAgainstTarget({
        target: selected,
        codeText: literal.codeText,
        offsetsToTry: [literal.offsetStr],
        dateStr: literal.dateStr,
        timeStr: literal.timeStr,
        explicitUnixSec: literal.unixSeconds
      });
      return;
    }

    // 2. Legacy fallback for old Family OTP (...) async snippets
    const legacy = findStamps(raw)[0]?.parsed ?? (parseAsyncSnippet(raw) || null);
    if (legacy && selected.kind === "person") {
      const person = people.find((p) => p.id === selected.id);
      const secret = person ? await getPersonSecret(person.id) : null;
      if (person && secret) {
        try {
          const own = verifyAsyncStamp({
            secret,
            scopeId: person.id,
            speakerId: person.mySpeakerId,
            candidateDigits: legacy.digits,
            stampUnixSeconds: legacy.unixSeconds,
            nowSec
          });
          if (own.status === "matched") {
            setResult({ kind: "warn", title: "That’s your own code reflected back", body: `Call ${person.name} back on their usual number.` });
            return;
          }
          const check = verifyAsyncStamp({
            secret,
            scopeId: person.id,
            speakerId: person.theirSpeakerId,
            candidateDigits: legacy.digits,
            stampUnixSeconds: legacy.unixSeconds,
            nowSec
          });
          if (check.status === "matched") {
            setResult({
              kind: check.staleWarning ? "warn" : "match",
              title: `That matched an older stamp from ${person.name} (${check.ageLabel})`,
              body: "If it’s about money, call back first."
            });
            return;
          }
        } finally {
          wipeBytes(secret);
        }
      }
    }

    setResult({
      kind: "warn",
      title: "Couldn’t find a code & time in that text",
      body: "Try the “Type date & code” tab instead (for example: 482 910 at 2026-12-24 08:17)."
    });
  };

  const handleCheckManual = async () => {
    if (!selected) {
      setResult({ kind: "warn", title: "Choose who you’re checking", body: "Pick a person or shared group first." });
      return;
    }
    const cleanDate = manualDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      setResult({ kind: "warn", title: "Check the date", body: "Enter YYYY-MM-DD (for example 2026-12-24)." });
      return;
    }
    const parsedTime = readTime(manualTime.trim());
    if (!parsedTime) {
      setResult({ kind: "warn", title: "Check the time", body: "Enter 24-hour time HH:MM (for example 07:56 or 14:05)." });
      return;
    }
    if (!manualCode.trim()) {
      setResult({ kind: "warn", title: "Enter the code", body: `Example: ${placeholderForPreset(selected.presetId)}.` });
      return;
    }
    const hh = String(parsedTime.hour).padStart(2, "0");
    const mi = String(parsedTime.minute).padStart(2, "0");
    const trimmedOff = manualOffset.trim();
    const offsetsToTry = trimmedOff
      ? [trimmedOff]
      : [
          localOffsetStr(nowSec),
          ...ZONES.map(offsetMinutesToStr).filter((z) => z !== localOffsetStr(nowSec))
        ];

    await checkAgainstTarget({
      target: selected,
      codeText: manualCode,
      offsetsToTry,
      dateStr: cleanDate,
      timeStr: `${hh}:${mi}`
    });
  };

  return (
    <ScreenShell title="Check an older code" onBack={onBack}>
      <Banner
        kind="info"
        body="Checks the exact same code shown on your contact or group page at an earlier date and time (±1 window grace for delivery delays like 7:56 → 7:58). If it’s about money, call back first."
      />

      {choices.length === 0 ? (
        <Card>
          <Text style={{ fontSize: 16, color: t.inkMuted }}>
            Add someone or turn on a shared group code first.
          </Text>
        </Card>
      ) : (
        <>
          <SectionLabel>Who or which group?</SectionLabel>
          {choices.length > 6 ? (
            <ActionButton
              label={
                selected
                  ? `${selected.name}${selected.kind === "group" ? " (Group)" : ""}`
                  : "Pick a person or group"
              }
              icon={selected?.kind === "group" ? "group" : "person"}
              variant="secondary"
              onPress={() => {
                setPickerQuery("");
                setPickerOpen(true);
              }}
            />
          ) : (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {choices.map((c) => {
                const key = `${c.kind}:${c.id}`;
                return (
                  <Chip
                    key={key}
                    label={c.kind === "group" ? `${c.name} (Group)` : c.name}
                    selected={selectedKey === key}
                    onPress={() => {
                      setSelectedKey(key);
                      setResult(null);
                    }}
                  />
                );
              })}
            </View>
          )}
          {selected ? (
            <Text style={{ fontSize: 13, color: t.inkMuted }}>
              Uses {formatPasscodeLine(selected.presetId, selected.periodSeconds)}.
            </Text>
          ) : null}

          <View style={{ minHeight: 54 }}>
            <SegmentedTabs
              tabs={[
                { key: "paste", label: "Paste message" },
                { key: "manual", label: "Type date & code" }
              ]}
              value={checkTab}
              onChange={(next) => {
                setCheckTab(next);
                setResult(null);
              }}
            />
          </View>

          {checkTab === "paste" ? (
            <>
              <TextInput
                value={pasteInput}
                onChangeText={(v) => {
                  setPasteInput(v);
                  setResult(null);
                }}
                multiline
                autoCorrect={false}
                autoCapitalize="none"
                placeholder="Paste e.g. “482 910 — 2026-12-24 07:56 -08:00”"
                placeholderTextColor={t.inkSubtle}
                accessibilityLabel="Paste message to check"
                style={{
                  minHeight: 110,
                  borderRadius: 16,
                  backgroundColor: t.surface,
                  borderWidth: t.isHighContrast ? 2 : 1,
                  borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                  padding: 14,
                  fontSize: 16,
                  color: t.ink,
                  textAlignVertical: "top"
                }}
              />
              <View style={{ flexDirection: "row", gap: 10 }}>
                <ActionButton
                  label="Paste from clipboard"
                  icon="copy"
                  variant="secondary"
                  onPress={() => {
                    void (async () => {
                      try {
                        const Clipboard = await import("expo-clipboard");
                        const text = await Clipboard.getStringAsync();
                        if (text) {
                          setPasteInput(text);
                          setResult(null);
                        }
                      } catch {
                        // Clipboard optional
                      }
                    })();
                  }}
                  style={{ flex: 1 }}
                />
                <ActionButton label="Check it" variant="primary" onPress={() => void handleCheckPaste()} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <Card>
              <Text style={{ fontSize: 14, color: t.inkMuted }}>
                Leave UTC offset blank to check across common time zones automatically.
              </Text>
              <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Date (YYYY-MM-DD)</Text>
              <TextInput
                value={manualDate}
                onChangeText={(v) => {
                  setManualDate(v);
                  setResult(null);
                }}
                placeholder="2026-12-24"
                placeholderTextColor={t.inkSubtle}
                accessibilityLabel="Message date as YYYY-MM-DD"
                style={{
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
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Time</Text>
                  <TextInput
                    value={manualTime}
                    onChangeText={(v) => {
                      setManualTime(v);
                      setResult(null);
                    }}
                    autoCorrect={false}
                    autoCapitalize="none"
                    placeholder="e.g. 3:20 PM or 15:20"
                    placeholderTextColor={t.inkSubtle}
                    accessibilityLabel="Message time, such as 3:20 PM or 15:20"
                    style={{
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
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>UTC offset</Text>
                  <TextInput
                    value={manualOffset}
                    onChangeText={(v) => {
                      setManualOffset(v);
                      setResult(null);
                    }}
                    placeholder="blank = auto"
                    placeholderTextColor={t.inkSubtle}
                    accessibilityLabel="UTC offset, optional"
                    style={{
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
                </View>
              </View>
              <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Code</Text>
              <TextInput
                value={manualCode}
                onChangeText={(v) => {
                  setManualCode(v);
                  setResult(null);
                }}
                autoCorrect={false}
                autoCapitalize="none"
                placeholder={selected ? placeholderForPreset(selected.presetId) : "482 910"}
                placeholderTextColor={t.inkSubtle}
                accessibilityLabel="Code from message"
                style={{
                  minHeight: 50,
                  borderRadius: 14,
                  backgroundColor: t.bg,
                  borderWidth: t.isHighContrast ? 2 : 1,
                  borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                  paddingHorizontal: 14,
                  fontSize: 18,
                  color: t.ink
                }}
              />
              <ActionButton label="Check date & code" variant="primary" onPress={() => void handleCheckManual()} />
            </Card>
          )}

          {result ? <Banner kind={result.kind} title={result.title} body={result.body} /> : null}
        </>
      )}

      <Text style={{ fontSize: 13, lineHeight: 19, color: t.inkSubtle, paddingTop: 4 }}>
        Need to add your code to an email or text you’re sending? Open your passcode (or a shared group code) and tap “Copy with time”.
      </Text>

      <SheetModal
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Who or which group?"
        reduceMotion={meta.reduceMotion}
      >
        <TextInput
          value={pickerQuery}
          onChangeText={setPickerQuery}
          placeholder="Search people or groups"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Search people or groups"
          style={{
            minHeight: 48,
            borderRadius: 16,
            backgroundColor: t.bg,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 14,
            fontSize: 16,
            color: t.ink
          }}
        />
        {choices
          .filter((c) => !pickerQuery.trim() || c.name.toLowerCase().includes(pickerQuery.trim().toLowerCase()))
          .map((c) => {
            const key = `${c.kind}:${c.id}`;
            return (
              <ListRow
                key={key}
                title={c.name}
                subtitle={c.kind === "group" ? "Shared group code" : formatPasscodeLine(c.presetId, c.periodSeconds)}
                onPress={() => {
                  setSelectedKey(key);
                  setResult(null);
                  setPickerOpen(false);
                }}
              />
            );
          })}
      </SheetModal>
    </ScreenShell>
  );
}
