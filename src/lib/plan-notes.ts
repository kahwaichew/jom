import type { Plan } from "@/lib/domain/schemas";

const DAY_PREFIX = /^Day (\d+):\s*/;

/**
 * Splits a plan's notes for the plan page: each day shows only its own notes,
 * and trip-wide notes are shown once. Older plans and the fallback planner
 * write day notes as "Day 2: ..." in the trip list; those move to their day.
 */
export function splitNotes(plan: Plan): { byDay: Map<number, string[]>; trip: string[] } {
  const byDay = new Map<number, string[]>(plan.days.map((d) => [d.day, [...(d.notes ?? [])]]));
  const trip: string[] = [];
  for (const w of plan.warnings) {
    const m = w.match(DAY_PREFIX);
    const list = m ? byDay.get(Number(m[1])) : undefined;
    if (list) list.push(w.replace(DAY_PREFIX, ""));
    else trip.push(w);
  }
  return { byDay, trip };
}
