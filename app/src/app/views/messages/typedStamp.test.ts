import { describe, expect, it } from "vitest";
import { deriveAsyncStamp } from "../../../core/otp";
import { DEMO_IDS, DEMO_SECRETS } from "../../../state/demoSeeds";
import type { ScopeMeta } from "../../../state/store";
import { checkTyped, readTime, type TypedStamp } from "./typedStamp";

const MIN = 60;
const now = Date.UTC(2026, 6, 25, 15, 20, 30) / 1000;
const scope = {
  id: DEMO_IDS.mayaPairScope,
  sharedName: "Just us two",
  kind: "pair",
  myMemberId: DEMO_IDS.grandpaId,
  members: [
    { memberId: DEMO_IDS.grandpaId, name: "Grandpa", presetId: "n_4@v1" },
    { memberId: DEMO_IDS.mayaId, name: "Maya", presetId: "n_4@v1" }
  ]
} as unknown as ScopeMeta;

/** What the message shows when it was written `ago` seconds back on a phone `zone` minutes from London */
function shown(ago: number, zone: number, speakerId: string = DEMO_IDS.mayaId, name = "Maya"): TypedStamp {
  const unixSeconds = now - ago;
  const d = new Date((unixSeconds + zone * 60) * 1000);
  return {
    name,
    code: deriveAsyncStamp({ secret: DEMO_SECRETS.mayaPair, scopeId: scope.id, speakerId, digits: 6, unixSeconds }),
    year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes()
  };
}
const check = (stamp: TypedStamp, here = -420) => checkTyped({ stamp, scopes: [scope], getScopeSecret: async () => DEMO_SECRETS.mayaPair, nowSec: now, here });

describe("checkTyped", () => {
  it("matches in this phone's zone", async () => {
    expect(await check(shown(2 * MIN, -420))).toMatchObject({ status: "matched", old: false, elsewhere: false });
  });
  it("matches from any other zone, with the true age, even when the day differs", async () => {
    for (const z of [540, 345, -150, 840, 0, -720]) {
      const r = await check(shown(2 * MIN, z));
      expect(r, String(z)).toMatchObject({ status: "matched", old: false, elsewhere: true });
      expect(r.status === "matched" && now - r.unix).toBeLessThan(4 * MIN);
    }
  });
  it("still calls an old stamp old, however its time is dressed up", async () => {
    // Made five hours ago here, but written as if it were now: only a zone five hours on fits, and it is still old.
    const old = shown(300 * MIN, -420);
    const r = await check({ ...old, hour: old.hour + 5 });
    expect(r).toMatchObject({ status: "matched", old: true, elsewhere: true });
  });
  it("refuses one wrong number, ten minutes out, and the wrong day", async () => {
    const s = shown(2 * MIN, -420);
    expect((await check({ ...s, code: String((Number(s.code[0]) + 1) % 10) + s.code.slice(1) })).status).toBe("wrong");
    expect((await check({ ...s, minute: s.minute - 10 })).status).toBe("wrong");
    expect((await check({ ...s, day: s.day - 1 })).status).not.toBe("matched");
  });
  it("never matches a stamp for a minute that has not come yet", async () => {
    expect((await check(shown(-30 * MIN, -420))).status).toBe("future");
  });
  it("knows your own stamp, and people it does not have", async () => {
    expect((await check(shown(MIN, -420, DEMO_IDS.grandpaId, "Grandpa"))).status).toBe("own");
    expect((await check({ ...shown(MIN, -420), name: "Bob" })).status).toBe("nobody");
    expect((await check({ ...shown(MIN, -420), month: 2, day: 31 })).status).toBe("not-a-time");
  });
});

it("reads a time however it is typed", () => {
  expect(readTime("1520")).toEqual({ hour: 15, minute: 20 });
  expect(readTime("15:20")).toEqual({ hour: 15, minute: 20 });
  expect(readTime("3:20")).toEqual({ hour: 3, minute: 20 });
  expect(readTime("3:20 PM")).toEqual({ hour: 15, minute: 20 });
  expect(readTime("3:20pm")).toEqual({ hour: 15, minute: 20 });
  expect(readTime("12:15 AM")).toEqual({ hour: 0, minute: 15 });
  expect(readTime("12:15 PM")).toEqual({ hour: 12, minute: 15 });
  expect(readTime("9:05 a.m.")).toEqual({ hour: 9, minute: 5 });
  for (const bad of ["", "15", "2560", "1275", "0:20 PM", "13:20 PM"]) expect(readTime(bad)).toBeNull();
});
