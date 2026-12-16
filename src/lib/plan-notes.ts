import type { Plan } from "@/lib/domain/schemas";

const DAY_PREFIX = /^Day (\d+):\s*/;

const ANY_DAY = /\bDay (\d+)\b/g;
/** Lower case without accents, so "Hải Vân Pass" matches "Hai Van Pass". */
export const fold = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Ways a note may name a place: its full name, its local name, and its first two words ("Lang Co" for "Lang Co Beach"). */
function aliases(name: string, localName?: string): string[] {
  const out = new Set<string>();
  for (const n of [name, localName]) {
    const f = n ? fold(n) : "";
    if (f.length >= 3) out.add(f);
  }
  const words = fold(name).split(" ");
  if (words.length >= 3) {
    const two = words.slice(0, 2).join(" ");
    if (two.length >= 5) out.add(two);
  }
  return [...out];
}

/**
 * Splits a plan's notes for the plan page: each day shows only its own notes,
 * and trip-wide notes are shown once. Older plans and the fallback planner
 * write day notes as "Day 2: ..." in the trip list; those move to their day.
 * A trip note that names a stop of the plan (or one day, "on Day 3") also
 * moves to that stop's day: Ba Na Hills tips show under the day of Ba Na Hills.
 */
export function splitNotes(plan: Plan): { byDay: Map<number, string[]>; trip: string[] } {
  const byDay = new Map<number, string[]>(plan.days.map((d) => [d.day, [...(d.notes ?? [])]]));
  const trip: string[] = [];
  const names = plan.days.flatMap((d) => d.stops.flatMap((s) => aliases(s.place.name, s.place.localName).map((name) => ({ day: d.day, name }))));
  const add = (day: number, note: string) => {
    const list = byDay.get(day);
    if (list && !list.includes(note)) list.push(note);
  };
  for (const w of plan.warnings) {
    const prefix = w.match(DAY_PREFIX);
    if (prefix && byDay.has(Number(prefix[1]))) {
      add(Number(prefix[1]), w.replace(DAY_PREFIX, ""));
      continue;
    }
    const text = ` ${fold(w)} `;
    const days = new Set(names.filter((n) => text.includes(` ${n.name} `)).map((n) => n.day));
    if (days.size === 0) {
      const mentioned = new Set([...w.matchAll(ANY_DAY)].map((m) => Number(m[1])).filter((d) => byDay.has(d)));
      if (mentioned.size === 1) mentioned.forEach((d) => days.add(d));
    }
    if (days.size > 0) days.forEach((d) => add(d, w));
    else trip.push(w);
  }
  return { byDay, trip };
}

/** The plan with notes moved to their days, as stored: warnings keep only whole-trip notes. */
export function placeNotes(plan: Plan): Plan {
  const { byDay, trip } = splitNotes(plan);
  return { ...plan, days: plan.days.map((d) => ({ ...d, notes: byDay.get(d.day) ?? d.notes })), warnings: trip };
}
