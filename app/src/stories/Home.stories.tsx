import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { View } from "react-native";
import { HomeView } from "../app/views/HomeView";
import { LeftBehindView, OpeningView, StillHereView } from "../app/views/StartViews";
import { createSeededAdultVault, createSeededChildVault, DEMO_IDS } from "../state/demoSeeds";
import { FamilyOtpProvider, useFamilyOtp, type ScopeMeta } from "../state/store";
import type { StoredMetadata } from "../storage/vault";
import { Live } from "./live";

export default { title: "Home" } satisfies Meta;

type Change = (m: StoredMetadata) => StoredMetadata;
const scopes = (f: (s: ScopeMeta[]) => ScopeMeta[]): Change => (m) => ({ ...m, scopes: f(m.scopes) });
const pin = (...ids: string[]) => scopes((all) => all.map((s) => ({ ...s, pinned: ids.includes(s.id) })));
const { sarahPairScope: sarah, mayaPairScope: maya, samPairScope: sam, smithsScope: smiths, friends1Scope: books, workScope: trail } = DEMO_IDS;
const home = (change?: Change): StoryObj => ({ render: () => <Live route={{ name: "home" }} change={change} /> });

const rename = (id: string, name: string) => (s: ScopeMeta): ScopeMeta =>
  s.id !== id ? s : { ...s, localName: undefined, members: s.members.map((m) => (m.memberId === s.myMemberId ? m : { ...m, name })) };
const LONG = "Bartholomew Featherstonehaugh-Smythe III";

export const Everyday = home();
export const NobodyPinned = home(pin());
export const OnePinned = home(pin(sarah));
export const TwoPinned = home(pin(sarah, maya));
export const FourPinnedWithAGroup = home(pin(sarah, maya, sam, smiths));
export const TwoGroupsPinned = home(pin(smiths, books));
export const OneAndAGroupPinned = home(pin(sarah, smiths));
export const FourPeoplePinned = home((m) => pin(sarah, maya, sam, "10000000-0000-4000-8000-000000000100")(many(m)));
export const OnlyPinnedPeople = home(scopes((all) => all.filter((s) => s.pinned)));
export const LongNames = home(scopes((all) => all.map(rename(maya, LONG)).map((s) => (s.id === books ? { ...s, sharedName: "Featherstonehaugh Thursday Night Reading Circle" } : s))));
export const FourPinnedLongNames = home((m) => pin(sarah, maya, sam, smiths)(scopes((all) => all.map(rename(maya, LONG)))(m)));
export const TwoSarahs = home(scopes((all) => all.map((s) => (s.id === sam ? { ...rename(sam, "Sarah")(s), sharedName: "Golf" } : s))));
export const PairingNeeded = home(scopes((all) => all.map((s) => (s.id === maya ? { ...s, needsRepair: true, updatePendingMemberIds: [DEMO_IDS.mayaId] } : s))));

const many: Change = scopes((all) => [
  ...all,
  ...["Ana", "Tomasz", "Dee", "Grandma Rosalind"].map((name, i) => {
    const base = all.find((s) => s.id === sarah)!;
    return { ...rename(sarah, name)(base), id: `10000000-0000-4000-8000-0000000001${i}0`, pinned: false, folderId: ["friends", null, "friends", "family"][i] };
  })
]);
export const ManyPeopleWithFolders = home(many);
export const FirstLaunch: StoryObj = {
  render: () => <Live phone="new" route={{ name: "home" }} />
};
export const ChildMode: StoryObj = { render: () => <Live phone="child" route={{ name: "home" }} /> };
export const ChildModeBiggerFamily: StoryObj = {
  render: () => (
    <Live
      phone="child"
      route={{ name: "home" }}
      change={scopes((all) =>
        all.map((s) => (s.id === smiths ? { ...s, members: [...s.members, { memberId: DEMO_IDS.sarahId, name: "Sarah", presetId: "cs_kid_3@v1" as const }, { memberId: DEMO_IDS.samId, name: "Uncle Sam", presetId: "cs_kid_3@v1" as const }] } : s))
      )}
    />
  )
};

/** Find and the list of who to change are opened from Home, not by a route. */
function Opened({ start, change, child }: { start: "find" | "change" | "mine"; change?: Change; child?: boolean }) {
  const vault = React.useMemo(() => {
    const v = child ? createSeededChildVault() : createSeededAdultVault();
    const load = v.loadMetadata.bind(v);
    v.loadMetadata = async () => {
      const m = await load();
      return m && change ? change(m) : m;
    };
    return v;
  }, [child, change]);
  return (
    <FamilyOtpProvider vault={vault}>
      <WhenReady>
        <HomeView onGo={() => {}} start={start} />
      </WhenReady>
    </FamilyOtpProvider>
  );
}
function WhenReady({ children }: { children: React.ReactNode }) {
  return useFamilyOtp().ready ? <View style={{ flex: 1 }}>{children}</View> : <OpeningView />;
}
export const FindSomeone: StoryObj = { render: () => <Opened start="find" /> };
export const EditPeople: StoryObj = { render: () => <Opened start="change" /> };

export const PickWhoIsCalling: StoryObj = { render: () => <Live route={{ name: "pick-member", scopeId: smiths }} /> };
export const PickFromSix: StoryObj = { render: () => <Live route={{ name: "pick-member", scopeId: books }} /> };
export const PickWhenOneNeedsTheUpdate: StoryObj = { render: () => <Live route={{ name: "pick-member", scopeId: trail }} /> };
export const PairAgainFirst: StoryObj = {
  render: () => (
    <Live
      route={{ name: "pick-member", scopeId: maya }}
      change={scopes((all) => all.map((s) => (s.id === maya ? { ...s, needsRepair: true, updatePendingMemberIds: [DEMO_IDS.mayaId] } : s)))}
    />
  )
};
export const AddSomeone: StoryObj = { render: () => <Live route={{ name: "add-menu" }} /> };
export const Opening: StoryObj = { render: () => <OpeningView /> };
export const AppPutBackOnThisPhone: StoryObj = { render: () => <StillHereView onKeep={() => {}} onErase={() => {}} /> };
export const OnlyNamesCameOver: StoryObj = { render: () => <LeftBehindView names={["Sarah", "Maya", "Uncle Sam"]} onMove={() => {}} onErase={() => {}} /> };

/* Lying down, and why. Nobody here can be opened for a check. */
const unpaired = (id: string, ...who: string[]) => (s: ScopeMeta): ScopeMeta => (s.id === id ? { ...s, isAdmin: true, unpairedMemberIds: who } : s);
const threeWays = scopes((all) =>
  all
    .map(unpaired(sam, DEMO_IDS.samId))
    .map(unpaired(books, DEMO_IDS.helenId, DEMO_IDS.joId))
    .map((s) => (s.id === maya ? { ...s, needsRepair: true, updatePendingMemberIds: [DEMO_IDS.mayaId] } : s))
);
const pick = (scopeId: string, change?: Change, phone?: "child"): StoryObj => ({ render: () => <Live phone={phone} route={{ name: "pick-member", scopeId }} change={change} /> });
export const ThreeReasonsToLieDown = home(threeWays);
export const NobodyPairedYet = home(scopes((all) => all.slice(0, 1).map(unpaired(sarah, DEMO_IDS.sarahId))));
export const FindWhenSomeAreNotPaired: StoryObj = { render: () => <Opened start="find" change={threeWays} /> };
export const NotPairedYet = pick(sam, threeWays);
export const PickWhenTwoAreNotPaired = pick(books, threeWays);
export const ChildModeOneNotPaired: StoryObj = { render: () => <Live phone="child" route={{ name: "home" }} change={scopes((all) => all.map(unpaired(smiths, DEMO_IDS.dadId)))} /> };
export const ChildModeGetAGrownUp = pick(maya, scopes((all) => all.map(unpaired(maya, DEMO_IDS.momId))), "child");
export const TwoSarahsAlike = home(scopes((all) => all.map((s) => (s.id === sam ? { ...all.find((o) => o.id === sarah)!, id: sam } : s))));

/* Your own code, for when you made the call. */
export const WhoDidYouCall: StoryObj = { render: () => <Opened start="mine" /> };
export const WhoDidYouCallSomeNotPaired: StoryObj = { render: () => <Opened start="mine" change={threeWays} /> };
export const ChildModeWhoDidYouCall: StoryObj = { render: () => <Opened start="mine" child /> };
