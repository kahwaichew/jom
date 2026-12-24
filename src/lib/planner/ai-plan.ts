import { type LatLng, type Place, Plan, type PlanStop, tripLegs } from "@/lib/domain/schemas";
import { dayPlanInput, type PlannerPlace, type TripPlanner } from "@/lib/llm/trip-planner";
import type { AgentWorld } from "./agent/tools";
import { type RunStep, runInline } from "./agent/run-step";
import { placeNotes } from "@/lib/plan-notes";
import { locateStays, matchStay, placeProvider, stayPlace } from "./booked-stays";
import { centroid, haversineM } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import type { Spot } from "@/lib/spots/types";
import type { PipelineInput, PipelineResult } from "./pipeline";
import { addDays } from "./time";

type Deps = {
  provider: MapProvider;
  curated: MapProvider;
  tripPlanner: TripPlanner;
  log?: (step: string, detail?: Record<string, unknown>) => void;
  /** Durable steps for map calls and the agent's turns (ADR 0021). In-process: runs them directly. */
  runStep?: RunStep;
  deadline?: number;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const LOOKUPS_AT_ONCE = 5;

/**
 * Claude plans the whole trip (ADR 0013): which places, which day, times,
 * meals, transport and where to stay, across every city of the trip and around
 * booked stays and tickets. Code gathers the inputs (preferences, saved places,
 * each city's map-verified spot pool, places to eat found on the map) and
 * checks only that every place in the plan exists on the map: a place Claude
 * names itself is looked up, and dropped with a note if it is not found
 * (ADR 0011). Throws if the plan is unusable, so the caller can fall back to
 * the code planner.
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

  const runStep = deps.runStep ?? runInline;
  const dayOfDate = (d: string) => Math.max(1, dates.filter((x) => x <= d).length);

  // Map calls, in one durable step: city centres, places to eat, booked hotels.
  const { centers, food, hotels } = await runStep("gather-map", async () => {
    const tripCities = tripLegs(prefs);
    const centers = await Promise.all(
      tripCities.map(async (leg, i) => (i === 0 ? center : ((await deps.provider.geocode(leg.city, leg.country).catch(() => null)) ?? center))),
    );
    const food = await Promise.all(
      tripCities.map((leg, i) =>
        searchFood(deps, leg.city, leg.country, centers[i]).catch((e: Error) => {
          log("food-search-error", { city: leg.city, message: e.message });
          return [] as Place[];
        }),
      ),
    );
    const legFor = (day: number) => tripCities.findLast((l) => l.firstDay <= day) ?? tripCities[0];
    const hotels = await locateStays(prefs.bookedStays, (s) => legFor(dayOfDate(s.checkIn)).country, deps.provider);
    return { centers, food, hotels };
  });
  // The trip's cities and where they are on the map.
  const legs = tripLegs(prefs).map((leg, i) => ({ ...leg, center: centers[i] }));
  const legOfDay = (day: number) => legs.findLast((l) => l.firstDay <= day) ?? legs[0];
  const nearestLeg = (loc: LatLng) => legs.reduce((a, b) => (haversineM(b.center, loc) < haversineM(a.center, loc) ? b : a));

  // 1. Gather real places: saved, each city's famous spots and day trips, and places to eat on the map.
  const byId = new Map<string, { place: Place; saved: boolean; hours?: string[] }>();
  const places: PlannerPlace[] = [];
  const add = (place: Place, source: PlannerPlace["source"], city: (typeof legs)[number], extra: Partial<PlannerPlace> = {}, hours?: string[]) => {
    if (byId.has(place.providerPlaceId)) return;
    byId.set(place.providerPlaceId, { place, saved: source === "saved", hours });
    places.push({
      id: place.providerPlaceId,
      name: place.name,
      localName: place.localName,
      source,
      city: city.city,
      category: place.category,
      rating: place.rating,
      reviews: place.reviewCount,
      priceLevel: place.priceLevel,
      area: place.area,
      lat: round(place.location.lat, 4),
      lng: round(place.location.lng, 4),
      kmFromCentre: round(haversineM(city.center, place.location) / 1000, 1),
      hours: tripHours(hours),
      ...extra,
    });
  };
  const spotExtra = (s: Spot): Partial<PlannerPlace> => ({
    why: s.why || undefined,
    visitMin: s.visitMin ?? s.place.durationMin,
    length: s.length,
    bestTime: s.bestTime,
    pairsWith: s.pairsWith?.length ? s.pairsWith : undefined,
  });
  for (const p of input.savedPlaces ?? []) add(p, "saved", nearestLeg(p.location));
  const pools = input.spotPools ?? [{ city: prefs.city, country: prefs.country, spots: input.spotPool ?? [] }];
  for (const pool of pools) {
    const leg = legs.find((l) => l.city === pool.city && l.country === pool.country) ?? legs[0];
    for (const s of pool.spots) add(s.place, s.kind, leg, spotExtra(s), s.hours);
  }
  food.forEach((list, i) => list.forEach((p) => add(p, "food_nearby", legs[i])));
  log("ai-plan-inputs", { places: places.length, cities: legs.length, saved: input.savedPlaces?.length ?? 0 });

  // 2. Claude plans: as an agent with tools (ADR 0021), or in one call (ADR 0013).
  const { legs: _legs, bookedStays: _booked, tickets, itinerary, otherBookings, travellerNotes, ...rest } = prefs;
  // Booked hotels on the map, so Claude can route each day from and back to them.
  const hotelsIn = hotels.map(({ location, ...s }, i) => ({ ...s, id: `hotel-${i + 1}`, ...(location ? { lat: round(location.lat, 4), lng: round(location.lng, 4) } : {}) }));
  const days = dates.map((date, i) => {
    const plan = dayPlanInput(itinerary[i]);
    return { day: i + 1, date, weekday: weekdays[i], city: legOfDay(i + 1).city, ...(plan ? { plan } : {}) };
  });
  const known = new Map(places.map((p) => [p.id, p]));
  const world: AgentWorld = {
    check: {
      days,
      places: known,
      countryOf: (city) => legs.find((l) => l.city === city)?.country ?? prefs.country,
      savedIds: (input.savedPlaces ?? []).map((p) => p.providerPlaceId).filter((id) => known.has(id)),
      hotels: hotelsIn.map((h) => ({ id: h.id, name: h.name, lat: h.lat, lng: h.lng })),
      tickets,
      budget: prefs.budget,
      pace: prefs.pace,
      slow: prefs.elders > 0 || prefs.infants > 0,
      infants: prefs.infants > 0,
    },
    legs: legs.map(({ city, country, center }) => ({ city, country, center })),
    provider: deps.provider,
    addFound: ({ place, hours, city }) => {
      add(place, "search", legs.find((l) => l.city === city) ?? legs[0], {}, hours);
      const added = places.find((p) => p.id === place.providerPlaceId)!;
      known.set(added.id, added);
      return added;
    },
    tripHours,
  };
  const { output, usage } = await deps.tripPlanner.plan(
    {
      prefs: rest,
      days,
      legs: legs.map(({ city, country, firstDay, days }) => ({ city, country, firstDay, days })),
      bookedStays: hotelsIn,
      tickets,
      ...(otherBookings.length ? { otherBookings } : {}),
      ...(travellerNotes ? { travellerNotes } : {}),
      // A copy: places the agent finds later are added to `places`, not to what Claude was first sent.
      places: [...places],
    },
    { world, runStep, deadline: deps.deadline },
  );
  log("ai-planned", { model: usage.model, costUsd: usage.costUsd, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });

  // 3. Check every place exists on the map, searching in the city of the day it is planned on.
  const warnings: string[] = [];
  const named = output.days.flatMap((d) => d.stops.filter((s) => s.kind !== "stay" && !byId.has(s.placeId)).map((s) => ({ name: s.name, leg: legOfDay(d.day) })));
  const stayQueries = output.stays.map((s) => {
    const leg = legOfDay(s.days.find((d) => d >= 1 && d <= prefs.days) ?? 1);
    return s.booked && matchStay(s.areaName, hotels)?.location ? null : { text: s.booked ? s.areaName : `${s.areaName}, ${leg.city}`, country: leg.country };
  });
  // Map calls, in one durable step: places Claude named itself, and where each stay is.
  const verified = await runStep("verify-places", async () => ({
    found: [...(await lookUp(named, deps.provider)).entries()],
    stayCentres: await Promise.all(stayQueries.map((q) => (q ? deps.provider.geocode(q.text, q.country).catch(() => null) : Promise.resolve(null)))),
  }));
  const found = new Map(verified.found);
  const notFound = new Set<string>();

  const planDays = dates.map((date, i) => {
    const day = i + 1;
    const leg = legOfDay(day);
    const drafted = output.days.find((d) => d.day === day);
    const stops: PlanStop[] = [];
    const used = new Set<string>();
    for (const s of drafted?.stops ?? []) {
      if (s.kind === "stay") {
        // Check-in and check-out at a booked hotel; one Claude made up is dropped.
        const hotel = matchStay(s.name, hotels);
        if (!hotel?.location || s.stayAction === "none") continue;
        const place = stayPlace(hotel.name, hotel.location, placeProvider(deps.provider.id));
        stops.push({
          id: `d${day}-s${stops.length}`,
          day,
          order: stops.length,
          start: hhmm(s.start),
          end: hhmm(s.end),
          kind: "stay",
          stayAction: s.stayAction,
          place,
          origin: "saved",
          note: s.note,
          travelMin: Math.max(0, Math.round(s.travelMin)),
          travelMode: s.travelMode,
        });
        continue;
      }
      const known = byId.get(s.placeId);
      const hit = known ? null : found.get(lookupKey(s.name, leg.city));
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
        dishes: dishesOf(s),
        // For the first stop: from where the traveller slept.
        travelMin: Math.max(0, Math.round(s.travelMin)),
        travelMode: s.travelMode,
        hoursChecked: s.kind === "visit" ? Boolean(known?.hours ?? hit?.hours ?? place.opens) : undefined,
      });
    }
    const back = drafted && drafted.returnMin > 0 && day < prefs.days ? { returnMin: Math.round(drafted.returnMin), returnMode: drafted.returnMode } : {};
    return { day, date, theme: drafted?.theme ?? "", city: drafted?.city || leg.city, stops, notes: drafted?.notes ?? [], ...back };
  });
  const planned = planDays.filter((d) => d.stops.length > 0).length;
  if (planned < Math.ceil(prefs.days / 2)) throw new Error(`Claude's plan covered only ${planned} of ${prefs.days} days.`);
  if (notFound.size > 0) {
    const names = [...notFound].slice(0, 3).join(", ");
    warnings.push(`Jom could not find ${names}${notFound.size > 3 ? ` and ${notFound.size - 3} more` : ""} on the map, so ${notFound.size > 1 ? "they were" : "it was"} left out.`);
  }
  const missingSaved = (input.savedPlaces ?? []).filter((p) => !planDays.some((d) => d.stops.some((s) => s.place.providerPlaceId === p.providerPlaceId)));
  if (missingSaved.length > 0) warnings.push(`Not in this plan: ${missingSaved.map((p) => p.name).join(", ")}.`);

  // 4. Stays: Claude's choices (booked ones included), placed on the map for the stay card.
  const stays = output.stays.map((s, i) => {
      const stayDays = s.days.filter((d) => d >= 1 && d <= prefs.days);
      const leg = legOfDay(stayDays[0] ?? 1);
      const stopsThere = planDays.filter((d) => stayDays.includes(d.day)).flatMap((d) => d.stops.map((x) => x.place.location));
      const hotel = s.booked ? matchStay(s.areaName, hotels) : undefined;
      const located = hotel?.location ?? verified.stayCentres[i];
      return {
        areaName: s.areaName,
        center: located ?? (stopsThere.length ? centroid(stopsThere) : leg.center),
        avgTravelMin: Math.max(0, Math.round(s.avgTravelMin)),
        days: stayDays,
        blurb: s.blurb,
        booked: s.booked || undefined,
      };
    });

  // Notes that name a stop belong to its day, even if Claude listed them for the whole trip.
  const plan = placeNotes(Plan.parse({
    title: output.title,
    days: planDays,
    stays: stays.filter((s) => s.days.length > 0),
    warnings: [...new Set([...output.warnings, ...warnings])],
  }));
  return { plan, usage };
}

/** Well-rated places to eat around a city, so Claude can choose meals along each day's route. */
export async function searchFood(deps: Pick<Deps, "provider" | "curated">, city: string, country: string, near: LatLng): Promise<Place[]> {
  const q = { city, country, category: "food" as const, near, radiusM: 12000, limit: 20 };
  const [a, b] = await Promise.all([
    deps.provider === deps.curated ? Promise.resolve([]) : deps.provider.searchPlaces(q),
    deps.curated.searchPlaces(q),
  ]);
  return [...b, ...a];
}

export const lookupKey = (name: string, city: string) => `${city}\u0000${name}`;

/** Looks up places Claude named itself. Without a name lookup (Amap, NAVER, starter lists) they cannot be checked. */
export async function lookUp(named: { name: string; leg: { city: string; country: string } }[], provider: MapProvider) {
  const out = new Map<string, { place: Place; hours?: string[] }>();
  if (!provider.findPlace) return out;
  const findPlace = provider.findPlace.bind(provider);
  const unique = [...new Map(named.map((n) => [lookupKey(n.name, n.leg.city), n])).values()];
  for (let i = 0; i < unique.length; i += LOOKUPS_AT_ONCE) {
    const batch = unique.slice(i, i + LOOKUPS_AT_ONCE);
    const hits = await Promise.all(batch.map((n) => findPlace(n.name, n.leg.city, n.leg.country).catch(() => null)));
    batch.forEach((n, j) => {
      const hit = hits[j];
      if (hit) out.set(lookupKey(n.name, n.leg.city), hit);
    });
  }
  return out;
}

/** "9:00" -> "09:00"; anything unreadable stays as it is. */
export function hhmm(t: string): string {
  const m = t.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : t;
}

export const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Dishes for a meal stop only, trimmed: Claude may send them for other stops by mistake. */
export function dishesOf(s: { kind: string; dishes?: string[] }): string[] | undefined {
  if (s.kind !== "meal") return undefined;
  const out = (s.dishes ?? []).map((d) => d.trim()).filter((d) => d.length > 0 && d.length <= 60).slice(0, 3);
  return out.length ? out : undefined;
}
