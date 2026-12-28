import React, { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getSecondsRemaining, type RefreshPeriod } from "../core/otp";
import { useAppTheme } from "../design/theme";
import { useFamilyOtp } from "../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../storage/deviceAuth";
import type { GroupRecord, PersonRecord } from "../storage/vault";
import { Avatar, GroupAvatar } from "../ui/avatars";
import { ActionButton, Banner, Chip, formatAddedRecency, IconButton, ListRow, LiveCodeStrip, SheetModal } from "../ui/controls";
import { AppIcon } from "../ui/icons";

type ListEntry =
  | { type: "header"; key: string; label: string }
  | { type: "person"; key: string; person: PersonRecord }
  | { type: "group"; key: string; group: GroupRecord };

export function HomeView({
  showAllCodes = false,
  onSetShowAllCodes,
  mockAuthResult,
  onOpenPerson,
  onOpenGroup,
  onOpenMyCodes,
  onAddSomeone,
  onMoveOldPhone,
  onPractice,
  onNewGroup,
  onJoinGroup,
  onOpenSettings
}: {
  showAllCodes?: boolean;
  onSetShowAllCodes?: (show: boolean) => void;
  mockAuthResult?: DeviceAuthResult;
  onOpenPerson: (person: PersonRecord) => void;
  onOpenGroup: (group: GroupRecord) => void;
  onOpenMyCodes: () => void;
  onAddSomeone: () => void;
  onMoveOldPhone?: () => void;
  onPractice?: () => void;
  onNewGroup: () => void;
  onJoinGroup?: () => void;
  onOpenSettings: () => void;
}) {
  const t = useAppTheme();
  const { people, groups, meta, nowSec, getPersonLiveCode, getGroupLiveCode } = useFamilyOtp();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<string>("all");
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [someoneElseOpen, setSomeoneElseOpen] = useState(false);
  const [revealSheetOpen, setRevealSheetOpen] = useState(false);
  const [revealAuthMsg, setRevealAuthMsg] = useState<string | null>(null);

  const hasRevealablePeople = useMemo(
    () =>
      people.some((p) => p.status === "active" && !meta.defaultBlindCheck && !p.requireBlindCheck) ||
      groups.some((g) => Boolean(g.sharedCodeEnabled)),
    [people, groups, meta.defaultBlindCheck]
  );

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

  const groupsByPerson = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const g of groups) {
      for (const id of g.memberIds) {
        const list = map.get(id) ?? [];
        list.push(g.name);
        map.set(id, list);
      }
    }
    return map;
  }, [groups]);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const activeGroup = useMemo(() => groups.find((g) => g.id === filter), [groups, filter]);

  const entries = useMemo<ListEntry[]>(() => {
    const q = query.trim().toLowerCase();
    const out: ListEntry[] = [];

    const matchedPeople = people
      .filter((p) => {
        if (q) return p.name.toLowerCase().includes(q);
        if (filter === "groups") return false;
        if (activeGroup) return activeGroup.memberIds.includes(p.id);
        return true;
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const matchedGroups = groups
      .filter((g) => {
        if (q) return g.name.toLowerCase().includes(q);
        return filter === "all" || filter === "groups";
      })
      .sort((a, b) => a.name.localeCompare(b.name));

    const showPinned = !q && filter === "all";
    const pinnedPeople = showPinned ? matchedPeople.filter((p) => p.pinned) : [];
    const pinnedGroups = showPinned ? matchedGroups.filter((g) => g.pinned) : [];
    if (showPinned) {
      if (pinnedPeople.length || pinnedGroups.length) {
        out.push({ type: "header", key: "hdr-pinned", label: "Pinned" });
        for (const p of pinnedPeople) out.push({ type: "person", key: `pin-p-${p.id}`, person: p });
        for (const g of pinnedGroups) out.push({ type: "group", key: `pin-g-${g.id}`, group: g });
      }
    }

    if (matchedGroups.length) {
      if (filter === "all" && !q) out.push({ type: "header", key: "hdr-groups", label: "Groups" });
      for (const g of matchedGroups) out.push({ type: "group", key: `g-${g.id}`, group: g });
    }

    const useLetters = matchedPeople.length > 12;
    let lastLetter = "";
    for (const p of matchedPeople) {
      if (useLetters) {
        const ch = (p.name.trim().charAt(0) || "#").toUpperCase();
        if (ch !== lastLetter) {
          lastLetter = ch;
          out.push({ type: "header", key: `hdr-l-${ch}`, label: ch });
        }
      } else if (
        lastLetter === "" &&
        filter === "all" &&
        !q &&
        (pinnedPeople.length || pinnedGroups.length || matchedGroups.length || groups.length)
      ) {
        lastLetter = "__ALL__";
        out.push({ type: "header", key: "hdr-people", label: "People" });
      }
      out.push({ type: "person", key: `p-${p.id}`, person: p });
    }

    return out;
  }, [people, groups, query, filter, activeGroup]);

  const noSearchMatches = query.trim().length > 0 && entries.length === 0;
  const userName = meta.defaultDisplayName?.trim() || "Me";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={["top", "bottom", "left", "right"]}>
      {/* Top header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 10,
          gap: 10
        }}
      >
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          style={{
            flex: 1,
            fontSize: 28,
            fontWeight: "800",
            letterSpacing: -0.6,
            color: t.ink
          }}
        >
          Who’s calling?
        </Text>
        <IconButton icon="plus" label="Add someone or make a group" onPress={() => setAddSheetOpen(true)} />
        <Pressable
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel="Settings"
          style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}
        >
          <Avatar name={userName} size={48} />
        </Pressable>
      </View>

      {/* Search bar */}
      <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
        <View
          style={{
            minHeight: 48,
            borderRadius: 24,
            backgroundColor: t.surface,
            borderWidth: t.isHighContrast ? 2 : 1,
            borderColor: t.isHighContrast ? t.borderStrong : t.controlBorder,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 14,
            gap: 10
          }}
        >
          <AppIcon name="search" size={20} color={t.inkSubtle} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search people or groups"
            placeholderTextColor={t.inkSubtle}
            accessibilityLabel="Search people or groups"
            returnKeyType="search"
            autoCorrect={false}
            style={{
              flex: 1,
              fontSize: 17,
              color: t.ink,
              paddingVertical: 10
            }}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery("")}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              style={{ minWidth: 48, minHeight: 48, marginRight: -10, alignItems: "center", justifyContent: "center" }}
            >
              <AppIcon name="close" size={18} color={t.inkSubtle} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Filter chips (hidden while typing search) */}
      {query.trim().length === 0 && (people.length > 0 || groups.length > 0) ? (
        <View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 18, paddingVertical: 8, gap: 8 }}
          >
            <Chip label="All" selected={filter === "all"} onPress={() => setFilter("all")} />
            {groups.length > 0 ? (
              <Chip label="Groups" selected={filter === "groups"} onPress={() => setFilter("groups")} />
            ) : null}
            {groups.map((g) => (
              <Chip key={g.id} label={g.name} selected={filter === g.id} onPress={() => setFilter(g.id)} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* Biometric-gated "Show all codes" bar */}
      {hasRevealablePeople ? (
        <View style={{ paddingHorizontal: 18, paddingBottom: 6 }}>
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

      {/* Main Contact List */}
      <FlatList
        style={{ flex: 1 }}
        data={entries}
        keyExtractor={(item) => item.key}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={16}
        maxToRenderPerBatch={12}
        windowSize={7}
        contentContainerStyle={{ paddingBottom: 16, flexGrow: 1 }}
        renderItem={({ item }) => {
          if (item.type === "header") {
            return (
              <Text
                accessibilityRole="header"
                style={{
                  fontSize: 13,
                  fontWeight: "800",
                  letterSpacing: 0.4,
                  textTransform: "uppercase",
                  color: t.inkSubtle,
                  paddingHorizontal: 18,
                  paddingTop: 14,
                  paddingBottom: 4
                }}
              >
                {item.label}
              </Text>
            );
          }
          if (item.type === "group") {
            const g = item.group;
            const memberAvatars = g.memberIds
              .map((id) => peopleById.get(id))
              .filter((p): p is PersonRecord => Boolean(p))
              .map((p) => ({ name: p.name, photoUri: p.photoUri }));
            const count = g.memberIds.filter((id) => peopleById.has(id)).length;
            const sharedCode = showAllCodes && g.sharedCodeEnabled ? getGroupLiveCode(g.id) : null;
            if (sharedCode && g.sharedPeriodSeconds) {
              const secsLeft = getSecondsRemaining(nowSec, g.sharedPeriodSeconds as RefreshPeriod);
              return (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onOpenGroup(g)}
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
                  <GroupAvatar members={memberAvatars} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "700", color: t.ink, flexShrink: 1 }}>
                        {g.name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 13, color: t.inkMuted, flexShrink: 1 }}>
                        · Shared group code
                      </Text>
                      {g.pinned ? <AppIcon name="pin" size={16} color={t.inkSubtle} /> : null}
                    </View>
                    <LiveCodeStrip
                      code={sharedCode}
                      secondsRemaining={secsLeft}
                      variant="row"
                      showPatterns={meta.highContrastPatterns !== false}
                      showLabels={meta.alwaysShowSpokenLabels !== false}
                      extraLarge={meta.extraLargeCodes}
                    />
                  </View>
                </Pressable>
              );
            }
            const groupSub = `${count} ${count === 1 ? "person" : "people"}${g.sharedCodeEnabled ? " · Shared code" : ""}`;
            return (
              <ListRow
                leading={<GroupAvatar members={memberAvatars} />}
                title={g.name}
                subtitle={groupSub}
                trailing={
                  g.pinned ? (
                    <AppIcon name="pin" size={18} color={t.inkSubtle} />
                  ) : (
                    <AppIcon name="next" size={18} color={t.inkSubtle} />
                  )
                }
                onPress={() => onOpenGroup(g)}
              />
            );
          }
          const p = item.person;
          const groupNames = (groupsByPerson.get(p.id) ?? []).join(", ");
          const recency = formatAddedRecency(p.pairedAtSec, nowSec);
          const subParts = [groupNames, recency].filter(Boolean).join(" · ");
          if (p.status === "blocked") {
            return (
              <ListRow
                leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} blocked />}
                title={p.name}
                subtitle="Lost phone blocked — tap to re-add"
                danger
                trailing={p.pinned ? <AppIcon name="pin" size={18} color={t.inkSubtle} /> : undefined}
                onPress={() => onOpenPerson(p)}
              />
            );
          }
          if (meta.defaultBlindCheck || p.requireBlindCheck) {
            const hiddenSub = [subParts, "Hidden · tap to type"].filter(Boolean).join(" · ");
            return (
              <ListRow
                leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} />}
                title={p.name}
                subtitle={hiddenSub}
                trailing={p.pinned ? <AppIcon name="pin" size={18} color={t.inkSubtle} /> : undefined}
                onPress={() => onOpenPerson(p)}
              />
            );
          }
          if (!showAllCodes) {
            return (
              <ListRow
                leading={<Avatar name={p.name} photoUri={p.photoUri} size={50} />}
                title={p.name}
                subtitle={subParts || undefined}
                trailing={p.pinned ? <AppIcon name="pin" size={18} color={t.inkSubtle} /> : undefined}
                onPress={() => onOpenPerson(p)}
              />
            );
          }
          const liveCode = getPersonLiveCode(p.id, "them");
          const secsLeft = getSecondsRemaining(nowSec, p.theirPeriodSeconds as RefreshPeriod);
          return (
            <Pressable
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
                  {subParts ? (
                    <Text numberOfLines={1} style={{ fontSize: 13, color: recency ? t.warnInk : t.inkMuted, flexShrink: 1 }}>
                      · {subParts}
                    </Text>
                  ) : null}
                  {p.pinned ? <AppIcon name="pin" size={16} color={t.inkSubtle} /> : null}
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
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={{ paddingHorizontal: 18, paddingTop: 28, gap: 14 }}>
            {noSearchMatches ? (
              <>
                <Banner
                  kind="warn"
                  title={`${query.trim()} isn’t in here`}
                  body="This app can’t check them. If they ask for money, rush you, or say they’re police, a hospital, or calling about someone you know — hang up and call your person yourself on the number you already have."
                />
                <ActionButton label="Clear search" variant="secondary" onPress={() => setQuery("")} />
              </>
            ) : activeGroup ? (
              <>
                <Text style={{ fontSize: 18, fontWeight: "700", color: t.ink }}>
                  No one in {activeGroup.name} yet
                </Text>
                <ActionButton label="Show everyone" variant="secondary" onPress={() => setFilter("all")} />
              </>
            ) : (
              <>
                <Text style={{ fontSize: 18, fontWeight: "700", color: t.ink }}>
                  Nobody here yet
                </Text>
                <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
                  Add the first friend, coworker, or family member you’d want to check on a call.
                </Text>
                <ActionButton label="Add someone" icon="plus" variant="primary" onPress={onAddSomeone} />
                {onMoveOldPhone ? (
                  <ActionButton label="Move from old phone" icon="phone" variant="secondary" onPress={onMoveOldPhone} />
                ) : null}
                {onPractice ? (
                  <ActionButton label="Try a practice call" variant="ghost" onPress={onPractice} />
                ) : null}
              </>
            )}
          </View>
        }
      />

      {/* Sticky bottom button: My passcode (flex sibling respects SafeAreaView bottom inset & 200% fontScale) */}
      {people.some((p) => p.status === "active") ? (
        <View
          style={{
            paddingHorizontal: 18,
            paddingBottom: 14,
            paddingTop: 10,
            gap: 6,
            backgroundColor: t.bg,
            borderTopWidth: t.isHighContrast ? 2 : 0,
            borderColor: t.borderStrong
          }}
        >
          <ActionButton
            label="My codes"
            icon="key"
            variant="secondary"
            onPress={onOpenMyCodes}
          />
          <ActionButton
            label="Stranger calling about someone?"
            variant="ghost"
            onPress={() => setSomeoneElseOpen(true)}
          />
        </View>
      ) : null}

      {/* Shoulder-surfing warning + biometric gate for "Show all codes" */}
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

      {/* S14: Stranger / police / hospital calling about someone you know */}
      <SheetModal visible={someoneElseOpen} onClose={() => setSomeoneElseOpen(false)} title="Someone else calling?" reduceMotion={meta.reduceMotion}>
        <Banner
          kind="warn"
          title="This app can’t check strangers"
          body="If someone says they’re police, a hospital, a lawyer, a bank, or a friend calling about someone you know — especially if it’s urgent or about money — hang up. Call the person they mentioned yourself on the number you already have."
        />
        <ActionButton label="Got it" variant="primary" onPress={() => setSomeoneElseOpen(false)} />
      </SheetModal>

      {/* + Add Sheet */}
      <SheetModal visible={addSheetOpen} onClose={() => setAddSheetOpen(false)} title="Add" reduceMotion={meta.reduceMotion}>
        <ListRow
          leading={<AppIcon name="person" size={24} color={t.ink} />}
          title="Add someone"
          subtitle="Show your QR code, share sentences, or scan theirs"
          onPress={() => {
            setAddSheetOpen(false);
            onAddSomeone();
          }}
        />
        <ListRow
          leading={<AppIcon name="group" size={24} color={t.ink} />}
          title="New group"
          subtitle="Organize your list — with an optional shared group code"
          onPress={() => {
            setAddSheetOpen(false);
            onNewGroup();
          }}
        />
        {onJoinGroup ? (
          <ListRow
            leading={<AppIcon name="camera" size={24} color={t.ink} />}
            title="Join a shared group"
            subtitle="Scan a 10-min group QR or paste a familyotp:// link"
            onPress={() => {
              setAddSheetOpen(false);
              onJoinGroup();
            }}
          />
        ) : null}
      </SheetModal>
    </SafeAreaView>
  );
}
