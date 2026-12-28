import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { CallYourself, CheckPhrase, CrossOffTheirs, FreshQr, FreshSet, HangUpNow, LiveBackupView, MyPhrases, NoneLeft, PhraseMatched } from "../app/views/messages/Backup";
import { CheckAText, StampAnswerPage, StampReady, type StampAnswer } from "../app/views/messages/Messages";
import { NEW_DRAFT, TypeStamp, type Draft, type Sender } from "../app/views/messages/TypeStamp";
import { findStamps } from "../app/views/messages/findStamps";
import { DEMO_IDS } from "../state/demoSeeds";
import { Inside } from "./inside";
import { Live } from "./live";

const meta: Meta = { title: "Messages and backup" };
export default meta;

const nothing = () => {};
const NOW = Math.floor(new Date(2026, 6, 25, 15, 20, 0).getTime() / 1000);
const answer = (a: StampAnswer): StoryObj => ({
  render: () => <StampAnswerPage answer={a} onBack={nothing} onDone={nothing} onAgain={nothing} />
});

export const Stamps: StoryObj = { render: () => <Live route={{ name: "messages" }} /> };
export const StampsWithNobodyYet: StoryObj = { render: () => <Live route={{ name: "messages" }} change={(m) => ({ ...m, scopes: [] })} /> };
const TEXT = "Family OTP (Just us two · Grandpa): 482 913 — 2026-07-25 15:20 -07:00";
const pasted = (text: string, which: number, problem: string | null = null): StoryObj => ({
  render: () => (
    <CheckAText pasted={text} stamps={findStamps(text)} which={which} problem={problem} nowSec={NOW} onPaste={nothing} onWhich={nothing} onCheck={nothing} onType={nothing} onStamp={nothing} onBack={nothing} />
  )
});
const FROM_SARAH = "Family OTP (Smiths · Sarah): 482 913 — 2026-07-25 15:18 -07:00";
export const AWholeMessagePasted = pasted(`Hi, my card got stuck, can you send me $200 today?\n${FROM_SARAH}`, 1);
export const AMessageFromALongName = pasted(TEXT.replace("Grandpa", "Bartholomew Featherstonehaugh-Smythe III"), 1);
export const TwoStampsInOneMessage = pasted(`${FROM_SARAH}\n${TEXT.replace("Grandpa", "Uncle Sam")}`, 2);
export const NoStampInIt = answer({ kind: "none", part: false });
export const OnlyPartOfAStamp = answer({ kind: "none", part: true });
export const StampReadyToSend: StoryObj = { render: () => <StampReady to="Maya" code="482913" text={TEXT} age={4} onBack={nothing} onAgain={nothing} /> };
export const LongStampGettingOld: StoryObj = {
  render: () => <StampReady to="Maya" code="48291307" text={TEXT.replace("482 913", "4829 1307")} age={260} onBack={nothing} onAgain={nothing} />
};
export const StampMatches = answer({ kind: "fresh", speaker: "Sarah", where: "My People", ageSec: 130, stampSec: NOW - 130, nowSec: NOW });
export const StampTooOld = answer({ kind: "old", speaker: "Sarah", where: "My People", ageSec: 11000, stampSec: NOW - 11000, nowSec: NOW });
export const StampFromTheFuture = answer({ kind: "future", speaker: "Sarah", stampSec: NOW + 5400, nowSec: NOW });
export const StampIsYourOwn = answer({ kind: "own", me: "Grandpa" });
export const StampDoesntMatch = answer({ kind: "wrong", speaker: "Sarah" });
export const StampDoesntMatchLongName = answer({ kind: "wrong", speaker: "Bartholomew Featherstonehaugh-Smythe III" });

const SENDERS: Sender[] = [{ name: "Maya" }, { name: "Sarah" }, { name: "Mom" }, { name: "Leo", pairFirst: "x" }, { name: "Grandpa", me: true }];
function Typing({ start, senders = SENDERS }: { start: Partial<Draft>; senders?: Sender[] }) {
  const [draft, setDraft] = useState<Draft>({ ...NEW_DRAFT, ...start });
  return <TypeStamp senders={senders} draft={draft} onDraft={setDraft} nowSec={NOW} onCheck={async (s) => ({ kind: "wrong", speaker: s.name, typed: true })} onAnswer={nothing} onPair={nothing} onBack={nothing} />;
}
const typing = (start: Partial<Draft>, senders?: Sender[]): StoryObj => ({ render: () => <Typing start={start} senders={senders} /> });
const TYPED: Partial<Draft> = { who: "Maya", code: "482913", time: "15:18" };
export const TypeAStampWhoseName = typing({});
export const TypeAStampFromOneOfTwo = typing({}, [{ name: "Maya" }, { name: "Grandpa", me: true }]);
export const TypeAStampNumbers = typing({ step: "numbers", who: "Maya", code: "482" });
export const TypeAStampWhen = typing({ ...TYPED, step: "when" });
export const TypeAStampMorningOrAfternoon = typing({ ...TYPED, step: "when", time: "3:18", half: "pm" });
export const TypeAStampAnotherDay = typing({ ...TYPED, step: "when", day: -3 });
export const TypeAStampCompareIt = typing({ ...TYPED, step: "compare" });
export const TypedStampDoesntMatch = answer({ kind: "wrong", speaker: "Maya", typed: true });
export const StampFromAnotherTimeZone = answer({ kind: "fresh", speaker: "Maya", where: "just the two of you", ageSec: 130, stampSec: NOW - 130, nowSec: NOW, elsewhere: true });

export const TheirPhoneIsDead: StoryObj = { render: () => <Live route={{ name: "backup", scopeId: DEMO_IDS.mayaPairScope, speakerId: DEMO_IDS.mayaId }} /> };
const check = { name: "Maya", used: [], triesLeft: 3, wrong: false, onTyping: nothing, onBack: nothing, onMine: nothing, onUsed: nothing, onCheck: async () => false };
export const TypingTheirPhrase: StoryObj = { render: () => <CheckPhrase {...check} format="words4" typed={["maple", "rocket"]} used={[2]} /> };
export const TypingAWord: StoryObj = { render: () => <CheckPhrase {...check} format="words4" typed={["maple", "rocket"]} startWord="te" /> };
export const TheirPhraseWasWrong: StoryObj = { render: () => <CheckPhrase {...check} format="words4" wrong triesLeft={2} /> };
export const TheirPhraseInNumbers: StoryObj = { render: () => <CheckPhrase {...check} format="digits6" /> };
export const NoTriesLeft: StoryObj = { render: () => <HangUpNow name="Maya" onBack={nothing} onHungUp={nothing} /> };
export const AllPhrasesUsed: StoryObj = { render: () => <NoneLeft name="Maya" onBack={nothing} onDone={nothing} onFresh={nothing} onMine={nothing} /> };
export const TheirPhraseMatched: StoryObj = { render: () => <PhraseMatched name="Maya" used={[]} slot={2} onBack={nothing} onDone={nothing} onFresh={nothing} /> };
export const CrossOneOff: StoryObj = { render: () => <CrossOffTheirs name="Maya" used={[1]} onBack={nothing} onUsed={nothing} /> };
export const MyPhrasesCovered: StoryObj = {
  render: () => <Inside>{(onGo) => <LiveBackupView start="mine" scopeId={DEMO_IDS.mayaPairScope} speakerId={DEMO_IDS.mayaId} onGo={onGo} mockAuthResult="authenticated" />}</Inside>
};
export const MyPhrasesShowing: StoryObj = {
  render: () => (
    <MyPhrases
      name="Maya"
      used={[2]}
      slots={[
        { slot: 1, format: "words4", phrase: "maple rocket teapot lemon", burned: false },
        { slot: 2, format: "words4", phrase: "cabin panda river velvet", burned: true },
        { slot: 3, format: "words4", phrase: "squirrel umbrella fountain toaster", burned: false }
      ]}
      problem={null}
      onBack={nothing}
      onUnlock={nothing}
      onCover={nothing}
      onUsed={nothing}
      onFresh={nothing}
      onScan={nothing}
    />
  )
};
export const ANewSet: StoryObj = { render: () => <FreshSet name="Maya" problem={null} onBack={nothing} onMake={nothing} /> };
export const NotForGroups: StoryObj = { render: () => <Live route={{ name: "backup", scopeId: DEMO_IDS.smithsScope, speakerId: DEMO_IDS.sarahId }} /> };
export const AfterHangingUp: StoryObj = { render: () => <CallYourself name="Maya" onBack={nothing} onDone={nothing} onFresh={nothing} /> };
export const TheNewSetToScan: StoryObj = { render: () => <FreshQr name="Maya" me="Grandpa" qr="FOTP1:example-only-not-a-real-code" onBack={nothing} onScanned={nothing} /> };
export const NoPhrasesBeforePairing: StoryObj = {
  render: () => (
    <Live
      route={{ name: "backup", scopeId: DEMO_IDS.mayaPairScope, speakerId: DEMO_IDS.mayaId }}
      change={(m) => ({ ...m, scopes: m.scopes.map((s) => (s.id === DEMO_IDS.mayaPairScope ? { ...s, unpairedMemberIds: [DEMO_IDS.mayaId] } : s)) })}
    />
  )
};
