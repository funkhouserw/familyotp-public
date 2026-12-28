import React, { useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import { QrScannerBox } from "../../../components/QrScannerBox";
import type { LivePresetId, RefreshPeriod } from "../../../core/otp";
import type { DecodedPairingMetadata } from "../../../core/pairing";
import { useFamilyOtp } from "../../../state/store";
import { Block, fitSize, GUTTER, Land, Pair, Person, Plain, Screen, T } from "../../../ui";
import { WhoseHands } from "../../../screens/setup/people";
import { Table, WAYS } from "../../../screens/setup/shared";
import type { AppRoute, StorybookBridge } from "../types";
import { whatChanged, type Change, type Snapshot } from "./changes";
import { Across, everySo, listNames, Pad, PasteCode, PersonShelf, sayError, Shelf, short, Shout, Strip, Together, useRoom, useStature, useStepBack } from "./parts";

/* ------------------------------------------------------------------ Join */

export function LiveJoinQrView({ back, onGo, bridge }: { /** Where they came from */ back?: AppRoute; onGo: (r: AppRoute) => void; bridge?: StorybookBridge }) {
  const { meta, hasParentPin, setChildMode, previewPairingQr, importPairingQr } = useFamilyOtp();
  const [raw, setRaw] = useState("");
  const [preview, setPreview] = useState<{ payload: DecodedPairingMetadata; willReplace: boolean } | null>(null);
  const [claimId, setClaimId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);
  const [asked, setAsked] = useState(false);

  const read = (code: string) => {
    setRaw(code);
    setError(null);
    try {
      const p = previewPairingQr(code.trim());
      setPreview(p);
      setClaimId(p.payload.claimMemberId ?? null);
    } catch (e) {
      setPreview(null);
      setError(sayError(e));
    }
  };

  useEffect(() => {
    if (bridge?.incomingQr) read(bridge.incomingQr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge?.incomingQr]);

  const home = () => onGo({ name: "home" });
  const again = () => {
    setPreview(null);
    setClaimId(null);
    setRaw("");
    setError(null);
  };
  // Once joined, back only ever leaves. The join is saved and stays saved.
  useStepBack(Boolean(preview), joined ? home : again);
  if (preview && joined) {
    const { payload } = preview;
    const me = payload.members.find((m) => m.memberId === claimId)?.name ?? "You";
    const rest = payload.members.filter((m) => m.memberId !== claimId);
    // First-time setup always asks this, and joining is the other way to start.
    if (back?.name === "onboarding" && !asked && !meta.childMode) {
      return (
        <Table>
          <WhoseHands
            me={me}
            child={false}
            onPick={(kid) => {
              setAsked(true);
              if (!kid) return;
              if (hasParentPin) void setChildMode(true);
              else onGo({ name: "set-pin", after: { name: "home" }, back: { name: "home" } });
            }}
            onBack={home}
          />
        </Table>
      );
    }
    if (payload.kind === "group") {
      return <YouAreIn me={me} others={rest.map((m) => m.name)} group={payload.sharedName} onShow={() => onGo({ name: "my-code", scopeId: payload.scopeId })} onDone={home} />;
    }
    return <TryIt turn="read" me={me} other={rest[0]?.name ?? "them"} onTry={() => onGo({ name: "my-code", scopeId: payload.scopeId })} onDone={home} />;
  }
  if (preview) {
    return (
      <IsThisYou
        payload={preview.payload}
        claimId={claimId}
        willReplace={preview.willReplace}
        error={error}
        onClaim={setClaimId}
        onBack={again}
        onJoin={async () => {
          if (!claimId) return;
          try {
            setError(null);
            await importPairingQr(raw.trim(), claimId);
            setJoined(true);
          } catch (e) {
            setError(sayError(e, "That didn’t save. Try again."));
          }
        }}
      />
    );
  }
  return (
    <Screen bleed gap={16} title="Scan the other phone" onBack={() => onGo(back ?? { name: "home" })}>
      <QrScannerBox onScan={read} />
      {error ? <Strip>{error}</Strip> : null}
      <Pad>
        <T size="lead">You need to be together. They open Family OTP and show you the QR code with your name on it. Point this phone at it.</T>
      </Pad>
      <PasteCode value={raw} onChange={setRaw} onUse={() => read(raw)} />
    </Screen>
  );
}

export function IsThisYou({
  payload,
  claimId,
  willReplace,
  error,
  onClaim,
  onJoin,
  onBack
}: {
  payload: Pick<DecodedPairingMetadata, "kind" | "sharedName" | "members" | "periodSeconds">;
  claimId: string | null;
  willReplace: boolean;
  error?: string | null;
  onClaim: (id: string | null) => void;
  onJoin: () => void;
  onBack: () => void;
}) {
  const me = payload.members.find((m) => m.memberId === claimId);
  const [room, onLayout] = useRoom();
  const stature = useStature();
  const warn = willReplace ? (
    <Strip title="This is already on your phone.">
      {`Joining again replaces what you have saved for ${payload.sharedName}.`}
    </Strip>
  ) : null;
  if (!me) {
    return (
      <Screen tone="board" bleed gap={14} title="Which one is you?" note={payload.sharedName} onBack={onBack}>
        {warn}
        <View>
          {payload.members.map((m) => (
            <PersonShelf key={m.memberId} name={m.name} height={payload.members.length > 4 ? 72 : 140} onPress={() => onClaim(m.memberId)} />
          ))}
        </View>
      </Screen>
    );
  }
  const rest = payload.members.filter((m) => m.memberId !== claimId).map((m) => m.name);
  return (
    <Screen
      tone="board"
      bleed
      gap={16}
      title={payload.kind === "group" ? `Joining ${payload.sharedName}` : `You and ${short(rest[0])}`}
      onBack={onBack}
      foot={
        <>
          <Block label={willReplace ? "Replace it and join" : "Yes, join"} kind={willReplace ? "alert" : "main"} big onPress={onJoin} />
          <Pair>
            <Plain label="That isn’t me" onPress={() => onClaim(null)} />
            <Plain label="Scan again" onPress={onBack} />
          </Pair>
        </>
      }
    >
      {error ? <Strip>{error}</Strip> : null}
      {warn}
      {/* Lying right across the phone, waiting to be claimed */}
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "flex-end" }}>
        {/* The warning and the question come first when there isn't room for all three */}
        {willReplace && stature < 0.7 ? null : (
          <Shelf>
            <Land>
              <Person name={me.name} height={Math.min(Math.round((willReplace ? 300 : 430) * stature), room)} fallen />
            </Land>
          </Shelf>
        )}
      </View>
      <Pad gap={6}>
        <T size={fitSize(me.name, room - GUTTER * 2, stature < 0.9 ? 40 : 56, 20)} bold accessibilityRole="header">
          {`Are you ${me.name}?`}
        </T>
        <T size="lead">{`With ${listNames(rest, 4)}. Codes change ${everySo[payload.periodSeconds as RefreshPeriod]}.`}</T>
      </Pad>
    </Screen>
  );
}

/**
 * Pairing ends with the two of them doing it for real, once. One phone reads, the other checks, so each learns
 * where to find their part. `turn` is what the person holding this phone does.
 */
export function TryIt({
  turn,
  me,
  other,
  far,
  later = "Not now",
  onTry,
  onDone
}: {
  turn: "read" | "check";
  me: string;
  other: string;
  /** Still on the phone rather than side by side */
  far?: boolean;
  later?: string;
  onTry: () => void;
  onDone: () => void;
}) {
  const n = short(other);
  const read = turn === "read";
  return (
    <Together
      names={[me, other]}
      title={read ? `Now read ${n} your code` : `Now check ${n}, for practice`}
      foot={
        <>
          <Block label={read ? "Show my code" : `Check ${n} now`} onPress={onTry} />
          <Pair>
            <Plain label={later} onPress={onDone} />
          </Pair>
        </>
      }
    >
      <T size="lead">
        {`You two are paired. Do it once ${far ? "before you hang up" : "while you’re together"}: ${
          read ? `${n} taps “Check ${short(me)} now”, and you read out what this phone shows.` : `${n} taps “Show my code” and reads it to you.`
        }`}
      </T>
    </Together>
  );
}

export function YouAreIn({ me, others, group, onShow, onDone }: { me: string; others: string[]; group: string; onShow: () => void; onDone: () => void }) {
  return (
    <Together
      names={[me, ...others]}
      title="Now read out your code"
      foot={
        <>
          <Block label="Show my code" onPress={onShow} />
          <Pair>
            <Plain label="Not now" onPress={onDone} />
          </Pair>
        </>
      }
    >
      <T size="lead">{`You’re in ${group} with ${listNames(others)}. Whoever showed you the QR code taps “Check ${short(me)} now”, and you read it to them.`}</T>
    </Together>
  );
}

/* ---------------------------------------------------------- Take a change */

export function LiveApplyUpdateQrView({ scopeId, onGo }: { scopeId: string; onGo: (r: AppRoute) => void }) {
  const { meta, applyUpdateQr } = useFamilyOtp();
  const [raw, setRaw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Omit<React.ComponentProps<typeof UpToDate>, "onDone"> | null>(null);
  const scope = meta.scopes.find((s) => s.id === scopeId);
  const other = scope?.kind === "pair" ? scope.members.find((m) => m.memberId !== scope.myMemberId)?.name : undefined;

  const apply = async (code: string) => {
    setRaw(code);
    setError(null);
    try {
      if (!scope) return;
      const after = await applyUpdateQr(scopeId, code.trim());
      setDone({ kind: scope.kind, before: scope, after, myId: scope.myMemberId });
    } catch (e) {
      setError(sayError(e));
    }
  };
  if (done) return <UpToDate {...done} onDone={() => onGo({ name: "home" })} />;
  return (
    <Screen
      bleed
      gap={16}
      title={other ? `Scan ${short(other)}’s phone` : "Scan the other phone"}
      onBack={() => onGo({ name: "scope-settings", scopeId })}
    >
      <QrScannerBox onScan={(d) => void apply(d)} />
      {error ? <Strip>{error}</Strip> : null}
      <Pad>
        <T size="lead">
          {other
            ? `This gets you what ${short(other)} changed. You need to be together. ${short(other)} taps “Edit people”, then your name, and shows you a QR code.`
            : `This gets you what changed. Whoever set up ${scope?.sharedName ?? "the group"} opens its settings and shows you a QR code.`}
        </T>
      </Pad>
      <PasteCode value={raw} onChange={setRaw} onUse={() => void apply(raw)} />
    </Screen>
  );
}

const says = (presetId: string) => (WAYS[presetId as LivePresetId]?.says ?? "a new kind of code").toLowerCase();

function sentence(c: Change, where: string, myId?: string): string {
  switch (c.is) {
    case "joined":
      return `${listNames(c.names)} ${c.names.length === 1 ? "is" : "are"} now in ${where}`;
    case "left":
      return `${listNames(c.names)} ${c.names.length === 1 ? "is" : "are"} no longer in ${where}`;
    case "period":
      return `A new code ${everySo[c.to]}`;
    case "group-name":
      return `${c.from} is now called ${c.to}`;
    case "renamed":
      return `${c.from} is now called ${c.to}`;
    case "says":
      return c.memberId === myId ? `You now say ${says(c.presetId)}` : `${short(c.name)} now says ${says(c.presetId)}`;
  }
}

/** The thing that changed is the picture. Anything else that changed is said underneath. */
export function UpToDate({
  kind,
  before,
  after,
  myId,
  onDone
}: {
  kind: "pair" | "group";
  before: Snapshot;
  after: Snapshot;
  myId?: string;
  onDone: () => void;
}) {
  const { width } = useWindowDimensions();
  const stature = useStature();
  const { changes, newPhrases } = whatChanged(before, after);
  const others = after.members.filter((m) => m.memberId !== myId);
  const where = kind === "pair" ? `your pair with ${short(others[0]?.name ?? "them")}` : after.sharedName;
  const [lead, ...rest] = changes;
  const title = lead ? sentence(lead, where, myId) : newPhrases ? "New backup phrases" : "Nothing else has changed";
  const fig = Math.round((newPhrases ? 290 : 400) * stature);

  const picture = () => {
    if (lead?.is === "period") {
      const n = lead.to < 60 ? lead.to : lead.to / 60;
      const unit = lead.to < 60 ? "seconds" : n === 1 ? "minute" : "minutes";
      const px = Math.min(String(n).length > 1 ? width * 0.62 : width * 0.8, 380 * stature);
      return (
        <View accessible accessibilityLabel={`${n} ${unit}`} style={{ paddingHorizontal: GUTTER, flexDirection: "row", alignItems: "flex-end", gap: 12 }}>
          <T size={px} bold tabular style={{ lineHeight: px }}>
            {String(n)}
          </T>
          <T size="name" style={{ flex: 1, paddingBottom: px * 0.16 }}>
            {unit}
          </T>
        </View>
      );
    }
    if (lead?.is === "joined") {
      // The newcomer in front, whole. Whoever was there already is behind, running off the left edge.
      const old = after.members.filter((m) => !lead.names.includes(m.name)).slice(-3);
      const fresh = lead.names.slice(0, 2);
      const h = Math.min(fig, (width * 0.8) / fresh.length / 0.6);
      return (
        <Shelf style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "flex-end", gap: 4, overflow: "hidden", paddingRight: GUTTER }}>
          {old.map((m) => (
            <View key={m.memberId} style={{ flexShrink: 0 }}>
              <Person name={m.name} height={Math.round(h * 0.5)} />
            </View>
          ))}
          {fresh.map((n) => (
            <Land key={n} turn={6}>
              <Person name={n} height={h} />
            </Land>
          ))}
        </Shelf>
      );
    }
    const one = lead?.is === "says" ? [lead.name] : lead?.is === "renamed" ? [lead.to] : null;
    return (
      <Shelf>
        <Across names={one ?? after.members.map((m) => m.name)} tall={one ? 320 : 230} />
      </Shelf>
    );
  };

  return (
    <Screen tone="board" bleed gap={16} foot={<Block label="Done" onPress={onDone} />}>
      <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>{picture()}</View>
      <Pad gap={8}>
        <Shout max={stature < 0.9 ? 34 : 48}>{title}</Shout>
        {lead?.is === "period" ? <T size="lead">{`${kind === "group" ? `For everyone in ${after.sharedName}.` : `For you and ${short(others[0]?.name ?? "them")}.`} It was ${everySo[lead.from]}.`}</T> : null}
        {lead?.is === "left" ? <T size="lead">{`Still in it: ${listNames(after.members.map((m) => (m.memberId === myId ? "you" : m.name)), 12)}.`}</T> : null}
        {rest.map((c, i) => (
          <T key={i} size="lead">{`${sentence(c, where, myId)}.`}</T>
        ))}
      </Pad>
      {newPhrases ? <Strip title="Your backup phrases are new.">The old ones stopped working. Write the new ones down.</Strip> : null}
    </Screen>
  );
}
