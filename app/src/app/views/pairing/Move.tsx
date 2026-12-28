import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { QrFrame } from "../../../components/QrFrame";
import { QrScannerBox } from "../../../components/QrScannerBox";
import { assembleMoveBundle, decodeMoveBundlePart } from "../../../core/pairing";
import { useFamilyOtp, type MoveConflict } from "../../../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../../../storage/deviceAuth";
import { usePreventScreenCapture } from "../../../storage/screenCapture";
import { Arrow, Block, Digits, GUTTER, Keypad, Pair, People, Plain, Screen, T, Tap, Track, useAppTheme, useStill } from "../../../ui";
import type { AppRoute, StorybookBridge } from "../types";
import { Across, Pad, PasteCode, PhoneShape, sayError, Shout, Strip, useQrSide, useRoom, useStature, useStepBack } from "./parts";

/* ------------------------------------------------------------- Old phone */

export function LiveMovePhoneView({
  onGo,
  mockAuthResult,
  bridge
}: {
  onGo: (r: AppRoute) => void;
  mockAuthResult?: DeviceAuthResult;
  bridge?: StorybookBridge;
}) {
  const { meta, exportMoveBundleParts, wipeEverything } = useFamilyOtp();
  const [step, setStep] = useState<"warn" | "codes" | "numbers" | "wiped">("warn");
  const [parts, setParts] = useState<string[]>([]);
  const [expected, setExpected] = useState("");
  const [typed, setTyped] = useState("");
  const [idx, setIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  usePreventScreenCapture(step === "codes");

  const begin = async () => {
    setError(null);
    const auth = await requireDeviceAuth("Unlock to move everything to your new phone", mockAuthResult);
    if (auth === "no-passcode") return setError("This phone needs a passcode, fingerprint or face lock first. Turn one on in its Settings, then come back.");
    if (auth !== "authenticated") return setError("It stayed locked, so nothing has moved. Try again when you’re ready.");
    try {
      const res = await exportMoveBundleParts();
      setParts(res.parts);
      setExpected(res.confirmCode);
      setIdx(0);
      setStep("codes");
      bridge?.onEmitMoveParts?.(res.parts);
    } catch (e) {
      setError(sayError(e, "The QR codes couldn’t be made. Nothing has moved."));
    }
  };

  const back = () => setStep(step === "numbers" ? "codes" : "warn");
  useStepBack(step === "codes" || step === "numbers", back);

  if (step === "wiped") return <Emptied onDone={() => onGo({ name: "onboarding" })} />;
  if (step === "warn") {
    const names = [
      ...new Set(meta.scopes.flatMap((s) => s.members.filter((m) => m.memberId !== s.myMemberId).map((m) => m.name)))
    ];
    return <BeforeMoving names={names} error={error} onStart={() => void begin()} onBack={() => onGo({ name: "settings" })} />;
  }
  if (step === "codes") {
    return (
      <MoveCodes
        parts={parts}
        idx={idx}
        onIdx={setIdx}
        onNumbers={() => setStep("numbers")}
        onBack={back}
      />
    );
  }
  return (
    <TypeNumbers
      typed={typed}
      matches={expected.length === 6 && typed === expected}
      error={error}
      onTyped={setTyped}
      onBack={back}
      onErase={async () => {
        if (typed !== expected) return;
        try {
          setError(null);
          await wipeEverything();
          setStep("wiped");
        } catch {
          setError("This phone couldn’t be emptied. Try again before you give it away.");
        }
      }}
    />
  );
}

/** People leave the old phone for the new one. */
function TwoPhones({ names }: { names: string[] }) {
  const t = useAppTheme();
  const crowd = (
    <View style={{ alignItems: "center" }}>
      <People names={names.slice(0, 2)} height={58} />
      {names.length > 2 ? <View style={{ height: 4, alignSelf: "stretch", backgroundColor: t.surfaceMuted, marginBottom: 6 }} /> : null}
      {names.length > 2 ? <People names={names.slice(2, 4)} height={58} /> : null}
    </View>
  );
  const [room, onLayout] = useRoom();
  const width = Math.min(128, Math.floor((room - 72) / 2));
  const tall = Math.round(244 * Math.max(0.75, useStature()));
  return (
    <View onLayout={onLayout} accessible accessibilityLabel="Everyone goes from this phone to the new one" style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
      <View style={{ gap: 6 }}>
        <PhoneShape width={width} height={tall}>{crowd}</PhoneShape>
        <T bold center>
          This one
        </T>
      </View>
      <View style={{ marginBottom: tall / 2 - 12 }}>
        <Arrow size={56} color={t.ink} turn={180} />
      </View>
      <View style={{ gap: 6 }}>
        <PhoneShape width={width} height={tall} />
        <T bold center>
          New one
        </T>
      </View>
    </View>
  );
}

export function BeforeMoving({
  names,
  error,
  onStart,
  onBack
}: {
  names: string[];
  error?: string | null;
  onStart: () => void;
  onBack: () => void;
}) {
  return (
    <Screen
      bleed
      title="Move to a new phone"
      onBack={onBack}
      foot={<Block label="I have both phones" onPress={onStart} />}
    >
      {error ? <Strip>{error}</Strip> : null}
      <Pad gap={24}>
        <TwoPhones names={names} />
      </Pad>
      <Strip title="This phone gets emptied for good.">
        It happens at the end, and only after the new phone has everything and gives you 6 numbers to type in here.
      </Strip>
      <Pad>
        <T size="lead">On the new phone, tap Add, then “Bring everyone from my old phone”.</T>
      </Pad>
    </Screen>
  );
}

const TURN_MS = 2500;

/** The old phone turns its own pages. The new one takes them in any order, so a missed one just comes round again. */
export function MoveCodes({
  parts,
  idx,
  onIdx,
  onNumbers,
  onBack
}: {
  parts: string[];
  idx: number;
  onIdx: (i: number) => void;
  onNumbers: () => void;
  onBack: () => void;
}) {
  const still = useStill();
  const many = parts.length > 1;
  const [paused, setPaused] = useState(false);
  const turning = many && !still && !paused;
  const [side, onLayout] = useQrSide(400);
  const step = (by: number) => onIdx((idx + by + parts.length) % parts.length);
  const turn = useRef(step);
  turn.current = step;
  useEffect(() => {
    if (!turning) return;
    const id = setInterval(() => turn.current(1), TURN_MS);
    return () => clearInterval(id);
  }, [turning]);
  return (
    <Screen
      tone="board"
      bleed
      gap={12}
      title={many ? `QR code ${idx + 1} of ${parts.length}` : "One QR code"}
      onBack={onBack}
      foot={
        <>
          <Block label="It shows 6 numbers" onPress={onNumbers} />
          {turning ? (
            <Pair>
              <Plain label="Pause" onPress={() => setPaused(true)} />
            </Pair>
          ) : many ? (
            <Pair>
              <Plain label="Back one" onPress={() => step(-1)} />
              <Plain label="Next one" onPress={() => step(1)} />
              {still ? null : <Plain label="Carry on" onPress={() => setPaused(false)} />}
            </Pair>
          ) : null}
        </>
      }
    >
      <View onLayout={onLayout} style={{ marginTop: -12 }}>
        <Strip title="Never send a picture of these." />
        <View style={{ backgroundColor: "#FFFFFF" }}>
          <QrFrame value={parts[idx]} size={side} label={`QR code ${idx + 1} of ${parts.length} for your new phone`} />
        </View>
      </View>
      <Pad>
        {many ? <Track left={idx + 1} total={parts.length} notches={parts.length} height={16} /> : null}
        <T size="lead">
          {turning
            ? "Hold the new phone over this. The QR code keeps changing by itself. When the new phone has them all, it shows 6 numbers."
            : many
              ? "The new phone says which ones it still needs. Any order works."
              : "Hold the new phone over this."}
        </T>
      </Pad>
    </Screen>
  );
}

export function TypeNumbers({
  typed,
  matches,
  error,
  onTyped,
  onErase,
  onBack
}: {
  typed: string;
  matches: boolean;
  error?: string | null;
  onTyped: (v: string) => void;
  onErase: () => void;
  onBack: () => void;
}) {
  const full = typed.length === 6;
  return (
    <Screen
      bleed
      gap={16}
      title={matches ? "The numbers match" : "Type the 6 numbers"}
      onBack={onBack}
      foot={
        <Block label={matches ? "Empty this phone for good" : "Empty this phone"} kind={matches ? "alert" : "main"} disabled={!matches} onPress={onErase} />
      }
    >
      <Pad gap={16}>
        <Digits value={typed} length={6} size={52} />
      </Pad>
      {error ? <Strip>{error}</Strip> : null}
      {full && !matches ? (
        <Strip title="Those aren’t the numbers.">Nothing has been emptied. Look at the new phone and type them again.</Strip>
      ) : null}
      {matches ? (
        <Pad>
          <T size="lead" bold>
            You can’t undo this. Everyone you’ve paired with will be on your new phone only.
          </T>
        </Pad>
      ) : (
        <Pad gap={16}>
          {full ? null : <T size="lead">The new phone shows them once it has saved everything.</T>}
        </Pad>
      )}
      <View style={{ marginTop: "auto", paddingHorizontal: GUTTER }}>
        <Keypad
          onDigit={(d) => typed.length < 6 && onTyped(typed + d)}
          onDelete={() => onTyped(typed.slice(0, -1))}
          onClear={() => onTyped("")}
        />
      </View>
    </Screen>
  );
}

/** The whole screen is the empty phone. */
export function Emptied({ onDone }: { onDone: () => void }) {
  return (
    <Screen bleed foot={<Block label="Done" onPress={onDone} />}>
      <View style={{ flexGrow: 1, marginTop: -12, marginBottom: -32 }}>
        <EmptyInside>
          <Shout max={52}>Nobody is on this phone any more</Shout>
          <T size="lead">Everyone is on your new phone. You can tap “My old phone is empty” there.</T>
        </EmptyInside>
      </View>
    </Screen>
  );
}

function EmptyInside({ children }: { children: React.ReactNode }) {
  const t = useAppTheme();
  return (
    <View style={{ flexGrow: 1, borderWidth: 16, borderBottomWidth: 48, borderColor: t.isDark ? t.surface : t.ink, justifyContent: "center", gap: 16, padding: GUTTER, paddingVertical: 32 }}>
      {children}
    </View>
  );
}

/* ------------------------------------------------------------- New phone */

type Choice = "keep-existing" | "replace-existing";

/**
 * The numbers the old phone is still waiting for. They only say "that arrived": twenty bits of a hash over keys far
 * too long to guess, so holding on to them gives nothing away. Memory only, so they go when the app closes; scanning
 * the old phone again brings them back.
 */
let unconfirmed: { code: string; scopeIds: string[] } | null = null;

interface Got {
  parts: Map<number, string>;
  total: number | null;
  hash: string | null;
}
const NOTHING: Got = { parts: new Map(), total: null, hash: null };

export function LiveReceiveMoveView({ onGo, bridge }: { onGo: (r: AppRoute) => void; bridge?: StorybookBridge }) {
  const { meta, importAndVerifyMoveBundle } = useFamilyOtp();
  const [got, setGot] = useState<Got>(NOTHING);
  // The camera can hand over two codes before React has drawn the first.
  const gotRef = useRef<Got>(NOTHING);
  const [input, setInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [conflicts, setConflicts] = useState<MoveConflict[] | null>(null);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [confirmCode, setConfirmCode] = useState<string | null>(() =>
    unconfirmed?.scopeIds.length && unconfirmed.scopeIds.every((id) => meta.scopes.some((s) => s.id === id)) ? unconfirmed.code : null
  );
  const [busy, setBusy] = useState(false);

  const put = (g: Got) => {
    gotRef.current = g;
    setGot(g);
  };
  const addParts = (list: string[]) => {
    setError(null);
    let { total, hash } = gotRef.current;
    const parts = new Map(gotRef.current.parts);
    for (const raw of list) {
      const code = raw.trim();
      if (!code) continue;
      try {
        const p = decodeMoveBundlePart(code);
        if (hash !== null && (p.sha256 !== hash || p.total !== total)) {
          setError("That QR code is from another move. Keep going with the same old phone, or start over.");
          continue;
        }
        total = p.total;
        hash = p.sha256;
        parts.set(p.part, code);
      } catch (e) {
        setError(sayError(e, "That isn’t one of the QR codes from your old phone."));
      }
    }
    put({ parts, total, hash });
  };

  useEffect(() => {
    if (bridge?.incomingMoveParts?.length) addParts(bridge.incomingMoveParts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge?.incomingMoveParts]);

  const finish = async (resolutions?: Record<string, Choice>) => {
    if (busy) return;
    setBusy(true);
    try {
      setError(null);
      const list = Array.from(got.parts.values());
      const bundle = assembleMoveBundle(list);
      const res = await importAndVerifyMoveBundle(bundle, decodeMoveBundlePart(list[0]).sha256, resolutions);
      if (res.conflicts && res.conflicts.length > 0) {
        setConflicts(res.conflicts);
        setChoices(
          Object.fromEntries(res.conflicts.map((c) => [c.scopeId, c.recommended === "incoming" ? "replace-existing" : "keep-existing"] as const))
        );
        return;
      }
      if (!res.ok || !res.confirmCode) {
        setError(`${sayError(res.error, "It didn’t save.")}`);
        return;
      }
      setConflicts(null);
      unconfirmed = { code: res.confirmCode, scopeIds: (JSON.parse(bundle) as { metadata: { scopes: Array<{ id: string }> } }).metadata.scopes.map((s) => s.id) };
      setConfirmCode(res.confirmCode);
      bridge?.onEmitConfirmCode?.(res.confirmCode);
    } catch (e) {
      setError(sayError(e, "The QR codes couldn’t be put together. Start over and scan them again."));
    } finally {
      setBusy(false);
    }
  };

  // Once every QR code is in there is nothing to ask, so it saves by itself. The old phone is untouched by this.
  const all = Boolean(got.total) && got.parts.size === got.total;
  const tried = useRef<Got | null>(null);
  useEffect(() => {
    if (!all || tried.current === got) return;
    tried.current = got;
    void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, got]);

  const home = () => onGo({ name: "home" });
  const startOver = () => {
    put(NOTHING);
    setConflicts(null);
    setError(null);
  };
  useStepBack(Boolean(conflicts) && !confirmCode, () => setConflicts(null));
  if (confirmCode) {
    return (
      <SixNumbers
        code={confirmCode}
        onNotYet={home}
        onDone={() => {
          unconfirmed = null;
          home();
        }}
      />
    );
  }
  if (conflicts) {
    return (
      <WhichCopy
        conflicts={conflicts}
        namesIn={(id) => {
          const s = meta.scopes.find((x) => x.id === id);
          return s ? s.members.filter((m) => m.memberId !== s.myMemberId).map((m) => m.name) : [];
        }}
        choices={choices}
        error={error}
        onChoose={(id, c) => setChoices((prev) => ({ ...prev, [id]: c }))}
        onFinish={() => void finish(choices)}
        onBack={() => setConflicts(null)}
      />
    );
  }
  const missing = got.total ? Array.from({ length: got.total }, (_, i) => i + 1).filter((n) => !got.parts.has(n)) : [];
  if (got.total && missing.length === 0) {
    return <GotThemAll total={got.total} error={error} busy={busy || tried.current !== got} onSave={() => void finish()} onStartOver={startOver} onBack={home} />;
  }
  return (
    <Collecting
      total={got.total}
      missing={missing}
      input={input}
      error={error}
      onInput={setInput}
      onCode={(code) => {
        addParts([code]);
        setInput("");
      }}
      onStartOver={startOver}
      onBack={home}
    />
  );
}

export function Collecting({
  total,
  missing,
  input,
  error,
  onInput,
  onCode,
  onStartOver,
  onBack
}: {
  /** Unknown until the first code is in */
  total: number | null;
  missing: number[];
  input: string;
  error?: string | null;
  onInput: (v: string) => void;
  onCode: (code: string) => void;
  onStartOver: () => void;
  onBack: () => void;
}) {
  const have = total ? total - missing.length : 0;
  return (
    <Screen bleed gap={16} title={total ? `Got ${have} of ${total}` : "Scan your old phone"} onBack={onBack}>
      <QrScannerBox onScan={onCode} />
      {error ? <Strip>{error}</Strip> : null}
      <Pad>
        {total ? (
          <>
            <Track left={have} total={total} notches={total} height={28} />
            <T size="lead" bold>
              {missing.length > 6 ? `Next, QR code ${missing[0]}.` : `Still need ${missing.length === 1 ? "QR code" : "QR codes"} ${missing.join(", ")}.`}
            </T>
            <T>Keep it pointed at the old phone. If it misses one, that one comes up again.</T>
            <Plain label="Start over" onPress={onStartOver} />
          </>
        ) : (
          <T size="lead">On the old phone, open Settings, then “Getting a new phone”. Hold this one over it until every QR code is in.</T>
        )}
      </Pad>
      <PasteCode value={input} action="Add this QR code" onChange={onInput} onUse={() => onCode(input)} />
    </Screen>
  );
}

export function GotThemAll({
  total,
  error,
  busy,
  onSave,
  onStartOver,
  onBack
}: {
  total: number;
  error?: string | null;
  busy?: boolean;
  onSave: () => void;
  onStartOver: () => void;
  onBack: () => void;
}) {
  const isShort = useStature() < 0.9;
  return (
    <Screen
      tone="board"
      bleed
      onBack={busy ? undefined : onBack}
      foot={
        busy ? undefined : (
          <>
            <Block label="Try again" onPress={onSave} />
            <Pair>
              <Plain label="Start over" onPress={onStartOver} />
            </Pair>
          </>
        )
      }
    >
      <Pad>
        <View style={{ height: 12 }} />
        <Shout max={isShort ? 40 : 64}>{busy ? "Saving everyone on this phone" : "Nobody is saved on this phone yet"}</Shout>
      </Pad>
      {error ? <Strip>{error}</Strip> : null}
      <Pad>
        <T size="name">Don’t empty the old phone yet.</T>
      </Pad>
    </Screen>
  );
}

/** One group at a time. The phone is cut in two, one half for each copy: the one you keep stands, the other lies down. */
export function WhichCopy({
  conflicts,
  namesIn,
  choices,
  error,
  onChoose,
  onFinish,
  onBack
}: {
  conflicts: MoveConflict[];
  namesIn: (scopeId: string) => string[];
  choices: Record<string, Choice>;
  error?: string | null;
  onChoose: (id: string, c: Choice) => void;
  onFinish: () => void;
  onBack: () => void;
}) {
  const [at, setAt] = useState(0);
  const c = conflicts[Math.min(at, conflicts.length - 1)];
  const last = at >= conflicts.length - 1;
  const choice = choices[c.scopeId];
  const names = namesIn(c.scopeId);
  const losing = choice === "keep-existing" && c.incomingRevision >= c.existingRevision;
  const back = () => (at > 0 ? setAt(at - 1) : onBack());
  useStepBack(at > 0, back);
  const half = (mine: Choice, title: string, newer: number) => (
    <Copy
      title={title}
      note={newer > 0 ? "Changed more recently" : newer < 0 ? "Older" : "Just as recent"}
      names={names.length ? names : [c.sharedName]}
      on={choice === mine}
      onPress={() => onChoose(c.scopeId, mine)}
    />
  );
  return (
    <Screen
      tone="board"
      bleed
      gap={0}
      title={`Which ${c.sharedName} do you keep?`}
      note={conflicts.length > 1 ? `${at + 1} of ${conflicts.length}` : undefined}
      onBack={back}
      foot={<Block label={losing ? "Drop the other copy" : last ? "Keep this one" : "Keep this one, next"} kind={losing ? "alert" : "main"} onPress={() => (last ? onFinish() : setAt(at + 1))} />}
    >
      {error ? <Strip>{error}</Strip> : null}
      {losing ? (
        <Strip>{`The old phone’s ${c.sharedName} can’t be brought back once that phone is emptied.`}</Strip>
      ) : (
        <Pad>
          <T style={{ paddingBottom: 14 }}>The two phones don’t match. Only one can stay.</T>
        </Pad>
      )}
      <View accessibilityRole="radiogroup" accessibilityLabel={`Which ${c.sharedName} to keep`} style={{ flexGrow: 1, marginBottom: -32 }}>
        {half("replace-existing", "From the old phone", c.incomingRevision - c.existingRevision)}
        {half("keep-existing", "Already on this phone", c.existingRevision - c.incomingRevision)}
      </View>
    </Screen>
  );
}

function Copy({ title, note, names, on, onPress }: { title: string; note: string; names: string[]; on: boolean; onPress: () => void }) {
  const t = useAppTheme();
  const shown = names.slice(0, 4);
  return (
    <Tap label={`${title}. ${note}`} role="radio" checked={on} selected={on} onPress={onPress} style={{ flexGrow: on ? 1.5 : 1 }}>
      <View style={{ flexGrow: 1, justifyContent: "space-between", backgroundColor: on ? t.surface : t.bg, borderBottomWidth: 6, borderBottomColor: t.surfaceMuted, paddingTop: 12, gap: 8 }}>
        <Pad gap={0}>
          <T size="name">{title}</T>
          <T quiet>{`${note}. ${on ? "Kept." : "Not kept."}`}</T>
        </Pad>
        <Across names={shown} fallen={on ? [] : shown} tall={on ? 190 : 80} />
      </View>
    </Tap>
  );
}

export function SixNumbers({ code, onNotYet, onDone }: { code: string; onNotYet: () => void; onDone: () => void }) {
  const isShort = useStature() < 0.9;
  const px = isShort ? 84 : 146;
  const [asking, setAsking] = useState(false);
  useStepBack(asking, () => setAsking(false));
  if (asking) return <IsItEmpty onYes={onDone} onNo={() => setAsking(false)} />;
  return (
    <Screen
      tone="board"
      bleed
      gap={isShort ? 6 : 20}
      foot={
        <>
          <Block label="My old phone is empty" onPress={() => setAsking(true)} />
          <Pair>
            <Plain label="Not yet" onPress={onNotYet} />
          </Pair>
        </>
      }
    >
      <Pad>
        <T size={isShort ? "name" : 36} bold accessibilityRole="header">Everyone is here. Type these into your old phone</T>
      </Pad>
      <View accessible accessibilityLabel={code.split("").join(" ")} style={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: GUTTER }}>
        <T size={px} bold tabular style={{ letterSpacing: 2 }}>
          {code.slice(0, 3)}
        </T>
        <T size={px} bold tabular style={{ letterSpacing: 2 }}>
          {code.slice(3)}
        </T>
      </View>
      <Pad>
        <T>Until that’s done, both phones can pass a check as you.</T>
        <T quiet>If you have to stop, find these again under Add, “Bring everyone from my old phone”. If Family OTP closes, scan the old phone again.</T>
      </Pad>
    </Screen>
  );
}

/** The numbers go once this is answered, so it asks for something only an emptied phone shows. */
export function IsItEmpty({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  return (
    <Screen
      title="Look at your old phone"
      onBack={onNo}
      foot={
        <>
          <Block label="Yes, it says that" onPress={onYes} />
          <Block kind="second" label="No, show the numbers again" onPress={onNo} />
        </>
      }
    >
      <View style={{ flexGrow: 1, justifyContent: "center", gap: 20 }}>
        <T size="lead">Does it say this?</T>
        <Shout max={52}>“Nobody is on this phone any more”</Shout>
        <T>If it doesn’t, anyone who gets that phone can still pass as you.</T>
      </View>
    </Screen>
  );
}
