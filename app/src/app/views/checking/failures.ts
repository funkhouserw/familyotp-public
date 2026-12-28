/**
 * Who has just failed a check. Someone who cannot say the right code will offer another one ("try my other
 * code") or ask for time ("wait a minute and try again"), so a failure follows the name into every group and
 * past the change of code. Memory only: it never touches the vault, and it only ever adds a question.
 * The store's own limit on tries is separate and always applies.
 */
export const REMEMBER_SECONDS = 15 * 60;

const failedAt = new Map<string, number>();
/** Any answer that did not match, even the first. Otherwise one miss for every new code would go on for ever. */
const missedAt = new Map<string, number>();
/** The code each entry was turned down on, for answers the store does not count, such as spoken words */
const refusedOn = new Map<string, number>();

type PersistFn = (snapshot: { recentFailures: Record<string, number>; recentMisses: Record<string, number> }) => void;
let persistHook: PersistFn | null = null;

export function setFailurePersistence(fn: PersistFn | null): void {
  persistHook = fn;
}

export function hydrateFailures(
  recentFailures?: Record<string, number>,
  recentMisses?: Record<string, number>
): void {
  failedAt.clear();
  missedAt.clear();
  if (recentFailures) {
    for (const [k, v] of Object.entries(recentFailures)) {
      if (typeof v === "number" && Number.isFinite(v)) failedAt.set(k, v);
    }
  }
  if (recentMisses) {
    for (const [k, v] of Object.entries(recentMisses)) {
      if (typeof v === "number" && Number.isFinite(v)) missedAt.set(k, v);
    }
  }
}

export function exportFailures(nowSec: number): {
  recentFailures: Record<string, number>;
  recentMisses: Record<string, number>;
} {
  const recentFailures: Record<string, number> = {};
  for (const [k, v] of failedAt.entries()) {
    if (isRecent(v, nowSec)) recentFailures[k] = v;
  }
  const recentMisses: Record<string, number> = {};
  for (const [k, v] of missedAt.entries()) {
    if (isRecent(v, nowSec)) recentMisses[k] = v;
  }
  return { recentFailures, recentMisses };
}

function notifyPersist(nowSec: number): void {
  if (!persistHook) return;
  persistHook(exportFailures(nowSec));
}

const keyFor = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function rememberFailure(name: string, nowSec: number, personId?: string): void {
  failedAt.set(keyFor(name), nowSec);
  missedAt.set(keyFor(name), nowSec);
  if (personId) {
    failedAt.set(`id:${personId}`, nowSec);
    missedAt.set(`id:${personId}`, nowSec);
  }
  notifyPersist(nowSec);
}

export function failedLately(name: string, nowSec: number, personId?: string): boolean {
  if (personId && isRecent(failedAt.get(`id:${personId}`), nowSec)) return true;
  return isRecent(failedAt.get(keyFor(name)), nowSec);
}

/** They have used up their one miss, whatever the code or the group it was on: one try left. */
export function missedLately(name: string, nowSec: number, personId?: string): boolean {
  if (personId && isRecent(missedAt.get(`id:${personId}`), nowSec)) return true;
  return isRecent(missedAt.get(keyFor(name)), nowSec);
}

/** Notes a miss and says what it means. The second one within the time is a failure. */
export function rememberMiss(name: string, nowSec: number, personId?: string): "one-left" | "hang-up" {
  if (missedLately(name, nowSec, personId)) {
    rememberFailure(name, nowSec, personId);
    return "hang-up";
  }
  missedAt.set(keyFor(name), nowSec);
  if (personId) missedAt.set(`id:${personId}`, nowSec);
  notifyPersist(nowSec);
  return "one-left";
}

function isRecent(at: number | undefined, nowSec: number): boolean {
  // A clock that has been put back does not make anyone forget.
  return at !== undefined && nowSec - at < REMEMBER_SECONDS;
}

/** Only a match does this. Saying "I called them myself" does not. */
export function forgetFailure(name: string, personId?: string): void {
  failedAt.delete(keyFor(name));
  missedAt.delete(keyFor(name));
  if (personId) {
    failedAt.delete(`id:${personId}`);
    missedAt.delete(`id:${personId}`);
  }
  notifyPersist(Math.floor(Date.now() / 1000));
}

export function refuseEntry(entry: string, turn: number): void {
  refusedOn.set(entry, turn);
}

/** No more checks on this entry until its code changes */
export function isLocked(entry: string, turn: number, triesLeft: number): boolean {
  return triesLeft <= 0 || refusedOn.get(entry) === turn;
}

/** For tests */
export function forgetEverything(): void {
  failedAt.clear();
  missedAt.clear();
  refusedOn.clear();
}
