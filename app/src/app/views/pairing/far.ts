import type { LivePresetId } from "../../../core/otp";
import type { ScopeMeta } from "../../../state/store";
import type { AppRoute } from "../types";

/** No codes can match yet: the other phone never joined, or its old codes were stopped here after a lost phone. Either can be set up from far away. */
export function isWaitingPair(scope: ScopeMeta): boolean {
  if (scope.kind !== "pair") return false;
  return scope.members.some(
    (m) =>
      m.memberId !== scope.myMemberId &&
      (scope.unpairedMemberIds?.includes(m.memberId) || (scope.needsRepair && scope.updatePendingMemberIds?.includes(m.memberId)))
  );
}

/** Pair far apart with someone who is already on the list. The waiting pair goes once the new one is saved. */
export function farAwayRoute(scope: ScopeMeta): AppRoute {
  const me = scope.members.find((m) => m.memberId === scope.myMemberId);
  const them = scope.members.find((m) => m.memberId !== scope.myMemberId);
  return {
    name: "remote-swap",
    replaces: scope.id,
    prefill: {
      myName: me?.name,
      peerName: them?.name,
      myPresetId: me?.presetId as LivePresetId | undefined,
      theirPresetId: them?.presetId as LivePresetId | undefined,
      periodSeconds: scope.periodSeconds
    }
  };
}

const plain = (s: string) => s.trim().toLowerCase();

/** The pair a finished swap may take the place of, looked up fresh. `sure` is false when they gave a different name. */
export function pairToReplace(scopes: ScopeMeta[], replaces: string | undefined, saved: ScopeMeta): { old: ScopeMeta; sure: boolean } | null {
  const old = scopes.find((s) => s.id === replaces && s.id !== saved.id);
  if (!old || !isWaitingPair(old)) return null;
  const other = (s: ScopeMeta) => s.members.find((m) => m.memberId !== s.myMemberId)?.name ?? "";
  return { old, sure: plain(other(old)) === plain(other(saved)) };
}
