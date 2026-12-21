import { legsFromItinerary, type TripDay, type TripLeg } from "@/lib/domain/schemas";
import { coverageFor, type CoverageInfo } from "@/lib/maps/coverage";

/** A day of the outline being edited, with a stable key for React. */
export type DayDraft = TripDay & { key: number };

let nextKey = 1;
export const newKey = () => nextKey++;

export const blankDay = (sleepIn: TripDay["sleepIn"] = null): DayDraft => ({
  key: newKey(),
  sleepIn,
  kind: "auto",
  goingTo: [],
  passingThrough: [],
  getAround: "any",
  note: "",
});

/**
 * Start from scratch: the places in the order given, the days shared out
 * evenly (earlier places get the extra day). Every day stays "Jom decides"
 * apart from where the traveller sleeps, which they can change on each day.
 */
export function splitDays(places: { city: string; country: string }[], total: number): DayDraft[] {
  if (places.length === 0) return Array.from({ length: total }, () => blankDay());
  const used = places.slice(0, Math.max(1, Math.min(places.length, total)));
  return used.flatMap((p, i) => {
    const n = Math.floor(total / used.length) + (i < total % used.length ? 1 : 0);
    return Array.from({ length: n }, () => blankDay({ city: p.city, country: p.country }));
  });
}

/** What stops the outline from being planned, in the traveller's words. Empty when it is fine. */
export function outlineProblems(days: TripDay[], coverage: CoverageInfo, maxDays: number, maxDaysLabel: string): string[] {
  const out: string[] = [];
  if (days.length === 0) out.push("Add at least one day.");
  if (days.length > maxDays) out.push(`The trip is ${days.length} days. ${maxDaysLabel} days.`);
  const legs = legsFromItinerary(days);
  if (days.length && !legs) out.push("Say where you sleep on at least one day, so Jom knows where the trip is.");
  if (legs && legs.length > 5) out.push("Jom plans up to 5 stays in different cities in one trip. Merge some nights, or split the trip in two.");
  for (const city of uncoveredCities(legs ?? [], coverage)) out.push(`Jom can't plan ${city} yet.`);
  return out;
}

const uncoveredCities = (legs: TripLeg[], coverage: CoverageInfo) => [...new Set(legs.filter((l) => coverageFor(l.city, l.country, coverage) === "none").map((l) => l.city))];

/** The outline as trip preferences: where, how long and the legs, ready for createTrip. */
export function outlineToTrip(days: DayDraft[]) {
  const itinerary: TripDay[] = days.map(withoutKey);
  const legs = legsFromItinerary(itinerary) ?? [];
  return {
    city: legs[0]?.city ?? "",
    country: legs[0]?.country ?? "",
    days: itinerary.length,
    legs: legs.length > 1 ? legs : [],
    itinerary,
  };
}

/** Drops the React key from a draft. */
export function withoutKey<T extends { key: number }>({ key, ...rest }: T): Omit<T, "key"> {
  void key;
  return rest;
}
