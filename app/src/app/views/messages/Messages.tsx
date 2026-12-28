import React, { useState } from "react";
import { Platform, ScrollView, View, type ViewStyle } from "react-native";
import { deriveAsyncStamp, formatAsyncSnippet, parseAsyncSnippet } from "../../../core/otp";
import { TANGERINE, ThemeProvider } from "../../../design/theme";
import { useFamilyOtp, type ScopeMeta } from "../../../state/store";
import { verifyAsyncStampAcrossScopes } from "../../../state/storeHelpers";
import { Block, callName, Field, Foot, GUTTER, Head, Land, Person, Pick, Plain, Say, Screen, Section, T, Tap, Tone, useAppTheme } from "../../../ui";
import { Paper } from "../checking/Outcomes";
import { Bleed, Lineup, neverPaired, othersIn, Split, useBoard, useFit, usePhoneBack, useWidth } from "../settings/bits";
import { getScopeDisplayTitle, type AppRoute } from "../types";
import { moneyWarning } from "../checking/shared";
import { findStamps, hasPartOfStamp, type FoundStamp } from "./findStamps";
import { checkTyped, type TypedStamp } from "./typedStamp";
import { NEW_DRAFT, TypeStamp, type Draft, type Sender } from "./TypeStamp";

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Clipboard = require("expo-clipboard");
    if (typeof Clipboard?.setStringAsync === "function") {
      await Clipboard.setStringAsync(text);
      return true;
    }
  } catch {
    // The words on screen can still be selected by hand
  }
  return false;
}

const two = (n: number) => String(n).padStart(2, "0");
function sayClock(unix: number): string {
  const d = new Date(unix * 1000);
  return `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? "am" : "pm"}`;
}
function sayDay(unix: number, nowSec: number): string {
  const d = new Date(unix * 1000);
  if (d.toDateString() === new Date(nowSec * 1000).toDateString()) return "today";
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}
/** Same rounding as the core age label, in words */
export function sayAge(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 90) return "a minute";
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hours`;
  return `${Math.round(h / 24)} days`;
}

export type StampAnswer =
  | { kind: "fresh" | "old"; speaker: string; where: string; ageSec: number; stampSec: number; nowSec: number; /** Written on a phone in another time zone, so the time on it looks different */ elsewhere?: boolean }
  | { kind: "future"; speaker: string; stampSec: number; nowSec: number }
  | { kind: "own"; me: string }
  /** No stamp at all, or only a piece of one. Most scam texts look like this, so it is an answer and not a slip. */
  | { kind: "none"; part: boolean }
  | { kind: "wrong"; speaker: string; /** Typed in by hand, and already compared with the message */ typed?: boolean };

type Page = "check" | "stamp" | "type";

/** Every pair carries this name in its stamps; on screen we say it in our own words. */
const PAIR = "Just us two";
const JUST_TWO = "just the two of you";
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function LiveMessagesView({ onGo }: { onGo: (r: AppRoute) => void }) {
  const { meta, nowSec, getScopeSecret } = useFamilyOtp();
  const [page, setPage] = useState<Page>("check");
  const [scopeId, setScopeId] = useState(meta.scopes[0]?.id ?? "");
  const [length, setLength] = useState<6 | 8>(6);
  const [stamp, setStamp] = useState<{ text: string; code: string; unix: number } | null>(null);
  const [pasted, setPasted] = useState("");
  const [which, setWhich] = useState(0);
  const [draft, setDraft] = useState<Draft>(NEW_DRAFT);
  const [answer, setAnswer] = useState<StampAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const scope = meta.scopes.find((s) => s.id === scopeId) ?? meta.scopes[0];

  const go = (p: Page) => {
    setProblem(null);
    setAnswer(null);
    setStamp(null);
    setPage(p);
  };
  const back = () => {
    if (answer) setAnswer(null);
    else if (stamp) setStamp(null);
    else if (page !== "check") go("check");
    else onGo({ name: "home" });
  };
  usePhoneBack(page !== "check" || Boolean(answer), back);

  // Two pairs can end up with the same name, so say who is in them.
  const titles = meta.scopes.map(getScopeDisplayTitle);
  const nameOf = (s: ScopeMeta) => {
    const label = getScopeDisplayTitle(s);
    return titles.filter((x) => x === label).length > 1 ? `${label} (${s.members.map((m) => m.name).slice(0, 3).join(", ")})` : label;
  };

  const check = async (raw: string, claimed?: string) => {
    setProblem(null);
    const parsed = parseAsyncSnippet(raw);
    const res = await verifyAsyncStampAcrossScopes({ pasted: raw, scopes: meta.scopes, getScopeSecret, nowSec });
    const speaker = parsed?.claimedSpeakerName ?? claimed ?? "They";
    // Somebody who never paired cannot make a stamp that matches, so it must not read as a warning about them.
    const notYet = meta.scopes.some((x) => same(x.sharedName, parsed?.claimedSharedName ?? "") && neverPaired(x).some((m) => same(m.name, speaker)));
    if (res.status === "no-match" && notYet) {
      setProblem(`${speaker} isn’t paired with this phone yet, so no stamp from them can match. Call them on the number you already have. Once you’ve paired, they can stamp a new one.`);
      return;
    }
    switch (res.status) {
      case "bad-format":
        setAnswer({ kind: "none", part: hasPartOfStamp(raw) });
        return;
      case "no-scope":
        setProblem(
          same(res.sharedName, PAIR)
            ? `It says it’s from ${speaker}, just the two of you, but you have nobody like that. Don’t send money. Call them on the number you already have.`
            : `It says it’s from ${speaker} in ${res.sharedName}, but you have no group or person called that. Don’t send money. Call them on the number you already have.`
        );
        return;
      case "no-member":
        setProblem(
          same(res.sharedName, PAIR)
            ? `You haven’t paired with anybody called ${res.speakerName}, so this shows nothing. Don’t send money. Call them on the number you already have.`
            : `There’s nobody called ${res.speakerName} in ${nameOf(meta.scopes.find((x) => same(x.sharedName, res.sharedName))!)}. Don’t send money. Call them on the number you already have.`
        );
        return;
      case "future-refused":
        setAnswer({ kind: "future", speaker, stampSec: parsed?.unixSeconds ?? nowSec, nowSec });
        return;
      case "own-code":
        setAnswer({ kind: "own", me: speaker });
        return;
      case "matched": {
        const s = meta.scopes.find((x) => x.id === res.scopeId);
        const stampSec = parsed?.unixSeconds ?? nowSec;
        const where = s?.kind === "pair" ? JUST_TWO : s ? nameOf(s) : res.sharedName;
        setAnswer({ kind: res.staleWarning ? "old" : "fresh", speaker, where, ageSec: nowSec - stampSec, stampSec, nowSec });
        return;
      }
      default:
        setAnswer({ kind: "wrong", speaker });
    }
  };

  const make = async () => {
    if (!scope) return;
    const secret = await getScopeSecret(scope.id);
    if (!secret) {
      setProblem("This phone can’t make stamps for them any more. Pair again first.");
      return;
    }
    const me = scope.members.find((m) => m.memberId === scope.myMemberId) ?? scope.members[0];
    const code = deriveAsyncStamp({ secret, scopeId: scope.id, speakerId: me.memberId, digits: length, unixSeconds: nowSec });
    setStamp({
      code,
      unix: nowSec,
      text: formatAsyncSnippet({
        sharedName: scope.sharedName, // never the private nickname
        speakerName: me.name,
        code,
        unixSeconds: nowSec,
        utcOffsetMinutes: -new Date().getTimezoneOffset()
      })
    });
  };

  if (meta.scopes.length === 0) return <NobodyToText onBack={() => onGo({ name: "home" })} onAdd={() => onGo({ name: "create" })} />;

  if (answer) return <StampAnswerPage answer={answer} onBack={back} onDone={() => onGo({ name: "home" })} onAgain={() => { setPasted(""); setWhich(0); setDraft(NEW_DRAFT); setAnswer(null); }} />;
  if (stamp && scope) return <StampReady to={nameOf(scope)} code={stamp.code} text={stamp.text} age={nowSec - stamp.unix} onBack={back} onAgain={() => void make()} />;

  const picker = meta.scopes.map((s) => ({ value: s.id, label: nameOf(s), names: othersIn(s).map((m) => m.name), fallen: neverPaired(s).map((m) => m.name) }));

  if (page === "stamp") {
    const nobodyCan = Boolean(scope) && neverPaired(scope).length === othersIn(scope).length;
    return (
      <Screen
        title="Who is the text for?"
        onBack={back}
        gap={24}
        foot={nobodyCan ? <Block label={`Pair with ${callName(nameOf(scope))}`} onPress={() => onGo({ name: "invite-slot", scopeId: scope.id })} /> : <Block label="Make the stamp" onPress={() => void make()} />}
      >
        <Lineup label="Who is the text for" options={picker} value={scope?.id} onChange={setScopeId} />
        {nobodyCan ? (
          <T size="name">Not paired yet, so they couldn’t check a stamp from you.</T>
        ) : (
          <Pick
            label="How long"
            value={length}
            onChange={setLength}
            options={[
              { value: 6, label: "6 numbers", note: "Fine for most texts" },
              { value: 8, label: "8 numbers", note: "Harder to guess" }
            ]}
          />
        )}
        {problem ? <Say kind="alert">{problem}</Say> : null}
      </Screen>
    );
  }

  if (page === "type") {
    return (
      <TypeStamp
        senders={sendersIn(meta.scopes)}
        draft={draft}
        onDraft={setDraft}
        nowSec={nowSec}
        onBack={back}
        onPair={(id) => onGo({ name: "invite-slot", scopeId: id })}
        onAnswer={setAnswer}
        onCheck={async (typed) => sayTyped(typed, await checkTyped({ stamp: typed, scopes: meta.scopes, getScopeSecret, nowSec }), nowSec, (id) => {
          const s = meta.scopes.find((x) => x.id === id);
          return s && s.kind !== "pair" ? nameOf(s) : JUST_TWO;
        })}
      />
    );
  }

  const stamps = findStamps(pasted);
  return (
    <CheckAText
      pasted={pasted}
      stamps={stamps}
      which={stamps.length > 1 ? which : 1}
      problem={problem}
      nowSec={nowSec}
      onPaste={(v) => {
        setPasted(v);
        setWhich(0);
        setProblem(null);
      }}
      onWhich={(n) => {
        setWhich(n);
        setProblem(null);
      }}
      onCheck={() => {
        const one = stamps.length > 1 ? stamps[which - 1] : stamps[0];
        void check(one ? one.line : pasted);
      }}
      onType={() => {
        setDraft(NEW_DRAFT);
        go("type");
      }}
      onStamp={() => go("stamp")}
      onBack={back}
    />
  );
}

/** Everybody a stamp could be from, once each, then yourself, since people do get their own sent back. */
export function sendersIn(scopes: ScopeMeta[]): Sender[] {
  const seen = new Map<string, Sender>();
  for (const s of scopes) {
    const fresh = new Set(neverPaired(s).map((m) => m.memberId));
    for (const m of othersIn(s)) {
      const key = m.name.toLowerCase();
      const had = seen.get(key);
      if (!had) seen.set(key, { name: m.name, pairFirst: fresh.has(m.memberId) ? s.id : undefined });
      else if (!fresh.has(m.memberId)) seen.set(key, { name: had.name });
    }
  }
  for (const s of scopes) {
    const me = s.members.find((m) => m.memberId === s.myMemberId);
    if (me && !seen.has(me.name.toLowerCase())) seen.set(me.name.toLowerCase(), { name: me.name, me: true });
  }
  return [...seen.values()];
}

function sayTyped(typed: TypedStamp, res: Awaited<ReturnType<typeof checkTyped>>, nowSec: number, where: (scopeId: string) => string): StampAnswer | string {
  switch (res.status) {
    case "matched":
      return { kind: res.old ? "old" : "fresh", speaker: typed.name, where: where(res.scopeId), ageSec: nowSec - res.unix, stampSec: res.unix, nowSec, elsewhere: res.elsewhere };
    case "own":
      return { kind: "own", me: typed.name };
    case "future":
      return { kind: "future", speaker: typed.name, stampSec: res.unix, nowSec };
    case "wrong":
      return { kind: "wrong", speaker: typed.name, typed: true };
    case "no-key":
      return `This phone can’t check stamps from ${typed.name} any more. Pair again first.`;
    default:
      return "That day or time doesn’t look right. Look at the message again.";
  }
}

/* --------------------------------------------------------------- start */

function NobodyToText({ onBack, onAdd }: { onBack: () => void; onAdd: () => void }) {
  const [w, onLayout] = useWidth();
  const { fit } = useFit();
  return (
    <Screen title="Check a text" onBack={onBack} foot={<Block label="Add someone" onPress={onAdd} />}>
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "flex-end", gap: 16 }}>
        <T size={fit("somebody", w, 48)} bold>
          First, pair with somebody you text
        </T>
        <T size="lead">Then either of you can put a stamp on a text, and the other one’s phone can check it.</T>
      </View>
    </Screen>
  );
}

/** Paste first, everything else after. The same page answers "whose is it?" and "which one?" as soon as it can. */
export function CheckAText({
  pasted,
  stamps,
  which,
  problem,
  nowSec,
  onPaste,
  onWhich,
  onCheck,
  onType,
  onStamp,
  onBack
}: {
  pasted: string;
  stamps: FoundStamp[];
  /** Counted from 1. 0 when there are several and none is picked. */
  which: number;
  problem: string | null;
  nowSec: number;
  onPaste: (v: string) => void;
  onWhich: (n: number) => void;
  onCheck: () => void;
  onType: () => void;
  onStamp: () => void;
  onBack: () => void;
}) {
  const t = useAppTheme();
  const { big, short, tiny, pic } = useFit();
  const [w, onLayout] = useWidth();
  const one = stamps.length === 1 ? stamps[0] : null;
  const claim = one?.parsed.claimedSpeakerName ?? "";
  const empty = !pasted.trim();
  return (
    <Screen
      title="Check a text"
      onBack={onBack}
      foot={
        <>
          <Block label="Check it" disabled={empty || which === 0} onPress={onCheck} />
          <View style={{ paddingHorizontal: GUTTER }}>
            <Plain label="I can’t copy it, I’ll type it" onPress={onType} />
          </View>
        </>
      }
    >
      <Field
        label="Paste the whole message"
        value={pasted}
        onChangeText={onPaste}
        multiline
        autoCorrect={false}
        hint={empty && !tiny ? "If there’s a stamp on it, this phone can check it." : undefined}
      />
      {problem ? <Say kind="alert">{problem}</Say> : null}
      {empty ? (
        <Bleed grow>
          <Tone tone="board" style={{ flexGrow: 1, marginBottom: -32, justifyContent: "flex-end", paddingTop: tiny ? 12 : short ? 16 : 24, paddingBottom: tiny ? 12 : short ? 20 : 28, gap: tiny ? 8 : 14 }}>
            <View style={{ paddingHorizontal: GUTTER, gap: 6 }}>
              <T size="title">Sending one?</T>
              {short ? null : <T>Put a stamp at the end: a number and a time, made by your phone.</T>}
            </View>
            <Block kind="second" label="Stamp a text" onPress={onStamp} />
          </Tone>
        </Bleed>
      ) : null}
      {one && !problem ? (
        <View onLayout={onLayout} style={{ flexGrow: 1, flexDirection: big ? "column" : "row", alignItems: "flex-end", gap: 16, marginBottom: big ? 0 : -32, minHeight: pic(250) }}>
          {big ? null : (
            <View style={{ marginLeft: -GUTTER - (short ? 50 : 70) }}>
              <Person name={claim} height={short ? 230 : 320} />
            </View>
          )}
          <View style={{ flex: big ? undefined : 1, width: big ? w : undefined, alignSelf: big ? "stretch" : "center", gap: 10, paddingBottom: 24 }}>
            <T size="lead">The stamp says it’s from</T>
            <ClaimName name={claim} width={big ? w : w - 138} />
            <T size="lead" bold>
              Is that who you think you’re texting?
            </T>
          </View>
        </View>
      ) : null}
      {stamps.length > 1 ? (
        <Section title={`There are ${stamps.length === 2 ? "two" : stamps.length} stamps in there. Which one?`} gap={0}>
          <View accessibilityRole="radiogroup" accessibilityLabel="Which stamp">
            {stamps.map((s, i) => {
              const on = which === i + 1;
              const line = `${sayClock(s.parsed.unixSeconds)}, ${sayDay(s.parsed.unixSeconds, nowSec)}`;
              return (
                <Tap key={s.line} role="radio" checked={on} selected={on} label={`From ${s.parsed.claimedSpeakerName}, ${line}`} onPress={() => onWhich(i + 1)}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 14, marginHorizontal: -GUTTER, paddingHorizontal: GUTTER, paddingTop: 14, backgroundColor: on ? t.accent : "transparent", borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}>
                    <Tone tone={on ? "board" : "sheet"} style={{ backgroundColor: "transparent" }}>
                      <Person name={s.parsed.claimedSpeakerName} height={90} />
                    </Tone>
                    <View style={{ flex: 1, paddingBottom: 12 }}>
                      <T size="name" color={on ? t.accentInk : t.ink}>
                        {s.parsed.claimedSpeakerName}
                      </T>
                      <T color={on ? t.accentInk : t.inkMuted}>{line}</T>
                    </View>
                  </View>
                </Tap>
              );
            })}
          </View>
        </Section>
      ) : null}
    </Screen>
  );
}

function ClaimName({ name, width }: { name: string; width: number }) {
  const { fit } = useFit();
  return (
    <T size={fit(name, width, 48)} bold>
      {name}
    </T>
  );
}

/* --------------------------------------------------------------- stamp */

export function StampReady({ to, code, text, age, onBack, onAgain }: { to: string; code: string; text: string; age: number; onBack: () => void; onAgain: () => void }) {
  const [copied, setCopied] = useState<"no" | "yes" | "by-hand">("no");
  const [w, onLayout] = useWidth();
  const { fs, short, tiny } = useFit();
  const half = code.length / 2;
  const stale = age > 180;
  return (
    <Split
      title={`Stamp for ${to}`}
      onBack={onBack}
      top={
        <View style={{ paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: 24 }}>
          <View onLayout={onLayout} accessible accessibilityLabel={code.split("").join(" ")}>
            {[code.slice(0, half), code.slice(half)].map((g, i) => (
              <Land key={`${g}${i}`} delay={i * 90} turn={2}>
                <T size={Math.floor(Math.min(tiny ? 84 : short ? 112 : 158, w / (half * 0.62)) / fs)} bold tabular style={{ letterSpacing: 0 }}>
                  {g}
                </T>
              </Land>
            ))}
          </View>
          <T size="lead">{age < 60 ? "Made just now." : `Made ${sayAge(age)} ago.`} Send it in the next few minutes.</T>
        </View>
      }
      foot={
        <Tone tone="sheet">
          <View style={{ gap: 4, paddingBottom: 20 }}>
            <Block
              label={copied === "yes" ? "Copied. Now paste it" : "Copy it"}
              kind={stale ? "second" : "main"}
              onPress={() => void copyTextSafe(text).then((ok) => setCopied(ok ? "yes" : "by-hand"))}
            />
            <View style={{ paddingHorizontal: GUTTER }}>
              <Plain label="Make a fresh one" onPress={() => { setCopied("no"); onAgain(); }} />
            </View>
          </View>
        </Tone>
      }
    >
      <View style={{ gap: 8 }}>
        <T bold>{copied === "by-hand" ? "Copying didn’t work. Hold your finger on this line and copy it yourself:" : "Put this at the end of your text:"}</T>
        <T size="lead" selectable>
          {text}
        </T>
      </View>
      {stale ? <Say kind="alert">This one is getting old. Make a fresh one before you send it.</Say> : <T quiet>Make a new stamp for every text. It can’t tell if somebody changed the words.</T>}
    </Split>
  );
}

/* ------------------------------------------------------------- answers */

/** Laid out like "Don't reply.", but cream and not orange: nothing here is proven fake, there is just nothing to go by. */
function NothingShowsWho({ part, onBack, onDone, onAgain }: { part: boolean; onBack: () => void; onDone: () => void; onAgain: () => void }) {
  const t = useBoard();
  const [w, onLayout] = useWidth();
  const { fit, big, short, tiny } = useFit();
  const size = fit("Nothing", w, tiny ? 42 : short ? 50 : 64);
  const h = tiny ? 130 : short ? 170 : 240;
  return (
    <Screen
      tone="board"
      onBack={onBack}
      gap={tiny ? 12 : 20}
      foot={
        <>
          <Block label="Done" onPress={onDone} />
          {part ? (
            <Block kind="second" label="Copy it again" onPress={onAgain} />
          ) : (
            <View style={{ paddingHorizontal: GUTTER }}>
              <Plain label="Did you miss the end? Copy it again" onPress={onAgain} />
            </View>
          )}
        </>
      }
    >
      <View accessibilityRole="alert" style={{ marginHorizontal: -GUTTER, backgroundColor: t.accent, paddingHorizontal: GUTTER, paddingVertical: tiny ? 14 : 24 }}>
        <View onLayout={onLayout}>
          <T size={size} bold color={t.accentInk} accessibilityRole="header" style={{ lineHeight: Math.round(size * 1.02) }}>
            Nothing here shows who sent this.
          </T>
        </View>
      </View>
      <View style={{ flexGrow: 1, flexDirection: "row", alignItems: "flex-end", gap: 20, marginBottom: -32 }}>
        {/* Whoever it is: a blank, with nothing to know them by. */}
        {big ? null : (
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: h * 0.4, height: h, backgroundColor: t.ink, borderTopLeftRadius: h * 0.2, borderTopRightRadius: h * 0.2 }} />
        )}
        <View style={{ flex: 1, gap: tiny ? 6 : 10, paddingBottom: tiny ? 16 : 32 }}>
          <T size="title">Don’t send money.</T>
          <T size={tiny ? "lead" : "name"}>Call them on the number you already have.</T>
          {part ? <T>There’s a piece of a stamp in it. Copy the message again, right to the end.</T> : null}
        </View>
      </View>
    </Screen>
  );
}


export function StampAnswerPage({ answer, onBack, onDone, onAgain }: { answer: StampAnswer; onBack: () => void; onDone: () => void; onAgain: () => void }) {
  const t = useAppTheme();
  const [w, onLayout] = useWidth();
  const { fs, fit, big, short, tiny } = useFit();
  const again = (
    <View style={{ paddingHorizontal: GUTTER }}>
      <Plain label="Check another one" onPress={onAgain} />
    </View>
  );
  const foot = (
    <>
      <Block label="Done" onPress={onDone} />
      {again}
    </>
  );

  if (answer.kind === "none") return <NothingShowsWho part={answer.part} onBack={onBack} onDone={onDone} onAgain={onAgain} />;

  if (answer.kind === "fresh") {
    const word = fit("matches.", w, short ? 64 : 96);
    const clock = fit("12:59", (big ? w : w - 100) * 0.8, short ? 56 : 80);
    return (
      <Tone tone="board" fill top="paper" bottom="foot">
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <Paper style={{ flexGrow: 1 }}>
            <Head onBack={onBack} />
            <View style={{ flexGrow: 1, justifyContent: "space-between", paddingHorizontal: GUTTER, gap: 16 }}>
              <View onLayout={onLayout}>
                <T size={word} bold accessibilityRole="header" style={{ lineHeight: Math.round(word * 0.94) }}>
                  {"Stamp\nmatches."}
                </T>
              </View>
              <View style={{ flexDirection: big ? "column-reverse" : "row", alignItems: big ? "flex-start" : "flex-end", gap: 16 }}>
                <Land>
                  <Person name={answer.speaker} height={short ? 90 : 140} />
                </Land>
                <View style={{ flex: big ? undefined : 1, paddingBottom: 14 }}>
                  <T size={clock} bold tabular style={{ lineHeight: clock }}>
                    {sayClock(answer.stampSec).split(" ")[0]}
                  </T>
                  <T size="lead" bold>
                    {sayClock(answer.stampSec).split(" ")[1]}, {answer.ageSec < 60 ? "just now" : `${sayAge(answer.ageSec)} ago`}
                  </T>
                </View>
              </View>
            </View>
          </Paper>
          <View style={{ padding: GUTTER, gap: 12 }}>
            <T size="lead" bold>
              {moneyWarning(answer.speaker)} Somebody could still have changed the words.
            </T>
            <T>
              The stamp has {answer.speaker}’s name, {answer.where === JUST_TWO ? answer.where : `in ${answer.where}`}. {answer.elsewhere ? "The time on the message is different because it was written in another time zone. " : ""}If the text came much later than {sayClock(answer.stampSec)}, somebody may have copied the stamp.
            </T>
          </View>
        </ScrollView>
        <Foot>{foot}</Foot>
      </Tone>
    );
  }

  if (answer.kind === "old") {
    const [n, ...unit] = sayAge(answer.ageSec).split(" ");
    return (
      <Screen tone="board" onBack={onBack} gap={16} foot={foot}>
        <View onLayout={onLayout}>
          <T size={(n.length > 2 ? 150 : 200) / fs} bold tabular style={{ letterSpacing: -6 }} accessibilityLabel={`This stamp is ${n} ${unit.join(" ")} old`}>
            {n}
          </T>
          <T size="title">{unit.join(" ")} old.</T>
        </View>
        <T size="lead" bold>
          Don’t trust this one.
        </T>
        <T size="lead">
          {answer.speaker}’s phone could have made it, at {sayClock(answer.stampSec)} {sayDay(answer.stampSec, answer.nowSec)}. {answer.elsewhere ? "That’s your time, not theirs. " : ""}Anyone who saw it since could have copied it.
        </T>
        <T size="lead">Ask {answer.speaker} for a new stamp.</T>
        <Gap from={sayClock(answer.stampSec)} name={answer.speaker} />
      </Screen>
    );
  }

  if (answer.kind === "future") {
    return (
      <Split
        onBack={onBack}
        top={
          <View onLayout={onLayout} style={{ marginHorizontal: GUTTER, paddingBottom: 24 }}>
            <T size="lead">The stamp says</T>
            <T size={Math.min(76, w / 4.7) / fs} bold tabular>
              {sayClock(answer.stampSec)}
            </T>
            <T size="lead">{sayDay(answer.stampSec, answer.nowSec)}</T>
          </View>
        }
        foot={
          <Tone tone="sheet">
            <View style={{ paddingBottom: 20, gap: 4 }}>
              <Block label="Done" onPress={onDone} />
              {again}
            </View>
          </Tone>
        }
      >
        <View>
          <T size="lead">This phone says</T>
          <T size={Math.min(76, w / 4.7) / fs} bold tabular>
            {sayClock(answer.nowSec)}
          </T>
          <T size="lead">{sayDay(answer.nowSec, answer.nowSec)}</T>
        </View>
        <T size="name">That hasn’t happened yet, so the numbers can’t be checked.</T>
        <T size="lead">Either a clock is wrong or somebody made the time up. Look at the clock on this phone, then ask for a new stamp.</T>
      </Split>
    );
  }

  if (answer.kind === "own") {
    return (
      <Screen tone="board" onBack={onBack} foot={foot}>
        <T size={fit("stamp.", w, 56)} bold accessibilityRole="header">
          That’s your own stamp.
        </T>
        <T size="lead">You made it, and somebody sent it back to you. It doesn’t tell you who they are.</T>
        <T size="lead" bold>
          Ask them to make one on their own phone.
        </T>
        <View style={{ flexGrow: 1, minHeight: 200, justifyContent: "flex-end", marginBottom: -32 }}>
          <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "flex-end", gap: 10 }}>
            <Person name={answer.me} height={230} />
            <View style={{ width: 6, height: 260, backgroundColor: t.isHighContrast ? "#FFFFFF" : "#3D0626" }} />
            <View style={{ transform: [{ scaleX: -1 }], opacity: 0.45 }}>
              <Person name={answer.me} height={230} />
            </View>
          </View>
        </View>
      </Screen>
    );
  }

  // Close kin to "Hang up.", but only half of the page goes orange: nobody is on the line this time.
  const stack = big || tiny || fit(answer.speaker, w - 140, 28, 1) < 24;
  const size = fit("Don’t", w, tiny ? 72 : short ? 96 : 130);
  return (
    <Tone tone="board" fill top={t.isHighContrast ? "ground" : "alert"} bottom="foot">
      <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
        <Orange>
          <Head onBack={onBack} />
          <View accessibilityRole="alert" style={{ paddingHorizontal: GUTTER, paddingTop: tiny ? 0 : 8, paddingBottom: tiny ? 14 : 24, gap: tiny ? 2 : 6 }}>
            <T size="lead" bold>
              That stamp doesn’t match.
            </T>
            <T size={size} bold accessibilityRole="header" style={{ lineHeight: Math.round(size * 0.94) }}>
              {"Don’t\nreply."}
            </T>
          </View>
        </Orange>
        <View style={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: tiny ? 12 : 20 }}>
          <View onLayout={onLayout} style={{ flexGrow: 1, flexDirection: stack ? "column" : "row", alignItems: "flex-end", gap: 20 }}>
            {stack ? null : <Person name={answer.speaker} height={short ? 130 : 200} />}
            <View style={{ flex: stack ? undefined : 1, alignSelf: "stretch", gap: 10, paddingBottom: 24 }}>
              <T size={fit(answer.speaker, stack ? w : w - 140, 28)} bold>
                Call {answer.speaker} on the number you already have.
              </T>
              {answer.kind === "wrong" && answer.typed ? null : <T>If you cut a bit off when you copied it, copy it again.</T>}
            </View>
          </View>
        </View>
      </ScrollView>
      <Foot>{foot}</Foot>
    </Tone>
  );
}

/** A band, or a whole screen, that says stop. In high contrast there is no orange, so it stays black with the same huge words. */
export function Orange({ style, children }: { style?: ViewStyle; children: React.ReactNode }) {
  const t = useAppTheme();
  if (t.isHighContrast)
    return (
      <Tone tone="board" style={[{ borderBottomWidth: 6, borderBottomColor: "#FFFFFF" }, style]}>
        {children}
      </Tone>
    );
  // Light paper colors read on orange; the page's own dark ones would not.
  return (
    <View style={style}>
      <ThemeProvider theme="light" tone="sheet" cvd={t.cvd}>
        <View style={{ flexGrow: 1, backgroundColor: TANGERINE }}>{children}</View>
      </ThemeProvider>
    </View>
  );
}

/** How long ago it was made: the person back there, and every notch between them and now used up. */
function Gap({ from, name }: { from: string; name: string }) {
  const t = useAppTheme();
  return (
    <View style={{ flexGrow: 1, justifyContent: "flex-end", minHeight: 120 }} accessible accessibilityLabel={`Made at ${from}, long before now`}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3 }}>
        <Person name={name} height={84} />
        {Array.from({ length: 22 }, (_, i) => (
          <View key={i} style={{ flex: 1, height: 16, backgroundColor: t.surfaceMuted }} />
        ))}
        <View style={{ width: 10, height: 60, backgroundColor: t.ink }} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6 }}>
        <T bold>{from}</T>
        <T bold>Now</T>
      </View>
    </View>
  );
}
