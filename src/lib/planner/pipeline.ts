import { Plan, type Place, type PlaceCategory, type TripPreferences } from "@/lib/domain/schemas";
import { findCuratedCity } from "@/fixtures/cities";
import type { SpotPicker } from "@/lib/llm/spot-picker";
import type { LlmUsage, PlanWriter } from "@/lib/llm/types";
import { centroid } from "@/lib/maps/geo";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import type { MapProvider } from "@/lib/maps/types";
import type { Spot } from "@/lib/spots/types";
import { computeNeeds, type TripNeeds } from "./needs";
import { dayTripSlots, eligibleSpots, foodSpotSlots, isFoodSpot, pickSpotsByScore } from "./pick";
import { dedupe, passesFilters, scorePlace } from "./rank";
import { buildSchedule, type Candidate } from "./schedule";
import { suggestStays } from "./stay";
import { chooseHub, withinReach } from "./reach";
import { transitLevel } from "./transport";

export type PipelineDeps = {
  provider: MapProvider;
  /** Hand-checked starter lists, used next to the provider to fill gaps. */
  curated?: MapProvider;
  writer: PlanWriter;
  /** Chooses spots from the city pool by preference. Null: code picks by score. */
  picker?: SpotPicker | null;
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

export type PipelineInput = {
  prefs: TripPreferences;
  /** Places resolved from the user's saved links. Optional: a trip can start from the form alone. */
  savedPlaces?: Place[];
  /** The city's famous spots and day trips (AI-named, map-verified). Planner v2 picks from it. */
  spotPool?: Spot[];
};

/** Below this many usable spots, the pool is too thin and the planner searches by category instead. */
const MIN_POOL = 6;

const BACKFILL_CATEGORIES: PlaceCategory[] = ["food", "sight", "museum", "park", "viewpoint", "shopping"];

export type PipelineResult = { plan: Plan; usage: LlmUsage };

export class PlanningError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlanningError";
  }
}

/**
 * The planning pipeline. Code does the work a database or map API can do;
 * the LLM is called exactly once, at the end, to write the words.
 *
 *   needs -> gather candidates -> filter and rank -> pick -> schedule -> stays -> write
 */
export async function generatePlan(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult> {
  const { prefs } = input;
  const log = deps.log ?? (() => {});
  const curated = deps.curated ?? new CuratedProvider();
  const needs = computeNeeds(prefs);
  log("needs", needs);

  const cityInfo = findCuratedCity(prefs.city);
  const center = cityInfo?.center ?? (await deps.provider.geocode(prefs.city, prefs.country));
  if (!center) throw new PlanningError(`We could not find ${prefs.city} on the map.`);

  // 1. Gather candidates: provider search per category plus curated lists.
  // Focus categories come first; a few general ones back-fill when a focus runs short.
  let poolSpots = eligibleSpots(input.spotPool ?? [], prefs, needs);
  const usePool = poolSpots.length >= MIN_POOL;
  log("pool", { spots: input.spotPool?.length ?? 0, eligible: poolSpots.length, usePool });
  const categories = new Set<PlaceCategory>(
    usePool ? ["food"] : [...(Object.keys(needs.categoryQuota) as PlaceCategory[]), ...BACKFILL_CATEGORIES],
  );
  const warnings: string[] = [];
  const pools = await Promise.all(
    [...categories].map(async (category) => {
      const q = { city: prefs.city, country: prefs.country, category, near: center, radiusM: 15000, limit: 20 };
      const [fromProvider, fromCurated] = await Promise.all([
        deps.provider === curated
          ? Promise.resolve<Place[]>([])
          : deps.provider.searchPlaces(q).catch((e: Error) => {
              warnings.push(`Map search for ${category} failed, used Jom's starter list instead.`);
              log("provider-error", { category, message: e.message });
              return [] as Place[];
            }),
        curated.searchPlaces(q),
      ]);
      return [...fromCurated, ...fromProvider];
    }),
  );

  let saved: Candidate[] = (input.savedPlaces ?? []).map((place) => ({ place, origin: "saved" }));
  let suggested = dedupe(pools.flat())
    .filter((p) => passesFilters(p, prefs) && !needs.avoid.includes(p.category))
    .filter((p) => !saved.some((s) => s.place.providerPlaceId === p.providerPlaceId))
    .sort((a, b) => scorePlace(b, prefs) - scorePlace(a, prefs));
  log("candidates", { saved: saved.length, suggested: suggested.length });

  // Keep the trip within reach of one base. A state or region ("Sabah") can
  // span 10 hours of road; a short trip stays around its densest cluster of
  // spots, and far places are named in a note instead of breaking the days.
  const hub = chooseHub([
    ...saved.map((s) => ({ location: s.place.location, weight: 3 })),
    ...(usePool
      ? poolSpots.filter((s) => s.kind === "spot").map((s) => ({ location: s.place.location, weight: s.source === "ai" ? 2 : 1 }))
      : suggested.filter((p) => p.category !== "food").map((p) => ({ location: p.location, weight: 1 }))),
  ]);
  if (hub) {
    const tooFar: string[] = [];
    const reach = (name: string, loc: Place["location"], dayTrip = false) => {
      const ok = withinReach(hub, loc, dayTrip);
      if (!ok) tooFar.push(name);
      return ok;
    };
    saved = saved.filter((s) => reach(s.place.name, s.place.location));
    poolSpots = poolSpots.filter((s) => reach(s.place.name, s.place.location, s.kind === "day_trip"));
    suggested = suggested.filter((p) => withinReach(hub, p.location));
    if (tooFar.length > 0) {
      const names = tooFar.slice(0, 3).join(", ");
      warnings.push(`Too far to fit in this trip from where it is based: ${names}${tooFar.length > 3 ? ` and ${tooFar.length - 3} more` : ""}. Multi-city trips are coming next.`);
    }
    log("reach", { hub, tooFar: tooFar.length });
  }
  if (saved.length + suggested.length + poolSpots.length === 0) {
    throw new PlanningError(`Jom does not know enough places in ${prefs.city} yet.`);
  }

  // 2. Pick visits: saved places first, then the AI's (or code's) choice from the pool,
  //    or, without a pool, each category quota from the searches.
  const usages: LlmUsage[] = [];
  const visits: Candidate[] = saved.filter((s) => s.place.category !== "food").slice(0, needs.totalVisits);
  const taken = new Set(visits.map((v) => v.place.providerPlaceId));
  if (usePool) {
    const picked = await pickFromPool(poolSpots.filter((s) => !taken.has(s.place.providerPlaceId)), visits, prefs, needs, deps, usages);
    for (const s of picked) {
      taken.add(s.place.providerPlaceId);
      visits.push({ place: s.place, origin: "suggested", hours: s.hours, dayTrip: s.kind === "day_trip" });
    }
  } else {
    const take = (p: Place) => {
      taken.add(p.providerPlaceId);
      visits.push({ place: p, origin: "suggested" });
    };
    for (const [cat, n] of Object.entries(needs.categoryQuota) as [PlaceCategory, number][]) {
      const have = visits.filter((v) => v.place.category === cat).length;
      suggested
        .filter((p) => p.category === cat && !taken.has(p.providerPlaceId))
        .slice(0, Math.max(0, n - have))
        .forEach((p) => visits.length < needs.totalVisits && take(p));
    }
    for (const p of suggested) {
      if (visits.length >= needs.totalVisits) break;
      if (!taken.has(p.providerPlaceId) && p.category !== "food") take(p);
    }
  }
  log("picked", { visits: visits.length, dayTrips: visits.filter((v) => v.dayTrip).length });

  // 3. Meals: saved food places first, then the best-ranked food places not already used.
  const meals: Candidate[] = [
    ...saved.filter((s) => s.place.category === "food"),
    ...suggested.filter((p) => p.category === "food" && !taken.has(p.providerPlaceId)).map((place) => ({ place, origin: "suggested" as const })),
  ];

  // 4. Route the days first, then look for food along each day's route, as a
  //    traveller would, then build the final timetable. Code does all of it.
  const transit = transitLevel(prefs.city, prefs.country);
  const routed = buildSchedule(visits, [], needs, prefs, { transit });
  const nearby = await mealsAlongRoute(routed.days, visits, prefs, deps.provider, log);
  for (const place of nearby) {
    if (!taken.has(place.providerPlaceId) && !meals.some((m) => m.place.providerPlaceId === place.providerPlaceId) && passesFilters(place, prefs)) {
      meals.push({ place, origin: "suggested" });
    }
  }
  const schedule = buildSchedule(visits, meals, needs, prefs, { transit });
  warnings.push(...schedule.warnings);
  if (transit === "poor") warnings.push(`Public transport in ${prefs.city} is limited, so this plan uses taxis or ride-hailing between spots that are too far to walk.`);
  if (schedule.days.some((d) => d.stops.some((s) => s.kind === "visit" && s.hoursChecked === false))) {
    warnings.push("Stops marked \"check before you go\" use typical opening hours, not confirmed ones.");
  }
  const dayTripIds = new Set(visits.filter((v) => v.dayTrip).map((v) => v.place.providerPlaceId));
  const stays = suggestStays(schedule.days, cityInfo?.areas ?? [], { skipPlaceIds: dayTripIds });
  log("scheduled", { days: schedule.days.length, stops: schedule.days.reduce((s, d) => s + d.stops.length, 0) });

  // 5. One LLM call writes titles, notes and blurbs, and checks allergies.
  const { output, usage } = await deps.writer.write({
    prefs,
    days: schedule.days.map((d) => ({
      day: d.day,
      date: d.date,
      stops: d.stops.map((s) => ({
        id: s.id,
        name: s.place.name,
        localName: s.place.localName,
        category: s.place.category,
        start: s.start,
        area: s.place.area,
        tags: s.place.tags,
        kind: s.kind,
      })),
    })),
    stays: stays.map((s, index) => ({ index, areaName: s.areaName, avgTravelMin: s.avgTravelMin })),
  });
  log("written", { writer: deps.writer.name, costUsd: usage.costUsd });
  const totalUsage = combineUsage([...usages, usage]);

  const notes = new Map(output.stops.map((s) => [s.id, s.note]));
  const themes = new Map(output.days.map((d) => [d.day, d.theme]));
  const plan = Plan.parse({
    title: output.title,
    days: schedule.days.map((d) => ({
      day: d.day,
      date: d.date,
      theme: themes.get(d.day) ?? "",
      stops: d.stops.map((s) => ({ ...s, note: notes.get(s.id) ?? "" })),
    })),
    stays: stays.map((s, i) => ({ ...s, blurb: output.stays.find((x) => x.index === i)?.blurb ?? "" })),
    warnings: [...new Set([...output.warnings, ...warnings])],
  });
  return { plan, usage: totalUsage };
}

/**
 * Spots for this trip from the city pool: the AI picks by preference when it
 * is available, keeping only ids that exist in the pool; code tops up or
 * picks alone when it is not.
 */
async function pickFromPool(
  pool: Spot[],
  savedVisits: Candidate[],
  prefs: TripPreferences,
  needs: TripNeeds,
  deps: PipelineDeps,
  usages: LlmUsage[],
): Promise<Spot[]> {
  const log = deps.log ?? (() => {});
  const tripSlots = Math.min(dayTripSlots(prefs), pool.filter((s) => s.kind === "day_trip").length);
  const citySlots = Math.max(0, needs.visitsPerDay * Math.max(1, prefs.days - tripSlots) - savedVisits.length);
  const foodSlots = Math.min(foodSpotSlots(prefs), pool.filter(isFoodSpot).length);
  let fromAi: Spot[] = [];
  if (deps.picker) {
    try {
      const byId = new Map(pool.map((s) => [s.place.providerPlaceId, s]));
      const { output, usage } = await deps.picker.pick({
        prefs,
        slots: { citySpots: citySlots, dayTrips: tripSlots, placesToEat: foodSlots },
        saved: savedVisits.map((v) => ({ id: v.place.providerPlaceId, name: v.place.name, category: v.place.category })),
        candidates: pool.map((s) => ({ id: s.place.providerPlaceId, name: s.place.name, kind: s.kind, category: s.place.category, why: s.why, rating: s.place.rating })),
      });
      usages.push(usage);
      const seen = new Set<string>();
      const used = { trip: 0, food: 0, city: 0 };
      const limit = { trip: tripSlots, food: foodSlots, city: citySlots };
      for (const p of output.picks) {
        const s = byId.get(p.id);
        if (!s || seen.has(p.id)) continue;
        const slot = s.kind === "day_trip" ? "trip" : isFoodSpot(s) ? "food" : "city";
        if (used[slot] >= limit[slot]) continue;
        seen.add(p.id);
        used[slot]++;
        fromAi.push(s);
      }
      log("ai-picked", { picks: fromAi.length, ignored: output.picks.length - fromAi.length });
    } catch (e) {
      log("picker-error", { message: e instanceof Error ? e.message : String(e) });
      fromAi = [];
    }
  }
  return pickSpotsByScore(pool, prefs, needs, fromAi, citySlots);
}

/** One food search near the middle of each day's route, so meals are close to where the traveller is. */
async function mealsAlongRoute(
  days: { day: number; stops: { place: Place }[] }[],
  visits: Candidate[],
  prefs: TripPreferences,
  provider: MapProvider,
  log: NonNullable<PipelineDeps["log"]>,
): Promise<Place[]> {
  const dayTrips = new Set(visits.filter((v) => v.dayTrip).map((v) => v.place.providerPlaceId));
  const centers = days
    .map((d) => d.stops.filter((s) => !dayTrips.has(s.place.providerPlaceId)).map((s) => s.place.location))
    .filter((pts) => pts.length > 0)
    .map((pts) => centroid(pts));
  const found = await Promise.all(
    centers.map((near) =>
      provider.searchPlaces({ city: prefs.city, country: prefs.country, category: "food", near, radiusM: 1500, limit: 10 }).catch((e: Error) => {
        log("meal-search-error", { message: e.message });
        return [] as Place[];
      }),
    ),
  );
  return dedupe(found.flat());
}

function combineUsage(all: LlmUsage[]): LlmUsage {
  return {
    model: all[all.length - 1].model,
    inputTokens: all.reduce((s, u) => s + u.inputTokens, 0),
    outputTokens: all.reduce((s, u) => s + u.outputTokens, 0),
    costUsd: all.reduce((s, u) => s + u.costUsd, 0),
  };
}
