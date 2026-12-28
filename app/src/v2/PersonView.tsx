import React, { useMemo, useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { pickSingleContactPhoto } from "../storage/photos";
import { getSecondsRemaining, type LivePresetId, type RefreshPeriod } from "../core/otp";
import type { PersonRecord } from "../storage/vault";
import { Avatar } from "../ui/avatars";
import {
  ActionButton,
  Banner,
  Card,
  formatAddedRecency,
  formatPasscodeLine,
  IconButton,
  ListRow,
  LiveCodeStrip,
  ScreenShell,
  SectionLabel,
  SheetModal
} from "../ui/controls";
import { AppIcon } from "../ui/icons";

export function PersonView({
  person,
  myCodesUnlocked = false,
  onBack,
  onCheck,
  onProveItsMe,
  onChangePasscode,
  onStampText,
  onBackup,
  onLostPhone,
  onOpenGroup,
  onRemoved
}: {
  person: PersonRecord;
  myCodesUnlocked?: boolean;
  onBack: () => void;
  onCheck: () => void;
  onProveItsMe: () => void;
  onChangePasscode: () => void;
  onStampText: () => void;
  onBackup: () => void;
  onLostPhone: () => void;
  onOpenGroup: (groupId: string) => void;
  onRemoved: () => void;
}) {
  const t = useAppTheme();
  const { meta, groups, nowSec, getPersonLiveCode, updatePersonMeta, updateGroup, removePerson } = useFamilyOtp();
  const globalBlind = Boolean(meta.defaultBlindCheck);
  const perContactBlind = Boolean(person.requireBlindCheck);
  const blindCheck = globalBlind || perContactBlind;
  const addedRecency = formatAddedRecency(person.pairedAtSec, nowSec);
  const theirLiveCode = person.status === "active" && !blindCheck ? getPersonLiveCode(person.id, "them") : null;
  const theirSecondsLeft = getSecondsRemaining(nowSec, person.theirPeriodSeconds as RefreshPeriod);
  const [editOpen, setEditOpen] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [confirmReswap, setConfirmReswap] = useState(false);
  const [draftName, setDraftName] = useState(person.name);
  const [msg, setMsg] = useState<string | null>(null);

  const memberGroups = useMemo(
    () => groups.filter((g) => g.memberIds.includes(person.id)),
    [groups, person.id]
  );

  const togglePin = async () => {
    setMsg(null);
    const res = await updatePersonMeta(person.id, { pinned: !person.pinned });
    if (res.pinLimited) {
      setMsg("You can pin up to 4 people or groups. Unpin one first.");
    }
  };

  const handlePickPhoto = async () => {
    setMsg(null);
    const res = await pickSingleContactPhoto();
    if (res.status === "picked" && res.photoUri) {
      await updatePersonMeta(person.id, { photoUri: res.photoUri });
    } else if (res.status === "too-large") {
      setMsg("That photo is too large. Try a smaller photo.");
    } else if (res.status === "denied") {
      setMsg("Photo access was denied. A simple icon will be used instead.");
    }
  };

  const handleRemovePhoto = async () => {
    await updatePersonMeta(person.id, { photoUri: null });
  };

  const handleSaveName = async () => {
    if (!draftName.trim()) return;
    try {
      await updatePersonMeta(person.id, { name: draftName.trim() });
      setEditOpen(false);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not update name.");
    }
  };

  const toggleGroupMembership = async (groupId: string) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g) return;
    const isIn = g.memberIds.includes(person.id);
    const nextIds = isIn
      ? g.memberIds.filter((id) => id !== person.id)
      : [...g.memberIds, person.id];
    await updateGroup(groupId, { memberIds: nextIds });
  };

  const handleRemove = async () => {
    await removePerson(person.id);
    onRemoved();
  };

  return (
    <ScreenShell
      onBack={onBack}
      headerRight={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <IconButton
            icon="pin"
            label={person.pinned ? `Unpin ${person.name}` : `Pin ${person.name} to top`}
            active={person.pinned}
            onPress={() => void togglePin()}
          />
          <IconButton
            icon="edit"
            label={`Edit ${person.name}`}
            onPress={() => {
              setDraftName(person.name);
              setEditOpen(true);
            }}
          />
        </View>
      }
    >
      <View style={{ alignItems: "center", gap: 10, paddingTop: 4, paddingBottom: 6 }}>
        <Pressable
          onPress={() => void handlePickPhoto()}
          accessibilityRole="button"
          accessibilityLabel={`Change photo for ${person.name}`}
        >
          <Avatar name={person.name} photoUri={person.photoUri} size={108} blocked={person.status === "blocked"} />
        </Pressable>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 30, fontWeight: "800", letterSpacing: -0.5, color: t.ink }}
        >
          {person.name}
        </Text>
        <Text style={{ fontSize: 14, color: t.inkMuted }}>
          Tap photo to pick one from this phone
        </Text>
      </View>

      {msg ? <Banner kind="warn" body={msg} /> : null}

      {addedRecency ? (
        <Banner
          kind="warn"
          body={`${addedRecency}. Not sure it’s them? Call the number you already had.`}
        />
      ) : null}

      <SectionLabel>Whoever called goes first</SectionLabel>
      {/* Live code directly by default; blind-entry button only when opted in per contact or account-wide */}
      {person.status === "active" && !blindCheck ? (
        <Card style={{ alignItems: "center", gap: 8 }}>
          <Text style={{ fontSize: 13, fontWeight: "800", color: t.inkSubtle, textTransform: "uppercase" }}>
            They called me — {person.name}’s code
          </Text>
          <LiveCodeStrip
            code={theirLiveCode}
            secondsRemaining={theirSecondsLeft}
            variant="card"
            showPatterns={meta.highContrastPatterns !== false}
            showLabels={meta.alwaysShowSpokenLabels !== false}
            extraLarge={meta.extraLargeCodes}
          />
          <Text style={{ fontSize: 14, color: t.inkMuted, textAlign: "center" }}>
            Ask {person.name} to read their code first and match it above.
          </Text>
          <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, textAlign: "center" }}>
            If it’s about money, call back first.
          </Text>
        </Card>
      ) : (
        <ActionButton
          label={`They called me — check ${person.name}’s code`}
          subtitle="Type what they read you"
          icon="ok"
          variant="primary"
          onPress={onCheck}
        />
      )}
      <ActionButton
        label={`I called ${person.name} — show my code`}
        subtitle={myCodesUnlocked ? "Tap to show your code" : "Unlocks once with Face ID, fingerprint, or passcode"}
        icon="lock"
        variant="secondary"
        onPress={onProveItsMe}
      />

      <SectionLabel>Passcode details</SectionLabel>
      <Card>
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, textTransform: "uppercase" }}>
            Their code
          </Text>
          <Text style={{ fontSize: 16, fontWeight: "600", color: t.ink }}>
            {formatPasscodeLine(person.theirPresetId as LivePresetId, person.theirPeriodSeconds as RefreshPeriod)}
          </Text>
        </View>
        <View style={{ height: 1, backgroundColor: t.border }} />
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: t.inkSubtle, textTransform: "uppercase" }}>
            My code for {person.name}
          </Text>
          <Text style={{ fontSize: 16, fontWeight: "600", color: t.ink }}>
            {formatPasscodeLine(person.myPresetId as LivePresetId, person.myPeriodSeconds as RefreshPeriod)}
          </Text>
        </View>
        <View style={{ height: 1, backgroundColor: t.border }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: "700", color: t.ink }}>
              Hidden mode (type what they say)
            </Text>
            <Text style={{ fontSize: 14, color: t.inkMuted }}>
              {globalBlind
                ? "Turned on for all contacts in Settings."
                : `Off by default. Turn on for ${person.name} to hide their code until you type what they read out.`}
            </Text>
          </View>
          <Switch
            value={globalBlind || perContactBlind}
            disabled={globalBlind}
            onValueChange={(next) => void updatePersonMeta(person.id, { requireBlindCheck: next })}
            trackColor={{ false: t.switchTrackOff, true: t.switchTrackOn }}
            thumbColor={globalBlind || perContactBlind ? t.switchThumbOn : t.switchThumbOff}
            accessibilityLabel={`Hidden mode for ${person.name}`}
          />
        </View>
        <ActionButton
          label="Change format or refresh rate"
          icon="refresh"
          variant="secondary"
          onPress={() => setConfirmReswap(true)}
        />
      </Card>

      <View style={{ marginHorizontal: -18 }}>
        <ListRow
          leading={<AppIcon name="group" size={22} color={t.ink} />}
          title={memberGroups.length ? memberGroups.map((g) => g.name).join(", ") : "Not in a group"}
          subtitle="Groups (only you see these)"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={() => setGroupsOpen(true)}
        />
        <ListRow
          leading={<AppIcon name="text" size={22} color={t.ink} />}
          title="Check an older code"
          subtitle="Verify a code from an earlier email or text"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onStampText}
        />
        <ListRow
          leading={<AppIcon name="shield" size={22} color={t.ink} />}
          title="Phone dead? Backup phrases"
          subtitle="One-time emergency phrases for calls"
          trailing={<AppIcon name="next" size={18} color={t.inkSubtle} />}
          onPress={onBackup}
        />
        <ListRow
          leading={<AppIcon name="phone" size={22} color={t.danger} />}
          title={`${person.name} lost their phone`}
          subtitle="Block old codes right away"
          danger
          trailing={<AppIcon name="next" size={18} color={t.danger} />}
          onPress={onLostPhone}
        />
        <ListRow
          leading={<AppIcon name="trash" size={22} color={t.danger} />}
          title={`Remove ${person.name}`}
          danger
          onPress={() => setConfirmRemove(true)}
        />
      </View>

      {/* Edit name & photo modal */}
      <SheetModal visible={editOpen} onClose={() => setEditOpen(false)} title={`Edit ${person.name}`} reduceMotion={meta.reduceMotion}>
        <TextInput
          value={draftName}
          onChangeText={setDraftName}
          placeholder="Name (stays on your phone)"
          placeholderTextColor={t.inkSubtle}
          accessibilityLabel="Name"
          style={{
            minHeight: 52,
            borderRadius: 16,
            backgroundColor: t.bg,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            paddingHorizontal: 16,
            fontSize: 17,
            color: t.ink
          }}
        />
        <ActionButton label="Save name" variant="primary" onPress={() => void handleSaveName()} />
        <ActionButton
          label={person.photoUri ? "Choose a different photo" : "Pick one photo"}
          icon="photo"
          variant="secondary"
          onPress={() => void handlePickPhoto()}
        />
        {person.photoUri ? (
          <ActionButton
            label="Remove photo"
            variant="ghost"
            onPress={() => void handleRemovePhoto()}
          />
        ) : null}
      </SheetModal>

      {/* Groups membership modal */}
      <SheetModal visible={groupsOpen} onClose={() => setGroupsOpen(false)} title="Groups" reduceMotion={meta.reduceMotion}>
        {groups.length === 0 ? (
          <Text style={{ fontSize: 16, color: t.inkMuted }}>
            You haven’t made any groups yet. Tap + on Home to make one.
          </Text>
        ) : (
          groups.map((g) => {
            const isIn = g.memberIds.includes(person.id);
            return (
              <ListRow
                key={g.id}
                title={g.name}
                subtitle={isIn ? "Included" : undefined}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: isIn }}
                trailing={isIn ? <AppIcon name="ok" size={20} color={t.safe} strokeWidth={3} /> : undefined}
                onPress={() => void toggleGroupMembership(g.id)}
              />
            );
          })
        )}
      </SheetModal>

      {/* Confirm re-swap / key change modal (H6: C18 anti-takeover gate) */}
      <SheetModal visible={confirmReswap} onClose={() => setConfirmReswap(false)} title={`Are you sure it’s ${person.name}?`} reduceMotion={meta.reduceMotion}>
        <Banner
          kind="warn"
          title="Never replace a code during an incoming call"
          body={`Changing format or refresh rate swaps a brand-new secret with ${person.name}. Only do this in person or after you hang up and call ${person.name} yourself on a number you already know.`}
        />
        <ActionButton
          label={`Yes — swap new codes with ${person.name}`}
          variant="primary"
          onPress={() => {
            setConfirmReswap(false);
            onChangePasscode();
          }}
        />
        <ActionButton label="Cancel" variant="secondary" onPress={() => setConfirmReswap(false)} />
      </SheetModal>

      {/* Confirm remove modal */}
      <SheetModal visible={confirmRemove} onClose={() => setConfirmRemove(false)} title={`Remove ${person.name}?`} reduceMotion={meta.reduceMotion}>
        <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
          This deletes {person.name} and their secret from your phone. You won’t be able to check their calls until you add them again.
        </Text>
        <ActionButton label={`Remove ${person.name}`} variant="danger" onPress={() => void handleRemove()} />
        <ActionButton label="Cancel" variant="secondary" onPress={() => setConfirmRemove(false)} />
      </SheetModal>
    </ScreenShell>
  );
}
