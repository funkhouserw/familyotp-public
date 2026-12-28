import { describe, expect, it } from "vitest";
import {
  formatPeriodLabel,
  getInitials,
  getLifespanRecommendation,
  pluralize,
  searchScopesAndPeople
} from "../formatters";
import { validateImportedMetadata } from "../../state/storeHelpers";
import { EMPTY_METADATA, type StoredMetadata } from "../../storage/vault";

describe("formatters", () => {
  it("computes grapheme-safe initials across edge-case names", () => {
    expect(getInitials("Sarah Smith")).toBe("SS");
    expect(getInitials("Christopher Alexander Montgomery III")).toBe("CM");
    expect(getInitials("Aleksandra Wiśniewska-Kowalczyk")).toBe("AW");
    expect(getInitials("Ólafur Darri Ólafsson")).toBe("ÓÓ");
    expect(getInitials("Đặng Thị Ngọc Hân")).toBe("ĐH");
    expect(getInitials("王秀英")).toBe("王");
    expect(getInitials("🦊 Fox")).toBe("🦊");
    expect(getInitials("J")).toBe("J");
    expect(getInitials("Maya (5)")).toBe("M");
    expect(getInitials("Aleksandra Wiśniewska-Kowalczyk & Family")).toBe("AW");
    expect(getInitials("  dana  ")).toBe("D");
    expect(getInitials("")).toBe("?");
  });

  it("pluralizes cleanly", () => {
    expect(pluralize(0, "member")).toBe("0 members");
    expect(pluralize(1, "member")).toBe("1 member");
    expect(pluralize(4, "member")).toBe("4 members");
    expect(pluralize(1, "person", "people")).toBe("1 person");
    expect(pluralize(3, "person", "people")).toBe("3 people");
  });

  it("recommends longer OTP lifespans for kid/accessible presets", () => {
    expect(formatPeriodLabel(120)).toBe("2 min");
    const rush = getLifespanRecommendation(["cs_kid_3@v1"], 60);
    expect(rush?.recommended).toBe(false);
    expect(rush?.suggestedPeriod).toBe(120);

    const calm = getLifespanRecommendation(["cs_kid_3@v1"], 120);
    expect(calm?.recommended).toBe(true);

    expect(getLifespanRecommendation(["n_6@v1"], 60)).toBeNull();
  });

  it("finds overlapping people across groups and pairs", () => {
    const scopes: StoredMetadata["scopes"] = [
      {
        id: "s1",
        kind: "group",
        sharedName: "Smiths",
        localName: "My People",
        folderId: "f1",
        pinned: true,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: "me",
        avatarBg: "#0A66FF",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: "me", name: "Grandpa", presetId: "n_4@v1" },
          { memberId: "sarah", name: "Sarah", presetId: "n_6@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: "s2",
        kind: "pair",
        sharedName: "Just us two",
        localName: "Sarah (1-on-1)",
        folderId: "f1",
        pinned: false,
        periodSeconds: 120,
        revision: 1,
        isAdmin: true,
        myMemberId: "me",
        avatarBg: "#0D6E5B",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: "me", name: "Grandpa", presetId: "n_4@v1" },
          { memberId: "sarah2", name: "Sarah", presetId: "w_2@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      }
    ];

    const res = searchScopesAndPeople(scopes, [{ id: "f1", name: "Family" }], "sarah");
    expect(res.matchedScopes).toHaveLength(2);
    expect(res.personHits).toHaveLength(2);
    expect(res.personHits[0].scopeDisplayTitle).toBe("My People");
    expect(res.personHits[0].sharedNameDiffers).toBe(true);
    expect(res.personHits[1].scopeDisplayTitle).toBe("Sarah (1-on-1)");
  });

  it("validates optional styleDirection and appearance metadata", () => {
    expect(
      validateImportedMetadata({
        ...EMPTY_METADATA,
        styleDirection: "tactile",
        appearance: "dark"
      })
    ).toBe(true);
    expect(
      validateImportedMetadata({
        ...EMPTY_METADATA,
        styleDirection: "neon-slop"
      })
    ).toBe(false);
    expect(
      validateImportedMetadata({
        ...EMPTY_METADATA,
        appearance: "rainbow"
      })
    ).toBe(false);
  });

  it("searchScopesAndPeople handles empty query, folders, unfiled, and excludes self", () => {
    const scopes: StoredMetadata["scopes"] = [
      {
        id: "p1",
        kind: "pair",
        sharedName: "Just us two",
        folderId: null,
        pinned: false,
        periodSeconds: 60,
        revision: 1,
        isAdmin: true,
        myMemberId: "me",
        avatarBg: "#0A66FF",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: "me", name: "Alex", presetId: "n_6@v1" },
          { memberId: "mom1", name: "Mom", presetId: "n_6@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      },
      {
        id: "p2",
        kind: "pair",
        sharedName: "Just us two",
        folderId: "f1",
        pinned: false,
        periodSeconds: 120,
        revision: 1,
        isAdmin: true,
        myMemberId: "me",
        avatarBg: "#0D6E5B",
        needsRepair: false,
        updatePendingMemberIds: [],
        members: [
          { memberId: "me", name: "Alex", presetId: "n_6@v1" },
          { memberId: "mom2", name: "Mom", presetId: "w_2@v1" }
        ],
        backupBurnedMySlots: [],
        backupBurnedTheirSlots: []
      }
    ];
    const folders = [{ id: "f1", name: "Family" }];
    // Empty query returns all scopes and no direct person hits
    const empty = searchScopesAndPeople(scopes, folders, "   ");
    expect(empty.matchedScopes).toHaveLength(2);
    expect(empty.personHits).toHaveLength(0);
    // Searching own name never produces a self-check hit
    const selfRes = searchScopesAndPeople(scopes, folders, "alex");
    expect(selfRes.personHits).toHaveLength(0);
    // Folder name match
    const folderRes = searchScopesAndPeople(scopes, folders, "family");
    expect(folderRes.matchedScopes.map((s) => s.id)).toEqual(["p2"]);
    // Duplicate pairs both appear in personHits
    const momRes = searchScopesAndPeople(scopes, folders, "mom");
    expect(momRes.personHits).toHaveLength(2);
  });
});
