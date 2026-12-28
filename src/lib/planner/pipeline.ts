import { type LatLng, Plan, type Place, type PlaceCategory, type StaySuggestion, TripPreferences, tripLegs } from "@/lib/domain/schemas";
import type { TripPlanner } from "@/lib/llm/trip-planner";
import type { LlmUsage, PlanWriter } from "@/lib/llm/types";
import { centroid } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import { SEARCH_LIMIT, SearchLimitError } from "@/lib/maps/search-limit";
import type { Spot } from "@/lib/spots/types";
import { computeNeeds, type TripNeeds } from "./needs";
import { dayTripSlots, eligibleSpots, foodSpotSlots, isFoodSpot, pickSpotsByScore } from "./pick";
import { dedupe, passesFilters, scorePlace } from "./rank";
import { planWithClaude } from "./ai-plan";
import { type RunStep, runInline } from "./agent/run-step";
import { buildSchedule, type Candidate } from "./schedule";
import { locateHotel } from "./booked-stays";
import { suggestStays } from "./stay";
import { chooseHub, withinReach } from "./reach";
import { addDays } from "./time";
import { transitLevel } from "./transport";
import { reportError } from "@/lib/observability/report";

export type PipelineDeps = {
  provider: MapProvider;
  writer: PlanWriter;
  /**
   * Claude plans the whole trip (ADR 0013). Code only gathers real places and
   * checks that every place Claude names exists on the map. Null, or if the
   * call fails: the code planner below runs instead.
   */
  tripPlanner?: TripPlanner | null;
  log?: (step: string, detail?: Record<string, unknown>) => void;
  /**
   * Runs map calls and the planning agent's turns as durable steps (ADR 0021),
   * so a resumed job does not repeat them. Defaults to running them directly.
   */
  runStep?: RunStep;
  /** When the server will stop this job (epoch ms). Only for in-process runs; durable ones resume. */
  deadline?: number;
};

export type PipelineInput = {
  prefs: TripPreferences;
  /** Places resolved from the user's saved links. Optional: a trip can start from the form alone. */
  savedPlaces?: Place[];
  /** The city's famous spots and day trips (AI-named, map-verified). Planner v2 picks from it. */
  spotPool?: Spot[];
  /** Multi-city trips: each city's pool. When set, it is used instead of `spotPool`. */
  spotPools?: { city: string; country: string; spots: Spot[] }[];
};

/** The city's centre. A map that can't place the name itself (Amap, with an English one) may still find sights there. */
async function findCity({ city, country }: TripPreferences, provider: MapProvider): Promise<LatLng | "limit" | null> {
  const at = await provider.geocode(city, country).catch(() => null);
  if (at) return at;
  const sights = await provider.searchPlaces({ city, country, category: "sight", limit: 10 }).catch(() => []);
  if (sights.length) return centroid(sights.map((p) => p.location));
  return provider.limitHit ? "limit" : null;
}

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

/** Refunded like any failed plan. A plan made without the map would have gaps nobody can explain. */
const searchLimitReached = () => new PlanningError(`${SEARCH_LIMIT}, so it couldn't finish this plan. Please try again tomorrow. Your plan was not used up.`);

/**
 * The planning pipeline. Code does the work a database or map API can do;
 * the LLM is called exactly once, at the end, to write the words.
 *
 *   needs -> gather candidates -> filter and rank -> pick -> schedule -> stays -> write
 */
export async function generatePlan(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult> {
  const { prefs } = input;
  const log = deps.log ?? (() => {});
  const needs = computeNeeds(prefs);
  log("needs", needs);

  const center = await (deps.runStep ?? runInline)("find-city", () => findCity(prefs, deps.provider));
  if (center === "limit") throw searchLimitReached();
  if (!center) throw new PlanningError(`We could not find ${prefs.city} on the map.`);

  // Claude plans the whole trip when it is available; the code planner below is the fallback.
  if (deps.tripPlanner) {
    try {
      return await planWithClaude(input, { ...deps, tripPlanner: deps.tripPlanner }, center);
    } catch (e) {
      if (e instanceof SearchLimitError) throw searchLimitReached();
      log("trip-planner-error", { message: e instanceof Error ? e.message : String(e) });
      // Claude failed and the code planner takes over: the trip still works, but we want to know.
      reportError(e, { area: "trip-planner" });
    }
  }
  if (prefs.legs.length > 1) return planLegsByCode(input, { ...deps, tripPlanner: null });

  // 1. Gather candidates: provider search per category.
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
      return deps.provider.searchPlaces(q).catch((e: Error) => {
        warnings.push(`The search for ${category} places failed, so this plan may have fewer of them.`);
        log("provider-error", { category, message: e.message });
        return [] as Place[];
      });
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
    if (deps.provider.limitHit) throw searchLimitReached();
    throw new PlanningError(`Jom does not know enough places in ${prefs.city} yet.`);
  }

  // 2. Pick visits: saved places first, then the AI's (or code's) choice from the pool,
  //    or, without a pool, each category quota from the searches.
  const usages: LlmUsage[] = [];
  const visits: Candidate[] = saved.filter((s) => s.place.category !== "food").slice(0, needs.totalVisits);
  const taken = new Set(visits.map((v) => v.place.providerPlaceId));
  if (usePool) {
    for (const s of pickFromPool(poolSpots.filter((s) => !taken.has(s.place.providerPlaceId)), visits, prefs, needs)) {
      taken.add(s.place.providerPlaceId);
      visits.push(spotCandidate(s));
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
  const stays = await withBookedStays(suggestStays(schedule.days, [], { skipPlaceIds: dayTripIds }), prefs, deps.provider);
  // This planner has only what its searches found.
  if (deps.provider.limitHit) throw searchLimitReached();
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
      city: prefs.city,
      stops: d.stops.map((s) => ({ ...s, note: notes.get(s.id) ?? "" })),
    })),
    stays: stays.map((s, i) => ({ ...s, blurb: output.stays.find((x) => x.index === i)?.blurb ?? "" })),
    warnings: [...new Set([...output.warnings, ...warnings])],
  });
  return { plan, usage: totalUsage };
}

const spotCandidate = (s: Spot): Candidate => ({
  place: s.place,
  origin: "suggested",
  hours: s.hours,
  dayTrip: s.kind === "day_trip",
  bestTime: s.bestTime,
});

/** Spots for this trip from the city pool, picked by code (no AI, or the AI's draft was unusable). */
function pickFromPool(pool: Spot[], savedVisits: Candidate[], prefs: TripPreferences, needs: TripNeeds): Spot[] {
  const tripSlots = Math.min(dayTripSlots(prefs), pool.filter((s) => s.kind === "day_trip").length);
  const citySlots = Math.max(0, needs.visitsPerDay * Math.max(1, prefs.days - tripSlots) - savedVisits.length);
  return pickSpotsByScore(pool, prefs, needs, [], citySlots);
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

/**
 * The code fallback for a multi-city trip: each city is planned on its own,
 * then the days are joined in order. Tickets are shown on their days by the
 * plan page; a note asks the traveller to plan the transfers.
 */
async function planLegsByCode(input: PipelineInput, deps: PipelineDeps): Promise<PipelineResult> {
  const { prefs } = input;
  const parts: PipelineResult[] = [];
  for (const leg of tripLegs(prefs)) {
    const legPrefs = TripPreferences.parse({
      ...prefs,
      city: leg.city,
      country: leg.country,
      days: leg.days,
      startDate: addDays(prefs.startDate, leg.firstDay - 1),
      legs: [],
      itinerary: prefs.itinerary.slice(leg.firstDay - 1, leg.firstDay - 1 + leg.days),
      bookedStays: prefs.bookedStays.filter((b) => b.checkOut > addDays(prefs.startDate, leg.firstDay - 1) && b.checkIn < addDays(prefs.startDate, leg.firstDay - 1 + leg.days)),
      tickets: [],
    });
    const pool = input.spotPools?.find((p) => p.city === leg.city && p.country === leg.country)?.spots ?? [];
    const part = await generatePlan({ prefs: legPrefs, savedPlaces: input.savedPlaces, spotPool: pool }, deps);
    const shift = leg.firstDay - 1;
    parts.push({
      usage: part.usage,
      plan: {
        ...part.plan,
        days: part.plan.days.map((d) => ({
          ...d,
          day: d.day + shift,
          city: leg.city,
          stops: d.stops.map((st) => ({ ...st, id: `d${d.day + shift}-${st.id.split("-")[1]}`, day: d.day + shift })),
        })),
        stays: part.plan.stays.map((st) => ({ ...st, days: st.days.map((x) => x + shift) })),
        warnings: part.plan.warnings.map((w) => w.replace(/^Day (\d+):/, (_, n: string) => `Day ${Number(n) + shift}:`)),
      },
    });
  }
  const names = tripLegs(prefs).map((l) => l.city);
  const plan = Plan.parse({
    title: `${names.join(" to ")}, ${prefs.days} days`,
    days: parts.flatMap((p) => p.plan.days),
    stays: parts.flatMap((p) => p.plan.stays),
    warnings: [...new Set([...parts.flatMap((p) => p.plan.warnings), "Plan the transfers between cities: check train and flight times before you book."])],
  });
  return { plan, usage: combineUsage(parts.map((p) => p.usage)) };
}

/** Booked stays replace suggestions for the nights they cover, placed on the map by name. */
async function withBookedStays(stays: StaySuggestion[], prefs: TripPreferences, provider: MapProvider): Promise<StaySuggestion[]> {
  if (prefs.bookedStays.length === 0) return stays;
  const dates = Array.from({ length: prefs.days }, (_, i) => addDays(prefs.startDate, i));
  const booked: StaySuggestion[] = [];
  for (const b of prefs.bookedStays) {
    const days = dates.flatMap((d, i) => (d >= b.checkIn && d < b.checkOut ? [i + 1] : []));
    if (days.length === 0) continue;
    const center = await locateHotel(b.name, prefs, provider);
    booked.push({ areaName: b.name, center: center ?? stays[0]?.center ?? { lat: 0, lng: 0 }, avgTravelMin: 0, days, blurb: "You booked this stay.", booked: true });
  }
  const covered = new Set(booked.flatMap((b) => b.days));
  const rest = stays.map((s) => ({ ...s, days: s.days.filter((d) => !covered.has(d)) })).filter((s) => s.days.length > 0);
  return [...booked, ...rest].sort((a, b) => a.days[0] - b.days[0]);
}
