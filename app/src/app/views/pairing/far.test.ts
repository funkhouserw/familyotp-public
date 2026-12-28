import { describe, expect, it } from "vitest";
import type { ScopeMeta } from "../../../state/store";
import { whatChanged } from "./changes";
import { farAwayRoute, pairToReplace } from "./far";

const pair = (id: string, them: string, over: Partial<ScopeMeta> = {}): ScopeMeta => ({
  id,
  kind: "pair",
  sharedName: "Just us two",
  folderId: null,
  pinned: false,
  periodSeconds: 120,
  revision: 1,
  isAdmin: true,
  myMemberId: "me",
  needsRepair: false,
  updatePendingMemberIds: [],
  avatarBg: "#000000",
  members: [
    { memberId: "me", name: "Arthur", presetId: "n_4@v1" },
    { memberId: "them", name: them, presetId: "w_2@v1" }
  ],
  ...over
}) as ScopeMeta;
const waiting = pair("old", "Ben", { unpairedMemberIds: ["them"] });

describe("pairing far apart with someone already on the list", () => {
  it("carries over everything first-time setup asked", () => {
    expect(farAwayRoute(waiting)).toEqual({
      name: "remote-swap",
      replaces: "old",
      prefill: { myName: "Arthur", peerName: "Ben", myPresetId: "n_4@v1", theirPresetId: "w_2@v1", periodSeconds: 120 }
    });
  });
  it("only ever replaces a pair that is still waiting", () => {
    expect(pairToReplace([waiting], "old", pair("new", " ben "))).toEqual({ old: waiting, sure: true });
    expect(pairToReplace([waiting], undefined, pair("new", "Ben"))).toBeNull();
    expect(pairToReplace([pair("old", "Ben")], "old", pair("new", "Ben"))).toBeNull();
    expect(pairToReplace([pair("old", "Ben", { unpairedMemberIds: [] })], "old", pair("new", "Ben"))).toBeNull();
    expect(pairToReplace([{ ...waiting, kind: "group" }], "old", pair("new", "Ben"))).toBeNull();
    expect(pairToReplace([waiting], "old", pair("old", "Ben"))).toBeNull();
  });
  it("also works after a lost phone, but not for an ordinary change still to be scanned", () => {
    const lost = pair("old", "Ben", { needsRepair: true, updatePendingMemberIds: ["them"] });
    expect(pairToReplace([lost], "old", pair("new", "Ben"))).toEqual({ old: lost, sure: true });
    expect(pairToReplace([pair("old", "Ben", { updatePendingMemberIds: ["them"] })], "old", pair("new", "Ben"))).toBeNull();
  });
  it("is not sure when the picture came from another name", () => {
    expect(pairToReplace([waiting], "old", pair("new", "Benjamin"))?.sure).toBe(false);
  });
});

describe("what a scanned change did", () => {
  const before = { sharedName: "Smiths", periodSeconds: 60 as const, members: waiting.members };
  it("puts people first, then the time", () => {
    const after = { ...before, periodSeconds: 120 as const, backupEpoch: 2, members: [before.members[0], { memberId: "leo", name: "Leo", presetId: "n_4@v1" }] };
    const r = whatChanged(before, after);
    expect(r.changes.map((c) => c.is)).toEqual(["joined", "left", "period"]);
    expect(r.newPhrases).toBe(true);
  });
  it("says nothing changed when nothing did", () => {
    expect(whatChanged(before, before)).toEqual({ changes: [], newPhrases: false });
  });
});
