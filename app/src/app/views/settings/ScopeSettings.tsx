import React, { useEffect, useState } from "react";
import { View } from "react-native";
import type { LivePresetId, RefreshPeriod } from "../../../core/otp";
import { MAX_CIRCLE_MEMBERS } from "../../../core/pairing";
import { isKidOrAccessiblePreset } from "../../../design/formatters";
import { useFamilyOtp, type ScopeMeta } from "../../../state/store";
import { findDuplicateMemberName, validateMemberName } from "../../../state/storeHelpers";
import { requireDeviceAuth, type DeviceAuthResult } from "../../../storage/deviceAuth";
import { Block, Field, Foot, GUTTER, Land, People, Person, Pick, Plain, Row, Say, Screen, Section, Switch, T, Tap, Tone, callName, useAppTheme } from "../../../ui";
import { farAwayRoute } from "../pairing/far";
import { getScopeDisplayTitle, type AppRoute } from "../types";
import {
  Bleed,
  Crowd,
  listNames,
  namesNeedingSomething,
  neverPaired,
  othersIn,
  PERIODS,
  sayEvery,
  sayWay,
  Split,
  Told,
  upFirst,
  useBoard,
  useFit,
  usePhoneBack,
  useWidth,
  WayPicker
} from "./bits";

export type ScopePage =
  | { at: "main" }
  | { at: "timing" }
  | { at: "way"; who: "me" | "them" }
  | { at: "member"; memberId: string }
  | { at: "add" }
  | { at: "added"; name: string }
  | { at: "place" }
  | { at: "key" }
  | { at: "remove" };

export function LiveScopeSettingsView({
  scopeId,
  onGo,
  mockAuthResult,
  start
}: {
  scopeId: string;
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
  /** Open on an inner page */
  start?: ScopePage;
}) {
  const {
    meta,
    renameLocalScope,
    assignFolder,
    togglePin,
    addMemberToGroup,
    removeMemberFromGroup,
    updatePairSettings,
    confirmPendingPairUpdate,
    cancelPendingPairUpdate,
    rotateScopeKey,
    markMemberRepaired,
    markJoinScanned,
    deleteScope
  } = useFamilyOtp();
  const scope = meta.scopes.find((s) => s.id === scopeId);
  const [page, setPage] = useState<ScopePage>(start ?? { at: "main" });
  const [told, setTold] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [sureScanned, setSureScanned] = useState(false);
  const { big } = useFit();

  useEffect(() => {
    setPage(start ?? { at: "main" });
    setTold(null);
    setProblem(null);
    setSureScanned(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeId]);

  const open = (p: ScopePage) => {
    setTold(null);
    setProblem(null);
    setSureScanned(false);
    setPage(p);
  };
  const main = (said?: string) => {
    setProblem(null);
    setPage({ at: "main" });
    setTold(said ?? null);
  };
  usePhoneBack(page.at !== "main", () => main());

  if (!scope) {
    return (
      <Screen tone="board" title="Not on this phone" onBack={() => onGo({ name: "home" })}>
        <T size="lead">That person or group has been removed from here.</T>
      </Screen>
    );
  }

  const pair = scope.kind === "pair";
  const canManage = pair || scope.isAdmin;
  const title = getScopeDisplayTitle(scope);
  const peer = othersIn(scope)[0];
  const peerName = peer?.name ?? "They";
  const me = scope.members.find((m) => m.memberId === scope.myMemberId);
  const sameName = pair && meta.scopes.some((s) => s.id !== scope.id && s.kind === "pair" && othersIn(s)[0]?.name.trim().toLowerCase() === peerName.trim().toLowerCase());
  const pending = pair ? scope.pendingPairUpdate : undefined;
  const nextPeriod = pending ? pending.periodSeconds : scope.periodSeconds;
  const nextMembers = pending ? pending.members : scope.members;
  const nextMe = nextMembers.find((m) => m.memberId === scope.myMemberId);
  const nextPeer = nextMembers.find((m) => m.memberId !== scope.myMemberId);

  const unlockThen = async (reason: string, action: () => Promise<void>) => {
    setProblem(null);
    const auth = await requireDeviceAuth(reason, mockAuthResult);
    if (auth === "no-passcode") {
      setProblem("Your phone needs a passcode before you can do this. Turn one on in the phone’s own settings, then come back.");
      return;
    }
    if (auth !== "authenticated") {
      setProblem("Your phone wasn’t unlocked, so nothing changed.");
      return;
    }
    try {
      await action();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "That didn’t work. Nothing changed.");
    }
  };

  const change = async (patch: Parameters<typeof updatePairSettings>[1]) => {
    const updated = await updatePairSettings(scope.id, patch);
    main(updated?.pendingPairUpdate ? undefined : "Back to how it was. Nothing to update.");
  };

  if (page.at === "timing") {
    return (
      <TimingPage
        pair={pair}
        otherName={peerName}
        names={scope.members.map((m) => m.name)}
        value={nextPeriod}
        kids={nextMembers.some((m) => isKidOrAccessiblePreset(m.presetId))}
        onBack={() => main()}
        onPick={(p) => void change({ periodSeconds: p })}
        onNewGroup={() => onGo({ name: "create" })}
      />
    );
  }

  if (page.at === "way" && pair) {
    const mine = page.who === "me";
    return (
      <Screen
        tone="board"
        bleed
        gap={16}
        title={mine ? "How you say it" : `How ${peerName} says it`}
        onBack={() => main()}
        corner={<Person name={(mine ? me?.name : peerName) ?? ""} height={72} />}
      >
        <T style={{ paddingHorizontal: GUTTER }}>
          {mine ? `What ${peerName} will hear from you.` : `What you will hear on the phone, and tap in to check.`} Nothing changes until {peerName}’s phone scans a new QR code.
        </T>
        <WayPicker
          label={mine ? "How you say your code" : `How ${peerName} says their code`}
          value={(mine ? nextMe : nextPeer)?.presetId}
          onChange={(id) => void change(mine ? { myPresetId: id } : { theirPresetId: id })}
        />
      </Screen>
    );
  }

  if (page.at === "member") {
    const m = scope.members.find((x) => x.memberId === page.memberId);
    if (m) {
      return (
        <RemoveMemberPage
          name={m.name}
          group={title}
          left={othersIn(scope).filter((x) => x.memberId !== m.memberId).map((x) => x.name)}
          problem={problem}
          onBack={() => main()}
          onRemove={() =>
            void unlockThen(`Unlock to remove ${m.name}`, async () => {
              await removeMemberFromGroup(scope.id, m.memberId);
              main(`${m.name} is out. Everyone else needs to scan a new QR code.`);
            })
          }
        />
      );
    }
  }

  if (page.at === "add") {
    return (
      <AddPage
        group={title}
        taken={scope.members.map((m) => m.name)}
        problem={problem}
        onBack={() => main()}
        onAdd={async (name, presetId) => {
          setProblem(null);
          try {
            const res = await addMemberToGroup(scope.id, { name, presetId });
            if (res) open({ at: "added", name });
          } catch (e) {
            setProblem(e instanceof Error ? e.message : `${name} couldn’t be added.`);
          }
        }}
      />
    );
  }

  if (page.at === "added") {
    const rest = othersIn(scope).filter((m) => m.name !== page.name).map((m) => m.name);
    return (
      <Screen
        tone="board"
        title={`${page.name} is in`}
        onBack={() => main()}
        foot={
          <>
            <Block label={`Show ${page.name} the QR code`} onPress={() => onGo({ name: "invite-slot", scopeId: scope.id })} />
            {rest.length > 0 ? (
              <Block kind="second" label="Show the others their QR code" onPress={() => onGo({ name: "update-qr", scopeId: scope.id })} />
            ) : null}
          </>
        }
      >
        <View style={{ flex: 1, justifyContent: "flex-end", minHeight: 240 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
            <Land>
              <Person name={page.name} height={260} />
            </Land>
            <Crowd names={rest.slice(0, 2)} fallen={rest.slice(0, 2)} width={130} max={70} />
          </View>
        </View>
        <T size="lead">
          {page.name} scans the QR code with their own phone.
          {rest.length > 0 ? ` ${listNames(rest, 4)} ${rest.length > 1 ? "need" : "needs"} to scan a different one, so their ${rest.length > 1 ? "phones know" : "phone knows"} ${page.name} too.` : ""}
        </T>
      </Screen>
    );
  }

  if (page.at === "place") {
    return (
      <PlacePage
        scope={scope}
        sameName={sameName}
        folders={meta.folders}
        onBack={() => main()}
        onRename={async (name) => {
          await renameLocalScope(scope.id, name);
          main("Saved. Only your phone shows this name.");
        }}
        onFolder={(id) => void assignFolder(scope.id, id)}
        onFolders={() => onGo({ name: "folders", back: { name: "scope-settings", scopeId: scope.id } })}
      />
    );
  }

  if (page.at === "key" && canManage) {
    return (
      <LostPhonePage
        names={othersIn(scope).map((m) => m.name)}
        problem={problem}
        onBack={() => main()}
        onChange={() =>
          void unlockThen("Unlock to stop the lost phone’s codes", async () => {
            await rotateScopeKey(scope.id);
            main(pair ? `The old phone’s codes don’t work here anymore. When you’re sure it’s really ${callName(peerName)}, set them up again.` : "The old phone’s codes don’t work here anymore. Everyone needs a new code from your phone.");
          })
        }
      />
    );
  }

  if (page.at === "remove") {
    const props = {
      title,
      problem,
      onBack: () => main(),
      onRemove: () =>
        void unlockThen("Unlock to remove this group or pair", async () => {
          await deleteScope(scope.id);
          onGo({ name: "home" });
        })
    };
    return pair ? <RemovePersonPage {...props} name={peerName} me={me?.name ?? ""} /> : <RemoveGroupPage {...props} group={title} names={othersIn(scope).map((m) => m.name)} />;
  }

  /* ------------------------------------------------------------- main */

  // Someone who never paired needs the joining code, not an update, so they are only ever asked for once.
  const unpaired = canManage ? neverPaired(scope) : [];
  const waiting = !pending && canManage ? scope.updatePendingMemberIds.filter((id) => !unpaired.some((m) => m.memberId === id)) : [];
  const unfinished = Boolean(pending) || waiting.length > 0 || unpaired.length > 0;
  const full = scope.members.length >= MAX_CIRCLE_MEMBERS;
  const folder = meta.folders.find((f) => f.id === scope.folderId)?.name;
  const canRemovePeople = !pair && scope.isAdmin && scope.members.length > 2;

  return (
    <Split
      onBack={() => onGo({ name: "home" })}
      top={<Hero scope={scope} title={title} />}
    >
      {sameName && title.toLowerCase() === peerName.trim().toLowerCase() ? (
        <View>
          <T size="lead">You have more than one {peerName}.</T>
          <Plain label="Give this one a nickname" onPress={() => open({ at: "place" })} />
        </View>
      ) : null}

      {unpaired.length > 0 ? (
        <Attention
          title={pair ? "Not paired yet" : `${listNames(unpaired.map((m) => callName(m.name)), 3)} ${unpaired.length > 1 ? "aren’t" : "isn’t"} paired yet`}
          foot={
            <>
              <Block label={pair ? `Pair with ${callName(peerName)}` : "Show the QR code"} onPress={() => onGo({ name: "invite-slot", scopeId: scope.id })} />
              {pair ? <Block kind="second" label={`${callName(peerName)} is far away`} onPress={() => onGo(farAwayRoute(scope))} /> : null}
            </>
          }
        >
          <T>Until {unpaired.length > 1 ? "they scan" : `${callName(unpaired[0].name)} scans`} the QR code on your phone, you can’t check each other.</T>
          {unpaired.map((m) => (
            <ScannedRow key={m.memberId} name={m.name} ask={`Does ${callName(m.name)}’s phone show your name?`} onScanned={() => void markJoinScanned(scope.id, m.memberId)} />
          ))}
        </Attention>
      ) : null}

      {pending ? (
        <Attention
          title={`${callName(peerName)}’s phone doesn’t know yet`}
          foot={
            <>
              <Block kind={unpaired.length > 0 ? "second" : "main"} label={`Show ${callName(peerName)} the new QR code`} onPress={() => onGo({ name: "update-qr", scopeId: scope.id })} />
              <View style={{ paddingHorizontal: GUTTER }}>
                <Plain
                  label={sureScanned ? `Yes, ${peerName}’s phone says it updated` : `${peerName} already scanned it`}
                  onPress={async () => {
                    if (!sureScanned) {
                      setSureScanned(true);
                      return;
                    }
                    setSureScanned(false);
                    const res = await confirmPendingPairUpdate(scope.id);
                    setTold(res ? `Done. Your codes now change ${sayEvery(res.periodSeconds)}.` : "There was nothing left to change.");
                  }}
                />
                <Plain
                  label="Forget the change"
                  onPress={async () => {
                    setSureScanned(false);
                    await cancelPendingPairUpdate(scope.id);
                    setTold("Forgotten. Everything stays as it was.");
                  }}
                />
              </View>
            </>
          }
        >
          {whatChanges(scope).map((line) => (
            <T key={line} bold>
              {line}
            </T>
          ))}
          <T>Until {peerName} scans the new QR code, both phones keep working the old way.</T>
        </Attention>
      ) : null}

      {waiting.length > 0 ? (
        <Attention
          title={`${listNames(waiting.map((id) => callName(scope.members.find((m) => m.memberId === id)?.name ?? "Someone")), 3)} ${waiting.length > 1 ? "need" : "needs"} to ${scope.needsRepair ? "pair again" : "scan a new QR code"}`}
          foot={
            <Block
              kind={unpaired.length > 0 ? "second" : "main"}
              label="Show the new QR code"
              onPress={() => onGo({ name: scope.needsRepair ? "invite-slot" : "update-qr", scopeId: scope.id })}
            />
          }
        >
          {waiting.map((id) => {
            const name = scope.members.find((m) => m.memberId === id)?.name ?? "Someone";
            return <ScannedRow key={id} name={name} ask={scope.needsRepair ? `Does ${callName(name)}’s phone show your name?` : `Does ${callName(name)}’s phone say it’s up to date?`} onScanned={() => void (scope.needsRepair ? markJoinScanned : markMemberRepaired)(scope.id, id)} />;
          })}
        </Attention>
      ) : null}

      <Told>{told}</Told>
      {problem ? <Say kind="alert">{problem}</Say> : null}

      <Bleed>
        <Block
          big={!unfinished}
          kind={unfinished ? "second" : "main"}
          label="Show my code"
          onPress={() => onGo({ name: "my-code", scopeId: scope.id })}
        />
      </Bleed>

      <View>
        <Row title="How often codes change" note={`${upFirst(sayEvery(scope.periodSeconds))}${pending && pending.periodSeconds !== scope.periodSeconds ? ` now, ${sayEvery(pending.periodSeconds)} next` : ""}`} onPress={() => open({ at: "timing" })} />
        {pair && peer ? (
          <Row left={<Person name={peerName} height={60} />} title={`How ${callName(peerName)} says it`} note={upFirst(sayWay(peer.presetId))} onPress={() => open({ at: "way", who: "them" })} />
        ) : null}
        {pair && me ? (
          <Row left={<Person name={me.name} height={60} />} title="How you say it" note={upFirst(sayWay(me.presetId))} onPress={() => open({ at: "way", who: "me" })} />
        ) : null}
      </View>

      {!pair ? (
        <Section title={`${scope.members.length} people`} note={[full ? "That’s as many as a group can hold." : "", canRemovePeople ? "Tap someone to take them out." : ""].filter(Boolean).join(" ") || undefined} gap={4}>
          {scope.members.map((m) => {
            const mine = m.memberId === scope.myMemberId;
            const removable = canRemovePeople && !mine;
            return (
              <Row
                key={m.memberId}
                left={<Person name={m.name} height={60} />}
                title={mine ? `${big ? callName(m.name) : m.name} (you)` : big ? callName(m.name) : m.name}
                note={`Says ${sayWay(m.presetId)}`}
                label={removable ? `${m.name}. Says ${sayWay(m.presetId)}. Tap to take them out of the group` : undefined}
                onPress={removable ? () => open({ at: "member", memberId: m.memberId }) : undefined}
              />
            );
          })}
          {scope.isAdmin && !full ? <Plain label="Add someone" onPress={() => open({ at: "add" })} /> : null}
          {!scope.isAdmin ? <T quiet style={{ paddingTop: 8 }}>Whoever made this group adds and removes people.</T> : null}
        </Section>
      ) : null}

      <Section title="On your phone only" gap={0}>
        <Row title={pair ? "Nickname and folder" : "Name and folder"} note={`${title}, ${folder ? `in ${folder}` : "not in a folder"}`} onPress={() => open({ at: "place" })} />
        <Switch
          title="Keep at the top"
          note="Up to 4 people or groups"
          value={scope.pinned}
          onChange={async () => {
            const res = await togglePin(scope.id);
            setProblem(res.limited ? "There are already 4 at the top. Take one down first." : null);
          }}
        />
      </Section>

      <Bleed>
        <Tone tone="board" style={{ paddingHorizontal: GUTTER, paddingTop: 24, paddingBottom: 28 }}>
          <T size="name" accessibilityRole="header">Between your phones</T>
          <Facing me={me?.name ?? ""} others={othersIn(scope).map((m) => m.name)} />
          <Row
            title={pair ? `Scan ${callName(peerName)}’s new QR code` : "Scan a new QR code"}
            note={pair ? `When ${callName(peerName)} changed something` : "When whoever made the group changed something"}
            onPress={() => onGo({ name: "apply-update-qr", scopeId: scope.id })}
          />
          {canManage ? (
            <Row title={pair ? `Show ${callName(peerName)} a new QR code` : "Show a new QR code"} note="When you changed something" onPress={() => onGo({ name: "update-qr", scopeId: scope.id })} />
          ) : null}
          {canManage ? (
            <Row
              title={pair ? `Pair with ${callName(peerName)} again` : "Pair someone again"}
              note="When they have a new phone"
              onPress={() => onGo({ name: "invite-slot", scopeId: scope.id })}
              last
            />
          ) : null}
        </Tone>
      </Bleed>

      <Section title="When something goes wrong" gap={0}>
        {pair && peer ? (
          <Row title="Backup phrases" note={`When ${callName(peerName)}’s phone is dead`} onPress={() => onGo({ name: "backup", scopeId: scope.id, speakerId: peer.memberId })} />
        ) : null}
        {canManage ? <Row title="A phone was lost" note="Stop its codes, then pair again" onPress={() => open({ at: "key" })} /> : null}
        <Row title={pair ? `Remove ${callName(peerName)}` : "Remove this group"} note="From this phone" onPress={() => open({ at: "remove" })} last />
      </Section>
    </Split>
  );
}

function whatChanges(scope: ScopeMeta): string[] {
  const p = scope.pendingPairUpdate;
  if (!p) return [];
  const lines: string[] = [];
  if (p.periodSeconds !== scope.periodSeconds) lines.push(`Codes will change ${sayEvery(p.periodSeconds)}, not ${sayEvery(scope.periodSeconds)}.`);
  for (const next of p.members) {
    const now = scope.members.find((m) => m.memberId === next.memberId);
    if (now && now.presetId !== next.presetId)
      lines.push(`${next.memberId === scope.myMemberId ? "You" : next.name} will say ${sayWay(next.presetId)}, not ${sayWay(now.presetId)}.`);
  }
  return lines;
}

function Hero({ scope, title }: { scope: ScopeMeta; title: string }) {
  const [w, onLayout] = useWidth();
  const { fit, big } = useFit();
  const pair = scope.kind === "pair";
  const fallen = namesNeedingSomething(scope);
  const peer = othersIn(scope)[0]?.name ?? title;
  const nick = Boolean(scope.localName?.trim());
  if (pair) {
    const down = fallen.includes(peer);
    // Someone lying down, or a name that would break in half beside them, puts the name on its own line.
    const stack = down || big || fit(title, w - 138, 56, 1) < 24;
    const textW = stack ? w : w - 138;
    return (
      <View style={{ paddingHorizontal: GUTTER }}>
        <View
          onLayout={onLayout}
          style={{ flexDirection: stack ? "column" : "row", alignItems: stack ? "stretch" : "flex-end", justifyContent: "space-between", gap: 12, minHeight: 210 }}
        >
          <View style={{ width: textW, paddingBottom: stack ? 0 : 20, gap: 4 }}>
            <T size={fit(title, textW, 56)} bold accessibilityRole="header">
              {title}
            </T>
            <T quiet>{nick && scope.localName?.trim() !== peer ? `${peer}, just the two of you` : "Just the two of you"}</T>
          </View>
          <View style={{ alignSelf: "flex-end" }}>
            <Land>
              <Person name={peer} height={stack && !down ? 160 : 210} fallen={down} />
            </Land>
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={{ paddingHorizontal: GUTTER }}>
      <View onLayout={onLayout} style={{ gap: 20 }}>
        <View>
          <T size={fit(title, w, 56)} bold accessibilityRole="header">
            {title}
          </T>
          {nick && title !== scope.sharedName ? <T quiet>Everyone else sees {scope.sharedName}</T> : null}
        </View>
        <Crowd names={scope.members.map((m) => m.name)} fallen={fallen} width={w} max={160} />
      </View>
    </View>
  );
}

/** You at one end of the shelf, them at the other. */
function Facing({ me, others }: { me: string; others: string[] }) {
  const t = useAppTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingTop: 16, borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}>
      <Person name={me} height={110} />
      {others.length === 1 ? <Person name={others[0]} height={110} /> : <Crowd names={others.slice(0, 4)} width={170} max={70} />}
    </View>
  );
}

/** One person whose phone still needs to scan something, lying down, with the button that stands them up again. */
function ScannedRow({ name, ask, onScanned }: { name: string; ask: string; onScanned: () => void }) {
  const t = useAppTheme();
  const [asking, setAsking] = useState(false);
  const { big } = useFit();
  // Saying yes makes them checkable, so one stray tap isn't enough.
  if (asking)
    return (
      <View accessibilityLiveRegion="polite" style={{ paddingTop: 12, gap: 8 }}>
        <T size="name">{ask}</T>
        <View style={{ marginHorizontal: -GUTTER }}>
          <Block label="Yes, it does" onPress={onScanned} />
        </View>
        <Plain label="Not yet" onPress={() => setAsking(false)} />
      </View>
    );
  return (
    <View style={{ flexDirection: big ? "column" : "row", alignItems: big ? "stretch" : "flex-end", gap: 16, paddingTop: 12 }}>
      <View style={{ borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
        <Person name={name} height={116} fallen />
      </View>
      <Tap label={`${name} has scanned it`} onPress={() => setAsking(true)} style={big ? undefined : { flex: 1 }}>
        <View style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 8, backgroundColor: t.bg, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
          <T bold>{callName(name)} has scanned it</T>
        </View>
      </Tap>
    </View>
  );
}

/** Something is unfinished. Edge to edge, straight under the people it is about. */
function Attention({ title, children, foot }: { title: string; children: React.ReactNode; foot: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ marginHorizontal: -GUTTER, marginTop: -24, backgroundColor: t.surface, paddingTop: 20, paddingBottom: 20, gap: 16 }}>
      <View style={{ paddingHorizontal: GUTTER, gap: 8 }}>
        <T size="name" accessibilityRole="header">
          {title}
        </T>
        {children}
      </View>
      <View style={{ gap: 4 }}>{foot}</View>
    </View>
  );
}

/* ------------------------------------------------------------- pages */

export function TimingPage({
  pair,
  otherName,
  names,
  value,
  kids,
  onBack,
  onPick,
  onNewGroup
}: {
  pair: boolean;
  otherName: string;
  names: string[];
  value: RefreshPeriod;
  kids: boolean;
  onBack: () => void;
  onPick: (p: RefreshPeriod) => void;
  onNewGroup: () => void;
}) {
  const t = useAppTheme();
  const [w, onLayout] = useWidth();
  const long: Record<number, `${number}%`> = { 30: "50%", 60: "64%", 120: "80%", 300: "95%" };
  return (
    <Screen
      title="How often codes change"
      onBack={onBack}
      foot={!pair ? <Block label="Make a new group" onPress={onNewGroup} /> : undefined}
    >
      <Bleed gap={8}>
        <View accessibilityRole={pair ? "radiogroup" : undefined} accessibilityLabel={pair ? "How often codes change" : undefined} style={{ gap: 8 }}>
          {PERIODS.filter((p) => pair || p.value === value).map((p) => {
            const on = p.value === value;
            const bar = (
              <View
                style={{
                  minHeight: 104,
                  justifyContent: "center",
                  paddingLeft: GUTTER,
                  paddingRight: 24,
                  backgroundColor: on ? t.accent : t.surface,
                  borderTopRightRadius: 52,
                  borderBottomRightRadius: 52,
                  borderWidth: t.isHighContrast ? 2 : 0,
                  borderLeftWidth: 0,
                  borderColor: t.ink
                }}
              >
                <T size="name" color={on ? t.accentInk : t.ink}>
                  {p.short}
                </T>
              </View>
            );
            return pair ? (
              <Tap key={p.value} role="radio" checked={on} selected={on} label={p.short} onPress={() => onPick(p.value)} style={{ width: long[p.value] }}>
                {bar}
              </Tap>
            ) : (
              <View key={p.value} style={{ width: long[p.value] }}>
                {bar}
              </View>
            );
          })}
        </View>
      </Bleed>
      {pair ? (
        <>
          <T size="lead" bold>
            {otherName}’s phone needs to scan a new QR code before anything changes.
          </T>
          <T quiet>
            {value >= 120
              ? "Longer gives everyone time to read the code out without it changing halfway."
              : kids
                ? "Kids and grandparents often do better with 2 or 5 minutes, so it doesn’t change halfway through."
                : "Shorter gives a scammer less time. Longer is easier to read out."}
          </T>
        </>
      ) : (
        <>
          <T size="lead" bold>
            Everyone in a group changes together, so this can’t be changed on one phone.
          </T>
          <T quiet>If it’s too quick for kids or grandparents, make a new group with 2 or 5 minutes and have everyone pair with it.</T>
          <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "flex-end", marginBottom: -32 }}>
            <Crowd names={names} width={w} max={190} />
          </View>
        </>
      )}
    </Screen>
  );
}

/** Two grounds: the one going stands on paper, everyone staying is on the board, and down until they pair again. */
function RemoveMemberPage({
  name,
  group,
  left,
  problem,
  onBack,
  onRemove
}: {
  name: string;
  group: string;
  left: string[];
  problem: string | null;
  onBack: () => void;
  onRemove: () => void;
}) {
  const [w, onLayout] = useWidth();
  const { fit, big } = useFit();
  const stack = big || fit(name, w - 124, 40, 1) < 24;
  return (
    <Screen onBack={onBack} foot={<Block kind="alert" label={`Remove ${callName(name)}`} onPress={onRemove} />}>
      <View onLayout={onLayout} style={{ flexDirection: stack ? "column-reverse" : "row", alignItems: stack ? "flex-start" : "flex-end", gap: 16, marginBottom: -24 }}>
        <Person name={name} height={stack ? 120 : 180} />
        <View style={{ width: stack ? w : w - 124, paddingBottom: stack ? 0 : 20 }}>
          <T size={fit(name, stack ? w : w - 124, 40)} bold accessibilityRole="header">
            Take {name} out?
          </T>
        </View>
      </View>
      <Bleed grow>
        <Tone tone="board" style={{ flexGrow: 1, marginBottom: -32, paddingHorizontal: GUTTER, paddingTop: 20, paddingBottom: 28, gap: 4 }}>
          {problem ? <Say kind="alert">{problem}</Say> : null}
          <T size={fit(group, w, 40)} bold>
            {left.length > 1 ? "They stay" : `${left[0] ?? "Nobody"} stays`} in {group}.
          </T>
          <T size="lead" style={{ paddingBottom: 8 }}>
            {name}’s codes stop matching right away. {listNames(left, 5)} {left.length > 1 ? "need" : "needs"} to scan a new QR code before you can check each other again.
          </T>
          {left.map((n) => (
            <Row key={n} left={<Person name={n} height={72} fallen />} title={big ? callName(n) : n} />
          ))}
        </Tone>
      </Bleed>
    </Screen>
  );
}

/** The phone itself, face down on the table and running off the edge. */
function DeadPhone({ height }: { height: number }) {
  const t = useAppTheme();
  const w = height * 0.62;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: "absolute", right: -w * 0.05, top: height * 0.13, transform: [{ rotate: "-24deg" }] }}>
      <View style={{ width: w, height, backgroundColor: t.ink, paddingHorizontal: w * 0.1, paddingTop: height * 0.16, gap: height * 0.09 }}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ height: height * 0.13, backgroundColor: t.bg, opacity: 0.22 }} />
        ))}
      </View>
    </View>
  );
}

function LostPhonePage({ names, problem, onBack, onChange }: { names: string[]; problem: string | null; onBack: () => void; onChange: () => void }) {
  const [w, onLayout] = useWidth();
  const { fit, pic } = useFit();
  const many = names.length > 1;
  return (
    <Screen onBack={onBack} foot={<Block kind="alert" label="Stop its codes" onPress={onChange} />}>
      <View onLayout={onLayout} style={{ flexGrow: 1, minHeight: pic(240), marginHorizontal: -GUTTER, overflow: "hidden" }}>
        <DeadPhone height={pic(Math.min(300, w * 0.8))} />
      </View>
      <T size={fit("phone?", w, 64)} bold accessibilityRole="header">
        Lost a phone?
      </T>
      <T size="lead">Whoever has it could read out codes that match. This stops them, right away.</T>
      <View style={{ gap: 8 }}>
        <People names={names} fallen={names} height={many ? 44 : 64} max={3} />
        <T bold>
          {listNames(names, 5)} {many ? "need" : "needs"} to scan a new QR code from your phone. Until then, codes between you won’t match either.
        </T>
      </View>
      {problem ? <Say kind="alert">{problem}</Say> : null}
    </Screen>
  );
}

/** The shelf you both stood on, broken in two. */
function RemovePersonPage({
  name,
  me,
  title,
  problem,
  onBack,
  onRemove
}: {
  name: string;
  me: string;
  title: string;
  problem: string | null;
  onBack: () => void;
  onRemove: () => void;
}) {
  const [w, onLayout] = useWidth();
  const { fit, pic } = useFit();
  const t = useBoard();
  const h = Math.min(pic(230), w * 0.62);
  const shelf = { height: 8, backgroundColor: t.ink } as const;
  return (
    <Split
      onBack={onBack}
      top={
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingTop: 12, paddingBottom: 36 }}>
          <View style={{ paddingBottom: 28 }}>
            <View style={{ paddingLeft: GUTTER, paddingRight: 14 }}>
              <Person name={me} height={h} />
            </View>
            <View style={shelf} />
          </View>
          <View>
            <View style={{ paddingLeft: 14, paddingRight: GUTTER }}>
              <Person name={name} height={h} />
            </View>
            <View style={shelf} />
          </View>
        </View>
      }
      foot={
        <Foot>
          <Block kind="alert" label={`Remove ${callName(name)}`} onPress={onRemove} />
        </Foot>
      }
      gap={12}
    >
      <View onLayout={onLayout}>
        <T size={fit(`Remove ${title}?`, w, 56)} bold accessibilityRole="header">
          Remove {title}?
        </T>
      </View>
      {problem ? <Say kind="alert">{problem}</Say> : null}
      <T size="lead">You two won’t be able to check each other. To undo it you would need to pair again.</T>
      <T quiet>{callName(name)}’s phone isn’t changed.</T>
    </Split>
  );
}

/** Everyone in a row too long for the phone. */
function RemoveGroupPage({
  title,
  group,
  names,
  problem,
  onBack,
  onRemove
}: {
  title: string;
  group: string;
  names: string[];
  problem: string | null;
  onBack: () => void;
  onRemove: () => void;
}) {
  const [w, onLayout] = useWidth();
  const { fit, pic } = useFit();
  const t = useAppTheme();
  const h = pic(300) < 300 ? 160 : Math.min(300, (w + 2 * GUTTER + 90) / Math.min(4, Math.max(2, names.length)) / 0.62);
  return (
    <Screen onBack={onBack} foot={<Block kind="alert" label="Remove this group" onPress={onRemove} />}>
      <View onLayout={onLayout}>
        <T size={fit(`Remove ${title}?`, w, 64)} bold accessibilityRole="header">
          Remove {title}?
        </T>
      </View>
      {problem ? <Say kind="alert">{problem}</Say> : null}
      <Bleed>
        <View style={{ height: h, overflow: "hidden" }}>
          <View style={{ position: "absolute", left: -45, bottom: 0 }}>
            <People names={names} height={h} max={4} />
          </View>
        </View>
        <View style={{ height: 6, marginTop: -12, backgroundColor: t.ink }} />
      </Bleed>
      <T size="lead">This phone won’t be able to check anyone in {group}. To undo it you would need to pair again.</T>
      <T quiet>Nobody else’s phone is changed.</T>
    </Screen>
  );
}

function AddPage({
  group,
  taken,
  problem,
  onBack,
  onAdd
}: {
  group: string;
  taken: string[];
  problem: string | null;
  onBack: () => void;
  onAdd: (name: string, preset: LivePresetId) => void;
}) {
  const [name, setName] = useState("");
  const [preset, setPreset] = useState<LivePresetId>("n_6@v1");
  const clean = name.trim();
  const wrong = clean ? (validateMemberName(name) ?? (findDuplicateMemberName([...taken, name]) ? `Someone in ${group} already uses that name. Try a last initial.` : null)) : null;
  return (
    <Screen
      tone="board"
      title={`Add to ${group}`}
      onBack={onBack}
      corner={clean ? <Person name={clean} height={72} /> : undefined}
      bleed
      foot={<Block label={clean ? `Add ${clean}` : "Add"} disabled={!clean || Boolean(wrong)} onPress={() => onAdd(clean, preset)} />}
    >
      <View style={{ paddingHorizontal: GUTTER, gap: 12 }}>
        <Field label="Their name" value={name} onChangeText={setName} autoCorrect={false} error={wrong} hint="Everyone in the group sees this." />
        {problem ? <Say kind="alert">{problem}</Say> : null}
        <T size="name" style={{ paddingTop: 8 }}>
          How {clean || "they"} will say a code
        </T>
      </View>
      <WayPicker label="How they will say a code" value={preset} onChange={setPreset} />
    </Screen>
  );
}

function PlacePage({
  scope,
  sameName,
  folders,
  onBack,
  onRename,
  onFolder,
  onFolders
}: {
  scope: ScopeMeta;
  /** Somebody else on this phone goes by the same name */
  sameName: boolean;
  folders: Array<{ id: string; name: string }>;
  onBack: () => void;
  onRename: (name: string) => void;
  onFolder: (id: string | null) => void;
  onFolders: () => void;
}) {
  const [name, setName] = useState(scope.localName ?? "");
  const real = scope.kind === "pair" ? (othersIn(scope)[0]?.name ?? scope.sharedName) : scope.sharedName;
  const [w, onLayout] = useWidth();
  const { fit, big } = useFit();
  const shown = name.trim() || real;
  const alone = scope.kind === "pair";
  const folder = folders.find((f) => f.id === scope.folderId)?.name;
  return (
    <Split
      title={alone ? "Nickname and folder" : "Name and folder"}
      onBack={onBack}
      foot={
        <Foot>
          <Block label="Save the name" onPress={() => onRename(name)} />
        </Foot>
      }
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 8 }}>
          <View onLayout={onLayout} style={{ flexDirection: big ? "column" : "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
            <View style={{ width: big ? w : w - 152, paddingBottom: 16 }}>
              <T size={fit(shown, big ? w : w - 152, 44)} bold>
                {shown}
              </T>
              <T quiet>{folder ? `In ${folder}` : "Not in a folder"}</T>
            </View>
            {alone ? <Person name={real} height={170} /> : <Crowd names={othersIn(scope).slice(0, 3).map((m) => m.name)} width={140} max={150} />}
          </View>
        </View>
      }
    >
      <Field label={`What you call ${real}`} value={name} onChangeText={setName} placeholder={real} hint={sameName ? `You have another ${real}. A nickname tells them apart. Only you see it.` : `Only you see this. Leave it empty to use ${real}.`} />
      <Section title="Folder" note="Just to sort your own list.">
        <Pick
          label="Folder"
          options={[{ value: "", label: "No folder" }, ...folders.map((f) => ({ value: f.id, label: f.name }))]}
          value={scope.folderId ?? ""}
          onChange={(id) => onFolder(id || null)}
        />
        <Plain label="Make or rename folders" onPress={onFolders} />
      </Section>
    </Split>
  );
}
