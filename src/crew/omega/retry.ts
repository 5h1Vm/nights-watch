// Which open files get another try. No limit by default: the crew keeps trying until the closing check.
export type Finding = { rule?: string };
export type Plan = { open: Map<string, Finding[]>; attempts: Record<string, number>; cap: number; closing: boolean };

/** A leaked key stays leaked after any code change, so one retry is enough. A person has to replace it. */
const needsPerson = (f: Finding[]) => f.length > 0 && f.every((x) => String(x.rule).startsWith("secrets:"));

export function filesToRetry({ open, attempts, cap, closing }: Plan): string[] {
  if (closing) return [];
  return [...open].filter(([file, f]) => {
    const tried = attempts[file] ?? 0;
    return needsPerson(f) ? tried < 1 : cap <= 0 || tried < cap;
  }).map(([file]) => file);
}

/** The end of the shift belongs to the app tests and the last scan: 15% of it, at most an hour. */
export const closingMs = (hours: number) => Math.min(3_600_000, hours * 3_600_000 * 0.15);
