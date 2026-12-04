import { addDays } from "./format";

/** Monday of the week containing the date. */
export function weekOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const dow = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((dow + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function weeksBetween(a: string, b: string): string[] {
  const out: string[] = [];
  let w = weekOf(a);
  const end = weekOf(b);
  while (w <= end && out.length < 520) {
    out.push(w);
    w = addDays(w, 7);
  }
  return out;
}

/** Weeks a study occupies: from the week of its start to the week of its finish. */
export function studyWeeks(start: string | null, finish: string | null): string[] {
  if (!start) return [];
  return weeksBetween(start, finish && finish >= start ? finish : start);
}
