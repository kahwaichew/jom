import type { Plan } from "@/lib/domain/schemas";
import type { Spot } from "./types";

export type SpotRow = { spot: Spot; inPlan: boolean; days: number[] };
export type SpotList = { dayTrips: SpotRow[]; spots: SpotRow[]; food: SpotRow[]; planned: number };

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The Spots tab: every candidate in the city's pool, ticked when the plan
 * visits it. Plan visits that are not in the pool (older plans, starter lists)
 * are added as ticked rows, so the list always covers the whole plan.
 * Ticked rows come first within each group.
 */
export function spotListModel(pool: Spot[], plan: Plan | null): SpotList {
  // Meals count when they are a place from the pool (a famous place to eat); other meals are not listed.
  const stops = (plan?.days ?? []).flatMap((d) => d.stops.map((s) => ({ day: d.day, place: s.place, kind: s.kind })));
  const rows: SpotRow[] = pool.map((spot) => ({ spot, inPlan: false, days: [] }));

  const matches = (r: SpotRow, place: Spot["place"]) =>
    r.spot.place.providerPlaceId === place.providerPlaceId || norm(r.spot.place.name) === norm(place.name);
  for (const v of stops) {
    const row = rows.find((r) => matches(r, v.place));
    if (!row && v.kind === "meal") continue;
    if (!row) {
      rows.push({ spot: { kind: "spot", place: v.place, why: "", source: "search" }, inPlan: true, days: [v.day] });
      continue;
    }
    row.inPlan = true;
    if (!row.days.includes(v.day)) row.days.push(v.day);
  }

  const byPlanFirst = (a: SpotRow, b: SpotRow) => Number(b.inPlan) - Number(a.inPlan);
  return {
    dayTrips: rows.filter((r) => r.spot.kind === "day_trip").sort(byPlanFirst),
    spots: rows.filter((r) => r.spot.kind === "spot" && r.spot.place.category !== "food").sort(byPlanFirst),
    food: rows.filter((r) => r.spot.kind === "spot" && r.spot.place.category === "food").sort(byPlanFirst),
    planned: rows.filter((r) => r.inPlan).length,
  };
}
