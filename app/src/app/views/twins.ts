import type { ScopeMeta } from "../../state/store";

/**
 * Figures are drawn from names, so two people both called Sarah would look the same. The first one paired keeps the
 * plain figure and later ones get their own, on every screen of this phone. A Sarah in a group is taken to be the
 * Sarah you already know.
 */
export function pairFigure(scope: ScopeMeta, all: ScopeMeta[]): string {
  const nameOf = (s: ScopeMeta) => s.members.find((m) => m.memberId !== s.myMemberId)?.name.trim() ?? "";
  const name = nameOf(scope);
  const first = all.find((s) => s.kind === "pair" && nameOf(s).toLocaleLowerCase() === name.toLocaleLowerCase());
  return !first || first.id === scope.id ? name : `${name} ${scope.id}`;
}

/** Whose figure differs from their name while this pair is open, if anyone's. */
export function lookFor(scopeId: string | undefined, all: ScopeMeta[]): { name: string; seed: string } | null {
  const scope = all.find((s) => s.id === scopeId);
  if (!scope || scope.kind !== "pair") return null;
  const name = scope.members.find((m) => m.memberId !== scope.myMemberId)?.name.trim() ?? "";
  const seed = pairFigure(scope, all);
  return seed === name ? null : { name, seed };
}
