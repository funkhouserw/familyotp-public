import React, { useEffect, useState } from "react";
import { useWindowDimensions, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { QrFrame } from "../../../components/QrFrame";
import { QrScannerBox } from "../../../components/QrScannerBox";
import { randomUuid } from "../../../core/encoding";
import type { LivePresetId, RefreshPeriod } from "../../../core/otp";
import {
  acceptEphemeralSwapOffer,
  createEphemeralSwapOffer,
  EPHEMERAL_SWAP_TTL_SECONDS,
  finalizeEphemeralSwap,
  isAllowedForPhotoImport,
  type EphemeralSwapSession
} from "../../../core/pairing";
import { useFamilyOtp, type ScopeMeta } from "../../../state/store";
import { validateMemberName } from "../../../state/storeHelpers";
import { Block, fitSize, GUTTER, Land, Pair, Person, Pick, Plain, Screen, T, Tone, Track, useAppTheme } from "../../../ui";
import { isKidOrAccessiblePreset } from "../../../design/formatters";
import { CREAM, PLUM, TANGERINE } from "../../../design/theme";
import { YourName } from "../../../screens/setup/people";
import { HowOften, HowTheySayIt } from "../../../screens/setup/saying";
import { Table } from "../../../screens/setup/shared";
import type { AppRoute, StorybookBridge } from "../types";
import { pairToReplace } from "./far";
import { TryIt } from "./Scan";
import { Floor, Pad, PasteCode, sayError, Shelf, short, Shout, Strip, useRoom, useStature, useStepBack } from "./parts";

type Step = "choose" | "me" | "say" | "often" | "send" | "open" | "call" | "mine" | "theirs" | "stopped" | "same" | "done";
interface Swap {
  secret: Uint8Array;
  words: string[];
  scope: ScopeMeta;
}

/**
 * Pairing with someone who isn't here. Two pictures cross over by text, then six words are compared on a call.
 * `role` start: makes picture 1, opens picture 2. `role` reply: opens picture 1, makes picture 2.
 * Nothing is saved until every word has been called the same.
 */
export function LiveRemoteSwapView({
  prefill,
  replaces,
  onGo,
  bridge
}: {
  prefill?: {
    myName?: string;
    peerName?: string;
    myPresetId?: LivePresetId;
    theirPresetId?: LivePresetId;
    periodSeconds?: RefreshPeriod;
  };
  /** A waiting pair with the same person */
  replaces?: string;
  onGo: (r: AppRoute) => void;
  bridge?: StorybookBridge;
}) {
  const { meta, nowSec, importRawScope, deleteScope, renameLocalScope, assignFolder, togglePin, setDefaultDisplayName } = useFamilyOtp();
  const [step, setStep] = useState<Step>("choose");
  const [role, setRole] = useState<"start" | "reply">("start");
  const [myName, setMyName] = useState(prefill?.myName || meta.defaultDisplayName || "");
  const [myPreset, setMyPreset] = useState<LivePresetId>(prefill?.myPresetId ?? "n_4@v1");
  const [period, setPeriod] = useState<RefreshPeriod>(prefill?.periodSeconds ?? 120);
  const [session, setSession] = useState<EphemeralSwapSession | null>(null);
  const [mine, setMine] = useState("");
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Swap | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const qr = bridge?.incomingQr;
    if (!qr) return;
    setInput(qr);
    setError(null);
    if (qr.startsWith("FOTP1R1.") && step === "choose") {
      setRole("reply");
      setStep("me");
    } else if (qr.startsWith("FOTP1R2.") && step === "send" && role === "start") {
      setStep("open");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge?.incomingQr]);

  const nameErr = validateMemberName(myName);
  const peer =
    pending?.scope.members.find((m) => m.memberId !== pending.scope.myMemberId)?.name ??
    (role === "start" ? prefill?.peerName : undefined);

  const reset = (to: Step) => {
    setPending(null);
    setSession(null);
    setMine("");
    setInput("");
    setStartedAt(null);
    setError(null);
    setStep(to);
  };

  const makeFirst = () => {
    if (nameErr) return setError(nameErr);
    const cleanName = myName.trim();
    void setDefaultDisplayName(cleanName);
    const res = createEphemeralSwapOffer({
      scopeId: randomUuid(),
      creatorMemberId: randomUuid(),
      creatorName: cleanName,
      creatorPresetId: myPreset,
      periodSeconds: period,
      nowSec
    });
    setSession(res.session);
    setMine(res.qr1);
    setStartedAt(nowSec);
    setError(null);
    setStep("send");
    bridge?.onEmitQr?.(res.qr1);
  };

  const makeScope = (
    s: Pick<ScopeMeta, "id" | "sharedName" | "periodSeconds" | "isAdmin" | "myMemberId" | "avatarBg" | "members">
  ): ScopeMeta => ({
    ...s,
    kind: "pair",
    folderId: null,
    pinned: false,
    revision: 1,
    needsRepair: false,
    updatePendingMemberIds: [],
    backupEpoch: 1,
    backupFormat: "words4",
    backupBurnedMySlots: [],
    backupBurnedTheirSlots: []
  });
  const sameName = (a: string, b: string) => {
    if (a.trim().toLowerCase() === b.trim().toLowerCase()) throw new Error(`You can't both be named ${a.trim()}.`);
  };

  const openFirst = (raw: string) => {
    try {
      setError(null);
      if (nameErr) throw new Error(nameErr);
      if (!isAllowedForPhotoImport(raw)) {
        throw new Error("That QR code only works face to face. Ask them to choose someone far away in Family OTP and send that picture.");
      }
      const cleanName = myName.trim();
      void setDefaultDisplayName(cleanName);
      const { offer, reply, qr2, secret, safetyWords } = acceptEphemeralSwapOffer({
        qr1: raw.trim(),
        joinerMemberId: randomUuid(),
        joinerName: cleanName,
        joinerPresetId: myPreset,
        nowSec
      });
      sameName(offer.creatorName, cleanName);
      setMine(qr2);
      setStartedAt(offer.createdAtSec);
      setPending({
        secret,
        words: safetyWords,
        scope: makeScope({
          id: offer.scopeId,
          sharedName: offer.sharedName,
          periodSeconds: offer.periodSeconds,
          isAdmin: false,
          myMemberId: reply.joinerMemberId,
          avatarBg: "#008C68",
          members: [
            { memberId: offer.creatorMemberId, name: offer.creatorName, presetId: offer.creatorPresetId },
            { memberId: reply.joinerMemberId, name: reply.joinerName, presetId: reply.joinerPresetId }
          ]
        })
      });
      setStep("send");
      bridge?.onEmitQr?.(qr2);
    } catch (e) {
      setError(sayError(e));
    }
  };

  const openSecond = (raw: string) => {
    try {
      setError(null);
      if (!session) return;
      const { reply, secret, safetyWords } = finalizeEphemeralSwap({ session, qr2: raw.trim(), nowSec });
      sameName(reply.joinerName, session.creatorName);
      setPending({
        secret,
        words: safetyWords,
        scope: makeScope({
          id: session.scopeId,
          sharedName: session.sharedName,
          periodSeconds: session.periodSeconds,
          isAdmin: true,
          myMemberId: session.creatorMemberId,
          avatarBg: "#0A66FF",
          members: [
            { memberId: session.creatorMemberId, name: session.creatorName, presetId: session.creatorPresetId },
            { memberId: reply.joinerMemberId, name: reply.joinerName, presetId: reply.joinerPresetId }
          ]
        })
      });
      setStep("call");
    } catch (e) {
      setError(sayError(e));
    }
  };

  const left = startedAt ? Math.max(0, EPHEMERAL_SWAP_TTL_SECONDS - (nowSec - startedAt)) : EPHEMERAL_SWAP_TTL_SECONDS;
  const home = () => onGo({ name: "home" });

  const back = () => {
    setError(null);
    if (step === "me") reset("choose");
    else if (step === "say") setStep("me");
    else if (step === "often") setStep("say");
    else if (step === "send") reset(role === "start" ? "often" : "open");
    else if (step === "open") setStep(role === "start" ? "send" : "say");
    else if (step === "call" && role === "reply") setStep("send");
    else if (step === "mine") setStep("call");
    else if (step === "theirs") setStep("mine");
    else home();
  };
  useStepBack(step !== "choose" && step !== "stopped" && step !== "same" && step !== "done", back);

  // First-time setup, or the waiting pair, already has all of this.
  const known = Boolean(prefill?.myName && prefill.myPresetId && !nameErr);
  if (step === "choose") {
    return (
      <FarChoose
        peer={prefill?.peerName}
        onStart={() => {
          setRole("start");
          if (known) makeFirst();
          else setStep("me");
        }}
        onReply={() => {
          setRole("reply");
          setStep(known ? "open" : "me");
        }}
        onBack={home}
      />
    );
  }
  if (step === "me") {
    return (
      <Table>
        <YourName
          title="What do they call you?"
          label="Your name"
          placeholder="Grandpa, Mom, Alex"
          hint="This is you. You’ll look the same on both phones."
          value={myName}
          error={error}
          action="That’s me"
          onChange={(v) => {
            setError(null);
            setMyName(v);
          }}
          onNext={() => (nameErr ? setError(nameErr) : setStep("say"))}
          onBack={back}
        />
      </Table>
    );
  }
  if (step === "say") {
    return (
      <Table>
        <HowTheySayIt
          seat={{ name: myName.trim(), presetId: myPreset }}
          isMe
          onPick={setMyPreset}
          onNext={() => setStep(role === "start" ? "often" : "open")}
          onBack={back}
        />
      </Table>
    );
  }
  if (step === "often") {
    return (
      <Table>
        <HowOften period={period} slowReader={isKidOrAccessiblePreset(myPreset) ? "you" : undefined} onPick={setPeriod} onDone={makeFirst} onBack={back} />
      </Table>
    );
  }
  if (role === "start" && left === 0 && (step === "send" || step === "open")) {
    return <TooLate onAgain={() => reset("choose")} onBack={home} />;
  }
  if (step === "send") {
    return (
      <SendPicture
        which={role === "start" ? 1 : 2}
        from={myName.trim()}
        qr={mine}
        peer={peer}
        left={left}
        onBack={back}
        onSent={() => setStep(role === "start" ? "open" : "call")}
      />
    );
  }
  if (step === "open") {
    const use = role === "start" ? openSecond : openFirst;
    return (
      <OpenPicture
        role={role}
        peer={peer}
        left={left}
        input={input}
        error={error}
        onInput={setInput}
        onCode={(code) => {
          setInput(code);
          use(code);
        }}
        onBack={back}
      />
    );
  }
  if (step === "stopped" || !pending) return <WordsDiffer peer={peer} onAgain={() => reset("choose")} onHome={home} />;

  const them = peer ?? "them";
  const stop = () => {
    setPending(null);
    setSession(null);
    setStep("stopped");
  };
  if (step === "call") {
    return (
      <CallFirst
        peer={them}
        onBack={back}
        onTalking={() => setStep("mine")}
      />
    );
  }
  const old = pairToReplace(meta.scopes, replaces, pending.scope);
  /** Only ever after the new pair is saved. If any of it fails the waiting one just stays on the list. */
  const takeOver = async (was: ScopeMeta) => {
    try {
      if (was.localName) await renameLocalScope(pending.scope.id, was.localName);
      if (was.folderId) await assignFolder(pending.scope.id, was.folderId);
      await deleteScope(was.id);
      // After the old one is gone, so its place among the pinned is free.
      if (was.pinned) await togglePin(pending.scope.id);
    } catch {
      // Both are on the list. The new one works.
    }
  };
  if (step === "same" && old) {
    const waited = old.old.members.find((m) => m.memberId !== old.old.myMemberId)?.name ?? "them";
    return (
      <SamePerson
        waited={waited}
        got={them}
        onYes={() => void takeOver(old.old).then(() => setStep("done"))}
        onNo={() => setStep("done")}
      />
    );
  }
  if (step === "done" || step === "same") {
    const { scope } = pending;
    const other = scope.members.find((m) => m.memberId !== scope.myMemberId)!;
    return (
      <TryIt
        turn={role === "start" ? "check" : "read"}
        far
        me={myName.trim()}
        other={other.name}
        onTry={() => onGo(role === "start" ? { name: "check", scopeId: scope.id, speakerId: other.memberId } : { name: "my-code", scopeId: scope.id })}
        onDone={home}
      />
    );
  }

  // Whoever made picture 1 reads the first three, the other person reads the last three. Both phones show both halves.
  const firstHalf = step === "mine";
  const iRead = firstHalf === (role === "start");
  return (
    <SixWords
      key={step}
      words={firstHalf ? pending.words.slice(0, 3) : pending.words.slice(3)}
      from={firstHalf ? 1 : 4}
      peer={them}
      iRead={iRead}
      error={error}
      onBack={back}
      onDifferent={stop}
      onSame={async () => {
        if (firstHalf) return setStep("theirs");
        try {
          setError(null);
          await importRawScope({ scope: pending.scope, secret: pending.secret });
          if (old?.sure) await takeOver(old.old);
          setStep(old && !old.sure ? "same" : "done");
        } catch (e) {
          setError(sayError(e, "That didn’t save. Try again."));
        }
      }}
    />
  );
}

/* --------------------------------------------------------------- Screens */

/** The picture came from a name that isn't the one on the list. Nothing is taken off the list without asking. */
export function SamePerson({ waited, got, onYes, onNo }: { waited: string; got: string; onYes: () => void; onNo: () => void }) {
  const stature = useStature();
  return (
    <Screen
      tone="board"
      title={`Is ${short(got)} the same person as ${short(waited)}?`}
      foot={
        <>
          <Block label="Yes, the same person" onPress={onYes} />
          <Block kind="second" label="No, keep both" onPress={onNo} />
        </>
      }
    >
      <T size="lead">{`${short(got)} is saved. ${short(waited)} is on your list too, and not paired yet. If they’re the same person, we’ll take ${short(waited)} off your list.`}</T>
      <Floor flush>
        <Shelf style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-evenly" }}>
          <Person name={got} height={Math.round(240 * stature * stature)} />
          <Person name={waited} height={Math.round(150 * stature * stature)} fallen />
        </Shelf>
      </Floor>
    </Screen>
  );
}

export function FarChoose({
  peer,
  onStart,
  onReply,
  onBack
}: {
  peer?: string;
  onStart: () => void;
  onReply: () => void;
  onBack: () => void;
}) {
  const stature = useStature();
  return (
    <Screen
      tone="board"
      bleed
      gap={12}
      title={peer ? `${short(peer)} is far away` : "Someone far away"}
      onBack={onBack}
      foot={
        <>
          <Block label="I’ll go first" big onPress={onStart} />
          <Block label="They texted me a picture" kind="second" onPress={onReply} />
        </>
      }
    >
      {/* As far apart as this phone lets them stand, with the job in between */}
      {stature < 0.95 ? null : (
        <View style={{ alignItems: "flex-end", marginRight: -26, marginTop: -8 }}>
          <Person name={peer ?? "Sarah"} height={Math.round(150 * stature)} />
        </View>
      )}
      <Pad>
        <T size={stature < 0.9 ? "name" : 34} bold>Text each other a picture of your QR code. Then call and compare six words.</T>
        <T size="lead">You both need to do it now, and you have 10 minutes. It only works for two people.</T>
      </Pad>
      <Floor>
        <View style={{ marginHorizontal: -26 - GUTTER, flexDirection: "row", justifyContent: "space-between" }}>
          <Person name="Maya" height={Math.round(150 * stature)} />
          {stature < 0.95 && stature >= 0.7 ? <Person name={peer ?? "Sarah"} height={Math.round(150 * stature)} /> : null}
        </View>
      </Floor>
    </Screen>
  );
}

export function OpenPicture({
  role,
  peer,
  left,
  input,
  error,
  onInput,
  onCode,
  onBack
}: {
  role: "start" | "reply";
  peer?: string;
  left: number;
  input: string;
  error?: string | null;
  onInput: (v: string) => void;
  onCode: (code: string) => void;
  onBack: () => void;
}) {
  const start = role === "start";
  return (
    <Screen bleed gap={16} title={start ? "Open their picture" : "Open the picture"} note={start ? "Picture 2 of 2" : "Picture 1 of 2"} onBack={onBack}>
      {error ? <Strip>{error}</Strip> : null}
      <Pad gap={14}>
        <T size="lead">
          {start
            ? `${peer ? short(peer) : "They"} will text one back. Save it to your photos, then open it here.`
            : "Save the picture they texted you to your photos, then open it here."}
        </T>
        {start ? <TimeLeft left={left} /> : null}
      </Pad>
      <QrScannerBox allowPhotoImport onScan={onCode} />
      <PasteCode value={input} onChange={onInput} onUse={() => onCode(input)} />
    </Screen>
  );
}

export function TimeLeft({ left }: { left: number }) {
  return (
    <View style={{ gap: 6 }}>
      <T bold tabular>
        {left > 0 ? `${sayClock(left)} left` : "Time is up"}
      </T>
      <Track left={left} total={EPHEMERAL_SWAP_TTL_SECONDS} notches={20} />
    </View>
  );
}

export function SendPicture({
  which,
  from,
  qr,
  peer,
  left,
  onSent,
  onBack
}: {
  which: 1 | 2;
  /** Whoever is holding this phone */
  from: string;
  qr: string;
  peer?: string;
  left: number;
  onSent: () => void;
  onBack: () => void;
}) {
  const them = peer ? short(peer) : "them";
  const { height } = useWindowDimensions();
  const [room, onLayout] = useRoom();
  // The whole envelope has to be on screen at once, or the screenshot misses part of it.
  const tight = height < 780;
  // Fixed when it is made: this ends up in somebody's messages, where a countdown would mean nothing.
  const [until] = useState(() => new Date(Date.now() + left * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
  return (
    <Screen
      bleed
      gap={14}
      title={`Text this to ${them}`}
      note={tight ? undefined : left > 0 ? `${sayClock(left)} left` : "Time is up"}
      onBack={onBack}
      foot={<Block label="I sent it" onPress={onSent} />}
    >
      <Pad gap={tight ? 8 : 14}>
        {tight ? null : (
          <T size="lead" bold>
            Take a screenshot, then send it.
          </T>
        )}
        <View onLayout={onLayout}>
          <Letter from={from} to={peer ? short(peer) : undefined} which={which} until={until} tight={tight} width={room} side={Math.max(204, Math.min(room - 24, height - (tight ? 364 : 540)))}>
            {(side) => <QrFrame value={qr} size={side} label={`Picture ${which} of 2, to send to ${them}`} />}
          </Letter>
        </View>
        {tight ? (
          <T bold>{left > 0 ? `Take a screenshot, then send it. ${sayClock(left)} left.` : "Time is up."}</T>
        ) : null}
        <T>
          {left === 0
            ? "If it wasn’t opened in time, go back and start again together."
            : which === 1
              ? "They open it in Family OTP and text one back."
              : "Send it before you go on. Leaving this screen throws it away."}
        </T>
      </Pad>
    </Screen>
  );
}

/**
 * An envelope, drawn so nobody takes it for the QR code that must never be sent. The screenshot carries who it is
 * from and what to do with it. Paper stays paper colored in every theme.
 */
function Letter({ from, to, which, until, tight, width, side, children }: { from: string; to?: string; which: 1 | 2; until: string; tight: boolean; width: number; side: number; children: (side: number) => React.ReactNode }) {
  const t = useAppTheme();
  const paper = t.isHighContrast ? "#FFFFFF" : CREAM;
  const n = Math.max(1, Math.floor(width / 26));
  const edge = (
    <Svg width={width} height={14}>
      {Array.from({ length: n + 1 }, (_, i) => (
        <Path key={i} d={`M${(i * width) / n + 8} 0h${width / n / 2}l-8 14h${-width / n / 2}z`} fill={i % 2 && !t.isHighContrast ? TANGERINE : PLUM} />
      ))}
    </Svg>
  );
  return (
    <View style={{ backgroundColor: paper, borderWidth: t.isHighContrast ? 3 : 0, borderColor: PLUM, overflow: "hidden" }}>
      {edge}
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, paddingLeft: 14, paddingRight: 12, paddingTop: tight ? 4 : 10 }}>
        <View style={{ flex: 1, minWidth: 0, justifyContent: "center" }}>
          {tight ? null : <T color={PLUM}>From</T>}
          <T size={fitSize(tight ? `From ${short(from)}` : short(from), width - 116, tight ? 24 : 34, 16)} bold color={PLUM}>
            {tight ? `From ${short(from)}` : short(from)}
          </T>
        </View>
        <Stamp name={from} scale={tight ? 0.55 : 1} />
      </View>
      <View style={{ alignItems: "center", paddingTop: tight ? 4 : 10 }}>{children(side)}</View>
      <View style={{ paddingHorizontal: 14, paddingTop: tight ? 4 : 8, paddingBottom: tight ? 4 : 10 }}>
        <T size={tight ? "small" : "body"} bold color={PLUM}>
          {`${to ? `${to}, open` : "Open"} this in Family OTP before ${until}`}
        </T>
        {tight ? null : <T size="small" color={PLUM}>{`Picture ${which} of 2`}</T>}
      </View>
      {edge}
    </View>
  );
}

/** Whoever it is from, on a postage stamp. */
function Stamp({ name, scale }: { name: string; scale: number }) {
  const W = 70;
  const H = 84;
  const bite = 7;
  const row = (count: number, dx: number, dy: number) => Array.from({ length: count }, () => `a${bite / 2} ${bite / 2} 0 0 0 ${dx * bite} ${dy * bite}l${dx * bite} ${dy * bite}`).join("");
  return (
    <Tone tone="board" style={{ width: W * scale, height: H * scale, backgroundColor: "transparent" }}>
      <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute" }}>
        <Path d={`M0 0${row(5, 1, 0)}${row(6, 0, 1)}${row(5, -1, 0)}${row(6, 0, -1)}z`} fill={PLUM} />
      </Svg>
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Person name={name} height={60 * scale} />
      </View>
    </Tone>
  );
}

const sayClock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function TooLate({ onAgain, onBack }: { onAgain: () => void; onBack: () => void }) {
  const isShort = useStature() < 0.9;
  const [room, onLayout] = useRoom();
  return (
    <Screen bleed onBack={onBack} foot={<Block label="Start again" onPress={onAgain} />}>
      <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
        <View onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <T size={Math.floor(room / (isShort ? 2.8 : 2.05))} bold tabular center>
            0:00
          </T>
        </View>
        <Track left={0} total={1} notches={20} height={isShort ? 20 : 44} />
      </View>
      <Pad>
        <T size="title" accessibilityRole="header">
          The ten minutes are up
        </T>
        <T size="lead">Nothing was saved. The pictures only work for 10 minutes, so make sure you’re both free, then start again with new ones.</T>
      </Pad>
    </Screen>
  );
}

export function CallFirst({ peer, onTalking, onBack }: { peer: string; onTalking: () => void; onBack: () => void }) {
  const n = short(peer);
  const stature = useStature();
  const big = Math.round(480 * stature * stature);
  return (
    <Screen tone="board" bleed gap={0} onBack={onBack} foot={<Block label="We’re on the phone" onPress={onTalking} />}>
      {/* Too big for the phone, and on their side of it */}
      <View style={{ flexGrow: 1, minHeight: 60, justifyContent: "flex-end", overflow: "hidden" }}>
        <View style={{ height: Math.round(big * 0.6), width: big, alignSelf: "flex-end", marginRight: -Math.round(big * 0.32) }}>
          <Land>
            <Person name={peer} height={big} fallen />
          </Land>
        </View>
      </View>
      <Strip title="Use the number you already have.">Not one that came with the picture.</Strip>
      <Pad gap={6}>
        <View style={{ height: 12 }} />
        <Shout max={stature < 0.9 ? 40 : 56}>{`Now call ${n}`}</Shout>
        <T size="lead">You’ll read six words together. Nothing’s saved until all six match.</T>
      </Pad>
    </Screen>
  );
}

export function SixWords({
  words,
  from,
  peer,
  iRead,
  error,
  onSame,
  onDifferent,
  onBack
}: {
  words: string[];
  from: number;
  peer: string;
  iRead: boolean;
  error?: string | null;
  onSame: () => void;
  onDifferent: () => void;
  onBack: () => void;
}) {
  const n = short(peer);
  const [room, onLayout] = useRoom();
  // All three words have to be in view at once, or the last one gets agreed to unseen.
  const isShort = useStature() < 0.9;
  return (
    <Screen
      tone="board"
      bleed
      gap={isShort ? 6 : 16}
      title={iRead ? `Read these to ${n}` : `${n} reads, you check`}
      note={`Words ${from} to ${from + 2} of 6`}
      onBack={onBack}
      foot={
        <>
          <Block label={iRead ? `${n} has the same three` : "I have the same three"} onPress={onSame} />
          <Pair>
            <Plain label="One is different" onPress={onDifferent} />
          </Pair>
        </>
      }
    >
      {error ? <Strip>{error}</Strip> : null}
      <View style={{ flexGrow: 1, justifyContent: "space-evenly" }}>
        {words.map((w, i) => (
          <Shelf key={`${w}-${i}`} style={{ paddingHorizontal: GUTTER, paddingVertical: isShort ? 2 : 10 }}>
            <T onLayout={onLayout} size={fitSize(w, room, isShort ? 54 : 76)} bold accessibilityLabel={`Word ${from + i}, ${w}`}>
              {w}
            </T>
          </Shelf>
        ))}
      </View>
      <Pad>
        <T size="lead">
          {iRead ? `Ask ${n} to say yes or no to each one.` : `Let ${n} read all three before you say anything. If one’s different, say so.`}
        </T>
      </Pad>
    </Screen>
  );
}

export function WordsDiffer({ peer, onAgain, onHome }: { peer?: string; onAgain: () => void; onHome: () => void }) {
  const [room, onLayout] = useRoom();
  return (
    <Screen
      tone="board"
      foot={
        <>
          <Block label="Start again" onPress={onAgain} />
          <Pair>
            <Plain label="Leave it for now" onPress={onHome} />
          </Pair>
        </>
      }
    >
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "center" }}>
        <T size={Math.floor(room / 2.35)} bold accessibilityRole="header">
          Stop.
        </T>
      </View>
      <View style={{ gap: 12 }}>
        <T size="name">{`${peer ? `You and ${short(peer)}` : "You both"} have different words.`}</T>
        <T size="lead">
          {`Someone may have swapped the pictures on the way. Tell ${peer ? short(peer) : "them"} to stop too. Nothing was saved here.`}
        </T>
        <T size="lead">Start again with new pictures, or wait until you’re together.</T>
      </View>
    </Screen>
  );
}
