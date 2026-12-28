import { describe, expect, it } from "vitest";
import { findStamps, hasPartOfStamp } from "./findStamps";

const A = "Family OTP (Smiths · Sarah): 482 913 — 2026-07-25 15:20 -07:00";
const B = "Family OTP (Just us two · Uncle Sam): 4829 1307 — 2026-07-25 16:05 +05:30";
const lines = (s: string) => findStamps(s).map((f) => f.line);

describe("findStamps", () => {
  it("takes a stamp alone, or out of a whole message", () => {
    expect(lines(A)).toEqual([A]);
    expect(lines(`  ${A}\n`)).toEqual([A]);
    expect(lines(`Hi Grandpa, can you call me?\n${A}`)).toEqual([A]);
    expect(lines(`Can you send $200 (today)? ${A}. Love you 😀\nSent from my phone`)).toEqual([A]);
  });
  it("finds two, once each, in order", () => {
    expect(lines(`one ${B}\ntwo\n${A} ${B}`)).toEqual([B, A]);
    expect(lines(`${A}\n${A}`)).toEqual([A]);
  });
  it("does not accept what the core parser refuses", () => {
    for (const bad of [
      A.replace("482 913", "482 91"),
      A.replace("482 913", "482 9134"),
      A.replace("07-25", "02-31"),
      A.replace("15:20", "25:20"),
      A.replace("-07:00", ""),
      A.replace("Family OTP (", "Family 0TP ("),
      `${A}1`,
      `${A}:00`,
      `x${A}`,
      A.replace("482 913", "482x913")
    ])
      expect(lines(`hello ${bad}`), bad).toEqual([]);
  });
  it("never joins one stamp's name to another's numbers", () => {
    expect(lines(`Family OTP (Smiths · Sarah): soon\n${B}`)).toEqual([B]);
    expect(lines(`Family OTP (Smiths · Sarah\n): 482 913 — 2026-07-25 15:20 -07:00`)).toEqual([]);
  });
});

it("only calls it part of a stamp when a piece of one is there", () => {
  for (const t of ["Family OTP (Smiths · Sar", "482 913 — 2026-07-25 15:18"]) expect(hasPartOfStamp(t)).toBe(true);
  for (const t of ["Hi, my card got stuck, can you send me $200 today?", "Call 555 0199 at 15:18", ""]) expect(hasPartOfStamp(t)).toBe(false);
});
