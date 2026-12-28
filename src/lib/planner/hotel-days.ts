import type { Plan, StaySuggestion, Ticket } from "@/lib/domain/schemas";
import { estimateTravel } from "@/lib/maps/geo";
import { toHHMM, toMin } from "./time";

/** Day N's night is the one after Day N. The last day has none: the traveller goes home (a one-day trip still gets one). */
export const tripNights = (plan: Pick<Plan, "days">): number[] => plan.days.map((d) => d.day).slice(0, Math.max(1, plan.days.length - 1));

/** Where the traveller sleeps on a night: a booking wins over a suggestion for the same night. */
export function stayOfNight(plan: Pick<Plan, "stays">, night: number): StaySuggestion | undefined {
  const there = plan.stays.filter((s) => s.days.includes(night));
  return there.find((s) => s.booked) ?? there[0];
}

/** Nights in a row with no booked hotel, around this day's. Empty when its night is booked, and on the last day, which has no night. */
export function openNightsAround(plan: Pick<Plan, "days" | "stays">, day: number): number[] {
  return runs(tripNights(plan).filter((n) => !stayOfNight(plan, n)?.booked)).find((r) => r.includes(day)) ?? [];
}

/** The stays still to book: suggestions with only their open nights, one entry per run of nights in a row. */
export function staysToBook(plan: Pick<Plan, "days" | "stays">): StaySuggestion[] {
  const open = tripNights(plan).filter((n) => !stayOfNight(plan, n)?.booked);
  return plan.stays
    .filter((s) => !s.booked)
    .flatMap((s) => runs(s.days.filter((d) => open.includes(d))).map((days) => ({ ...s, days })))
    .sort((a, b) => a.days[0] - b.days[0]);
}

function runs(days: number[]): number[][] {
  const out: number[][] = [];
  for (const d of [...days].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === d - 1) last.push(d);
    else out.push([d]);
  }
  return out;
}

export type HotelTime = { at: string; hotel: string };

/**
 * When to leave a booked hotel in the morning and when the traveller is back
 * at night, from the day's own times and travel minutes. Rounded to 5 minutes,
 * earlier for leaving and later for coming back. Left out when:
 * - the hotel for that end of the day isn't booked,
 * - the day starts or ends with a check-in or check-out, which has its own card,
 * - a booked train or flight comes before the first stop or after the last one,
 *   because the hotel is then not where the traveller goes from or to.
 */
export function hotelTimes(plan: Pick<Plan, "days" | "stays">, day: number, tickets: Pick<Ticket, "departAt">[] = []): { leave?: HotelTime; back?: HotelTime } {
  const d = plan.days.find((x) => x.day === day);
  if (!d || d.stops.length === 0) return {};
  const first = d.stops[0];
  const last = d.stops[d.stops.length - 1];
  const departs = tickets.filter((t) => t.departAt.slice(0, 10) === d.date).map((t) => t.departAt.slice(11));
  const from = stayOfNight(plan, day - 1);
  const to = tripNights(plan).includes(day) ? stayOfNight(plan, day) : undefined;
  const out: { leave?: HotelTime; back?: HotelTime } = {};
  if (from?.booked && first.kind !== "stay" && !departs.some((t) => t <= first.start)) {
    const travel = first.travelMin ?? estimateTravel(from.center, first.place.location).minutes;
    out.leave = { at: toHHMM(Math.floor((toMin(first.start) - travel) / 5) * 5), hotel: from.areaName };
  }
  if (to?.booked && last.kind !== "stay" && !departs.some((t) => t > last.start)) {
    // Plans leave the way back out when it is 0 or unknown: use a rough estimate.
    const travel = d.returnMin ?? estimateTravel(last.place.location, to.center).minutes;
    out.back = { at: toHHMM(Math.ceil((toMin(last.end) + travel) / 5) * 5), hotel: to.areaName };
  }
  return out;
}
