import React from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { LiveScopeSettingsView, type ScopePage } from "../app/views/settings/ScopeSettings";
import { LiveSettingsView, type SettingsPage } from "../app/views/settings/SettingsHome";
import { PinWait } from "../app/views/settings/Pin";
import { DEMO_IDS } from "../state/demoSeeds";
import type { StoredMetadata } from "../storage/vault";
import { Inside } from "./inside";
import { Live } from "./live";

const meta: Meta = { title: "Settings" };
export default meta;

type Change = (m: StoredMetadata) => StoredMetadata;
const editScope =
  (id: string, fn: (s: StoredMetadata["scopes"][number]) => StoredMetadata["scopes"][number]): Change =>
  (m) => ({ ...m, scopes: m.scopes.map((s) => (s.id === id ? fn(s) : s)) });

const settings = (start: SettingsPage, change?: Change): StoryObj => ({
  render: () => <Inside change={change}>{(onGo) => <LiveSettingsView start={start} onGo={onGo} mockAuthResult="authenticated" />}</Inside>
});
const person = (start: ScopePage, scopeId: string = DEMO_IDS.mayaPairScope, change?: Change, auth: "authenticated" | "cancelled" | "no-passcode" = "authenticated"): StoryObj => ({
  render: () => <Inside change={change}>{(onGo) => <LiveScopeSettingsView start={start} scopeId={scopeId} onGo={onGo} mockAuthResult={auth} />}</Inside>
});

export const Everything: StoryObj = { render: () => <Live route={{ name: "settings" }} /> };
export const NobodyYet = settings("home", (m) => ({ ...m, scopes: [] }));
export const YourPeople = settings("people", editScope(DEMO_IDS.smithsScope, (s) => ({ ...s, updatePendingMemberIds: [DEMO_IDS.momId] })));
export const HowItLooks = settings("look");
export const HowItLooksBiggerCodes = settings("look", (m) => ({ ...m, appearance: "dark", extraLargeCodes: true }));
export const AChildUsesThisPhone = settings("child");
export const ChildModeOn = settings("child", (m) => ({ ...m, childMode: true }));
export const GettingANewPhone = settings("phone");
export const EraseEverything = settings("erase");
export const Help = settings("help");
export const TheClock = settings("clock");
export const WhatThisCantDo = settings("limits");
export const ForAChild: StoryObj = { render: () => <Live route={{ name: "kid-safety" }} /> };
export const ClocksAndLimitsAfterAMismatch: StoryObj = { render: () => <Live route={{ name: "privacy" }} /> };

export const Folders: StoryObj = { render: () => <Live route={{ name: "folders" }} /> };
export const NoFolders: StoryObj = {
  render: () => <Live route={{ name: "folders" }} change={(m) => ({ ...m, folders: [], scopes: m.scopes.map((s) => ({ ...s, folderId: null })) })} />
};

export const PickAPin: StoryObj = { render: () => <Live route={{ name: "set-pin", back: { name: "settings" } }} /> };
export const GrownUpsOnly: StoryObj = { render: () => <Live phone="child" route={{ name: "pin-gate", next: { name: "settings" } }} /> };
export const TooManyTries: StoryObj = { render: () => <PinWait seconds={23} total={30} onBack={() => {}} /> };

export const OnePerson: StoryObj = { render: () => <Live route={{ name: "scope-settings", scopeId: DEMO_IDS.mayaPairScope }} /> };
export const OnePersonWaitingForAnUpdate: StoryObj = {
  render: () => (
    <Live
      route={{ name: "scope-settings", scopeId: DEMO_IDS.mayaPairScope }}
      change={editScope(DEMO_IDS.mayaPairScope, (s) => ({
        ...s,
        updatePendingMemberIds: [DEMO_IDS.mayaId],
        pendingPairUpdate: { revision: 2, periodSeconds: 300, members: s.members.map((m) => (m.memberId === s.myMemberId ? { ...m, presetId: "w_2@v1" as const } : m)) }
      }))}
    />
  )
};
export const OnePersonLongName: StoryObj = {
  render: () => (
    <Live
      route={{ name: "scope-settings", scopeId: DEMO_IDS.mayaPairScope }}
      change={editScope(DEMO_IDS.mayaPairScope, (s) => ({
        ...s,
        localName: undefined,
        members: s.members.map((m) => (m.memberId === s.myMemberId ? m : { ...m, name: "Bartholomew Featherstonehaugh-Smythe III" }))
      }))}
    />
  )
};
export const OnePersonNotPairedYet: StoryObj = {
  render: () => <Live route={{ name: "scope-settings", scopeId: DEMO_IDS.mayaPairScope }} change={editScope(DEMO_IDS.mayaPairScope, (s) => ({ ...s, unpairedMemberIds: [DEMO_IDS.mayaId] }))} />
};
export const TwoPeopleWithTheSameName: StoryObj = {
  render: () => (
    <Live
      route={{ name: "scope-settings", scopeId: DEMO_IDS.mayaPairScope }}
      change={(m) => {
        const maya = m.scopes.find((s) => s.id === DEMO_IDS.mayaPairScope)!;
        return { ...m, scopes: [{ ...maya, localName: undefined }, ...m.scopes.filter((s) => s !== maya), { ...maya, id: "another-maya", localName: undefined }] };
      }}
    />
  )
};
export const AGroupSomeNotPairedYet: StoryObj = {
  render: () => (
    <Live
      route={{ name: "scope-settings", scopeId: DEMO_IDS.smithsScope }}
      change={editScope(DEMO_IDS.smithsScope, (s) => ({ ...s, unpairedMemberIds: [DEMO_IDS.momId, DEMO_IDS.mayaId], updatePendingMemberIds: [DEMO_IDS.sarahId] }))}
    />
  )
};
export const AGroup: StoryObj = { render: () => <Live route={{ name: "scope-settings", scopeId: DEMO_IDS.smithsScope }} /> };
export const AGroupAfterALostPhone: StoryObj = {
  render: () => (
    <Live
      route={{ name: "scope-settings", scopeId: DEMO_IDS.smithsScope }}
      change={editScope(DEMO_IDS.smithsScope, (s) => ({ ...s, needsRepair: true, updatePendingMemberIds: [DEMO_IDS.sarahId, DEMO_IDS.mayaId] }))}
    />
  )
};
export const AGroupSomeoneElseMade: StoryObj = { render: () => <Live route={{ name: "scope-settings", scopeId: DEMO_IDS.friends1Scope }} /> };
export const HowOftenCodesChange = person({ at: "timing" });
export const HowOftenInAGroup = person({ at: "timing" }, DEMO_IDS.smithsScope);
export const HowSomeoneSaysIt = person({ at: "way", who: "them" });
export const AddToAGroup = person({ at: "add" }, DEMO_IDS.smithsScope);
export const AddedToAGroup = person({ at: "added", name: "Priya" }, DEMO_IDS.smithsScope);
export const TakeSomeoneOut = person({ at: "member", memberId: DEMO_IDS.sarahId }, DEMO_IDS.smithsScope);
export const NameAndFolder = person({ at: "place" });
export const LostAPhone = person({ at: "key" });
export const LostAPhoneInAGroup = person({ at: "key" }, DEMO_IDS.smithsScope);
const LONG = "Bartholomew Featherstonehaugh-Smythe III";
export const RemoveALongName = person({ at: "remove" }, DEMO_IDS.mayaPairScope, editScope(DEMO_IDS.mayaPairScope, (s) => ({ ...s, localName: undefined, members: s.members.map((m) => (m.memberId === s.myMemberId ? m : { ...m, name: LONG })) })));
export const RemoveSomeone = person({ at: "remove" });
export const RemoveAGroup = person({ at: "remove" }, DEMO_IDS.smithsScope);
export const RemoveWithoutAPasscode = person({ at: "remove" }, DEMO_IDS.mayaPairScope, undefined, "no-passcode");
