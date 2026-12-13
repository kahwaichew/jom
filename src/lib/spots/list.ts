import type { Plan } from "@/lib/domain/schemas";
import type { Spot } from "./types";

export type SpotRow = { spot: Spot; inPlan: boolean; days: number[] };
export type SpotList = { dayTrips: SpotRow[]; spots: SpotRow[]; planned: number };

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * The Spots tab: every candidate in the city's pool, ticked when the plan
 * visits it. Plan visits that are not in the pool (older plans, starter lists)
 * are added as ticked rows, so the list always covers the whole plan.
 * Ticked rows come first within each group.
 */
export function spotListModel(pool: Spot[], plan: Plan | null): SpotList {
  const visits = (plan?.days ?? []).flatMap((d) => d.stops.filter((s) => s.kind === "visit").map((s) => ({ day: d.day, place: s.place })));
  const rows: SpotRow[] = pool.map((spot) => ({ spot, inPlan: false, days: [] }));

  const matches = (r: SpotRow, place: Spot["place"]) =>
    r.spot.place.providerPlaceId === place.providerPlaceId || norm(r.spot.place.name) === norm(place.name);
  for (const v of visits) {
    const row = rows.find((r) => matches(r, v.place));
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
    spots: rows.filter((r) => r.spot.kind === "spot").sort(byPlanFirst),
    planned: rows.filter((r) => r.inPlan).length,
  };
}
