import type { RefreshPeriod } from "../../../core/otp";

export interface Snapshot {
  sharedName: string;
  periodSeconds: RefreshPeriod;
  backupEpoch?: number;
  members: Array<{ memberId: string; name: string; presetId: string }>;
}

export type Change =
  | { is: "joined" | "left"; names: string[] }
  | { is: "period"; from: RefreshPeriod; to: RefreshPeriod }
  | { is: "group-name"; from: string; to: string }
  | { is: "renamed"; from: string; to: string }
  | { is: "says"; memberId: string; name: string; presetId: string };

/** What a scanned update did, most important first. Backup phrases are separate: they need doing something about. */
export function whatChanged(before: Snapshot, after: Snapshot): { changes: Change[]; newPhrases: boolean } {
  const was = new Map(before.members.map((m) => [m.memberId, m]));
  const now = new Set(after.members.map((m) => m.memberId));
  const joined = after.members.filter((m) => !was.has(m.memberId)).map((m) => m.name);
  const left = before.members.filter((m) => !now.has(m.memberId)).map((m) => m.name);
  const changes: Change[] = [];
  if (joined.length) changes.push({ is: "joined", names: joined });
  if (left.length) changes.push({ is: "left", names: left });
  if (before.periodSeconds !== after.periodSeconds) changes.push({ is: "period", from: before.periodSeconds, to: after.periodSeconds });
  if (before.sharedName !== after.sharedName) changes.push({ is: "group-name", from: before.sharedName, to: after.sharedName });
  for (const m of after.members) {
    const old = was.get(m.memberId);
    if (!old) continue;
    if (old.name !== m.name) changes.push({ is: "renamed", from: old.name, to: m.name });
    if (old.presetId !== m.presetId) changes.push({ is: "says", memberId: m.memberId, name: m.name, presetId: m.presetId });
  }
  return { changes, newPhrases: (before.backupEpoch ?? 1) !== (after.backupEpoch ?? 1) };
}
