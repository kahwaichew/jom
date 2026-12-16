import { type LatLng, type Place, Plan, type PlanStop } from "@/lib/domain/schemas";
import type { PlannerPlace, TripPlanner } from "@/lib/llm/trip-planner";
import { centroid, haversineM } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import type { PipelineInput, PipelineResult } from "./pipeline";
import { addDays } from "./time";

type Deps = {
  provider: MapProvider;
  curated: MapProvider;
  tripPlanner: TripPlanner;
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LOOKUPS_AT_ONCE = 5;

/**
 * Claude plans the whole trip (ADR 0013): which places, which day, times,
 * meals, transport and where to stay. Code gathers the inputs (preferences,
 * saved places, the city's map-verified spot pool, places to eat found on the
 * map) and checks only that every place in the plan exists on the map: a
 * place Claude names itself is looked up, and dropped with a note if it is
 * not found (ADR 0011). Throws if the plan is unusable, so the caller can
 * fall back to the code planner.
 */
export async function planWithClaude(input: PipelineInput, deps: Deps, center: LatLng): Promise<PipelineResult> {
  const { prefs } = input;
  const log = deps.log ?? (() => {});
  const dates = Array.from({ length: prefs.days }, (_, i) => addDays(prefs.startDate, i));
  const weekdays = dates.map((d) => WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]);
  const tripHours = (lines?: string[]) => {
    const wanted = new Set(weekdays.map((w) => w.toLowerCase()));
    const kept = lines?.filter((l) => wanted.has(l.slice(0, l.indexOf(":")).toLowerCase()));
    return kept?.length ? kept : undefined;
  };

  // 1. Gather real places: saved, the city's famous spots and day trips, and places to eat on the map.
  const byId = new Map<string, { place: Place; saved: boolean; hours?: string[] }>();
  const places: PlannerPlace[] = [];
  const add = (place: Place, source: PlannerPlace["source"], extra: Partial<PlannerPlace> = {}, hours?: string[]) => {
    if (byId.has(place.providerPlaceId)) return;
    byId.set(place.providerPlaceId, { place, saved: source === "saved", hours });
    places.push({
      id: place.providerPlaceId,
      name: place.name,
      localName: place.localName,
      source,
      category: place.category,
      rating: place.rating,
      reviews: place.reviewCount,
      priceLevel: place.priceLevel,
      area: place.area,
      lat: round(place.location.lat, 4),
      lng: round(place.location.lng, 4),
      kmFromCentre: round(haversineM(center, place.location) / 1000, 1),
      hours: tripHours(hours),
      ...extra,
    });
  };
  for (const p of input.savedPlaces ?? []) add(p, "saved");
  for (const s of input.spotPool ?? []) {
    add(s.place, s.kind, { why: s.why || undefined, visitMin: s.visitMin ?? s.place.durationMin, length: s.length, bestTime: s.bestTime, pairsWith: s.pairsWith?.length ? s.pairsWith : undefined }, s.hours);
  }
  const food = await searchFood(deps, prefs.city, prefs.country, center).catch((e: Error) => {
    log("food-search-error", { message: e.message });
    return [] as Place[];
  });
  for (const p of food) add(p, "food_nearby");
  log("ai-plan-inputs", { places: places.length, saved: input.savedPlaces?.length ?? 0, food: food.length });

  // 2. Claude plans.
  const { output, usage } = await deps.tripPlanner.plan({
    prefs,
    days: dates.map((date, i) => ({ day: i + 1, date, weekday: weekdays[i] })),
    places,
  });
  log("ai-planned", { model: usage.model, costUsd: usage.costUsd, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });

  // 3. Check every place exists on the map.
  const warnings: string[] = [];
  const named = output.days.flatMap((d) => d.stops).filter((s) => !byId.has(s.placeId));
  const found = await lookUp(named.map((s) => s.name), deps.provider, prefs.city, prefs.country);
  const notFound = new Set<string>();

  const days = dates.map((date, i) => {
    const day = i + 1;
    const drafted = output.days.find((d) => d.day === day);
    const stops: PlanStop[] = [];
    const used = new Set<string>();
    for (const s of drafted?.stops ?? []) {
      const known = byId.get(s.placeId);
      const hit = known ? null : found.get(s.name);
      const place = known?.place ?? (hit ? { ...hit.place, category: s.category } : null);
      if (!place) {
        notFound.add(s.name);
        continue;
      }
      if (used.has(place.providerPlaceId)) continue;
      used.add(place.providerPlaceId);
      stops.push({
        id: `d${day}-s${stops.length}`,
        day,
        order: stops.length,
        start: hhmm(s.start),
        end: hhmm(s.end),
        kind: s.kind,
        place,
        origin: known?.saved ? "saved" : "suggested",
        note: s.note,
        travelMin: stops.length === 0 ? undefined : Math.max(0, Math.round(s.travelMin)),
        travelMode: stops.length === 0 ? undefined : s.travelMode,
        hoursChecked: s.kind === "visit" ? Boolean(known?.hours ?? hit?.hours ?? place.opens) : undefined,
      });
    }
    return { day, date, theme: drafted?.theme ?? "", stops, notes: drafted?.notes ?? [] };
  });
  const planned = days.filter((d) => d.stops.length > 0).length;
  if (planned < Math.ceil(prefs.days / 2)) throw new Error(`Claude's plan covered only ${planned} of ${prefs.days} days.`);
  if (notFound.size > 0) {
    const names = [...notFound].slice(0, 3).join(", ");
    warnings.push(`Jom could not find ${names}${notFound.size > 3 ? ` and ${notFound.size - 3} more` : ""} on the map, so ${notFound.size > 1 ? "they were" : "it was"} left out.`);
  }
  const missingSaved = (input.savedPlaces ?? []).filter((p) => !days.some((d) => d.stops.some((s) => s.place.providerPlaceId === p.providerPlaceId)));
  if (missingSaved.length > 0) warnings.push(`Not in this plan: ${missingSaved.map((p) => p.name).join(", ")}.`);

  // 4. Stays: Claude's areas, placed on the map for the stay card.
  const stays = await Promise.all(
    output.stays.map(async (s) => {
      const stayDays = s.days.filter((d) => d >= 1 && d <= prefs.days);
      const stopsThere = days.filter((d) => stayDays.includes(d.day)).flatMap((d) => d.stops.map((x) => x.place.location));
      const located = await deps.provider.geocode(`${s.areaName}, ${prefs.city}`, prefs.country).catch(() => null);
      return {
        areaName: s.areaName,
        center: located ?? (stopsThere.length ? centroid(stopsThere) : center),
        avgTravelMin: Math.max(0, Math.round(s.avgTravelMin)),
        days: stayDays,
        blurb: s.blurb,
      };
    }),
  );

  const plan = Plan.parse({
    title: output.title,
    days,
    stays: stays.filter((s) => s.days.length > 0),
    warnings: [...new Set([...output.warnings, ...warnings])],
  });
  return { plan, usage };
}

/** Well-rated places to eat around the city, so Claude can choose meals along each day's route. */
async function searchFood(deps: Deps, city: string, country: string, near: LatLng): Promise<Place[]> {
  const q = { city, country, category: "food" as const, near, radiusM: 12000, limit: 20 };
  const [a, b] = await Promise.all([
    deps.provider === deps.curated ? Promise.resolve([]) : deps.provider.searchPlaces(q),
    deps.curated.searchPlaces(q),
  ]);
  return [...b, ...a];
}

/** Looks up places Claude named itself. Without a name lookup (Amap, NAVER, starter lists) they cannot be checked. */
async function lookUp(names: string[], provider: MapProvider, city: string, country: string) {
  const out = new Map<string, { place: Place; hours?: string[] }>();
  if (!provider.findPlace) return out;
  const findPlace = provider.findPlace.bind(provider);
  const unique = [...new Set(names)];
  for (let i = 0; i < unique.length; i += LOOKUPS_AT_ONCE) {
    const batch = unique.slice(i, i + LOOKUPS_AT_ONCE);
    const hits = await Promise.all(batch.map((n) => findPlace(n, city, country).catch(() => null)));
    batch.forEach((n, j) => {
      const hit = hits[j];
      if (hit) out.set(n, hit);
    });
  }
  return out;
}

/** "9:00" -> "09:00"; anything unreadable stays as it is. */
function hhmm(t: string): string {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : t;
}

const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

