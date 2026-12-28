import React, { useState } from "react";
import { Platform, TextInput, View } from "react-native";
import Svg from "react-native-svg";
import { RealQrCode } from "../../../components/RealQrCode";
import { autocompleteWords, type BackupPhraseSlot } from "../../../core/otp";
import { forgetFailure, rememberFailure } from "../checking/failures";
import { HangUp } from "../checking/Outcomes";
import { moneyWarning } from "../checking/shared";
import type { ShapeId } from "../../../design/palette";
import { useFamilyOtp } from "../../../state/store";
import { requireDeviceAuth, type DeviceAuthResult } from "../../../storage/deviceAuth";
import { usePreventScreenCapture } from "../../../storage/screenCapture";
import { Block, callName, Cut, Digits, GUTTER, Keypad, Land, Pair, Person, Plain, Row, Say, Screen, T, Tap, Tone, useAppTheme } from "../../../ui";
import { FALLBACK_WEIGHT, FONT_DISPLAY } from "../../../ui/fonts";
import { Paper } from "../checking/Outcomes";
import { Bleed, neverPaired, NotIt, othersIn, useBoard, useFit, usePhoneBack, useWidth } from "../settings/bits";
import type { AppRoute } from "../types";

type Format = "words4" | "digits6";
export type BackupPage = "check" | "matched" | "mine" | "used" | "fresh" | "fresh-qr";

/** A backup set is three plain pieces. Use one and only its hole is left. */
const SET: ShapeId[] = ["circle", "square", "triangle"];

export function SetPiece({ slot, used, size }: { slot: number; used?: boolean; size: number }) {
  const t = useAppTheme();
  return (
    <Svg width={size} height={size} viewBox="-2 -2 104 104">
      <Cut shape={SET[(slot - 1) % 3]} fill={used ? t.surfaceMuted : t.ink} stroke={used && t.isHighContrast ? t.ink : undefined} strokeWidth={used && t.isHighContrast ? 3 : undefined} />
    </Svg>
  );
}

/** Widths of the covers over the words, in no relation to the words */
const COVERS = [
  [34, 46, 52, 30],
  [44, 30, 38, 48],
  [50, 40, 30, 42]
];

function TheSet({ used, size, fall }: { used: number[]; size: number; fall?: number }) {
  const left = 3 - used.length;
  return (
    <View accessible accessibilityLabel={`${left} of 3 phrases left`} style={{ flexDirection: "row", gap: size * 0.12 }}>
      {[1, 2, 3].map((s) =>
        s === fall ? (
          <Land key={s} from={-30} turn={14}>
            <SetPiece slot={s} used size={size} />
          </Land>
        ) : (
          <SetPiece key={s} slot={s} used={used.includes(s)} size={size} />
        )
      )}
    </View>
  );
}

export function LiveBackupView({
  scopeId,
  speakerId,
  onGo,
  back,
  mockAuthResult,
  start = "check"
}: {
  scopeId: string;
  speakerId: string;
  onGo: (r: AppRoute) => void;
  /** Where this was opened from, so Back returns to a call that is still going on */
  back?: AppRoute;
  mockAuthResult?: DeviceAuthResult;
  start?: BackupPage;
}) {
  const { meta, getOwnBackupPhrases, burnBackupSlot, checkBackupPhrase, getBackupAttemptsLeft, bumpBackupEpoch, markMemberRepaired } = useFamilyOtp();
  const scope = meta.scopes.find((s) => s.id === scopeId);
  const [page, setPage] = useState<BackupPage>(start);
  const [revealed, setRevealed] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [matchedSlot, setMatchedSlot] = useState(1);
  const [freshQr, setFreshQr] = useState<string | null>(null);
  // Out of tries before this page even opened means nobody is on the line now.
  const [ranOutBefore] = useState(() => getBackupAttemptsLeft(scopeId, speakerId) === 0);
  const [hungUp, setHungUp] = useState(ranOutBefore);

  usePreventScreenCapture(revealed);

  const up = () => {
    setProblem(null);
    setWrong(false);
    if (page === "fresh" || page === "fresh-qr") {
      setPage("mine");
      return;
    }
    setRevealed(false); // leaving my own phrases always covers them again
    setPage("check");
  };
  usePhoneBack(page !== "check", up);
  const home = () => onGo({ name: "home" });
  const leave = () => onGo(back ?? { name: "home" });

  if (!scope) {
    return (
      <Screen tone="board" title="Not on this phone" onBack={leave} foot={<Block label="Go back" onPress={leave} />}>
        <T size="name">They’ve been removed from this phone, and their backup phrases went too.</T>
      </Screen>
    );
  }
  if (scope.kind !== "pair") {
    return (
      <PairsOnly
        me={scope.members.find((m) => m.memberId === scope.myMemberId)?.name ?? "Me"}
        them={(scope.members.find((m) => m.memberId === speakerId) ?? othersIn(scope)[0])?.name ?? "Them"}
        onBack={leave}
        onPair={() => onGo({ name: "create" })}
      />
    );
  }
  if (speakerId === scope.myMemberId) {
    return (
      <Screen tone="board" title="Those are your own" onBack={leave} foot={<Block label="Go back" onPress={leave} />}>
        <T size="name">Backup phrases are for checking the other person. Go to their name and check theirs from there.</T>
      </Screen>
    );
  }

  const name = scope.members.find((m) => m.memberId === speakerId)?.name ?? "They";
  const format: Format = scope.backupFormat === "digits6" ? "digits6" : "words4";
  const triesLeft = getBackupAttemptsLeft(scopeId, speakerId);
  const theirsUsed = scope.backupBurnedTheirSlots;

  if (neverPaired(scope).length > 0) return <NoPhrasesYet name={name} onBack={leave} onPair={() => onGo({ name: "invite-slot", scopeId })} />;

  if (page === "matched") {
    return (
      <PhraseMatched
        name={name}
        used={theirsUsed}
        slot={matchedSlot}
        onBack={up}
        onDone={home}
        onFresh={() => setPage("mine")}
      />
    );
  }

  if (page === "used") {
    return <CrossOffTheirs name={name} used={theirsUsed} onBack={up} onUsed={(slot) => void burnBackupSlot(scopeId, speakerId, slot)} />;
  }

  if (page === "fresh") {
    return (
      <FreshSet
        name={name}
        problem={problem}
        onBack={up}
        onMake={async (f) => {
          setProblem(null);
          try {
            const res = await bumpBackupEpoch(scopeId, f);
            setFreshQr(res.updateQr);
            setHungUp(false); // a new set comes with new tries
            setPage("fresh-qr");
          } catch (e) {
            setProblem(e instanceof Error ? e.message : "That didn’t work. You still have the old set.");
          }
        }}
      />
    );
  }

  if (page === "fresh-qr") {
    return (
      <FreshQr
        name={name}
        me={scope.members.find((m) => m.memberId === scope.myMemberId)?.name ?? "you"}
        qr={freshQr}
        onBack={up}
        onScanned={() => {
          // If the key was changed too, they still need to pair again, so leave that reminder standing.
          if (!scope.needsRepair) void markMemberRepaired(scopeId, speakerId);
          up();
        }}
      />
    );
  }

  if (page === "mine") {
    return (
      <MyPhrases
        name={name}
        slots={revealed ? getOwnBackupPhrases(scopeId) : null}
        used={scope.backupBurnedMySlots}
        problem={problem}
        onBack={up}
        onUnlock={async () => {
          setProblem(null);
          const auth = await requireDeviceAuth("Unlock to see your backup phrases", mockAuthResult);
          if (auth === "authenticated") setRevealed(true);
          else if (auth === "no-passcode") setProblem("Your phone needs a passcode first. Turn one on in the phone’s own settings.");
          else setProblem("Your phone wasn’t unlocked, so they stay covered.");
        }}
        onCover={() => setRevealed(false)}
        onUsed={(slot) => void burnBackupSlot(scopeId, scope.myMemberId, slot)}
        onFresh={() => setPage("fresh")}
        onScan={() => onGo({ name: "apply-update-qr", scopeId })}
      />
    );
  }

  if (triesLeft === 0) {
    return hungUp ? (
      <CallYourself name={name} onBack={leave} onDone={home} onFresh={() => setPage("fresh")} onMine={ranOutBefore ? () => setPage("mine") : undefined} />
    ) : (
      <HangUpNow name={name} onBack={leave} onHungUp={() => setHungUp(true)} />
    );
  }
  if (theirsUsed.length === 3) return <NoneLeft name={name} onBack={leave} onDone={home} onFresh={() => setPage("fresh")} onMine={() => setPage("mine")} />;

  return (
    <CheckPhrase
      name={name}
      format={format}
      triesLeft={triesLeft}
      used={theirsUsed}
      wrong={wrong}
      onTyping={() => setWrong(false)}
      onBack={leave}
      onMine={() => setPage("mine")}
      onUsed={() => setPage("used")}
      onCheck={async (entry) => {
        const res = await checkBackupPhrase(scopeId, speakerId, entry);
        if (res.matched) {
          setMatchedSlot(res.matchedSlot ?? 1);
          forgetFailure(name);
          setPage("matched");
        } else {
          setWrong(true);
          // Out of tries: checking their code next has to ask whether this is the same call.
          if (triesLeft <= 1) rememberFailure(name, Math.floor(Date.now() / 1000));
        }
        return res.matched;
      }}
    />
  );
}

/* ------------------------------------------------------ out of the way */

/** The two of them, close, each half off the screen: this only works between two phones. */
function PairsOnly({ me, them, onBack, onPair }: { me: string; them: string; onBack: () => void; onPair: () => void }) {
  const [w, onLayout] = useWidth(390);
  const { fit, short } = useFit();
  const h = short ? 200 : Math.min(330, w * 0.86);
  return (
    <Screen tone="board" onBack={onBack} foot={<Block label="Pair with one person" onPress={onPair} />}>
      <T size={fit("Just", w - 40, 56)} bold accessibilityRole="header">
        Just the two of you.
      </T>
      <T size="lead">Each backup phrase only works once. In a group, the other phones couldn’t know one had been used, so they’re just for two people.</T>
      <Bleed grow>
        <View onLayout={onLayout} style={{ flexGrow: 1, minHeight: h, marginBottom: -32, overflow: "hidden" }}>
          <View style={{ position: "absolute", bottom: 0, left: -h * 0.18 }}>
            <Person name={me} height={h} />
          </View>
          <View style={{ position: "absolute", bottom: 0, right: -h * 0.18 }}>
            <Person name={them} height={h} />
          </View>
        </View>
      </Bleed>
    </Screen>
  );
}

function NoPhrasesYet({ name, onBack, onPair }: { name: string; onBack: () => void; onPair: () => void }) {
  const [w, onLayout] = useWidth();
  const { fit } = useFit();
  return (
    <Screen tone="board" onBack={onBack} foot={<Block label={`Pair with ${callName(name)}`} onPress={onPair} />}>
      <View onLayout={onLayout} style={{ flexGrow: 1, justifyContent: "center" }}>
        <Land turn={40}>
          <Person name={name} height={w} fallen />
        </Land>
      </View>
      <T size={fit(name, w, 40)} bold accessibilityRole="header">
        {name} isn’t paired yet.
      </T>
      <T size="lead">You each get three backup phrases once their phone has scanned the QR code on yours.</T>
    </Screen>
  );
}

/* ------------------------------------------------------- no more tries */

/** The same page as a code that doesn't match, so "Hang up." only ever looks one way. */
export function HangUpNow({ onBack, onHungUp }: { name?: string; onBack: () => void; onHungUp: () => void }) {
  return <HangUp why="None of them match." onBack={onBack} onHungUp={onHungUp} />;
}

/** After hanging up, and every time this page is opened until there is a new set. It never offers another try. */
export function CallYourself({ name, onBack, onDone, onFresh, onMine }: { name: string; onBack: () => void; onDone: () => void; onFresh: () => void; onMine?: () => void }) {
  const [w, onLayout] = useWidth();
  const { fit, pic, big } = useFit();
  return (
    <Screen
      tone="board"
      onBack={onBack}
      foot={
        <>
          <Block label="Done" onPress={onDone} />
          {onMine ? (
            <View style={{ paddingHorizontal: GUTTER }}>
              <Plain label="See my own phrases" onPress={onMine} />
            </View>
          ) : null}
        </>
      }
    >
      {big ? null : (
        <View style={{ flexDirection: "row", marginLeft: -GUTTER - pic(50), height: pic(220) }}>
          <Person name={name} height={pic(220)} />
        </View>
      )}
      <View onLayout={onLayout} style={{ gap: 10 }}>
        <T size={fit(`${name} yourself.`, w, 48)} bold accessibilityRole="header">
          Call {name} yourself.
        </T>
        <T size="lead">Use the number you already have, or ask someone who is with them.</T>
      </View>
      <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
        <T>Three wrong phrases used up this set. You’ll need to make a new set with {name}.</T>
        <Plain label="Make a new set together" onPress={onFresh} />
      </View>
    </Screen>
  );
}

/** Three holes where the pieces were, too big to miss. */
export function NoneLeft({ name, onBack, onDone, onFresh, onMine }: { name: string; onBack: () => void; onDone: () => void; onFresh: () => void; onMine: () => void }) {
  const [w, onLayout] = useWidth(390);
  const { fit, pic } = useFit();
  const p = pic(w * 0.84);
  return (
    <Screen
      tone="board"
      onBack={onBack}
      foot={
        <>
          <Block label="Done" onPress={onDone} />
          <Pair>
            <Plain label="Make a new set" onPress={onFresh} />
            <Plain label="My own phrases" onPress={onMine} />
          </Pair>
        </>
      }
    >
      <Bleed grow>
        <View onLayout={onLayout} accessible accessibilityLabel="None of 3 phrases left" style={{ flexGrow: 1, minHeight: p * 0.86, overflow: "hidden" }}>
          <View style={{ position: "absolute", right: -p * 0.12, top: 0 }}>
            <SetPiece slot={1} used size={p * 0.56} />
          </View>
          <View style={{ position: "absolute", left: -p * 0.1, top: p * 0.28 }}>
            <SetPiece slot={2} used size={p * 0.46} />
          </View>
          <View style={{ position: "absolute", left: w * 0.42, top: p * 0.5 }}>
            <SetPiece slot={3} used size={p * 0.36} />
          </View>
        </View>
      </Bleed>
      <T size={fit(name, w - 40, 48)} bold accessibilityRole="header">
        {name} has used all three.
      </T>
      <T size="lead">There’s nothing left to check with. Hang up and call the number you already have.</T>
    </Screen>
  );
}

/* --------------------------------------------------------------- check */

export function CheckPhrase({
  name,
  format,
  triesLeft,
  used,
  wrong,
  typed = [],
  startWord = "",
  onTyping,
  onBack,
  onMine,
  onUsed,
  onCheck
}: {
  name: string;
  format: Format;
  triesLeft: number;
  used: number[];
  wrong: boolean;
  /** Words already in, for stories */
  typed?: string[];
  startWord?: string;
  onTyping: () => void;
  onBack: () => void;
  onMine: () => void;
  onUsed: () => void;
  onCheck: (entry: string) => Promise<boolean>;
}) {
  const t = useBoard();
  const [words, setWords] = useState<string[]>(typed);
  const [now, setNow] = useState(startWord);
  const [digits, setDigits] = useState("");
  const byWord = format === "words4";
  const [w, onLayout] = useWidth();
  const { fit, fs, short, tiny } = useFit();
  const size = tiny ? 32 : short ? 36 : 44;
  const row = size * fs * 1.3 + 8;
  const all = [...words, ...(now.trim() ? [now.trim().toLowerCase()] : [])];
  const ready = byWord ? all.length === 4 : digits.length === 6;
  const ideas = byWord && words.length < 4 && now.trim() ? autocompleteWords(now, 4) : [];
  const others = (
    <View style={{ gap: 0 }}>
      <Plain label="See my own phrases" onPress={onMine} />
      {used.length < 3 ? <Plain label={`${name} already used one`} onPress={onUsed} /> : null}
    </View>
  );

  const put = (list: string[], rest: string) => {
    onTyping();
    setWords(list.slice(0, 4));
    setNow(list.length >= 4 ? "" : rest);
  };

  return (
    <Screen
      tone="board"
      title={`${name}’s phone is dead?`}
      onBack={onBack}
      gap={20}
      foot={
        <Block
          label="Check it"
          disabled={!ready}
          onPress={() =>
            void onCheck(byWord ? all.join(" ") : digits).then((ok) => {
              if (ok) return;
              setWords([]);
              setNow("");
              setDigits("");
            })
          }
        />
      }
    >
      {wrong ? (
        <NotIt title="That doesn’t match.">{`Ask ${callName(name)} to say it again, slowly. ${triesLeft} ${triesLeft === 1 ? "try" : "tries"} left.`}</NotIt>
      ) : (
        <T size="lead">
          Ask for one of {name}’s backup phrases. {byWord ? "It’s 4 words." : "It’s 6 numbers."}
        </T>
      )}
      {byWord ? (
        <View onLayout={onLayout}>
          {/* The phrase itself, being written down as they say it. */}
          {[0, 1, 2, 3].map((i) =>
            i === words.length ? (
              <View key={i} style={{ borderBottomWidth: 6, borderBottomColor: t.ink }}>
                <TextInput
                  accessibilityLabel={["First word", "Second word", "Third word", "Last word"][i]}
                  value={now}
                  placeholder={`${["First", "Second", "Third", "Last"][i]} word`}
                  placeholderTextColor={t.inkSubtle}
                  // Each word gets its own line, so the next one has to take the keyboard over.
                  autoFocus={i > 0}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(v) => {
                    const parts = v.toLowerCase().split(/[\s,]+/);
                    const rest = parts.pop() ?? "";
                    put([...words, ...parts.filter(Boolean)], rest);
                  }}
                  style={{
                    fontFamily: FONT_DISPLAY,
                    fontWeight: FALLBACK_WEIGHT ? "800" : undefined,
                    fontSize: size,
                    color: t.ink,
                    minHeight: row,
                    padding: 0,
                    ...(Platform.OS === "web" ? ({ outlineStyle: "none", width: "100%" } as object) : null)
                  }}
                />
              </View>
            ) : ideas.length > 0 && i > words.length ? null : (
              <View key={i} style={{ minHeight: row, justifyContent: "center", borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
                {words[i] ? (
                  <T size={fit(words[i], w, size)} bold>
                    {words[i]}
                  </T>
                ) : (
                  <T size="lead" quiet accessibilityLabel={`${["First", "Second", "Third", "Last"][i]} word, empty`}>
                    {["First", "Second", "Third", "Last"][i]} word
                  </T>
                )}
              </View>
            )
          )}
          {ideas.length > 0 ? (
            <Bleed gap={0}>
              {ideas.map((w) => (
                <Tap key={w} label={w} onPress={() => put([...words, w], "")}>
                  <View style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: GUTTER, borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}>
                    <T size="name">{w}</T>
                  </View>
                </Tap>
              ))}
            </Bleed>
          ) : null}
          {words.length > 0 ? <Plain label="Undo the last word" onPress={() => put(words.slice(0, -1), "")} /> : null}
        </View>
      ) : (
        <>
          <Digits value={digits} length={6} />
          <Keypad
            onDigit={(d) => {
              onTyping();
              if (digits.length < 6) setDigits(digits + d);
            }}
            onDelete={() => setDigits(digits.slice(0, -1))}
            onClear={() => setDigits("")}
          />
        </>
      )}
      {ideas.length === 0 ? (
        <View style={{ flexGrow: 1, justifyContent: "flex-end" }}>
          <T bold>
            {3 - used.length} of {name}’s phrases left. Each one works once.
          </T>
          {others}
        </View>
      ) : null}
    </Screen>
  );
}

export function PhraseMatched({ name, used, slot, onBack, onDone, onFresh }: { name: string; used: number[]; slot: number; onBack: () => void; onDone: () => void; onFresh: () => void }) {
  const left = 3 - new Set([...used, slot]).size;
  const [w, onLayout] = useWidth();
  const { fit, short, tiny } = useFit();
  return (
    <Paper style={{ flex: 1 }}>
      <Screen
        tone="sheet"
        onBack={onBack}
        gap={16}
        foot={
          <>
            <Block label="Done" onPress={onDone} />
            <View style={{ paddingHorizontal: GUTTER }}>
              <Plain label="Make a new set together" onPress={onFresh} />
            </View>
          </>
        }
      >
        <View>
          <T size={fit("matches.", w, short ? 56 : 76)} bold accessibilityRole="header">
            That matches.
          </T>
          <T size="lead" bold>
            It’s one of {name}’s three phrases.
          </T>
        </View>
        {/* On the smallest phones the warning matters more than the picture. */}
        {tiny ? null : (
        <Bleed>
          <Tone tone="board">
            <View style={{ padding: GUTTER, paddingVertical: short ? 14 : 24 }}>
              <View onLayout={onLayout}>
                <TheSet used={[...used, slot]} fall={slot} size={Math.floor(w / (short ? 5 : 3.24))} />
              </View>
            </View>
          </Tone>
        </Bleed>
        )}
        <T size={short ? "lead" : "name"} bold>
          {moneyWarning(name)}
        </T>
        <T size={short ? "body" : "lead"}>Anyone on this call heard the phrase, so it’s used up now. {left === 0 ? "That was the last one." : left === 1 ? "One left." : "Two left."}</T>
      </Screen>
    </Paper>
  );
}

/* ------------------------------------------------------------ cross off */

export function CrossOffTheirs({ name, used, onBack, onUsed }: { name: string; used: number[]; onBack: () => void; onUsed: (slot: number) => void }) {
  const t = useBoard();
  const [armed, setArmed] = useState<number | null>(null);
  return (
    <Screen
      tone="board"
      title={`Which one did ${name} use?`}
      onBack={onBack}
      gap={8}
      foot={
        armed ? (
          <>
            <Block
              kind="alert"
              label={`Yes, phrase ${armed} is used`}
              onPress={() => {
                onUsed(armed);
                setArmed(null);
              }}
            />
            <View style={{ paddingHorizontal: GUTTER }}>
              <Plain label="No, leave it" onPress={() => setArmed(null)} />
            </View>
          </>
        ) : undefined
      }
    >
      <T size="lead">When {name}’s phone is back on, sit down with both phones and cross off the phrase you heard. You can’t undo it.</T>
      {[1, 2, 3].map((s) => {
        const gone = used.includes(s);
        return (
          <Tap key={s} disabled={gone} selected={armed === s} label={`Phrase ${s}, ${gone ? "used" : "not used yet"}`} onPress={() => setArmed(s)} style={{ flexGrow: 1 }}>
            <View style={{ flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 20, minHeight: 132, borderBottomWidth: 4, borderBottomColor: armed === s ? t.ink : t.surfaceMuted }}>
              <SetPiece slot={s} used={gone} size={112} />
              <View style={{ flex: 1 }}>
                <T size="name">Phrase {s}</T>
                <T quiet>{gone ? "Used" : armed === s ? "This one" : "Not used yet"}</T>
              </View>
            </View>
          </Tap>
        );
      })}
    </Screen>
  );
}

/* ---------------------------------------------------------------- mine */

export function MyPhrases({
  name,
  slots,
  used,
  problem,
  onBack,
  onUnlock,
  onCover,
  onUsed,
  onFresh,
  onScan
}: {
  name: string;
  /** null while they are covered */
  slots: BackupPhraseSlot[] | null;
  used: number[];
  problem: string | null;
  onBack: () => void;
  onUnlock: () => void;
  onCover: () => void;
  onUsed: (slot: number) => void;
  onFresh: () => void;
  onScan: () => void;
}) {
  const t = useBoard();
  const [armed, setArmed] = useState<number | null>(null);
  const [w, onLayout] = useWidth();

  if (!slots) {
    // The same three rows as when they show, with the words covered over.
    return (
      <Screen tone="board" title="Your own phrases" note={`To say to ${name}`} onBack={onBack} gap={0} foot={<Block label="Unlock to see them" onPress={onUnlock} />}>
        {problem ? <Say kind="alert">{problem}</Say> : null}
        {[1, 2, 3].map((n) => {
          const gone = used.includes(n);
          return (
            <View
              key={n}
              accessible
              accessibilityLabel={`Phrase ${n}, ${gone ? "used" : "covered"}`}
              style={{ flexGrow: 1, maxHeight: 170, minHeight: 116, flexDirection: "row", alignItems: "center", gap: 16, borderBottomWidth: 4, borderBottomColor: t.surfaceMuted }}
            >
              <SetPiece slot={n} used={gone} size={84} />
              {gone ? (
                <T size="name">Used</T>
              ) : (
                <View style={{ flex: 1, gap: 8 }}>
                  {[0, 1].map((row) => (
                    <View key={row} style={{ flexDirection: "row", gap: 8 }}>
                      <View style={{ width: `${COVERS[n - 1][row]}%`, height: 28, backgroundColor: t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }} />
                      <View style={{ width: `${COVERS[n - 1][row + 2]}%`, height: 28, backgroundColor: t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }} />
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
        <View style={{ paddingTop: 20, gap: 8 }}>
          <T size="lead" bold>
            {name} will know these are yours, even if you call from a stranger’s phone.
          </T>
          <T>Only say one if you’re the one calling. Never say one to somebody who called you.</T>
        </View>
      </Screen>
    );
  }

  return (
    <Screen tone="board" title="Your own phrases" note={`To say to ${name}`} onBack={onBack} gap={0} foot={<Block label="Cover them again" onPress={onCover} />}>
      {slots.map((s) => {
        const words = s.format === "words4" ? s.phrase.split(" ") : [s.phrase.slice(0, 3), s.phrase.slice(3)];
        return (
          <View key={s.slot} style={{ borderBottomWidth: 4, borderBottomColor: t.surfaceMuted, paddingTop: 16, paddingBottom: 6 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
              <SetPiece slot={s.slot} used={s.burned} size={84} />
              <View style={{ flex: 1, minWidth: 0 }}>
                {s.burned ? (
                  <T size="name">Used</T>
                ) : s.format === "words4" ? (
                  <T size="name">
                    {words.slice(0, 2).join(" ")}
                    {"\n"}
                    {words.slice(2).join(" ")}
                  </T>
                ) : (
                  <T size="title" tabular>
                    {words.join(" ")}
                  </T>
                )}
              </View>
            </View>
            {!s.burned ? (
              <Plain
                label={armed === s.slot ? "Tap again to cross it off for good" : "I’ve said this one"}
                onPress={() => {
                  if (armed !== s.slot) {
                    setArmed(s.slot);
                    return;
                  }
                  setArmed(null);
                  onUsed(s.slot);
                }}
                style={{ marginLeft: 100 }}
              />
            ) : (
              <View style={{ height: 12 }} />
            )}
          </View>
        );
      })}
      <View style={{ paddingTop: 20 }}>
        <T bold>Only say one if you’re the one calling.</T>
        <T quiet>Write them on paper and keep it in your wallet. If you use one, cross it off here. On an Android phone, screenshots are blocked while these are showing.</T>
      </View>
      <View style={{ paddingTop: 16 }}>
        <Row title="Make a new set" note={`${name} scans it from your phone`} onPress={onFresh} />
        <Row title={`${name} made a new set`} note="Scan it from their phone" onPress={onScan} last />
      </View>
    </Screen>
  );
}

/* ----------------------------------------------------------- a new set */

export function FreshSet({ name, problem, onBack, onMake }: { name: string; problem: string | null; onBack: () => void; onMake: (f: Format) => void }) {
  const t = useAppTheme();
  const [format, setFormat] = useState<Format>("words4");
  const [w, onLayout] = useWidth();
  const { fit } = useFit();
  const choices = [
    { value: "words4", label: "4 words each", sample: "maple rocket teapot lemon", size: fit("teapot", w, 40) },
    { value: "digits6", label: "6 numbers each", sample: "482 913", size: fit("482913.", w, 72) }
  ] as const;
  return (
    <Screen title="A new set" onBack={onBack} foot={<Block kind="alert" label="Throw out the old set" onPress={() => onMake(format)} />}>
      <T size="name">Three new phrases for you, and three for {name}.</T>
      <Bleed grow>
        <View accessibilityRole="radiogroup" accessibilityLabel="What the phrases are made of" onLayout={onLayout} style={{ flexGrow: 1 }}>
          {choices.map((c) => {
            const on = c.value === format;
            return (
              <Tap key={c.value} role="radio" checked={on} selected={on} label={`${c.label}, like ${c.sample}`} onPress={() => setFormat(c.value)} style={{ flexGrow: 1 }}>
                <View style={{ flexGrow: 1, minHeight: 150, justifyContent: "center", gap: 6, paddingHorizontal: GUTTER, paddingVertical: 16, backgroundColor: on ? t.accent : t.surface, borderWidth: t.isHighContrast ? 2 : 0, borderColor: t.ink }}>
                  <T size={c.size} bold tabular color={on ? t.accentInk : t.ink}>
                    {c.sample}
                  </T>
                  <T color={on ? t.accentInk : t.ink}>{on ? `${c.label}, picked` : c.label}</T>
                </View>
              </Tap>
            );
          })}
        </View>
      </Bleed>
      <T>Anything written on paper stops working. {name} needs to scan a QR code on your phone, so do this when you’re together.</T>
      {problem ? <Say kind="alert">{problem}</Say> : null}
    </Screen>
  );
}

export function FreshQr({ name, me, qr, onBack, onScanned }: { name: string; me: string; qr: string | null; onBack: () => void; onScanned: () => void }) {
  const [w, onLayout] = useWidth();
  return (
    <Screen tone="board" title={`Now ${name}’s turn`} onBack={onBack} foot={<Block label={`${name} has scanned it`} onPress={onScanned} />}>
      <T size="lead">
        On {name}’s phone, tap “Edit people”, then {me}, then “Scan {me}’s new QR code”. Then scan this QR code.
      </T>
      {qr ? (
        <View onLayout={onLayout} accessible accessibilityLabel={`QR code for ${name} to scan`}>
          <RealQrCode value={qr} size={w} />
        </View>
      ) : (
        <Say kind="alert">The QR code couldn’t be made. Go back, open {name}’s settings and tap Show {name} a new QR code.</Say>
      )}
      <T quiet>Your own new phrases come next. Write them down again.</T>
    </Screen>
  );
}
