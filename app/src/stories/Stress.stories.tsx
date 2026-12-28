import React, { useMemo } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { View } from "react-native";
import { FamilyOtpApp, type AppRoute } from "../app/FamilyOtpApp";
import type { ScopeMeta } from "../state/store";
import { createSeededAdultVault } from "../state/demoSeeds";
import { scopeSecretKey } from "../storage/vault";

/** Awkward but real names and group sizes, run through the real screens at two phone widths. */
export default { title: "Stress tests", parameters: { canvas: "wide" } } satisfies Meta;

/** Codes only work with real UUIDs, so each short name here stands for one. */
const known: string[] = [];
function id(short: string): string {
  if (!known.includes(short)) known.push(short);
  return `00000000-0000-4000-8000-${String(known.indexOf(short) + 1).padStart(12, "0")}`;
}

function makeScope(partial: Partial<ScopeMeta> & Pick<ScopeMeta, "id" | "sharedName">): ScopeMeta {
  return {
    kind: "group",
    folderId: null,
    pinned: false,
    periodSeconds: 60,
    revision: 1,
    isAdmin: true,
    myMemberId: id("me"),
    avatarBg: "#5A0F3A",
    needsRepair: false,
    updatePendingMemberIds: [],
    members: [
      { memberId: id("me"), name: "Alex", presetId: "n_4@v1" },
      { memberId: id("other"), name: "Sarah", presetId: "n_6@v1" }
    ],
    backupBurnedMySlots: [],
    backupBurnedTheirSlots: [],
    ...partial
  };
}

/** Realistic worst-case layout stress values. */
const WORST_SCOPES: ScopeMeta[] = [
  makeScope({
    id: id("w1"),
    sharedName: "Wiśniewska-Kowalczyk Extended Household",
    localName: "Aleksandra Wiśniewska-Kowalczyk & Family",
    pinned: true,
    periodSeconds: 300,
    updatePendingMemberIds: [id("m1"), id("m2")],
    members: [
      { memberId: id("me"), name: "Christopher Alexander Montgomery III", presetId: "n_6@v1" },
      { memberId: id("m1"), name: "Đặng Thị Ngọc Hân", presetId: "w_3@v1" },
      { memberId: id("m2"), name: "نور الهدى عبد الرحمن", presetId: "cs_std_3@v1" }
    ]
  }),
  makeScope({
    id: id("w2"),
    kind: "pair",
    sharedName: "Just us two",
    localName: "Christopher Alexander Montgomery III",
    pinned: true,
    needsRepair: true,
    periodSeconds: 30,
    members: [
      { memberId: id("me"), name: "Alex", presetId: "n_4@v1" },
      { memberId: id("m1"), name: "Christopher Alexander Montgomery III", presetId: "n_6@v1" }
    ]
  }),
  makeScope({
    id: id("w3"),
    kind: "pair",
    sharedName: "王秀英",
    periodSeconds: 120,
    members: [
      { memberId: id("me"), name: "Alex", presetId: "n_4@v1" },
      { memberId: id("m1"), name: "王秀英", presetId: "w_2@v1" }
    ]
  }),
  makeScope({
    id: id("w4"),
    kind: "pair",
    sharedName: "🦊 Fox",
    periodSeconds: 60,
    members: [
      { memberId: id("me"), name: "Alex", presetId: "n_4@v1" },
      { memberId: id("m1"), name: "🦊 Fox", presetId: "cs_kid_3@v1" }
    ]
  }),
  makeScope({
    id: id("w5"),
    kind: "pair",
    sharedName: "J",
    localName: "Benachrichtigungseinstellungen",
    periodSeconds: 60,
    members: [
      { memberId: id("me"), name: "Alex", presetId: "n_4@v1" },
      { memberId: id("m1"), name: "J", presetId: "n_4@v1" }
    ]
  }),
  makeScope({
    id: id("w6"),
    kind: "group",
    sharedName: "Seán O'Brien-Ó Súilleabháin",
    localName: "Ólafur Darri Ólafsson",
    periodSeconds: 120,
    members: [
      { memberId: id("me"), name: "dana", presetId: "n_4@v1" },
      { memberId: id("m1"), name: "  Sam   Lee ", presetId: "n_6@v1" },
      { memberId: id("m2"), name: "María José de la Cruz y Fernández", presetId: "s_only_5@v1" }
    ]
  })
];

const TWELVE_MEMBER_SCOPE: ScopeMeta[] = [
  makeScope({
    id: id("big"),
    sharedName: "The whole reunion, all twelve of us",
    pinned: true,
    periodSeconds: 120,
    updatePendingMemberIds: [id("m4"), id("m7"), id("m9")],
    members: [
      { memberId: id("me"), name: "Organizer", presetId: "n_6@v1" },
      { memberId: id("m1"), name: "Aleksandra Wiśniewska-Kowalczyk", presetId: "w_2@v1" },
      { memberId: id("m2"), name: "Christopher Alexander Montgomery III", presetId: "n_6@v1" },
      { memberId: id("m3"), name: "Đặng Thị Ngọc Hân", presetId: "w_2@v1" },
      { memberId: id("m4"), name: "王秀英", presetId: "n_4@v1" },
      { memberId: id("m5"), name: "نور الهدى عبد الرحمن", presetId: "cs_std_3@v1" },
      { memberId: id("m6"), name: "Maya", presetId: "cs_kid_3@v1" },
      { memberId: id("m7"), name: "🦊 Fox", presetId: "cs_kid_3@v1" },
      { memberId: id("m8"), name: "Jo", presetId: "n_4@v1" },
      { memberId: id("m9"), name: "J", presetId: "s_only_5@v1" },
      { memberId: id("m10"), name: "Ólafur Darri Ólafsson", presetId: "n_6@v1" },
      { memberId: id("m11"), name: "María José de la Cruz y Fernández", presetId: "w_2@v1" }
    ]
  })
];


const four = (scopes: ScopeMeta[]) => scopes.map((s, i) => ({ ...s, pinned: i < 4 }));

function Phones({ scopes, route = { name: "home" } }: { scopes: ScopeMeta[]; route?: AppRoute }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24, padding: 24 }}>
      {[390, 320].map((width) => (
        <Phone key={width} width={width} scopes={scopes} route={route} />
      ))}
    </View>
  );
}

function Phone({ width, scopes, route }: { width: number; scopes: ScopeMeta[]; route: AppRoute }) {
  const vault = useMemo(() => {
    const v = createSeededAdultVault();
    const load = v.loadMetadata.bind(v);
    let first = true;
    v.loadMetadata = async () => {
      const m = await load();
      if (!first) return m;
      first = false;
      const next = { ...m, scopes };
      await v.saveMetadata(next);
      return next;
    };
    scopes.forEach((s, i) => void v.setSecret(scopeSecretKey(s.id), new Uint8Array(32).fill(i + 7)));
    return v;
  }, [scopes]);
  return (
    <View style={{ width, height: width === 320 ? 740 : 844, overflow: "hidden" }}>
      <FamilyOtpApp vault={vault} initialRoute={route} mockAuthResult="authenticated" />
    </View>
  );
}

const LONG_FOUR = four(WORST_SCOPES);

export const HomeWithAwkwardNames: StoryObj = { render: () => <Phones scopes={LONG_FOUR} /> };
export const HomeWithOnePerson: StoryObj = { render: () => <Phones scopes={[LONG_FOUR[2]]} /> };
export const HomeWithNobody: StoryObj = { render: () => <Phones scopes={[]} /> };
export const TwelveInOneGroup: StoryObj = {
  render: () => <Phones scopes={TWELVE_MEMBER_SCOPE} route={{ name: "pick-member", scopeId: id("big") }} />
};
export const TwelveInSettings: StoryObj = {
  render: () => <Phones scopes={TWELVE_MEMBER_SCOPE} route={{ name: "scope-settings", scopeId: id("big") }} />
};
export const CheckingALongName: StoryObj = {
  render: () => <Phones scopes={WORST_SCOPES} route={{ name: "check", scopeId: id("w1"), speakerId: id("m2") }} />
};
export const CheckingWithNumbers: StoryObj = {
  render: () => <Phones scopes={WORST_SCOPES} route={{ name: "check", scopeId: id("w2"), speakerId: id("m1") }} />
};
export const NoMatchForALongName: StoryObj = {
  render: () => <Phones scopes={WORST_SCOPES} route={{ name: "outcome", matched: false, scopeId: id("w2"), speakerId: id("m1") }} />
};
export const MyCodeForALongGroup: StoryObj = {
  render: () => <Phones scopes={WORST_SCOPES} route={{ name: "my-code", scopeId: id("w1") }} />
};

