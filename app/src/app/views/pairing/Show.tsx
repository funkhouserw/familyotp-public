import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { QrFrame } from "../../../components/QrFrame";
import { useFamilyOtp } from "../../../state/store";
import type { DeviceAuthResult } from "../../../storage/deviceAuth";
import { usePreventScreenCapture } from "../../../storage/screenCapture";
import { Block, Pair, Plain, Screen, T } from "../../../ui";
import type { AppRoute, StorybookBridge } from "../types";
import { farAwayRoute, isWaitingPair } from "./far";
import { TryIt } from "./Scan";
import { Blank, listNames, NeedsPhoneLock, Pad, PersonShelf, sayError, short, Shout, Strip, useQrSide, useUnlock, type Unlock } from "./parts";

export function Gone({ onGo }: { onGo: (r: AppRoute) => void }) {
  return (
    <Screen onBack={() => onGo({ name: "home" })} foot={<Block label="Go back" onPress={() => onGo({ name: "home" })} />}>
      <T size="title">That group isn’t on this phone any more</T>
    </Screen>
  );
}

/* ------------------------------------------------------- Who scans next */

export function LiveInviteSlotView({
  scopeId,
  back,
  onGo
}: {
  scopeId: string;
  back?: AppRoute;
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
}) {
  const { meta, getPairingQrForScope } = useFamilyOtp();
  const [error, setError] = useState<string | null>(null);
  const scope = meta.scopes.find((s) => s.id === scopeId);
  if (!scope) return <Gone onGo={onGo} />;
  const others = scope.members.filter((m) => m.memberId !== scope.myMemberId);
  const waiting = others
    .filter((m) => scope.unpairedMemberIds?.includes(m.memberId) || (scope.needsRepair && scope.updatePendingMemberIds.includes(m.memberId)))
    .map((m) => m.memberId);
  return (
    <WhoIsNext
      group={scope.sharedName}
      people={others.map((m) => ({ id: m.memberId, name: m.name, waiting: waiting.includes(m.memberId) }))}
      keyChanged={scope.needsRepair}
      error={error}
      onHome={() => onGo(back ?? { name: "home" })}
      onFar={isWaitingPair(scope) ? () => onGo(farAwayRoute(scope)) : undefined}
      onPick={async (id, name) => {
        try {
          setError(null);
          const qr = await getPairingQrForScope(scope.id, id);
          if (qr) onGo({ name: "show-qr", scopeId: scope.id, qr, label: name });
          else setError("Only the person who runs this group can let people in.");
        } catch (e) {
          setError(sayError(e));
        }
      }}
    />
  );
}

export function WhoIsNext({
  group,
  people,
  keyChanged,
  error,
  onPick,
  onHome,
  onFar
}: {
  group: string;
  people: Array<{ id: string; name: string; waiting: boolean }>;
  /** The old key is dead: everyone lying down needs to scan again */
  keyChanged?: boolean;
  error?: string | null;
  onPick: (id: string, name: string) => void;
  onHome: () => void;
  /** Two people only: pairing by text works for no more than that */
  onFar?: () => void;
}) {
  const left = people.filter((p) => p.waiting);
  const allIn = left.length === 0;
  const h = people.length > 6 ? 60 : people.length > 3 ? 90 : keyChanged && !allIn ? 96 : 150;
  return (
    <Screen
      tone="board"
      bleed
      gap={14}
      title={allIn ? "Everyone is paired" : keyChanged ? `New QR codes for ${group}` : "Who is next to you?"}
      note={allIn ? group : undefined}
      onBack={onHome}
      foot={allIn ? <Block label="Done" onPress={onHome} /> : onFar ? <Block kind="second" label={`${short(left[0].name)} is far away`} onPress={onFar} /> : undefined}
    >
      {error ? <Strip>{error}</Strip> : null}
      {keyChanged && !allIn ? (
        <>
          <Strip title={left.length === 1 ? `${short(left[0].name)}’s phone needs to scan a new QR code.` : `${left.length} phones need to scan a new QR code.`}>
            Tell them now, on a number you already have. Until they do, they and you will get “doesn’t match”.
          </Strip>
          <Pad>
            <T quiet>If you took someone out, they can still pass a check with anyone who hasn’t scanned the new one.</T>
          </Pad>
        </>
      ) : (
        <Pad>
          <T size="lead">{allIn ? "Tap someone if they have a new phone, or their codes never match." : people.length === 1 ? "Tap their name, then show them your phone." : "Tap their name, then show them your phone. Each person gets their own QR code."}</T>
        </Pad>
      )}
      <View>
        {people.map((p) => (
          <PersonShelf
            key={p.id}
            name={p.name}
            height={h}
            fallen={p.waiting}
            note={p.waiting ? (keyChanged ? "Needs to scan a new QR code" : "Not paired yet") : "Paired"}
            onPress={() => onPick(p.id, p.name)}
          />
        ))}
      </View>
    </Screen>
  );
}

/* --------------------------------------------------- Hold your phone out */

export function LiveShowQrView({
  qr,
  label,
  onGo,
  mockAuthResult,
  bridge
}: {
  qr: string;
  label?: string;
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
  bridge?: StorybookBridge;
}) {
  const { meta, previewPairingQr, markJoinScanned } = useFamilyOtp();
  const [auth, unlock] = useUnlock("Unlock to show the QR code", mockAuthResult);
  const [scanned, setScanned] = useState(false);
  usePreventScreenCapture(auth === "authenticated" && !scanned);

  useEffect(() => {
    if (auth === "authenticated" && qr) bridge?.onEmitQr?.(qr);
  }, [auth, qr, bridge]);

  const [target] = useState(() => {
    try {
      const { payload } = previewPairingQr(qr);
      return { scopeId: payload.scopeId, memberId: payload.claimMemberId };
    } catch {
      return null;
    }
  });
  const scope = meta.scopes.find((s) => s.id === target?.scopeId);
  const who = label ?? scope?.members.find((m) => m.memberId === target?.memberId)?.name ?? "The other person";
  const isGroup = scope?.kind === "group";
  const leave = () => onGo(isGroup && scope ? { name: "invite-slot", scopeId: scope.id } : { name: "home" });

  if (auth === "no-passcode") return <NeedsPhoneLock onBack={leave} onRetry={unlock} />;
  if (scanned && scope) {
    const more = scope.unpairedMemberIds?.some((id) => id !== target?.memberId) || (scope.needsRepair && scope.updatePendingMemberIds.some((id) => id !== target?.memberId));
    return (
      <TryIt
        turn="check"
        me={scope.members.find((m) => m.memberId === scope.myMemberId)?.name ?? "You"}
        other={who}
        later={!isGroup ? "Not now" : more ? "Next person" : "Everyone is paired"}
        onTry={() => onGo(target?.memberId ? { name: "check", scopeId: scope.id, speakerId: target.memberId } : { name: "home" })}
        onDone={leave}
      />
    );
  }
  return (
    <HoldItOut
      who={who}
      qr={qr}
      state={auth}
      onUnlock={unlock}
      onBack={leave}
      onFar={scope && isWaitingPair(scope) ? () => onGo(farAwayRoute(scope)) : undefined}
      onScanned={() => {
        if (!scope || !target?.memberId) return onGo({ name: "home" });
        void markJoinScanned(scope.id, target.memberId);
        setScanned(true);
      }}
    />
  );
}

export function HoldItOut({
  who,
  qr,
  state,
  onUnlock,
  onScanned,
  onBack,
  onFar
}: {
  who: string;
  qr: string;
  state: Unlock;
  onUnlock: () => void;
  onScanned: () => void;
  onBack: () => void;
  onFar?: () => void;
}) {
  const open = state === "authenticated";
  const n = short(who);
  const [side, onLayout] = useQrSide(376);
  return (
    <Screen
      tone="board"
      bleed
      gap={0}
      title={`Show ${n} your phone`}
      onBack={onBack}
      foot={
        <>
          {open ? <Block label={`${n} scanned it`} onPress={onScanned} /> : state === "pending" ? null : <Block label="Unlock" onPress={onUnlock} />}
          {onFar ? (
            <Pair>
              <Plain label={`${n} is far away`} onPress={onFar} />
            </Pair>
          ) : null}
        </>
      }
    >
      <View onLayout={onLayout} style={{ marginTop: -12 }}>
        <Strip title="Never send a picture of this.">Anyone who has it can get in as {n}.</Strip>
      </View>
      {open ? (
        <View style={{ backgroundColor: "#FFFFFF" }}>
          <QrFrame value={qr} size={side} label={`QR code for ${who} to scan, face to face`} />
        </View>
      ) : (
        <Blank state={state} who={n} height={side} />
      )}
      <Pad>
        <T size="name" style={{ paddingTop: 16 }}>
          {`${n} scans it in Family OTP, not with the camera app.`}
        </T>
      </Pad>
    </Screen>
  );
}

/* ------------------------------------------------------ Pass a change on */

export function LiveUpdateQrView({
  scopeId,
  onGo,
  mockAuthResult
}: {
  scopeId: string;
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
}) {
  const { meta, getUpdateQrForScope, markMemberRepaired } = useFamilyOtp();
  const scope = meta.scopes.find((s) => s.id === scopeId);
  const blocked = !scope || scope.needsRepair || (scope.kind === "group" && !scope.isAdmin);
  const [auth, unlock] = useUnlock("Unlock to show the QR code", mockAuthResult, blocked);
  // The code is taken once: ticking people off must not swap it under a camera that is still reading it.
  const [qr, setQr] = useState<string | null | undefined>(undefined);
  usePreventScreenCapture(auth === "authenticated" && Boolean(qr));
  useEffect(() => {
    if (auth === "authenticated" && qr === undefined && !blocked) void getUpdateQrForScope(scopeId).then(setQr, () => setQr(null));
  }, [auth, qr, blocked, scopeId, getUpdateQrForScope]);

  // Remember who was waiting when we opened, so they stand up here instead of vanishing.
  const [first] = useState(() => scope?.updatePendingMemberIds ?? []);
  const back = () => onGo({ name: "scope-settings", scopeId });
  if (!scope) return <Gone onGo={onGo} />;
  if (scope.kind === "group" && !scope.isAdmin) return <NotYours group={scope.sharedName} onBack={back} />;
  // The old key is dead, so a change can't be read: they scan a whole new QR code first.
  if (scope.needsRepair) return <LiveInviteSlotView scopeId={scopeId} back={{ name: "scope-settings", scopeId }} onGo={onGo} />;
  if (auth === "no-passcode") return <NeedsPhoneLock onBack={back} onRetry={unlock} />;
  return (
    <PassItOn
      group={scope.kind === "pair" ? undefined : scope.sharedName}
      state={auth}
      qr={qr}
      people={scope.members
        .filter((m) => first.includes(m.memberId))
        .map((m) => ({ id: m.memberId, name: m.name, waiting: scope.updatePendingMemberIds.includes(m.memberId) }))}
      everyone={scope.members.filter((m) => m.memberId !== scope.myMemberId).map((m) => m.name)}
      onUnlock={unlock}
      onScanned={(id) => void markMemberRepaired(scope.id, id)}
      onBack={back}
    />
  );
}

/** Nothing to do on this phone, so nothing but words. */
export function NotYours({ group, onBack }: { group: string; onBack: () => void }) {
  return (
    <Screen tone="board" onBack={onBack} foot={<Block label="Go back" onPress={onBack} />}>
      <View style={{ flexGrow: 1, justifyContent: "center" }}>
        <Shout max={64}>{`Whoever set up ${group} has to show you what changed`}</Shout>
      </View>
    </Screen>
  );
}

export function PassItOn({
  group,
  state,
  qr,
  people,
  everyone,
  onUnlock,
  onScanned,
  onBack
}: {
  group?: string;
  state: Unlock;
  qr?: string | null;
  people: Array<{ id: string; name: string; waiting: boolean }>;
  everyone: string[];
  onUnlock: () => void;
  onScanned: (id: string) => void;
  onBack: () => void;
}) {
  const left = people.filter((p) => p.waiting);
  const locked = state !== "authenticated";
  if (!locked && qr === null) {
    return (
      <Screen tone="board" onBack={onBack} foot={<Block label="Go back" onPress={onBack} />}>
        <T size="title">The QR code couldn’t be made</T>
        <T size="lead">Close Family OTP, open it again and try once more.</T>
      </Screen>
    );
  }
  const names = left.length ? left.map((p) => p.name) : everyone;
  return (
    <Screen
      tone="board"
      bleed
      gap={0}
      title={`Show ${names.length > 2 ? "each person" : listNames(names)} your phone`}
      onBack={onBack}
      foot={
        locked && state !== "pending" ? (
          <Block label="Unlock" onPress={onUnlock} />
        ) : !locked && left.length === 0 ? (
          <Block label="Done" onPress={onBack} />
        ) : undefined
      }
    >
      {qr && !locked ? <QrFrame value={qr} label="QR code with what changed, for the other phone to scan" /> : <Blank state={state} who="them" />}
      <Pad gap={4}>
        <T size="lead" style={{ paddingTop: 14 }}>
          {group
            ? `This gives their phone what you changed. There, tap “Edit people”, then ${group}, then “Scan a new QR code”.`
            : "This gives their phone what you changed. There, tap “Edit people”, then your name, then “Scan” with your name on it."}
        </T>
      </Pad>
      {people.map((p) => (
        <PersonShelf
          key={p.id}
          name={p.name}
          height={84}
          fallen={p.waiting}
          note={p.waiting ? "Tap when they have scanned" : "Up to date"}
          onPress={p.waiting && !locked ? () => onScanned(p.id) : undefined}
        />
      ))}
    </Screen>
  );
}
