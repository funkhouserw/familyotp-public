import { beforeEach, describe, expect, it } from "vitest";
import { REMEMBER_SECONDS, failedLately, forgetEverything, forgetFailure, isLocked, missedLately, refuseEntry, rememberFailure, rememberMiss } from "../failures";

const T0 = 1_800_000_000;

describe("remembering who failed a check", () => {
  beforeEach(forgetEverything);

  it("follows the name into every other entry, however it is typed", () => {
    rememberFailure("Sarah", T0);
    expect(failedLately(" sarah ", T0 + 1)).toBe(true);
    expect(failedLately("SARAH", T0 + 1)).toBe(true);
    expect(failedLately("Sarah J", T0 + 1)).toBe(false);
  });

  it("outlasts any change of code and ends after 15 minutes", () => {
    rememberFailure("Sarah", T0);
    expect(failedLately("Sarah", T0 + 300)).toBe(true);
    expect(failedLately("Sarah", T0 + REMEMBER_SECONDS - 1)).toBe(true);
    expect(failedLately("Sarah", T0 + REMEMBER_SECONDS)).toBe(false);
  });

  it("starts the 15 minutes again on another failure, and survives the clock being put back", () => {
    rememberFailure("Sarah", T0);
    rememberFailure("sarah", T0 + 600);
    expect(failedLately("Sarah", T0 + 1000)).toBe(true);
    expect(failedLately("Sarah", T0 - 5000)).toBe(true);
  });

  it("is cleared by a match for that name only", () => {
    rememberFailure("Sarah", T0);
    rememberFailure("Maya", T0);
    forgetFailure("sarah");
    expect(failedLately("Sarah", T0 + 1)).toBe(false);
    expect(failedLately("Maya", T0 + 1)).toBe(true);
  });

  it("miss, code changes, miss: hang up", () => {
    expect(rememberMiss("Maya", T0)).toBe("one-left");
    expect(failedLately("Maya", T0 + 1)).toBe(false);
    expect(missedLately("Maya", T0 + 130)).toBe(true); // a 2 minute code has turned
    expect(rememberMiss(" maya", T0 + 130)).toBe("hang-up"); // in any group
    expect(failedLately("Maya", T0 + 131)).toBe(true);
  });

  it("forgets a single miss after 15 minutes, or at once on a match", () => {
    rememberMiss("Maya", T0);
    expect(rememberMiss("Maya", T0 + REMEMBER_SECONDS)).toBe("one-left");
    forgetFailure("Maya");
    expect(missedLately("Maya", T0 + REMEMBER_SECONDS)).toBe(false);
    expect(rememberMiss("Maya", T0 + REMEMBER_SECONDS + 1)).toBe("one-left");
  });

  it("leaves one try after a failure, and does not mix people up", () => {
    rememberFailure("Maya", T0);
    expect(rememberMiss("Sarah", T0 + 1)).toBe("one-left");
    expect(rememberMiss("Maya", T0 + 1)).toBe("hang-up");
  });

  it("locks only the entry that failed, only for that code, and a match elsewhere does not unlock it", () => {
    refuseEntry("group:sarah", 7);
    rememberFailure("Sarah", T0);
    forgetFailure("Sarah");
    expect(isLocked("group:sarah", 7, 2)).toBe(true);
    expect(isLocked("pair:sarah", 7, 2)).toBe(false);
    expect(isLocked("group:sarah", 8, 2)).toBe(false);
  });

  it("never opens an entry the store has run out of tries on", () => {
    expect(isLocked("pair:sarah", 7, 0)).toBe(true);
    expect(isLocked("pair:sarah", 7, 1)).toBe(false);
  });
});
