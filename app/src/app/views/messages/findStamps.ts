import { parseAsyncSnippet, type ParsedAsyncSnippet } from "../../../core/otp";

export interface FoundStamp {
  /** The stamp line exactly as it was in the text, and exactly what the core parser accepted */
  line: string;
  parsed: ParsedAsyncSnippet;
}

/** Where a stamp could end: the time zone, with no more digits running on after it. */
const LINE =
  /^Family OTP \([^\n]+? · [^\n]+?\):\s*[0-9][0-9\s]{4,10}[0-9]\s*[—\-–]\s*\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}\s+[+-]\d{2}:\d{2}(?![\d:])/;

/** Whether any piece of a stamp is in there. Only decides how loudly to suggest copying again; it proves nothing. */
export function hasPartOfStamp(text: string): boolean {
  return /family\s*otp/i.test(text) || /\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(text);
}

/**
 * People paste the whole message, not just the stamp. This only finds where a stamp starts and stops; whether it
 * is one is still decided by the core parser, on that line alone. A broken stamp is never repaired or guessed at.
 */
export function findStamps(text: string): FoundStamp[] {
  const whole = parseAsyncSnippet(text);
  if (whole && text.split("Family OTP (").length === 2) return [{ line: text.trim(), parsed: whole }];
  const starts = [...text.matchAll(/(^|[^A-Za-z0-9_])Family OTP \(/g)].map((m) => m.index + m[1].length);
  const found: FoundStamp[] = [];
  starts.forEach((at, i) => {
    // Never read past the start of the next one, or two halves could be taken for a whole.
    const line = text.slice(at, starts[i + 1]).match(LINE)?.[0];
    const parsed = line ? parseAsyncSnippet(line) : null;
    if (line && parsed && !found.some((f) => f.line === line)) found.push({ line, parsed });
  });
  return found;
}
