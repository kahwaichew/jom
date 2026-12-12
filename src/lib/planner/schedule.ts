import type { LatLng, Place, PlanStop, StopOrigin, TripPreferences } from "@/lib/domain/schemas";
import { centroid, estimateTravel, haversineM } from "@/lib/maps/geo";
import type { TripNeeds } from "./needs";
import { scorePlace } from "./rank";
import { addDays, toHHMM, toMin } from "./time";

export type Candidate = { place: Place; origin: StopOrigin };

export type ScheduledDay = { day: number; date: string; stops: PlanStop[] };

const isFullDay = (p: Place) => p.tags.includes("full-day") || (p.durationMin ?? 0) >= 300;

/**
 * Splits visits into `k` geographic groups of near-equal size so each day stays
 * in one part of the city. A small balanced k-means: farthest-point seeds,
 * capacity-limited assignment ordered by regret, a few refinement rounds.
 */
export function clusterIntoDays<T extends { location: LatLng }>(items: T[], k: number): T[][] {
  if (k <= 1 || items.length <= 1) return [items];
  k = Math.min(k, items.length);
  const cap = Math.ceil(items.length / k);
  const c0 = centroid(items.map((i) => i.location));
  const seeds: LatLng[] = [];
  let first = items[0];
  for (const it of items) if (haversineM(it.location, c0) > haversineM(first.location, c0)) first = it;
  seeds.push(first.location);
  while (seeds.length < k) {
    let best = items[0];
    let bestD = -1;
    for (const it of items) {
      const d = Math.min(...seeds.map((s) => haversineM(s, it.location)));
      if (d > bestD) {
        bestD = d;
        best = it;
      }
    }
    seeds.push(best.location);
  }

  let centers = seeds;
  let groups: T[][] = [];
  for (let round = 0; round < 6; round++) {
    groups = centers.map(() => []);
    const order = items
      .map((it) => {
        const ds = centers.map((c) => haversineM(c, it.location)).sort((a, b) => a - b);
        return { it, regret: (ds[1] ?? 0) - ds[0] };
      })
      .sort((a, b) => b.regret - a.regret);
    for (const { it } of order) {
      const ranked = centers
        .map((c, i) => ({ i, d: haversineM(c, it.location) }))
        .sort((a, b) => a.d - b.d);
      const slot = ranked.find((r) => groups[r.i].length < cap) ?? ranked[0];
      groups[slot.i].push(it);
    }
    centers = groups.map((g, i) => (g.length ? centroid(g.map((x) => x.location)) : centers[i]));
  }
  return groups;
}

/** Nearest-neighbour route that starts with the place that closes earliest. */
export function orderDay(cands: Candidate[]): Candidate[] {
  const evening = cands.filter((c) => c.place.category === "nightlife");
  const rest = cands.filter((c) => c.place.category !== "nightlife");
  if (rest.length === 0) return evening;
  const remaining = [...rest];
  remaining.sort((a, b) => toMin(a.place.closes ?? "23:59") - toMin(b.place.closes ?? "23:59"));
  const out = [remaining.shift()!];
  while (remaining.length) {
    const last = out[out.length - 1].place.location;
    remaining.sort((a, b) => haversineM(last, a.place.location) - haversineM(last, b.place.location));
    out.push(remaining.shift()!);
  }
  return [...out, ...evening];
}

const DEFAULT_DURATION: Record<Place["category"], number> = {
  food: 60,
  cafe: 30,
  sight: 60,
  museum: 120,
  park: 45,
  shopping: 60,
  nightlife: 90,
  play: 180,
  viewpoint: 60,
};

/**
 * Builds the day-by-day timetable: groups visits by area, orders them,
 * respects opening hours, and slots meals near wherever the traveller is.
 */
export function buildSchedule(
  visits: Candidate[],
  meals: Candidate[],
  needs: TripNeeds,
  prefs: TripPreferences,
): { days: ScheduledDay[]; warnings: string[] } {
  const warnings: string[] = [];
  const fullDay = visits.filter((v) => isFullDay(v.place));
  const normal = visits.filter((v) => !isFullDay(v.place));
  const clusterDays = Math.max(1, prefs.days - fullDay.length);
  const groups = clusterIntoDays(
    normal.map((c) => ({ ...c, location: c.place.location })),
    clusterDays,
  );
  const dayGroups: Candidate[][] = [...groups.map((g) => g.map(({ place, origin }) => ({ place, origin })))];
  // Full-day places (theme parks) get a day of their own, placed mid-trip.
  for (const f of fullDay) dayGroups.splice(Math.min(1, dayGroups.length), 0, [f]);
  while (dayGroups.length < prefs.days) dayGroups.push([]);

  const usedMeals = new Set<string>();
  const pickMeal = (near: LatLng, label: string): Candidate | null => {
    const [from, to] = label === "lunch" ? [toMin("12:30"), toMin("13:30")] : [toMin("18:30"), toMin("19:30")];
    const openForMeal = (p: Place) =>
      (!p.opens || toMin(p.opens) <= from) && (!p.closes || p.closes === "23:59" || toMin(p.closes) >= to || toMin(p.closes) < toMin(p.opens ?? "00:00"));
    const options = meals
      .filter((m) => !usedMeals.has(m.place.providerPlaceId) && openForMeal(m.place))
      .map((m) => ({ m, s: scorePlace(m.place, prefs) - (haversineM(near, m.place.location) / 1000) * 4 }))
      .sort((a, b) => b.s - a.s);
    const chosen = options[0]?.m ?? null;
    if (chosen) usedMeals.add(chosen.place.providerPlaceId);
    else warnings.push(`No ${label} spot found nearby; pick one on the day.`);
    return chosen;
  };

  const days: ScheduledDay[] = dayGroups.slice(0, prefs.days).map((group, idx) => {
    const day = idx + 1;
    const ordered = orderDay(group);
    const stops: PlanStop[] = [];
    let clock = toMin(needs.dayStart);
    let here: LatLng | null = null;
    let hadLunch = !needs.meals.includes("lunch");
    let hadDinner = !needs.meals.includes("dinner");

    const push = (c: Candidate, kind: PlanStop["kind"], minStart?: number) => {
      let travelMin: number | undefined;
      let travelMode: PlanStop["travelMode"];
      if (here) {
        const t = estimateTravel(here, c.place.location, { slow: needs.slowTravel });
        travelMin = t.minutes;
        travelMode = t.mode;
        clock += t.minutes;
      }
      if (minStart !== undefined) clock = Math.max(clock, minStart);
      if (c.place.opens) clock = Math.max(clock, toMin(c.place.opens));
      const dur = kind === "meal" ? 60 : (c.place.durationMin ?? DEFAULT_DURATION[c.place.category]);
      const start = clock;
      clock += dur;
      if (c.place.closes && c.place.closes !== "23:59" && clock > toMin(c.place.closes) && toMin(c.place.closes) > start) {
        warnings.push(`Day ${day}: ${c.place.name} closes at ${c.place.closes}, so go early.`);
      }
      stops.push({
        id: `d${day}-s${stops.length}`,
        day,
        order: stops.length,
        start: toHHMM(start),
        end: toHHMM(clock),
        kind,
        place: c.place,
        origin: c.origin,
        note: "",
        travelMin,
        travelMode,
      });
      here = c.place.location;
    };

    for (const c of ordered) {
      const dur = c.place.durationMin ?? DEFAULT_DURATION[c.place.category];
      const lunchDue = clock >= toMin("11:45") || (clock >= toMin("11:00") && clock + dur > toMin("13:30"));
      if (!hadLunch && lunchDue) {
        const m = pickMeal(here ?? c.place.location, "lunch");
        if (m) push(m, "meal");
        hadLunch = true;
      }
      if (!hadDinner && c.place.category === "nightlife") {
        const m = pickMeal(here ?? c.place.location, "dinner");
        if (m) push(m, "meal", toMin("18:00"));
        hadDinner = true;
      }
      push(c, "visit");
    }
    const anchor: LatLng | null = here ?? (ordered[0]?.place.location ?? null);
    if (!hadLunch && anchor) {
      const m = pickMeal(anchor, "lunch");
      if (m) push(m, "meal", toMin("12:00"));
    }
    if (!hadDinner && anchor) {
      const m = pickMeal(here ?? anchor, "dinner");
      if (m) push(m, "meal", toMin("18:30"));
    }
    return { day, date: addDays(prefs.startDate, idx), stops };
  });

  return { days, warnings };
}
