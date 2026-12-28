import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, Share, Text, TextInput, useWindowDimensions, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { QrScannerBox } from "../components/QrScannerBox";
import { RealQrCode } from "../components/RealQrCode";
import { shareQrImageNative } from "../components/shareQrImage";
import { wipeBytes } from "../core/encoding";
import { decodeGroupInvite, GroupInviteError } from "../core/groupInvite";
import {
  ALLOWED_PERIODS,
  APPROVED_LIVE_PRESETS,
  formatLiteralCodeWithTime,
  getSecondsRemaining,
  type LivePresetId,
  type RefreshPeriod
} from "../core/otp";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import { usePreventScreenCapture } from "../storage/screenCapture";
import type { GroupRecord, PersonRecord } from "../storage/vault";
import { Avatar, GroupAvatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  Chip,
  formatAddedRecency,
  formatPasscodeLine,
  formatPresetShort,
  formatRateShort,
  IconButton,
  ListRow,
  LiveCodeStrip,
  ScreenShell,
  SectionLabel,
  SegmentedTabs,
  SheetModal
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

function formatInviteCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = String(s % 60).padStart(2, "0");
  return `${m}:${rem}`;
}

export function GroupDetailView({
  group,
  showAllCodes = false,
  onSetShowAllCodes,
  mockAuthResult,
  onBack,
  onEdit,
  onOpenPerson,
  onCheckOlderCode
}: {
  group: GroupRecord;
  showAllCodes?: boolean;
  onSetShowAllCodes?: (show: boolean) => void;
  mockAuthResult?: DeviceAuthResult;
  onBack: () => void;
  onEdit: () => void;
  onOpenPerson: (p: PersonRecord) => void;
  onCheckOlderCode?: () => void;
}) {
  const t = useAppTheme();
  const { width } = useWindowDimensions();
  const qrSize = Math.max(168, Math.min(220, width - 96));
  const {
    people,
    meta,
    nowSec,
    updateGroup,
    getPersonLiveCode,
    getGroupLiveCode,
    enableOrRotateGroupSharedCode,
    disableGroupSharedCode,
    createGroupInvite
  } = useFamilyOtp();

  const [menuOpen, setMenuOpen] = useState(false);
  const [setupSheetOpen, setSetupSheetOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [disableConfirmOpen, setDisableConfirmOpen] = useState(false);
  const menuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Allow screenshots/sharing while the 10-min temporary invite sheet is open.
  usePreventScreenCapture(Boolean(group.sharedCodeEnabled) && !inviteOpen && meta.blockScreenshots !== false);

  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [revealSheetOpen, setRevealSheetOpen] = useState(false);
  const [revealAuthMsg, setRevealAuthMsg] = useState<string | null>(null);

  // Shared group code setup / rotate state
  const [setupPreset, setSetupPreset] = useState<LivePresetId>(
    (group.sharedPresetId as LivePresetId | undefined) ?? "n_6@v1"
  );
  const [setupPeriod, setSetupPeriod] = useState<RefreshPeriod>(
    (group.sharedPeriodSeconds as RefreshPeriod | undefined) ?? 300
  );
  const [manageSheetOpen, setManageSheetOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const copyCodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [inviteData, setInviteData] = useState<{ token: string; url: string; expiresAtSec: number } | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const copyInviteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyCodeTimerRef.current) clearTimeout(copyCodeTimerRef.current);
      if (copyInviteTimerRef.current) clearTimeout(copyInviteTimerRef.current);
      if (menuTimerRef.current) clearTimeout(menuTimerRef.current);
    };
  }, []);

  const openAfterMenu = (fn: () => void) => {
    if (menuTimerRef.current) clearTimeout(menuTimerRef.current);
    if (Platform.OS === "ios") {
      menuTimerRef.current = setTimeout(fn, 260);
    } else {
      fn();
    }
  };

  const members = useMemo(
    () => people.filter((p) => group.memberIds.includes(p.id)).sort((a, b) => a.name.localeCompare(b.name)),
    [people, group.memberIds]
  );

  const hasRevealableMembers = useMemo(
    () => members.some((p) => p.status === "active" && !meta.defaultBlindCheck && !p.requireBlindCheck),
    [members, meta.defaultBlindCheck]
  );

  const groupLiveCode = group.sharedCodeEnabled ? getGroupLiveCode(group.id) : null;
  const groupPeriod = (group.sharedPeriodSeconds as RefreshPeriod | undefined) ?? 300;
  const groupSecsLeft = getSecondsRemaining(nowSec, groupPeriod);
  const inviteSecsLeft = inviteData ? Math.max(0, inviteData.expiresAtSec - nowSec) : 0;

  const togglePin = async () => {
    setPinMsg(null);
    const res = await updateGroup(group.id, { pinned: !group.pinned });
    if (res.pinLimited) {
      setPinMsg("You can pin up to 4 people or groups. Unpin one first.");
    }
  };

  const handleUnlockAllCodes = async () => {
    setRevealAuthMsg(null);
    const res = await requireDeviceAuth("Confirm it’s you to show all live codes", mockAuthResult);
    if (res === "authenticated") {
      onSetShowAllCodes?.(true);
      setRevealSheetOpen(false);
    } else if (res === "no-passcode") {
      setRevealAuthMsg("Set a phone passcode or Face ID/fingerprint in your phone’s Settings first.");
    } else {
      setRevealAuthMsg("Canceled — codes stay hidden.");
    }
  };

  const handleCopyGroupCodeWithTime = async () => {
    if (!groupLiveCode) return;
    const utcOffsetMinutes = -new Date(nowSec * 1000).getTimezoneOffset();
    const text = formatLiteralCodeWithTime({ code: groupLiveCode, unixSeconds: nowSec, utcOffsetMinutes });
    try {
      await Clipboard.setStringAsync(text);
      setCopiedCode(true);
      if (copyCodeTimerRef.current) clearTimeout(copyCodeTimerRef.current);
      copyCodeTimerRef.current = setTimeout(() => setCopiedCode(false), 3000);
    } catch {
      // Clipboard optional
    }
  };

  const openFreshInvite = async () => {
    setInviteError(null);
    setCopiedInvite(false);
    setInviteOpen(true);
    try {
      const inv = await createGroupInvite(group.id);
      if (!inv) {
        setInviteData(null);
        setInviteError("Could not build an invite right now. Try rotating the group code first.");
      } else {
        setInviteData(inv);
      }
    } catch (e) {
      setInviteData(null);
      setInviteError(e instanceof Error ? e.message : "Could not build an invite.");
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteData) return;
    try {
      await Clipboard.setStringAsync(inviteData.url);
      setCopiedInvite(true);
      if (copyInviteTimerRef.current) clearTimeout(copyInviteTimerRef.current);
      copyInviteTimerRef.current = setTimeout(() => setCopiedInvite(false), 3000);
    } catch {
      // Selectable below
    }
  };

  const handleShareInviteLink = async () => {
    if (!inviteData) return;
    try {
      await Share.share({
        message: `Join “${group.name}” in Family OTP (link expires in 10 minutes):\n${inviteData.url}`
      });
    } catch {
      // Dismissed
    }
  };

  const handleEnableShared = async () => {
    await enableOrRotateGroupSharedCode(group.id, {
      presetId: setupPreset,
      periodSeconds: setupPeriod
    });
    setSetupSheetOpen(false);
  };

  const handleRotateShared = async () => {
    await enableOrRotateGroupSharedCode(group.id, {
      presetId: setupPreset,
      periodSeconds: setupPeriod
    });
    setManageSheetOpen(false);
  };

  const handleDisableShared = async () => {
    await disableGroupSharedCode(group.id);
    setManageSheetOpen(false);
  };

  return (
    <ScreenShell
      onBack={onBack}
      headerRight={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <IconButton
            icon="pin"
            label={group.pinned ? "Unpin group" : "Pin group to top"}
            active={group.pinned}
            onPress={() => void togglePin()}
          />
          <IconButton icon="more" label="Group options" onPress={() => setMenuOpen(true)} />
        </View>
      }
    >
      <View style={{ alignItems: "center", gap: 10, paddingVertical: 6 }}>
        <GroupAvatar
          members={members.map((m) => ({ name: m.name, photoUri: m.photoUri }))}
          size={54}
        />
        <Text
          accessibilityRole="header"
          style={{ fontSize: 28, fontWeight: "800", color: t.ink, textAlign: "center" }}
        >
          {group.name}
        </Text>
        <Text style={{ fontSize: 15, color: t.inkMuted, textAlign: "center" }}>
          {members.length} {members.length === 1 ? "person" : "people"}
          {group.sharedCodeEnabled
            ? " · Shared group code enabled"
            : " · Local folder (only you see this)"}
        </Text>
      </View>

      {pinMsg ? <Banner kind="warn" body={pinMsg} /> : null}

      {/* Shared Group Code Card (optional per group) */}
      {group.sharedCodeEnabled ? (
        <Card style={{ gap: 12 }}>
          <View style={{ alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
              Shared code
            </Text>
            <LiveCodeStrip
              code={groupLiveCode}
              secondsRemaining={groupSecsLeft}
              variant="card"
              showPatterns={meta.highContrastPatterns !== false}
              showLabels={meta.alwaysShowSpokenLabels !== false}
              extraLarge={meta.extraLargeCodes}
            />
            <Text style={{ fontSize: 13, color: t.inkMuted, textAlign: "center" }}>
              {formatPasscodeLine(
                (group.sharedPresetId as LivePresetId | undefined) ?? "n_6@v1",
                groupPeriod
              )}{" "}
              · If it’s about money, call back first.
            </Text>
          </View>
          <ActionButton
            label={copiedCode ? "Copied with time!" : "Copy with time"}
            icon="copy"
            variant="secondary"
            onPress={() => void handleCopyGroupCodeWithTime()}
          />
        </Card>
      ) : null}

      {members.length > 0 ? <SectionLabel>Members on this phone</SectionLabel> : null}

      {hasRevealableMembers ? (
        <View style={{ paddingBottom: 4 }}>
          {showAllCodes ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                backgroundColor: t.warnBg,
                borderRadius: 14,
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderWidth: t.isHighContrast ? 2 : 0,
                borderColor: t.borderStrong
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <AppIcon name="warn" size={16} color={t.warnInk} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: t.warnInk, flexShrink: 1 }}>
                  All codes visible — hide when done
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hide all codes"
                onPress={() => onSetShowAllCodes?.(false)}
                style={({ pressed }) => ({
                  minHeight: 48,
                  justifyContent: "center",
                  paddingHorizontal: 14,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: t.surface,
                  borderWidth: 1,
                  borderColor: t.borderStrong,
                  opacity: pressed ? 0.78 : 1
                })}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: t.ink }}>Hide codes</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Show all live codes (requires unlock)"
                onPress={() => {
                  setRevealAuthMsg(null);
                  setRevealSheetOpen(true);
                }}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  minHeight: 48,
                  paddingHorizontal: 16,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor: t.surface,
                  borderWidth: t.isHighContrast ? 2 : 1,
                  borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                  opacity: pressed ? 0.78 : 1
                })}
              >
                <AppIcon name="lock" size={15} color={t.ink} />
                <Text style={{ fontSize: 13, fontWeight: "700", color: t.ink }}>Show all codes</Text>
              </Pressable>
            </View>
          )}
        </View>
      ) : null}

      <View style={{ marginHorizontal: -18 }}>
        {members.length === 0 ? (
          <View style={{ paddingHorizontal: 18, paddingTop: 10, gap: 12 }}>
            <Text style={{ fontSize: 16, color: t.inkMuted }}>
              {group.sharedCodeEnabled
                ? "No one from your 1-on-1 list is in this group yet. Tap ••• above to invite people or edit members."
                : "No one is in this group yet."}
            </Text>
            {!group.sharedCodeEnabled ? (
              <ActionButton label="Add people from your list" icon="edit" variant="secondary" onPress={onEdit} />
            ) : null}
          </View>
        ) : (
          members.map((p) => {
            const recency = formatAddedRecency(p.pairedAtSec, nowSec);
            if (p.status === "blocked") {
              return (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} blocked />}
                  title={p.name}
                  subtitle="Lost phone blocked"
                  danger
                  trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                  onPress={() => onOpenPerson(p)}
                />
              );
            }
            if (meta.defaultBlindCheck || p.requireBlindCheck) {
              return (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} />}
                  title={p.name}
                  subtitle={[recency, "Hidden · tap to type their code"].filter(Boolean).join(" · ")}
                  trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                  onPress={() => onOpenPerson(p)}
                />
              );
            }
            if (!showAllCodes) {
              return (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} />}
                  title={p.name}
                  subtitle={recency || undefined}
                  trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                  onPress={() => onOpenPerson(p)}
                />
              );
            }
            const liveCode = getPersonLiveCode(p.id, "them");
            const secsLeft = getSecondsRemaining(nowSec, p.theirPeriodSeconds as RefreshPeriod);
            return (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                onPress={() => onOpenPerson(p)}
                style={({ pressed }) => ({
                  minHeight: 72,
                  paddingHorizontal: 18,
                  paddingVertical: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 14,
                  backgroundColor: pressed ? t.surfaceMuted : "transparent",
                  borderBottomWidth: t.isHighContrast ? 1 : 0,
                  borderBottomColor: t.border
                })}
              >
                <Avatar name={p.name} photoUri={p.photoUri} size={50} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: t.ink, flexShrink: 1 }}>
                      {p.name}
                    </Text>
                    {recency ? (
                      <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "700", color: t.warnInk, flexShrink: 1 }}>
                        · {recency}
                      </Text>
                    ) : null}
                  </View>
                  <LiveCodeStrip
                    code={liveCode}
                    secondsRemaining={secsLeft}
                    variant="row"
                    showPatterns={meta.highContrastPatterns !== false}
                    showLabels={meta.alwaysShowSpokenLabels !== false}
                    extraLarge={meta.extraLargeCodes}
                  />
                </View>
                <AppIcon name="next" size={18} color={t.inkSubtle} />
              </Pressable>
            );
          })
        )}
      </View>

      {/* Group options menu (•••) */}
      <SheetModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={group.name}
        reduceMotion={meta.reduceMotion}
      >
        <View style={{ marginHorizontal: -18 }}>
          {group.sharedCodeEnabled ? (
            <>
              <ListRow
                leading={<AppIcon name="share" size={22} color={t.ink} />}
                title="Invite to group"
                subtitle="Share 10-min QR code or link"
                trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                onPress={() => {
                  setMenuOpen(false);
                  openAfterMenu(() => void openFreshInvite());
                }}
              />
              {onCheckOlderCode ? (
                <ListRow
                  leading={<AppIcon name="text" size={22} color={t.ink} />}
                  title="Check an older group code"
                  subtitle="Verify a code from an earlier email or text"
                  trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                  onPress={() => {
                    setMenuOpen(false);
                    onCheckOlderCode();
                  }}
                />
              ) : null}
              <ListRow
                leading={<AppIcon name="refresh" size={22} color={t.ink} />}
                title="Change format or rotate code"
                subtitle="Update style, rotate secret, or turn off"
                trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
                onPress={() => {
                  setMenuOpen(false);
                  openAfterMenu(() => {
                    setSetupPreset((group.sharedPresetId as LivePresetId | undefined) ?? "n_6@v1");
                    setSetupPeriod(groupPeriod);
                    setManageSheetOpen(true);
                  });
                }}
              />
            </>
          ) : (
            <ListRow
              leading={<AppIcon name="key" size={22} color={t.ink} />}
              title="Turn on shared group code"
              subtitle="Give everyone in this group one cycling code"
              trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
              onPress={() => {
                setMenuOpen(false);
                openAfterMenu(() => setSetupSheetOpen(true));
              }}
            />
          )}
          <ListRow
            leading={<AppIcon name="edit" size={22} color={t.ink} />}
            title="Edit group & members"
            subtitle="Rename group, pick members, or delete"
            trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
            onPress={() => {
              setMenuOpen(false);
              onEdit();
            }}
          />
        </View>
      </SheetModal>

      {/* Turn on shared group code sheet */}
      <SheetModal
        visible={setupSheetOpen}
        onClose={() => setSetupSheetOpen(false)}
        title="Turn on shared group code"
        reduceMotion={meta.reduceMotion}
      >
        <Text style={{ fontSize: 14, lineHeight: 20, color: t.inkMuted }}>
          Everyone in {group.name} sees the same cycling code — handy for quick family chats and group emails. Use 1-on-1 codes for high-stakes calls.
        </Text>
        <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, textTransform: "uppercase" }}>
          Refresh rate
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALLOWED_PERIODS.map((sec) => (
            <Chip
              key={sec}
              label={formatRateShort(sec)}
              selected={setupPeriod === sec}
              onPress={() => setSetupPeriod(sec)}
            />
          ))}
        </View>
        <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, textTransform: "uppercase" }}>
          Format
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(APPROVED_LIVE_PRESETS as readonly LivePresetId[]).map((preset) => (
            <Chip
              key={preset}
              label={formatPresetShort(preset)}
              selected={setupPreset === preset}
              onPress={() => setSetupPreset(preset)}
            />
          ))}
        </View>
        <ActionButton
          label="Turn on shared group code"
          icon="key"
          variant="primary"
          onPress={() => void handleEnableShared()}
        />
      </SheetModal>

      {/* 10-minute time-masked Invite Sheet */}
      <SheetModal
        visible={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={`Invite to ${group.name}`}
        reduceMotion={meta.reduceMotion}
      >
        <Banner
          kind="info"
          title="Expires in 10 minutes"
          body="Best for quick in-person or private group setup. A casual scan of an old screenshot won’t work after 10 minutes, though a determined attacker who saved the link and knows when it was sent could crack it. Use 1-on-1 codes for high-stakes calls."
        />
        {inviteError ? <Banner kind="warn" body={inviteError} /> : null}
        {inviteData ? (
          inviteSecsLeft === 0 ? (
            <Card style={{ alignItems: "center", paddingVertical: 20 }}>
              <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>
                This invite expired
              </Text>
              <ActionButton
                label="Make a fresh 10-min invite"
                icon="refresh"
                variant="primary"
                onPress={() => void openFreshInvite()}
              />
            </Card>
          ) : (
            <View style={{ alignItems: "center", gap: 10 }}>
              <View style={{ padding: 12, backgroundColor: "#FFFFFF", borderRadius: 16 }}>
                <RealQrCode value={inviteData.token} size={qrSize} label={`Group invite QR for ${group.name}`} />
              </View>
              <Text style={{ fontSize: 14, fontWeight: "700", color: t.inkMuted, fontVariant: ["tabular-nums"] }}>
                Expires in {formatInviteCountdown(inviteSecsLeft)} · syncs name, format &amp; refresh rate
              </Text>
              <Text
                selectable
                numberOfLines={2}
                style={{ fontSize: 12, color: t.inkSubtle, textAlign: "center" }}
              >
                {inviteData.url}
              </Text>
              <View style={{ width: "100%", gap: 8 }}>
                <ActionButton
                  label="Share QR image"
                  icon="share"
                  variant="primary"
                  onPress={() =>
                    void shareQrImageNative({
                      qrPayload: inviteData.token,
                      fallbackMessage: `Join my Family OTP group “${group.name}” (expires in 10 minutes):\n${inviteData.url}`,
                      filename: "familyotp-group-invite.png",
                      dialogTitle: `Share invite QR for ${group.name}`
                    })
                  }
                />
                <ActionButton
                  label={copiedInvite ? "Link copied!" : "Copy invite link"}
                  icon="copy"
                  variant="secondary"
                  onPress={() => void handleCopyInviteLink()}
                />
                <ActionButton
                  label="Share invite link"
                  icon="share"
                  variant="secondary"
                  onPress={() => void handleShareInviteLink()}
                />
              </View>
            </View>
          )
        ) : null}
      </SheetModal>

      {/* Change format / rotate / disable shared group code */}
      <SheetModal
        visible={manageSheetOpen}
        onClose={() => setManageSheetOpen(false)}
        title="Manage shared group code"
        reduceMotion={meta.reduceMotion}
      >
        <Banner
          kind="warn"
          body="Saving creates a brand-new shared code (for example if someone left or lost a phone). Everyone in the group will need to scan or tap a new invite."
        />
        <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Refresh rate</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {ALLOWED_PERIODS.map((sec) => (
            <Chip
              key={sec}
              label={formatRateShort(sec)}
              selected={setupPeriod === sec}
              onPress={() => setSetupPeriod(sec)}
            />
          ))}
        </View>
        <Text style={{ fontSize: 14, fontWeight: "700", color: t.ink }}>Format</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(APPROVED_LIVE_PRESETS as readonly LivePresetId[]).map((preset) => (
            <Chip
              key={preset}
              label={formatPresetShort(preset)}
              selected={setupPreset === preset}
              onPress={() => setSetupPreset(preset)}
            />
          ))}
        </View>
        <ActionButton
          label="Rotate & save new group code"
          icon="refresh"
          variant="primary"
          onPress={() => void handleRotateShared()}
        />
        <ActionButton
          label="Turn off shared group code"
          variant="danger"
          onPress={() => {
            setManageSheetOpen(false);
            openAfterMenu(() => setDisableConfirmOpen(true));
          }}
        />
      </SheetModal>

      <SheetModal
        visible={disableConfirmOpen}
        onClose={() => setDisableConfirmOpen(false)}
        title="Turn off shared group code?"
        reduceMotion={meta.reduceMotion}
      >
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          This permanently deletes the shared code for {group.name} on this phone. Everyone else will stop matching this phone until you turn it back on and share a new invite.
        </Text>
        <ActionButton
          label="Yes, turn it off"
          variant="danger"
          onPress={() => {
            setDisableConfirmOpen(false);
            void handleDisableShared();
          }}
        />
        <ActionButton label="Keep shared code" variant="secondary" onPress={() => setDisableConfirmOpen(false)} />
      </SheetModal>

      <SheetModal
        visible={revealSheetOpen}
        onClose={() => setRevealSheetOpen(false)}
        title="Show all live codes?"
        reduceMotion={meta.reduceMotion}
      >
        <Banner
          kind="warn"
          title="Watch who’s nearby"
          body="Don’t show all codes if someone is looking over your shoulder, sitting next to you, or borrowing your phone — they could read every contact’s current code at once. You can also just tap one person to see only their code."
        />
        {revealAuthMsg ? <Banner kind="warn" body={revealAuthMsg} /> : null}
        <ActionButton
          label="Unlock & show all codes"
          icon="lock"
          variant="primary"
          onPress={() => void handleUnlockAllCodes()}
        />
        <ActionButton label="Keep hidden" variant="secondary" onPress={() => setRevealSheetOpen(false)} />
      </SheetModal>
    </ScreenShell>
  );
}

export function JoinGroupView({
  initialRaw,
  onBack,
  onJoined
}: {
  initialRaw?: string;
  onBack: () => void;
  onJoined: (group: GroupRecord) => void;
}) {
  const t = useAppTheme();
  const { groups, nowSec, joinSharedGroupFromInvite } = useFamilyOtp();
  const [tab, setTab] = useState<"paste" | "scan">(initialRaw ? "paste" : "scan");
  const [pasteText, setPasteText] = useState(initialRaw ?? "");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    raw: string;
    groupId: string;
    name: string;
    presetId: LivePresetId;
    periodSeconds: RefreshPeriod;
    willReplace: boolean;
    existingName?: string;
  } | null>(null);
  const joiningRef = useRef(false);

  const inspectRaw = (raw: string) => {
    setError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setError("Scan a group QR code or paste a familyotp:// link first.");
      return;
    }
    try {
      const decoded = decodeGroupInvite(trimmed, Math.floor(Date.now() / 1000));
      wipeBytes(decoded.secret);
      const existing = groups.find((g) => g.id === decoded.groupId);
      setPreview({
        raw: trimmed,
        groupId: decoded.groupId,
        name: decoded.name,
        presetId: decoded.presetId,
        periodSeconds: decoded.periodSeconds,
        willReplace: Boolean(existing),
        existingName: existing?.name
      });
    } catch (e) {
      setPreview(null);
      if (e instanceof GroupInviteError) setError(e.message);
      else setError("Could not read that group invite. Ask for a fresh one.");
    }
  };

  useEffect(() => {
    if (initialRaw) {
      setPasteText(initialRaw);
      setTab("paste");
      inspectRaw(initialRaw);
    }
  }, [initialRaw]);

  const handleJoin = async () => {
    if (!preview || joiningRef.current) return;
    joiningRef.current = true;
    setError(null);
    try {
      const res = await joinSharedGroupFromInvite(preview.raw);
      onJoined(res.group);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join that group.");
      setPreview(null);
    } finally {
      joiningRef.current = false;
    }
  };

  return (
    <ScreenShell
      title="Join a shared group"
      onBack={onBack}
      footer={
        preview ? (
          <>
            <ActionButton
              label={preview.willReplace ? `Update “${preview.name}”` : `Join “${preview.name}”`}
              icon="ok"
              variant="primary"
              onPress={() => void handleJoin()}
            />
            <ActionButton label="Cancel" variant="secondary" onPress={() => setPreview(null)} />
          </>
        ) : tab === "paste" ? (
          <ActionButton label="Check invite" variant="primary" onPress={() => inspectRaw(pasteText)} />
        ) : undefined
      }
    >
      <Text style={{ fontSize: 15, lineHeight: 21, color: t.inkMuted }}>
        Shared group invites expire after 10 minutes and sync the group’s name, code format, and refresh rate automatically.
      </Text>

      {preview ? (
        <Card>
          <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
            {preview.willReplace ? "Update existing group" : "Ready to join"}
          </Text>
          <Text style={{ fontSize: 24, fontWeight: "800", color: t.ink }}>{preview.name}</Text>
          <Text style={{ fontSize: 15, color: t.inkMuted }}>
            {formatPasscodeLine(preview.presetId, preview.periodSeconds)}
          </Text>
          {preview.willReplace ? (
            <Banner
              kind="warn"
              body={`This replaces the existing shared code for “${preview.existingName ?? preview.name}” on your phone. Only accept if you trust who sent it.`}
            />
          ) : (
            <Banner
              kind="info"
              body="Shared group codes prove someone in the group — use 1-on-1 codes for high-stakes calls."
            />
          )}
        </Card>
      ) : (
        <>
          <View style={{ minHeight: 54 }}>
            <SegmentedTabs
              tabs={[
                { key: "scan", label: "Scan QR" },
                { key: "paste", label: "Paste link" }
              ]}
              value={tab}
              onChange={(next) => {
                setTab(next);
                setError(null);
              }}
            />
          </View>
          {tab === "scan" ? (
            <QrScannerBox
              height={280}
              allowPhotoImport={false}
              helperText="Scan the organizer’s 10-minute group QR code."
              onScan={inspectRaw}
            />
          ) : (
            <TextInput
              value={pasteText}
              onChangeText={(v) => {
                setPasteText(v);
                setError(null);
              }}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="familyotp://group?d=FOTP2G...."
              placeholderTextColor={t.inkSubtle}
              accessibilityLabel="Group invite link or code"
              style={{
                minHeight: 130,
                borderRadius: 16,
                backgroundColor: t.surface,
                borderWidth: t.isHighContrast ? 2 : 1,
                borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
                padding: 14,
                fontSize: 15,
                color: t.ink,
                textAlignVertical: "top"
              }}
            />
          )}
        </>
      )}

      {error ? <Banner kind="warn" body={error} /> : null}
      <Text style={{ fontSize: 12, color: t.inkSubtle }}>
        Phone time: {new Date(nowSec * 1000).toLocaleTimeString()} (invites check a 10-minute window).
      </Text>
    </ScreenShell>
  );
}

export function GroupEditorView({
  existing,
  onBack,
  onSaved,
  onDeleted
}: {
  existing?: GroupRecord;
  onBack: () => void;
  onSaved: (group: GroupRecord) => void;
  onDeleted?: () => void;
}) {
  const t = useAppTheme();
  const { width, fontScale } = useWindowDimensions();
  const stackButtons = fontScale > 1.35 || width < 340;
  const { people, groups, createGroup, updateGroup, deleteGroup } = useFamilyOtp();
  const [name, setName] = useState(existing?.name ?? "");
  const [selected, setSelected] = useState<string[]>(existing?.memberIds ?? []);
  const [search, setSearch] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...people]
      .filter((p) => !q || p.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [people, search]);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const save = async () => {
    if (savingRef.current) return;
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give this group a name.");
      return;
    }
    const dup = groups.some(
      (g) => g.id !== existing?.id && g.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (dup) {
      setError(`You already have a group named “${trimmed}”. Pick a different name.`);
      return;
    }
    savingRef.current = true;
    try {
      if (existing) {
        await updateGroup(existing.id, { name: trimmed, memberIds: selected });
        onSaved({ ...existing, name: trimmed, memberIds: selected });
      } else {
        const created = await createGroup(trimmed, selected);
        onSaved(created);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save group.");
    } finally {
      savingRef.current = false;
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    await deleteGroup(existing.id);
    onDeleted?.();
  };

  return (
    <ScreenShell
      title={existing ? "Edit group" : "New group"}
      onBack={onBack}
      footer={
        <>
          <ActionButton
            label={existing ? "Save changes" : "Create group"}
            variant="primary"
            onPress={() => void save()}
          />
          {existing ? (
            confirmDelete ? (
              <View style={{ flexDirection: stackButtons ? "column" : "row", gap: 10 }}>
                <ActionButton
                  label="Delete group"
                  variant="danger"
                  onPress={() => void handleDelete()}
                  style={stackButtons ? undefined : { flex: 1 }}
                />
                <ActionButton
                  label="Keep"
                  variant="secondary"
                  onPress={() => setConfirmDelete(false)}
                  style={stackButtons ? undefined : { flex: 1 }}
                />
              </View>
            ) : (
              <ActionButton
                label="Delete group"
                icon="trash"
                variant="ghost"
                onPress={() => setConfirmDelete(true)}
              />
            )
          ) : null}
        </>
      }
    >
      <Text style={{ fontSize: 15, color: t.inkMuted }}>
        Organize your contacts — and optionally turn on a shared group code on the next screen. Deleting a group never deletes the people inside.
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Group name (e.g., My Family)"
        placeholderTextColor={t.inkSubtle}
        accessibilityLabel="Group name"
        style={{
          minHeight: 52,
          borderRadius: 16,
          backgroundColor: t.surface,
          borderWidth: t.isHighContrast ? 2 : 1,
          borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
          paddingHorizontal: 16,
          fontSize: 17,
          color: t.ink
        }}
      />
      {error ? <Banner kind="warn" body={error} /> : null}

      {people.length > 6 ? (
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Filter people"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Filter people"
          style={{
            minHeight: 46,
            borderRadius: 16,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 14,
            fontSize: 16,
            color: t.ink
          }}
        />
      ) : null}

      <View style={{ marginHorizontal: -18 }}>
        {people.length === 0 ? (
          <Text style={{ fontSize: 15, color: t.inkMuted, paddingHorizontal: 18, paddingTop: 10 }}>
            You can create this group now, turn on a shared group code, and invite anyone with a QR or link.
          </Text>
        ) : null}
        {filtered.map((p) => {
          const isIn = selected.includes(p.id);
          return (
            <ListRow
              key={p.id}
              leading={<Avatar name={p.name} photoUri={p.photoUri} size={46} blocked={p.status === "blocked"} />}
              title={p.name}
              subtitle={isIn ? "In this group" : undefined}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isIn }}
              trailing={
                <View
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    backgroundColor: isIn ? t.accent : "transparent",
                    borderWidth: 2,
                    borderColor: isIn ? t.accent : t.controlBorder,
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  {isIn ? <AppIcon name="ok" size={16} color={t.accentInk} strokeWidth={3} /> : null}
                </View>
              }
              onPress={() => toggle(p.id)}
            />
          );
        })}
      </View>
    </ScreenShell>
  );
}
