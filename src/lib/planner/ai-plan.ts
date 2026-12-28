import { type LatLng, type Place, Plan, type PlanStop, tripLegs } from "@/lib/domain/schemas";
import { dayPlanInput, type PlannerPlace, type TripPlanner } from "@/lib/llm/trip-planner";
import type { AgentWorld } from "./agent/tools";
import { type RunStep, runInline } from "./agent/run-step";
import { placeNotes } from "@/lib/plan-notes";
import { locateStays, matchStay, placeProvider, stayPlace } from "./booked-stays";
import { withEnglishName } from "@/lib/maps/chinese-names";
import { centroid, haversineM, roughMinutes } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import { SEARCH_LIMIT, SearchLimitError } from "@/lib/maps/search-limit";
import type { Spot } from "@/lib/spots/types";
import type { PipelineInput, PipelineResult } from "./pipeline";
import { type Roads, withRoadTimes } from "./road-times";
import { hasDinner, hhmm, insideOf } from "./day-shape";
import { lookUp, lookupKey, type NamedHit } from "./look-up";
import { addDays } from "./time";

type Deps = {
  provider: MapProvider;
  tripPlanner: TripPlanner;
  log?: (step: string, detail?: Record<string, unknown>) => void;
  /** Durable steps for map calls and the agent's turns (ADR 0021). In-process: runs them directly. */
  runStep?: RunStep;
  deadline?: number;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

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
  const { centers, food, hotels, limitHit } = await runStep("gather-map", async () => {
    const tripCities = tripLegs(prefs);
    const centers = await Promise.all(
      tripCities.map(async (leg, i) => (i === 0 ? center : ((await deps.provider.geocode(leg.city, leg.country).catch(() => null)) ?? center))),
    );
    const legFor = (day: number) => tripCities.findLast((l) => l.firstDay <= day) ?? tripCities[0];
    const hotels = await locateStays(prefs.bookedStays, (s) => {
      const leg = legFor(dayOfDate(s.checkIn));
      return { city: leg.city, country: leg.country, center: centers[tripCities.indexOf(leg)] };
    }, deps.provider);
    // Places to eat are looked for where the traveller sleeps and goes. A city's own point on the map can
    // be its government office: Dali's is across the lake from the old town.
    const food = await Promise.all(
      tripCities.map(async (leg, i) => {
        const nights = hotels.filter((h) => h.location && legFor(dayOfDate(h.checkIn)) === leg).map((h) => h.location!);
        const spots = (input.spotPools?.find((p) => p.city === leg.city && p.country === leg.country)?.spots ?? (tripCities.length === 1 ? input.spotPool : undefined) ?? []).filter((s) => s.kind === "spot").map((s) => s.place.location);
        const around = apart(nights.length ? nights : [spots.length >= 5 ? middle(spots) : centers[i]]);
        const lists = await Promise.all(
          around.map((near) =>
            searchFood(deps, leg.city, leg.country, near, leg.days).catch((e: Error) => {
              log("food-search-error", { city: leg.city, message: e.message });
              return [] as Place[];
            }),
          ),
        );
        return lists.flat();
      }),
    );
    return { centers, food, hotels, limitHit: deps.provider.limitHit };
  });
  // Said before Claude is paid for a plan without places to eat or the booked hotel.
  if (limitHit) throw new SearchLimitError();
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
  // Places Claude names itself, once the agent has asked the map about them. Null: not found.
  const named = new Map<string, NamedHit | null>();
  const roads: Roads = new Map();
  const world: AgentWorld = {
    check: {
      days,
      places: known,
      named,
      roads,
      dietary: prefs.dietary,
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
      ...(deps.provider.findPlace ? {} : { onlyListedPlaces: true as const }),
      // A copy: places the agent finds later are added to `places`, not to what Claude was first sent.
      places: [...places],
    },
    { world, runStep, deadline: deps.deadline },
  );
  log("ai-planned", { model: usage.model, costUsd: usage.costUsd, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });

  // 3. Check every place exists on the map, searching in the city of the day it is planned on.
  const warnings: string[] = [];
  const unchecked = output.days
    .flatMap((d) => d.stops.filter((s) => s.kind !== "stay" && !byId.has(s.placeId)).map((s) => ({ name: s.name, leg: legOfDay(d.day) })))
    .filter((n) => !named.get(lookupKey(n.name, n.leg.city)));
  const stayQueries = output.stays.map((s) => {
    const leg = legOfDay(s.days.find((d) => d >= 1 && d <= prefs.days) ?? 1);
    // A booked hotel was looked for already; asking again could only find another one.
    return s.booked && matchStay(s.areaName, hotels) ? null : { text: s.booked ? s.areaName : `${s.areaName}, ${leg.city}`, country: leg.country };
  });
  // Map calls, in one durable step: places Claude named itself, and where each stay is.
  const verified = await runStep("verify-places", async () => ({
    found: [...(await lookUp(unchecked, deps.provider)).entries()],
    stayCentres: await Promise.all(stayQueries.map((q) => (q ? deps.provider.geocode(q.text, q.country).catch(() => null) : Promise.resolve(null)))),
    // Read last: set by either of the two above. The plan is still good, only some places could not be checked.
    limitHit: deps.provider.limitHit,
  }));
  const found = new Map([...[...named].flatMap(([key, hit]) => (hit ? [[key, hit] as const] : [])), ...verified.found]);

  const drafted = dates.map((date, i) => {
    const day = i + 1;
    const leg = legOfDay(day);
    const drafted = output.days.find((d) => d.day === day);
    const stops: PlanStop[] = [];
    const used = new Set<string>();
    const notFound = new Set<string>();
    const noPin: string[] = [];
    for (const s of drafted?.stops ?? []) {
      if (s.kind === "stay") {
        // Check-in and check-out at a booked hotel; one Claude made up is dropped.
        const hotel = matchStay(s.name, hotels);
        if (!hotel || s.stayAction === "none") continue;
        if (!hotel.location) {
          noPin.push(`${s.stayAction === "check_in" ? "Check in at" : "Check out of"} ${hotel.name} around ${hhmm(s.start)}. Jom could not find it on the map, so it is not shown there.`);
          continue;
        }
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
      const place = known?.place ?? (hit ? { ...withEnglishName(hit.place, s.name), category: s.category } : null);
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
        inside: insideOf(s),
        // For the first stop: from where the traveller slept.
        travelMin: Math.max(0, Math.round(s.travelMin)),
        travelMode: s.travelMode,
        hoursChecked: s.kind === "visit" ? Boolean(known?.hours ?? hit?.hours ?? place.opens) : undefined,
      });
    }
    walkNextDoor(stops);
    const notes = [...(drafted?.notes ?? []), ...noPin];
    if (drafted?.freeTime?.trim()) notes.push(drafted.freeTime.trim());
    else if (!stops.some((s) => s.kind !== "stay") && !prefs.tickets.some((t) => [t.departAt, t.arriveAt].some((at) => at?.startsWith(dates[day - 1])))) notes.push(EMPTY_DAY);
    // Said on the day it happens, where the traveller sees it: a gap in the day is never left unexplained.
    if (notFound.size > 0) notes.push(`${verified.limitHit ? `${SEARCH_LIMIT} and could not check ${[...notFound].join(", ")}` : `Jom could not find ${[...notFound].join(", ")} on the map`}, so ${notFound.size > 1 ? "they were" : "it was"} left out.`);
    if (stops.length > 0 && !hasDinner(stops)) notes.push(drafted?.noDinner.trim() || NO_DINNER);
    const back = drafted && drafted.returnMin > 0 && day < prefs.days ? { returnMin: Math.round(drafted.returnMin), returnMode: drafted.returnMode } : {};
    return { day, date, theme: drafted?.theme ?? "", city: drafted?.city || leg.city, stops, notes, ...back };
  });
  // The minutes shown are the road's, also for a leg the checker ran out of turns to fix.
  const hotelOn = (night: number) => {
    const stay = output.stays.find((s) => s.booked && s.days.includes(night));
    return (stay && matchStay(stay.areaName, hotels)?.location) || undefined;
  };
  const planDays = await withRoadTimes(drafted, { hotelOn, tickets, roads }, deps.provider, runStep);
  const planned = planDays.filter((d) => d.stops.length > 0).length;
  if (planned < Math.ceil(prefs.days / 2)) throw new Error(`Claude's plan covered only ${planned} of ${prefs.days} days.`);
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

/** Closer than this is walked, whatever the plan says: "15 min by taxi" to the place next door is a slip, not a choice. */
const NEXT_DOOR_KM = 0.3;

function walkNextDoor(stops: PlanStop[]) {
  stops.forEach((s, i) => {
    if (i === 0 || s.travelMode === "walk") return;
    const km = haversineM(stops[i - 1].place.location, s.place.location) / 1000;
    if (km > NEXT_DOOR_KM) return;
    s.travelMode = "walk";
    s.travelMin = roughMinutes(km, "walk");
  });
}

const EMPTY_DAY = "Nothing is planned for this day yet. Ask Jom to fill it.";
const NO_DINNER = "No dinner is planned this evening. Pick a place near your last stop, or ask Jom to add one.";

/** One search finds at most 20 places, and no place is used twice: past this many days, lunches and dinners need a second one. */
const ONE_FOOD_SEARCH_DAYS = 5;

/** The middle of a city's spots: the median, so one far-off spot does not move it. */
function middle(points: LatLng[]): LatLng {
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
}

/** Up to two points at least 5 km from each other: hotels close together share one search. */
function apart(points: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  for (const p of points) if (out.length < 2 && out.every((q) => haversineM(p, q) >= 5_000)) out.push(p);
  return out;
}

/** Well-rated places to eat around a city, so Claude can choose meals along each day's route. */
export async function searchFood(deps: Pick<Deps, "provider">, city: string, country: string, near: LatLng, days = 1): Promise<Place[]> {
  const q = { city, country, category: "food" as const, near, radiusM: 12000, limit: 20 };
  const [first, more] = await Promise.all([
    deps.provider.searchPlaces(q),
    // A bonus: without it the plan still has the first list.
    days > ONE_FOOD_SEARCH_DAYS ? deps.provider.searchPlaces({ ...q, query: "dinner restaurants" }).catch(() => [] as Place[]) : [],
  ]);
  return [...first, ...more];
}

export const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

/** Dishes for a meal stop only, trimmed: Claude may send them for other stops by mistake. */
export function dishesOf(s: { kind: string; dishes?: string[] }): string[] | undefined {
  if (s.kind !== "meal") return undefined;
  const out = (s.dishes ?? []).map((d) => d.trim()).filter((d) => d.length > 0 && d.length <= 60).slice(0, 3);
  return out.length ? out : undefined;
}
