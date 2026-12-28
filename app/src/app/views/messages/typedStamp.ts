import { parseAsyncSnippet } from "../../../core/otp";
import type { ScopeMeta } from "../../../state/store";
import { verifyAsyncStampAcrossScopes, type AsyncStampLookupResult } from "../../../state/storeHelpers";

export interface TypedStamp {
  name: string;
  /** Digits only, 6 or 8 */
  code: string;
  /** What the message says, wherever it was written */
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const two = (n: number) => String(n).padStart(2, "0");
const sayZone = (min: number) => `${min < 0 ? "-" : "+"}${two(Math.floor(Math.abs(min) / 60))}:${two(Math.abs(min) % 60)}`;

/** Every offset somebody's phone could really be on: the whole hours, and the odd ones in use, summer time included. */
export const ZONES: readonly number[] = [
  ...Array.from({ length: 27 }, (_, i) => (i - 12) * 60),
  -570, -210, -150, 210, 270, 330, 345, 390, 525, 570, 630, 765, 825
];

/** This phone's own offset at that moment, so summer time is right for the day on the message. */
export function zoneHere(s: TypedStamp): number {
  // Zero minus, so that a phone on London time gives 0 and not -0.
  return 0 - new Date(s.year, s.month - 1, s.day, s.hour, s.minute).getTimezoneOffset();
}

export type TypedResult =
  | { status: "matched"; scopeId: string; old: boolean; unix: number; elsewhere: boolean }
  | { status: "own" | "wrong" | "no-key" | "nobody" | "not-a-time" }
  | { status: "future"; unix: number };

/**
 * People leave the time zone out, so work it out. The numbers are made from the exact minute in world time, so only
 * the zone they were really made in can match, and the age that comes out is the true one. Every try goes through
 * the same strict check as a pasted stamp, which refuses anything in the future before looking at the numbers.
 * A lucky guess gains nothing worth having: at most a zone or two can put the time in the last 15 minutes, and a
 * match in any other comes out as old.
 */
export async function checkTyped({
  stamp,
  scopes,
  getScopeSecret,
  nowSec,
  here = zoneHere(stamp)
}: {
  stamp: TypedStamp;
  scopes: ScopeMeta[];
  getScopeSecret: (scopeId: string) => Promise<Uint8Array | null>;
  nowSec: number;
  here?: number;
}): Promise<TypedResult> {
  const known = scopes.filter((s) => s.members.some((m) => m.name.toLowerCase() === stamp.name.toLowerCase()));
  if (known.length === 0) return { status: "nobody" };
  const keys = new Map<string, Uint8Array | null>();
  for (const s of known) keys.set(s.id, await getScopeSecret(s.id));
  if (![...keys.values()].some(Boolean)) return { status: "no-key" };

  const shared = [...new Set(known.map((s) => s.sharedName))];
  let own = false;
  let hereSaid: AsyncStampLookupResult["status"] | null = null;
  let hereUnix = 0;
  for (const zone of [here, ...ZONES.filter((z) => z !== here)]) {
    for (const group of shared) {
      const line = `Family OTP (${group} · ${stamp.name}): ${stamp.code} — ${stamp.year}-${two(stamp.month)}-${two(stamp.day)} ${two(stamp.hour)}:${two(stamp.minute)} ${sayZone(zone)}`;
      const unix = parseAsyncSnippet(line)?.unixSeconds;
      if (unix === undefined) return { status: "not-a-time" };
      const res = await verifyAsyncStampAcrossScopes({ pasted: line, scopes: known, getScopeSecret: async (id) => keys.get(id) ?? null, nowSec });
      if (res.status === "matched") return { status: "matched", scopeId: res.scopeId, old: res.staleWarning, unix, elsewhere: zone !== here };
      if (res.status === "own-code") own = true;
      if (zone === here) {
        hereSaid = res.status;
        hereUnix = unix;
      }
    }
  }
  if (own) return { status: "own" };
  return hereSaid === "future-refused" ? { status: "future", unix: hereUnix } : { status: "wrong" };
}

/**
 * Reads a time like "1520", "15:20", "3:20", "3:20 PM", "12:15 AM", or "12:15pm".
 * Without AM/PM, treats the time as 24-hour clock.
 */
export function readTime(text: string): { hour: number; minute: number } | null {
  const trimmed = text.trim();
  const meridiemMatch = trimmed.match(/^(.*?)\s*([ap])\.?m\.?$/i);
  if (meridiemMatch) {
    const numPart = meridiemMatch[1].replace(/\D/g, "");
    const isPm = meridiemMatch[2].toLowerCase() === "p";
    if (numPart.length < 3 || numPart.length > 4) return null;
    const rawHour = Number(numPart.slice(0, -2));
    const minute = Number(numPart.slice(-2));
    if (rawHour < 1 || rawHour > 12 || minute > 59) return null;
    const hour = isPm ? (rawHour === 12 ? 12 : rawHour + 12) : rawHour === 12 ? 0 : rawHour;
    return { hour, minute };
  }
  const d = trimmed.replace(/\D/g, "");
  if (d.length < 3 || d.length > 4) return null;
  const hour = Number(d.slice(0, -2));
  const minute = Number(d.slice(-2));
  return hour > 23 || minute > 59 ? null : { hour, minute };
}
