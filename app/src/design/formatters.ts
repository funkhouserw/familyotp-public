/**
 * Display-only UX formatters & search helpers for Family OTP.
 * Zero crypto or storage coupling — safe to import anywhere.
 */

import type { ScopeMeta } from "../state/store";
import type { RefreshPeriod } from "../core/otp";

const NAME_SUFFIXES = new Set(["jr", "jr.", "sr", "sr.", "ii", "iii", "iv", "v", "phd", "md"]);

function firstGrapheme(str: string): string {
  if (!str) return "";
  try {
    const Seg = (Intl as unknown as { Segmenter?: new (loc?: string, opts?: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
    if (Seg) {
      const iter = new Seg(undefined, { granularity: "grapheme" }).segment(str);
      for (const part of iter) {
        return part.segment;
      }
    }
  } catch {
    // Fallback below
  }
  const arr = Array.from(str);
  return arr[0] ?? "";
}

/**
 * Grapheme-safe initials that handle:
 *  - Long hyphenated / compound names
 *  - Suffixes like "Jr", "Sr", "II", "III" (never returns "CI" for "...Montgomery III")
 *  - CJK single-token names ("王秀英" -> "王")
 *  - Emoji-prefixed names ("🦊 Fox" -> "🦊")
 *  - One-letter names ("J" -> "J")
 *  - Leading/trailing/repeated whitespace & lowercase names
 */
export function getInitials(rawName: string): string {
  const cleaned = (rawName ?? "").trim().replace(/\s+/g, " ");
  if (!cleaned) return "?";

  const tokens = cleaned.split(" ").filter(Boolean);
  if (tokens.length === 0) return "?";

  const first = firstGrapheme(tokens[0]);
  // If first token starts with an emoji/non-letter symbol, keep just that grapheme cleanly
  if (/\p{Extended_Pictographic}/u.test(first)) {
    return first;
  }

  // Filter trailing generational/title suffixes, pure punctuation, and parenthetical annotations like "(5)"
  const meaningful = tokens.filter((tok, idx) => {
    if (idx === 0) return true;
    if (/^\(.*\)$/.test(tok)) return false;
    const stripped = tok.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    if (!stripped) return false;
    const low = stripped.toLowerCase();
    if (NAME_SUFFIXES.has(low) || low === "and" || low === "family" || low === "group") {
      return false;
    }
    return true;
  });

  if (meaningful.length === 1) {
    return first.toLocaleUpperCase();
  }

  const last = firstGrapheme(meaningful[meaningful.length - 1]);
  return `${first}${last}`.toLocaleUpperCase();
}

export function formatPeriodLabel(periodSeconds: RefreshPeriod): string {
  switch (periodSeconds) {
    case 30:
      return "30s";
    case 60:
      return "1 min";
    case 120:
      return "2 min";
    case 300:
      return "5 min";
  }
}

export function formatPeriodShort(periodSeconds: RefreshPeriod): string {
  switch (periodSeconds) {
    case 30:
      return "30s";
    case 60:
      return "60s";
    case 120:
      return "2m";
    case 300:
      return "5m";
  }
}

export function formatPeriodDetail(periodSeconds: RefreshPeriod): string {
  switch (periodSeconds) {
    case 30:
      return "Extra fast · Best for experienced adults";
    case 60:
      return "Balanced default · Good for most calls";
    case 120:
      return "Relaxed pace · Great for kids & grandparents";
    case 300:
      return "Unhurried · Easiest to read aloud calmly";
  }
}

export function isKidOrAccessiblePreset(presetId: string): boolean {
  return presetId === "cs_kid_3@v1" || presetId === "s_only_5@v1" || presetId === "c_only_5@v1";
}

export function getLifespanRecommendation(
  presetIds: string[],
  currentPeriod: RefreshPeriod
): { recommended: boolean; message: string; suggestedPeriod: RefreshPeriod } | null {
  const hasKidPreset = presetIds.some(isKidOrAccessiblePreset);
  if (!hasKidPreset) return null;
  if (currentPeriod >= 120) {
    return {
      recommended: true,
      suggestedPeriod: currentPeriod,
      message: `${formatPeriodLabel(currentPeriod)} lifespan gives kids & grandparents calm breathing room before codes change.`
    };
  }
  return {
    recommended: false,
    suggestedPeriod: 120,
    message:
      "Tip: Kids & grandparents often prefer 2 min or 5 min codes so they don't flip mid-sentence on a call."
  };
}

export function getScopeTitle(
  scope: Pick<ScopeMeta, "sharedName" | "localName"> &
    Partial<Pick<ScopeMeta, "kind" | "members" | "myMemberId">>
): string {
  if (scope.localName?.trim()) return scope.localName.trim();
  if (scope.kind === "pair" && scope.members && scope.myMemberId) {
    const other = scope.members.find((m) => m.memberId !== scope.myMemberId);
    if (other?.name?.trim()) return other.name.trim();
  }
  return scope.sharedName;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return `${count} ${count === 1 ? singular : plural ?? `${singular}s`}`;
}

export interface PersonSearchHit {
  key: string;
  scope: ScopeMeta;
  memberId: string;
  memberName: string;
  presetId: string;
  scopeDisplayTitle: string;
  sharedNameDiffers: boolean;
}

export interface ScopeSearchResult {
  matchedScopes: ScopeMeta[];
  personHits: PersonSearchHit[];
}

/**
 * Searches scopes (by local nickname, shared name, folder name) AND individual
 * people inside groups/pairs so overlapping people ("Sarah" in Smiths vs Pair)
 * are surfaced directly for zero-confusion verification.
 */
export function searchScopesAndPeople(
  scopes: ScopeMeta[],
  folders: Array<{ id: string; name: string }>,
  rawQuery: string
): ScopeSearchResult {
  const q = rawQuery.trim().toLocaleLowerCase();
  if (!q) {
    return { matchedScopes: scopes, personHits: [] };
  }

  const folderNameById = new Map(folders.map((f) => [f.id, f.name.toLocaleLowerCase()]));
  const matchedScopes: ScopeMeta[] = [];
  const personHits: PersonSearchHit[] = [];

  for (const scope of scopes) {
    const scopeTitle = getScopeTitle(scope);
    const localMatch = (scope.localName ?? "").toLocaleLowerCase().includes(q);
    const sharedMatch = scope.sharedName.toLocaleLowerCase().includes(q);
    const folderMatch = scope.folderId
      ? (folderNameById.get(scope.folderId) ?? "").includes(q)
      : q === "unfiled";

    let anyMemberMatch = false;
    for (const m of scope.members) {
      if (m.memberId === scope.myMemberId) continue;
      if (m.name.toLocaleLowerCase().includes(q)) {
        anyMemberMatch = true;
        personHits.push({
          key: `${scope.id}:${m.memberId}`,
          scope,
          memberId: m.memberId,
          memberName: m.name,
          presetId: m.presetId,
          scopeDisplayTitle: scopeTitle,
          sharedNameDiffers: Boolean(
            scope.localName && scope.localName.trim() && scope.localName.trim() !== scope.sharedName
          )
        });
      }
    }

    if (localMatch || sharedMatch || folderMatch || anyMemberMatch) {
      matchedScopes.push(scope);
    }
  }

  return { matchedScopes, personHits };
}

export function getSoftAvatarPalette(name: string, isDark: boolean): { bg: string; fg: string } {
  const light = [
    { bg: "#E0ECFF", fg: "#1E40AF" },
    { bg: "#DCF5EC", fg: "#0F5F43" },
    { bg: "#FCEAD9", fg: "#9A4A10" },
    { bg: "#EDE9FE", fg: "#5B21B6" },
    { bg: "#E2F1F8", fg: "#0F5674" },
    { bg: "#F9E6EE", fg: "#9D2B5B" }
  ];
  const dark = [
    { bg: "#1E2E4A", fg: "#93C5FD" },
    { bg: "#153328", fg: "#6EE7B7" },
    { bg: "#3A2616", fg: "#FDBA74" },
    { bg: "#2B2245", fg: "#C4B5FD" },
    { bg: "#16303D", fg: "#7DD3FC" },
    { bg: "#3A1D2C", fg: "#F9A8D4" }
  ];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  const list = isDark ? dark : light;
  return list[hash % list.length];
}
