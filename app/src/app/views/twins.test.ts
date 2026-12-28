import { expect, it } from "vitest";
import type { ScopeMeta } from "../../state/store";
import { lookFor, pairFigure } from "./twins";

const pair = (id: string, name: string) =>
  ({ id, kind: "pair", myMemberId: "me", members: [{ memberId: "me", name: "Alex" }, { memberId: `${id}-them`, name }] }) as unknown as ScopeMeta;

it("gives a second person of the same name their own figure, and nobody else", () => {
  const all = [pair("a", "Sarah"), pair("b", "sarah "), pair("c", "Maya")];
  expect(all.map((s) => pairFigure(s, all))).toEqual(["Sarah", "sarah b", "Maya"]);
  expect(lookFor("a", all)).toBeNull();
  expect(lookFor("b", all)).toEqual({ name: "sarah", seed: "sarah b" });
  expect(lookFor(undefined, all)).toBeNull();
});
