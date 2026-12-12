import { Plan, type Place, type PlaceCategory, type TripPreferences } from "@/lib/domain/schemas";
import { findCuratedCity } from "@/fixtures/cities";
import type { PlanWriter } from "@/lib/llm/types";
import type { LlmUsage } from "@/lib/llm/types";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import type { MapProvider } from "@/lib/maps/types";
import { computeNeeds } from "./needs";
import { dedupe, passesFilters, scorePlace } from "./rank";
import { buildSchedule, type Candidate } from "./schedule";
import { suggestStays } from "./stay";

export type PipelineDeps = {
  provider: MapProvider;
  /** Hand-checked starter lists, used next to the provider to fill gaps. */
  curated?: MapProvider;
  writer: PlanWriter;
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

export type PipelineInput = {
  prefs: TripPreferences;
  /** Places resolved from the user's saved links. Optional: a trip can start from the form alone. */
  savedPlaces?: Place[];
};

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
  const categories = new Set<PlaceCategory>([
    ...(Object.keys(needs.categoryQuota) as PlaceCategory[]),
    ...BACKFILL_CATEGORIES,
  ]);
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

  const saved: Candidate[] = (input.savedPlaces ?? []).map((place) => ({ place, origin: "saved" }));
  const suggested = dedupe(pools.flat())
    .filter((p) => passesFilters(p, prefs) && !needs.avoid.includes(p.category))
    .filter((p) => !saved.some((s) => s.place.providerPlaceId === p.providerPlaceId))
    .sort((a, b) => scorePlace(b, prefs) - scorePlace(a, prefs));
  log("candidates", { saved: saved.length, suggested: suggested.length });
  if (saved.length + suggested.length === 0) {
    throw new PlanningError(`Jom does not know enough places in ${prefs.city} yet.`);
  }

  // 2. Pick visits: saved places first, then fill each category quota, then the best of the rest.
  const visits: Candidate[] = saved.filter((s) => s.place.category !== "food").slice(0, needs.totalVisits);
  const taken = new Set(visits.map((v) => v.place.providerPlaceId));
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

  // 3. Meals: saved food places first, then the best-ranked food places not already used.
  const meals: Candidate[] = [
    ...saved.filter((s) => s.place.category === "food"),
    ...suggested.filter((p) => p.category === "food" && !taken.has(p.providerPlaceId)).map((place) => ({ place, origin: "suggested" as const })),
  ];

  // 4. Schedule and stays, all in code.
  const schedule = buildSchedule(visits, meals, needs, prefs);
  warnings.push(...schedule.warnings);
  const stays = suggestStays(schedule.days, cityInfo?.areas ?? []);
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
  return { plan, usage };
}
