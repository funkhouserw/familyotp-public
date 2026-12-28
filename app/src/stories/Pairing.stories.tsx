import React, { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { CallFirst, OpenPicture, SamePerson, SendPicture, SixWords, TooLate, WordsDiffer } from "../app/views/pairing/FarAway";
import { BeforeMoving, Collecting, Emptied, GotThemAll, MoveCodes, SixNumbers, IsItEmpty, TypeNumbers, WhichCopy } from "../app/views/pairing/Move";
import { IsThisYou, TryIt, UpToDate, YouAreIn } from "../app/views/pairing/Scan";
import { HoldItOut, WhoIsNext } from "../app/views/pairing/Show";
import { GroupName } from "../screens/setup/people";
import { Table } from "../screens/setup/shared";
import { DEMO_IDS } from "../state/demoSeeds";
import type { StoredMetadata } from "../storage/vault";
import { Live } from "./live";

const meta: Meta = { title: "Pairing and moving" };
export default meta;
type S = StoryObj;
const no = () => undefined;
const LONG = "Bartholomew Featherstonehaugh-Smythe III";
const QR = `FOTP1.${"exampleonlynotarealcode".repeat(14)}`;
const { smithsScope, sarahPairScope } = DEMO_IDS;

/** Marks some of the Smiths as still needing something. */
const waiting = (count: number, keyChanged: boolean) => (m: StoredMetadata): StoredMetadata => ({
  ...m,
  scopes: m.scopes.map((s) =>
    s.id === smithsScope
      ? {
          ...s,
          needsRepair: keyChanged,
          updatePendingMemberIds: s.members.filter((x) => x.memberId !== s.myMemberId).slice(0, count).map((x) => x.memberId)
        }
      : s
  )
});

/* Making one */
export const NewOne: S = { render: () => <Live route={{ name: "create" }} /> };
export const NameTheGroup: S = {
  render: () => (
    <Table>
      <GroupName title="What is this group called?" label="Group name" placeholder="Our family" hint="Everyone in it sees this name." value="Hikers" names={["Arthur", "Sarah", "Maya", "Dad", LONG]} action="Make the group" onChange={no} onNext={no} onBack={no} />
    </Table>
  )
};

/* Letting people in */
export const WhoIsNextToYou: S = { 
  render: () => (
    <Live
      route={{ name: "invite-slot", scopeId: smithsScope }}
      change={(m) => ({
        ...m,
        scopes: m.scopes.map((s) => (s.id === smithsScope ? { ...s, unpairedMemberIds: s.members.filter((x) => x.memberId !== s.myMemberId).map((x) => x.memberId) } : s))
      })}
    />
  )
};
/** Two people, set up earlier and left for later. */
const later = (m: StoredMetadata): StoredMetadata => ({
  ...m,
  scopes: m.scopes.map((s) => (s.id === sarahPairScope ? { ...s, localName: "Sis", pinned: true, unpairedMemberIds: s.members.filter((x) => x.memberId !== s.myMemberId).map((x) => x.memberId) } : s))
});
export const JustOneWaiting: S = { render: () => <Live route={{ name: "invite-slot", scopeId: sarahPairScope }} change={later} /> };
export const SomeHaveScanned: S = {
  render: () => (
    <WhoIsNext
      group="Smiths"
      people={[
        { id: "1", name: "Sarah", waiting: false },
        { id: "2", name: LONG, waiting: true },
        { id: "3", name: "Maya", waiting: true }
      ]}
      onPick={no}
      onHome={no}
    />
  )
};
export const EveryoneIsIn: S = {
  render: () => (
    <WhoIsNext group="Smiths" people={["Sarah", "Dad", "Maya"].map((name) => ({ id: name, name, waiting: false }))} onPick={no} onHome={no} />
  )
};
export const KeyChanged: S = {
  render: () => <Live route={{ name: "invite-slot", scopeId: smithsScope }} change={waiting(3, true)} />
};
export const HoldYourPhoneOut: S = { render: () => <HoldItOut who="Sarah" qr={QR} state="authenticated" onUnlock={no} onScanned={no} onBack={no} /> };
export const HoldYourPhoneOutLongName: S = { render: () => <HoldItOut who={LONG} qr={QR} state="authenticated" onUnlock={no} onScanned={no} onBack={no} /> };
export const StillHidden: S = { render: () => <Live route={{ name: "show-qr", scopeId: smithsScope, qr: QR, label: "Sarah" }} auth="cancelled" /> };
export const PhoneHasNoLock: S = { render: () => <Live route={{ name: "show-qr", scopeId: smithsScope, qr: QR, label: "Sarah" }} auth="no-passcode" /> };
export const CheckThemOnce: S = { render: () => <TryIt turn="check" me="Arthur" other="Sarah" onTry={no} onDone={no} /> };
export const ReadThemYourCode: S = { render: () => <TryIt turn="read" me="Sarah" other={LONG} onTry={no} onDone={no} /> };

/* Joining */
export const ScanToJoin: S = { render: () => <Live route={{ name: "join-qr" }} phone="new" /> };
const smiths = {
  kind: "group" as const,
  sharedName: "Smiths",
  periodSeconds: 60 as const,
  members: ["Arthur", "Sarah", "Dad", "Maya"].map((name) => ({ memberId: name, name, presetId: "n_6@v1" as const }))
};
function Join({ claim, replace }: { claim: string | null; replace?: boolean }) {
  const [id, setId] = useState(claim);
  return <IsThisYou payload={smiths} claimId={id} willReplace={Boolean(replace)} onClaim={setId} onJoin={no} onBack={no} />;
}
export const IsItYou: S = { render: () => <Join claim="Sarah" /> };
export const IsItYouReplacing: S = { render: () => <Join claim="Sarah" replace /> };
export const IsItYouLongName: S = {
  render: () => (
    <IsThisYou
      payload={{ ...smiths, members: [{ memberId: "x", name: LONG, presetId: "n_6@v1" }, ...smiths.members] }}
      claimId="x"
      willReplace={false}
      onClaim={no}
      onJoin={no}
      onBack={no}
    />
  )
};
export const WhichOneIsYou: S = { render: () => <Join claim={null} /> };
export const YouAreInAGroup: S = { render: () => <YouAreIn me="Sarah" others={["Arthur", "Dad", "Maya"]} group="Smiths" onShow={no} onDone={no} /> };

/* Changes */
export const PassAChangeOn: S = { render: () => <Live route={{ name: "update-qr", scopeId: smithsScope }} change={waiting(2, false)} /> };
export const PassAChangeOnAfterKeyChange: S = { render: () => <Live route={{ name: "update-qr", scopeId: smithsScope }} change={waiting(2, true)} /> };
export const NotYoursToPassOn: S = {
  render: () => (
    <Live
      route={{ name: "update-qr", scopeId: smithsScope }}
      change={(m) => ({ ...m, scopes: m.scopes.map((s) => (s.id === smithsScope ? { ...s, isAdmin: false } : s)) })}
    />
  )
};
export const TakeAChange: S = { render: () => <Live route={{ name: "apply-update-qr", scopeId: sarahPairScope }} /> };
const person = (name: string, presetId = "n_4@v1") => ({ memberId: name, name, presetId });
const family = { sharedName: "Smiths", periodSeconds: 60 as const, members: ["Arthur", "Sarah", "Dad", "Maya"].map((n) => person(n)) };
export const SomeoneNew: S = {
  render: () => <UpToDate kind="group" myId="Arthur" before={family} after={{ ...family, members: [...family.members, person("Leo")] }} onDone={no} />
};
export const SomeoneTakenOut: S = {
  render: () => <UpToDate kind="group" myId="Arthur" before={family} after={{ ...family, backupEpoch: 2, members: family.members.slice(0, 3) }} onDone={no} />
};
export const NewCodesComeSlower: S = {
  render: () => <UpToDate kind="group" myId="Arthur" before={family} after={{ ...family, periodSeconds: 120, sharedName: "The Smiths" }} onDone={no} />
};
export const SomeoneSaysItDifferently: S = {
  render: () => <UpToDate kind="group" myId="Arthur" before={family} after={{ ...family, members: family.members.map((m) => (m.name === "Sarah" ? person("Sarah", "w_2@v1") : m)) }} onDone={no} />
};
export const NothingElseChanged: S = { render: () => <UpToDate kind="group" myId="Arthur" before={family} after={family} onDone={no} /> };

/* Far away */
export const FarAway: S = { render: () => <Live route={{ name: "remote-swap" }} /> };
export const IsItTheSamePerson: S = { render: () => <SamePerson waited="Ben" got="Benjamin" onYes={no} onNo={no} /> };
export const OpenTheFirstPicture: S = {
  render: () => <OpenPicture role="reply" left={600} input="" onInput={no} onCode={no} onBack={no} />
};
export const OpenTheirPicture: S = {
  render: () => (
    <OpenPicture
      role="start"
      peer="Sarah"
      left={312}
      input=""
      error="That picture answers a different one. Ask them to use the newest picture you sent."
      onInput={no}
      onCode={no}
      onBack={no}
    />
  )
};
export const TextThemAPicture: S = { render: () => <SendPicture from="Arthur" which={1} qr={QR} left={581} onSent={no} onBack={no} /> };
export const TextOneBack: S = { render: () => <SendPicture from={LONG} which={2} qr={QR} peer="Sarah" left={47} onSent={no} onBack={no} /> };
export const TimeRanOut: S = { render: () => <TooLate onAgain={no} onBack={no} /> };
export const CallThem: S = { render: () => <CallFirst peer="Sarah" onTalking={no} onBack={no} /> };
export const YouReadThree: S = {
  render: () => <SixWords words={["maple", "harbor", "lantern"]} from={1} peer="Sarah" iRead onSame={no} onDifferent={no} onBack={no} />
};
export const TheyReadThree: S = {
  render: () => <SixWords words={["clover", "beacon", "river"]} from={4} peer={LONG} iRead={false} onSame={no} onDifferent={no} onBack={no} />
};
export const WordsAreDifferent: S = { render: () => <WordsDiffer peer="Sarah" onAgain={no} onHome={no} /> };

/* Moving */
export const MoveToANewPhone: S = { render: () => <Live route={{ name: "move-phone" }} /> };
export const MoveNeedsALock: S = {
  render: () => (
    <BeforeMoving
      names={["Sarah", "Dad", "Maya", "Alex"]}
      error="This phone needs a passcode, fingerprint or face lock first. Turn one on in its Settings, then come back."
      onStart={no}
      onBack={no}
    />
  )
};
export const CodesForTheNewPhone: S = {
  render: () => <MoveCodes parts={Array.from({ length: 12 }, (_, i) => `${QR}${i}`)} idx={4} onIdx={no} onNumbers={no} onBack={no} />
};
function Numbers({ start, right }: { start: string; right: string }) {
  const [v, setV] = useState(start);
  return <TypeNumbers typed={v} matches={v === right} onTyped={setV} onErase={no} onBack={no} />;
}
export const TypeTheNumbers: S = { render: () => <Numbers start="482" right="482915" /> };
export const WrongNumbers: S = { render: () => <Numbers start="482916" right="482915" /> };
export const ReadyToEmpty: S = { render: () => <Numbers start="482915" right="482915" /> };
export const OldPhoneIsEmpty: S = { render: () => <Emptied onDone={no} /> };
export const ScanTheOldPhone: S = { render: () => <Live route={{ name: "receive-move" }} phone="new" /> };
export const SomeCodesIn: S = {
  render: () => <Collecting total={12} missing={[4, 9, 10, 11, 12]} input="" onInput={no} onCode={no} onStartOver={no} onBack={no} />
};
export const SavingIt: S = { render: () => <GotThemAll total={12} busy onSave={no} onStartOver={no} onBack={no} /> };
export const NotSavedYet: S = { render: () => <GotThemAll total={12} error="Something got lost on the way. Start over and scan them all again." onSave={no} onStartOver={no} onBack={no} /> };
function Copies({ start = "replace-existing" as "keep-existing" | "replace-existing" }) {
  const [c, setC] = useState({ a: start, b: start } as Record<string, "keep-existing" | "replace-existing">);
  return (
    <WhichCopy
      conflicts={[
        { scopeId: "a", sharedName: "Smiths", existingRevision: 2, incomingRevision: 5, recommended: "incoming" },
        { scopeId: "b", sharedName: "Book Club", existingRevision: 3, incomingRevision: 3, recommended: "incoming" }
      ]}
      namesIn={(id) => (id === "a" ? ["Sarah", "Dad", "Maya"] : ["Helen", "Priya", "Leo", "Jo", "Sam"])}
      choices={c}
      onChoose={(id, v) => setC((p) => ({ ...p, [id]: v }))}
      onFinish={no}
      onBack={no}
    />
  );
}
export const SameGroupOnBothPhones: S = { render: () => <Copies /> };
export const LettingTheOldOneGo: S = { render: () => <Copies start="keep-existing" /> };
export const NumbersForTheOldPhone: S = { render: () => <SixNumbers code="482915" onNotYet={no} onDone={no} /> };
export const IsTheOldPhoneEmpty: S = { render: () => <IsItEmpty onYes={no} onNo={no} /> };
