import type { InsideStep } from "@/lib/domain/schemas";
import { toMin } from "./time";

/** A visit this long needs its steps inside: what to see in which order, and where to eat. */
export const LONG_VISIT_MIN = 180;
/** A meal from here on is dinner. Early, for elders, small children and long drives back. */
const DINNER_FROM = 16 * 60 + 30;
const MAX_STEPS = 8;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "9:00" -> "09:00"; anything unreadable stays as it is. */
export function hhmm(t: string): string {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : t;
}

type StopTimes = { kind: string; start: string; end: string; inside?: InsideStep[] };

/** The steps inside a visit, in order. A step without a name, or at a time the traveller is not there, is left out. */
export function insideOf(s: StopTimes): InsideStep[] | undefined {
  if (s.kind !== "visit") return undefined;
  const [from, to] = [hhmm(s.start), hhmm(s.end)];
  const steps = (s.inside ?? [])
    .map((x) => ({ ...x, start: hhmm(x.start), name: x.name.trim(), note: x.note.trim() }))
    .filter((x) => x.name && HHMM.test(x.start) && x.start >= from && x.start <= to)
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, MAX_STEPS);
  return steps.length ? steps : undefined;
}

/** Whether the day has dinner: a meal stop in the evening, or a meal inside a visit (a theme park, a night market). */
export function hasDinner(stops: StopTimes[]): boolean {
  const evening = (t: string) => HHMM.test(hhmm(t)) && toMin(hhmm(t)) >= DINNER_FROM;
  return stops.some((s) => (s.kind === "meal" && evening(s.start)) || insideOf(s)?.some((x) => x.kind === "eat" && evening(x.start)));
}

/** A visit that fills hours of the day with nothing said about what to do there. */
export const lacksSteps = (s: StopTimes) => s.kind === "visit" && toMin(s.end) - toMin(s.start) >= LONG_VISIT_MIN && !insideOf(s);
