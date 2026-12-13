import type { LatLng, Place, PlanStop, StopOrigin, TripPreferences } from "@/lib/domain/schemas";
import { centroid, haversineM } from "@/lib/maps/geo";
import { hoursOn } from "./hours";
import type { TripNeeds } from "./needs";
import { travelBetween, type TransitLevel } from "./transport";
import { scorePlace } from "./rank";
import { addDays, toHHMM, toMin } from "./time";

export type Candidate = {
  place: Place;
  origin: StopOrigin;
  /** Opening hours text from the map, one line per weekday. */
  hours?: string[];
  /** A day trip out of the city: it fills a whole day. */
  dayTrip?: boolean;
  /** Best time of day from the city pool's travel knowledge: "morning", "sunset", "evening", "night" or "any". */
  bestTime?: string;
};

export type ScheduleOptions = {
  transit?: TransitLevel;
  /**
   * Days already drafted (by the AI) and checked by code: one group per trip
   * day, in date order, each in visiting order. Skips clustering.
   */
  fixedDays?: Candidate[][];
};

const DAY_TRIP_MIN = 420;
/** Days end by 21:30 (bars and night markets by 23:30), and lunch is over by 15:30. Nothing runs past midnight. */
const DAY_END = 21 * 60 + 30;
const NIGHT_END = 23 * 60 + 30;
const LUNCH_BY = 15 * 60 + 30;

export type ScheduledDay = { day: number; date: string; stops: PlanStop[] };

export const isFullDay = (c: Candidate) => c.dayTrip || c.place.tags.includes("full-day") || (c.place.durationMin ?? 0) >= 300;

/** How many of a group's places are closed on a date (per their opening hours). */
function closuresOn(group: Candidate[], date: string): number {
  return group.filter((c) => hoursOn(c.hours, date)?.closed).length;
}

/**
 * Gives each day group a date so that as few places as possible are closed:
 * a museum group avoids its closing day by swapping with another day.
 */
export function assignDates<T extends Candidate[]>(groups: T[], dates: string[]): T[] {
  const left = [...groups];
  return dates.map((date) => {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (closuresOn(left[i], date) < closuresOn(left[best], date)) best = i;
    return left.splice(best, 1)[0] ?? ([] as unknown as T);
  });
}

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

/** Evening places: bars, night markets, light shows. Dinner comes before them. */
export const isLate = (c: Candidate) => c.place.category === "nightlife" || c.bestTime === "evening" || c.bestTime === "night";
const SUNSET_FROM = 16 * 60 + 30;

/** 0 morning, 1 any time, 2 sunset, 3 evening. A stable sort by this keeps an order otherwise. */
function timeRank(c: Candidate): number {
  if (isLate(c)) return 3;
  if (c.bestTime === "sunset") return 2;
  if (c.bestTime === "morning") return 0;
  return 1;
}

/** Keeps a drafted order but moves morning places first and sunset and evening places last. */
export function respectBestTimes(cands: Candidate[]): Candidate[] {
  return cands.map((c, i) => ({ c, i })).sort((a, b) => timeRank(a.c) - timeRank(b.c) || a.i - b.i).map((x) => x.c);
}

/** Nearest-neighbour route that starts with the place that closes earliest; evening places last. */
export function orderDay(cands: Candidate[]): Candidate[] {
  const evening = cands.filter((c) => timeRank(c) >= 2);
  const rest = cands.filter((c) => timeRank(c) < 2);
  if (rest.length === 0) return respectBestTimes(evening);
  const remaining = [...rest];
  remaining.sort((a, b) => toMin(a.place.closes ?? "23:59") - toMin(b.place.closes ?? "23:59"));
  const out = [remaining.shift()!];
  while (remaining.length) {
    const last = out[out.length - 1].place.location;
    remaining.sort((a, b) => haversineM(last, a.place.location) - haversineM(last, b.place.location));
    out.push(remaining.shift()!);
  }
  return respectBestTimes([...out, ...evening]);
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
  { transit = "good", fixedDays }: ScheduleOptions = {},
): { days: ScheduledDay[]; warnings: string[] } {
  const warnings: string[] = [];
  const dates = Array.from({ length: prefs.days }, (_, i) => addDays(prefs.startDate, i));
  const dayGroups = fixedDays ? fixedDays.slice(0, prefs.days) : groupByArea(visits, prefs, dates);
  while (dayGroups.length < prefs.days) dayGroups.push([]);
  const order = fixedDays ? respectBestTimes : orderDay;

  const usedMeals = new Set<string>();
  const pickMeal = (near: LatLng, label: string): Candidate | null => {
    const [from, to] = label === "lunch" ? [toMin("12:30"), toMin("13:30")] : [toMin("18:30"), toMin("19:30")];
    const openForMeal = (p: Place) =>
      (!p.opens || toMin(p.opens) <= from) && (!p.closes || p.closes === "23:59" || toMin(p.closes) >= to || toMin(p.closes) < toMin(p.opens ?? "00:00"));
    const options = meals
      .filter((m) => !usedMeals.has(m.place.providerPlaceId) && openForMeal(m.place))
      // Meals follow the route: every km away costs as much as a full rating point.
      .map((m) => ({ m, s: scorePlace(m.place, prefs) - (haversineM(near, m.place.location) / 1000) * 10 }))
      .sort((a, b) => b.s - a.s);
    const chosen = options[0]?.m ?? null;
    if (chosen) usedMeals.add(chosen.place.providerPlaceId);
    else warnings.push(`No ${label} spot found nearby; pick one on the day.`);
    return chosen;
  };

  const days: ScheduledDay[] = dayGroups.map((group, idx) => {
    const day = idx + 1;
    const date = dates[idx];
    // Famous places to eat in the plan are this day's meals; the rest are found near the route.
    const mustEat = group.filter((c) => c.place.category === "food");
    const ordered = order(group.filter((c) => c.place.category !== "food"));
    const mealFor = (near: LatLng, label: string): Candidate | null => {
      if (mustEat.length === 0) return pickMeal(near, label);
      mustEat.sort((a, b) => haversineM(near, a.place.location) - haversineM(near, b.place.location));
      return mustEat.shift()!;
    };
    const stops: PlanStop[] = [];
    let clock = toMin(needs.dayStart);
    let here: LatLng | null = null;
    let hadLunch = !needs.meals.includes("lunch");
    let hadDinner = !needs.meals.includes("dinner");
    // A day trip has its own meals out of town; the note tells the traveller.
    if (ordered.some((c) => c.dayTrip)) hadLunch = hadDinner = true;
    // A full-day place in town (a hilltop resort, a theme park) has lunch inside; dinner is back in town.
    if (ordered.some((c) => !c.dayTrip && isFullDay(c))) hadLunch = true;

    /** Adds a stop if it fits before the day ends; returns false (and changes nothing) if not. */
    const push = (c: Candidate, kind: PlanStop["kind"], minStart?: number): boolean => {
      let t = clock;
      let travelMin: number | undefined;
      let travelMode: PlanStop["travelMode"];
      if (here) {
        const leg = travelBetween(here, c.place.location, { slow: needs.slowTravel, level: transit, budget: prefs.budget });
        travelMin = leg.minutes;
        travelMode = leg.mode;
        t += leg.minutes;
      }
      if (minStart !== undefined) t = Math.max(t, minStart);
      if (kind === "visit" && c.bestTime === "sunset") t = Math.max(t, SUNSET_FROM);
      const today = hoursOn(c.hours, date);
      const opens = today && !today.closed ? today.opens : c.place.opens;
      const closes = today && !today.closed ? today.closes : c.place.closes;
      if (opens) t = Math.max(t, toMin(opens));
      const dur = kind === "meal" ? 60 : (c.place.durationMin ?? (c.dayTrip ? DAY_TRIP_MIN : DEFAULT_DURATION[c.place.category]));
      const start = t;
      const end = t + dur;
      const latest = kind === "meal" ? (end <= LUNCH_BY || start >= toMin("17:30") ? DAY_END : LUNCH_BY) : isLate(c) ? NIGHT_END : DAY_END;
      if (end > latest) return false;
      clock = end;
      if (today?.closed) warnings.push(`Day ${day}: ${c.place.name} is usually closed on this day of the week. Check before you go.`);
      if (closes && closes !== "23:59" && clock > toMin(closes) && toMin(closes) > start) {
        warnings.push(`Day ${day}: ${c.place.name} closes at ${closes}, so go early.`);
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
        hoursChecked: kind === "visit" ? Boolean(today) || Boolean(c.place.opens) : undefined,
      });
      here = c.place.location;
      return true;
    };

    for (const c of ordered) {
      const dur = c.place.durationMin ?? DEFAULT_DURATION[c.place.category];
      const lunchDue = clock >= toMin("11:45") || (clock >= toMin("11:00") && clock + dur > toMin("13:30"));
      if (!hadLunch && lunchDue) {
        const m = mealFor(here ?? c.place.location, "lunch");
        if (m) push(m, "meal");
        hadLunch = true;
      }
      if (!hadDinner && isLate(c)) {
        const m = mealFor(here ?? c.place.location, "dinner");
        if (m) push(m, "meal", toMin("18:00"));
        hadDinner = true;
      }
      if (!push(c, "visit")) warnings.push(`Day ${day}: no time left for ${c.place.name}, so it was left out.`);
    }
    const anchor: LatLng | null = here ?? (ordered[0]?.place.location ?? null);
    if (!hadLunch && anchor) {
      const m = mealFor(anchor, "lunch");
      if (m) push(m, "meal", toMin("12:00"));
    }
    if (!hadDinner && anchor) {
      const m = mealFor(here ?? anchor, "dinner");
      if (m) push(m, "meal", toMin("18:30"));
    }
    // A food lover's extra place to eat that no meal slot took: an evening stop.
    for (const c of mustEat) push(c, "meal", toMin("18:30"));
    return { day, date, stops };
  });

  return { days, warnings };
}

/** Code's own day grouping: full-day places get a day each, the rest are clustered by area. */
function groupByArea(visits: Candidate[], prefs: TripPreferences, dates: string[]): Candidate[][] {
  const fullDay = visits.filter((v) => isFullDay(v));
  const normal = visits.filter((v) => !isFullDay(v));
  const clusterDays = Math.max(1, prefs.days - fullDay.length);
  const groups = clusterIntoDays(
    normal.map((c) => ({ ...c, location: c.place.location })),
    clusterDays,
  );
  const dayGroups: Candidate[][] = groups.map((g) => g.map(({ location: _location, ...c }) => c));
  // Full-day places (theme parks) get a day of their own, placed mid-trip.
  for (const f of fullDay) dayGroups.splice(Math.min(1, dayGroups.length), 0, [f]);
  while (dayGroups.length < prefs.days) dayGroups.push([]);
  return assignDates(dayGroups.slice(0, prefs.days), dates);
}
