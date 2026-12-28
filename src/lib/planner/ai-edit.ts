import { type EditChange, type EditRequest, type Place, Plan, type PlanStop, tripLegs, type TripPreferences } from "@/lib/domain/schemas";
import type { LlmUsage } from "@/lib/llm/types";
import type { EditorStop, TripEditor } from "@/lib/llm/trip-editor";
import type { PlannerPlace } from "@/lib/llm/trip-planner";
import { centroid, haversineM } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import { SEARCH_LIMIT } from "@/lib/maps/search-limit";
import type { Spot } from "@/lib/spots/types";
import { dishesOf, round, searchFood } from "./ai-plan";
import { hhmm, insideOf } from "./day-shape";
import { runInline } from "./agent/run-step";
import { withRoadTimes } from "./road-times";
import { lookUp, lookupKey } from "./look-up";
import { locateHotel, bookedInPlan, matchStay, placeProvider, stayDays, stayNights, stayPlace } from "./booked-stays";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The traveller asked for something the edit cannot do; shown as it is, and the edit is refunded. */
export class EditError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EditError";
  }
}

const EDIT_LIMIT = `${SEARCH_LIMIT}, so it can't look up new places for this trip. Please try again tomorrow.`;

/** Edits that only rearrange the plan need no new places, so they still work once the day's searches are used up. */
export const needsSearches = (request: EditRequest) => request.kind === "ask" || request.kind === "replace" || request.kind === "add_stay";
export const editLimitReached = () => new EditError(EDIT_LIMIT);

/** The booked hotel is not on the map, or nobody could look today. */
export const hotelNotFound = (name: string, provider: MapProvider) =>
  provider.limitHit ? editLimitReached() : new EditError(`Jom couldn't find ${name} on the map. Try its full name or address.`);

export function findStop(plan: Plan, stopId: string): PlanStop | undefined {
  return plan.days.flatMap((d) => d.stops).find((s) => s.id === stopId);
}

/**
 * Which days an edit may change: the stop's day, both days for a move, the
 * chosen day for a question about one day, or the whole trip. Throws an
 * EditError for a request that makes no sense on this plan.
 */
export function editScope(plan: Plan, request: EditRequest): number[] {
  const allDays = plan.days.map((d) => d.day);
  if (request.kind === "add_stay") {
    const { stay } = request;
    if (stay.checkOut <= stay.checkIn) throw new EditError("Check-out must be after check-in.");
    const days = stayDays(stay, plan.days.map((d) => d.date));
    if (stayNights(stay, plan.days.map((d) => d.date)).length === 0) throw new EditError("Those nights are not part of this trip.");
    return days;
  }
  if (request.kind === "add_place") {
    if (plan.days.some((d) => d.stops.some((s) => s.place.providerPlaceId === request.place.providerPlaceId))) {
      throw new EditError(`${request.place.name} is already in this trip.`);
    }
    if (request.day === undefined) return allDays;
    if (!allDays.includes(request.day)) throw new EditError("That day is not in this trip.");
    return [request.day];
  }
  if (request.kind === "ask") {
    if (request.day === undefined) return allDays;
    if (!allDays.includes(request.day)) throw new EditError("That day is not in this trip.");
    return [request.day];
  }
  const stop = findStop(plan, request.stopId);
  if (!stop) throw new EditError("That stop is no longer in the plan.");
  if (stop.kept && request.kind !== "more_time") throw new EditError(`${stop.place.name} is kept. Unkeep it first to change it.`);
  if (request.kind === "move") {
    if (!allDays.includes(request.toDay)) throw new EditError("That day is not in this trip.");
    if (request.toDay === stop.day) throw new EditError(`${stop.place.name} is already on Day ${stop.day}.`);
    return [stop.day, request.toDay].sort((a, b) => a - b);
  }
  return [stop.day];
}

/** The request in plain words, for Claude. */
export function describeRequest(plan: Plan, request: EditRequest): string {
  if (request.kind === "ask") return request.day ? `On Day ${request.day}: ${request.text}` : request.text;
  if (request.kind === "add_place") {
    const { name, providerPlaceId } = request.place;
    return `Add "${name}" (placeId ${providerPlaceId}, listed in places with source saved) to ${request.day ? `Day ${request.day}` : "the day where it fits the route best"}, at a time it is open, and adjust that day's times and travel so it still flows. Drop or shorten a suggested stop only if the day would be too full, and say which.`;
  }
  if (request.kind === "add_stay") {
    const { name, checkIn, checkOut } = request.stay;
    return `The traveller booked "${name}" (see newStay) for the nights from ${checkIn} to ${checkOut}. Add a check_in stop and a check_out stop there, start and end each of those days from this hotel with real travel times, and re-plan the routes of those days if the hotel is far from where they go (keep saved and kept stops).`;
  }
  const stop = findStop(plan, request.stopId);
  const name = stop?.place.name ?? "this stop";
  if (stop?.kind === "stay") return `Change the ${stop.stayAction === "check_out" ? "check-out" : "check-in"} at "${name}" on Day ${stop.day}.`;
  const day = stop?.day ?? 1;
  switch (request.kind) {
    case "replace":
      return `Replace "${name}" on Day ${day} with a different place that suits this traveller and fits the day's route${request.hint ? `. The traveller wants: ${request.hint}` : ""}.`;
    case "remove":
      return `Remove "${name}" from Day ${day}, then adjust the day's times and travel so it still flows. Add something else only if the day would be left nearly empty.`;
    case "move":
      return `Move "${name}" from Day ${day} to Day ${request.toDay}, and rearrange both days so their routes, meals and times still make sense.`;
    case "more_time":
      return `Give more time at "${name}" on Day ${day}. Shorten, move later or drop other stops that day if needed, and say which.`;
  }
}

type Deps = {
  provider: MapProvider;
  editor: TripEditor;
  /** Each trip city's spot pool, as stored; empty when there is none. */
  spotPools: { city: string; country: string; spots: Spot[] }[];
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

export type EditResult = { proposal: Plan; changes: EditChange[]; summary: string; usage: LlmUsage };

/**
 * One AI edit (ADR 0014). Claude rewrites only the days in scope; code gives it
 * the current plan and real candidate places, checks every new place exists on
 * the map (ADR 0011), puts back any kept stop it dropped, and returns the
 * proposed plan for the traveller to preview. Stays and other days are untouched.
 * Throws an EditError when nothing changed, so the edit is refunded.
 */
export async function editWithClaude(
  prefs: TripPreferences,
  plan: Plan,
  request: EditRequest,
  scope: number[],
  deps: Deps,
): Promise<EditResult> {
  const log = deps.log ?? (() => {});
  const legs = tripLegs(prefs);
  const legOfDay = (day: number) => legs.findLast((l) => l.firstDay <= day) ?? legs[0];
  const cityOfDay = (day: number) => plan.days.find((d) => d.day === day)?.city || legOfDay(day).city;
  const dates = plan.days.map((d) => d.date);

  // Booked hotels: those in the plan, and the one being added.
  const hotels = bookedInPlan(plan.stays).map((h) => ({ name: h.name, location: h.location }));
  let newStay: { name: string; checkIn: string; checkOut: string; lat: number; lng: number; nights: number[] } | undefined;
  if (request.kind === "add_stay") {
    const { stay } = request;
    const nights = stayNights(stay, dates);
    const at = await locateHotel(stay.name, legOfDay(nights[0] ?? 1), deps.provider);
    if (!at) throw hotelNotFound(stay.name, deps.provider);
    newStay = { ...stay, lat: round(at.lat, 5), lng: round(at.lng, 5), nights };
    hotels.unshift({ name: stay.name, location: at });
  }

  // Places already in the plan, with whether the traveller saved them.
  const inPlan = new Map<string, { place: Place; stop: PlanStop }>();
  for (const d of plan.days) for (const s of d.stops) inPlan.set(s.place.providerPlaceId, { place: s.place, stop: s });

  // Candidates for the cities of the editable days: famous spots, day trips and places to eat nearby.
  const scopeLegs = [...new Map(scope.map((d) => legOfDay(d)).map((l) => [`${l.city}|${l.country}`, l])).values()];
  const candidates = new Map<string, { place: Place; hours?: string[] }>();
  const places: PlannerPlace[] = [];
  for (const leg of scopeLegs) {
    const stopsThere = plan.days.filter((d) => cityOfDay(d.day) === leg.city).flatMap((d) => d.stops.map((s) => s.place.location));
    const center = stopsThere.length ? centroid(stopsThere) : null;
    if (!center) continue;
    const add = (place: Place, source: PlannerPlace["source"], extra: Partial<PlannerPlace> = {}, hours?: string[]) => {
      if (inPlan.has(place.providerPlaceId) || candidates.has(place.providerPlaceId)) return;
      candidates.set(place.providerPlaceId, { place, hours });
      places.push({
        id: place.providerPlaceId,
        name: place.name,
        localName: place.localName,
        source,
        city: leg.city,
        category: place.category,
        rating: place.rating,
        reviews: place.reviewCount,
        priceLevel: place.priceLevel,
        area: place.area,
        lat: round(place.location.lat, 4),
        lng: round(place.location.lng, 4),
        kmFromCentre: round(haversineM(center, place.location) / 1000, 1),
        hours,
        ...extra,
      });
    };
    const pool = deps.spotPools.find((p) => p.city === leg.city && p.country === leg.country);
    for (const s of pool?.spots ?? []) {
      add(s.place, s.kind, { why: s.why || undefined, visitMin: s.visitMin ?? s.place.durationMin, length: s.length, bestTime: s.bestTime, pairsWith: s.pairsWith?.length ? s.pairsWith : undefined }, s.hours);
    }
    const food = await searchFood(deps, leg.city, leg.country, center).catch((e: Error) => {
      log("food-search-error", { city: leg.city, message: e.message });
      return [] as Place[];
    });
    for (const p of food) add(p, "food_nearby");
  }

  // "Add a place": the picked place is offered to Claude even if it is not near the day's stops.
  if (request.kind === "add_place" && !candidates.has(request.place.providerPlaceId)) {
    const p = request.place;
    // The trip city with a stop nearest to the place.
    const nearestDay = plan.days
      .flatMap((d) => d.stops.map((s) => ({ day: d.day, m: haversineM(s.place.location, p.location) })))
      .reduce((a, b) => (b.m < a.m ? b : a), { day: 1, m: Infinity }).day;
    const leg = legOfDay(request.day ?? nearestDay);
    const stopsThere = plan.days.filter((d) => cityOfDay(d.day) === leg.city).flatMap((d) => d.stops.map((s) => s.place.location));
    candidates.set(p.providerPlaceId, { place: p });
    places.push({
      id: p.providerPlaceId,
      name: p.name,
      localName: p.localName,
      source: "saved",
      city: leg.city,
      category: p.category,
      rating: p.rating,
      reviews: p.reviewCount,
      priceLevel: p.priceLevel,
      area: p.area,
      lat: round(p.location.lat, 4),
      lng: round(p.location.lng, 4),
      kmFromCentre: stopsThere.length ? round(haversineM(centroid(stopsThere), p.location) / 1000, 1) : 0,
    });
  }

  const poolInfo = new Map(deps.spotPools.flatMap((p) => p.spots.map((s) => [s.place.providerPlaceId, s] as const)));
  const asEditorStop = (s: PlanStop): EditorStop => ({
    placeId: s.place.providerPlaceId,
    name: s.place.name,
    category: s.place.category,
    kind: s.kind,
    stayAction: s.stayAction,
    start: s.start,
    end: s.end,
    travelMin: s.travelMin,
    travelMode: s.travelMode,
    note: s.note,
    dishes: s.dishes,
    inside: s.inside,
    kept: s.kept || undefined,
    saved: s.origin === "saved" || undefined,
    visitMin: poolInfo.get(s.place.providerPlaceId)?.visitMin,
    length: poolInfo.get(s.place.providerPlaceId)?.length,
  });

  const { legs: _legs, bookedStays, tickets, ...rest } = prefs;
  const { output, usage } = await deps.editor.edit({
    prefs: rest,
    request: describeRequest(plan, request),
    editableDays: scope,
    plan: plan.days.map((d) => ({
      day: d.day,
      date: d.date,
      weekday: WEEKDAYS[new Date(`${d.date}T00:00:00Z`).getUTCDay()],
      city: cityOfDay(d.day),
      theme: d.theme,
      notes: d.notes,
      stops: d.stops.map(asEditorStop),
    })),
    stays: plan.stays.map((s) => ({ areaName: s.areaName, days: s.days, booked: s.booked })),
    bookedStays,
    newStay,
    tickets,
    places,
  });
  log("ai-edited", { model: usage.model, costUsd: usage.costUsd, changes: output.changes.length });

  // Places used on days Claude may not change stay off the edited days.
  const usedElsewhere = new Set(plan.days.filter((d) => !scope.includes(d.day)).flatMap((d) => d.stops.map((s) => s.place.providerPlaceId)));
  const named = output.days
    .filter((d) => scope.includes(d.day))
    .flatMap((d) => d.stops.filter((s) => s.kind !== "stay" && !inPlan.has(s.placeId) && !candidates.has(s.placeId)).map((s) => ({ name: s.name, leg: { city: cityOfDay(d.day), country: legOfDay(d.day).country } })));
  const found = await lookUp(named, deps.provider);
  const notFound = new Set<string>();
  const used = new Set<string>();

  const days = plan.days.map((old) => {
    if (!scope.includes(old.day)) return old;
    const drafted = output.days.find((d) => d.day === old.day);
    if (!drafted) return old;
    const stops: PlanStop[] = [];
    for (const s of drafted.stops) {
      if (s.kind === "stay") {
        const hotel = matchStay(s.name, hotels);
        if (!hotel || s.stayAction === "none") continue;
        stops.push({
          id: "",
          day: old.day,
          order: 0,
          start: hhmm(s.start),
          end: hhmm(s.end),
          kind: "stay",
          stayAction: s.stayAction,
          place: stayPlace(hotel.name, hotel.location, placeProvider(deps.provider.id)),
          origin: "saved",
          note: s.note,
          travelMin: Math.max(0, Math.round(s.travelMin)),
          travelMode: s.travelMode,
        });
        continue;
      }
      const existing = inPlan.get(s.placeId);
      const candidate = candidates.get(s.placeId);
      const hit = existing || candidate ? null : found.get(lookupKey(s.name, cityOfDay(old.day)));
      const place = existing?.place ?? candidate?.place ?? (hit ? { ...hit.place, category: s.category } : null);
      if (!place) {
        notFound.add(s.name);
        continue;
      }
      if (used.has(place.providerPlaceId) || usedElsewhere.has(place.providerPlaceId)) continue;
      used.add(place.providerPlaceId);
      stops.push({
        id: "",
        day: old.day,
        order: 0,
        start: hhmm(s.start),
        end: hhmm(s.end),
        kind: s.kind,
        place,
        origin: existing?.stop.origin ?? (request.kind === "add_place" && place.providerPlaceId === request.place.providerPlaceId ? "saved" : "suggested"),
        note: s.note,
        dishes: dishesOf(s) ?? (s.kind === "meal" ? existing?.stop.dishes : undefined),
        // Dropped by mistake: the old steps still hold only if the visit kept its times.
        inside: insideOf(s) ?? (existing?.stop.start === hhmm(s.start) && existing.stop.end === hhmm(s.end) ? existing.stop.inside : undefined),
        travelMin: Math.max(0, Math.round(s.travelMin)),
        travelMode: s.travelMode,
        hoursChecked: s.kind === "visit" ? (existing?.stop.hoursChecked ?? Boolean(candidate?.hours ?? hit?.hours ?? place.opens)) : undefined,
        kept: existing?.stop.kept,
      });
    }
    // A kept stop always stays where the traveller pinned it.
    for (const k of old.stops.filter((s) => s.kept)) {
      if (!used.has(k.place.providerPlaceId)) {
        used.add(k.place.providerPlaceId);
        stops.push({ ...k });
      }
    }
    stops.sort((a, b) => a.start.localeCompare(b.start));
    const numbered = stops.map((s, i) => ({
      ...s,
      id: `d${old.day}-s${i}`,
      order: i,

    }));
    const back = drafted.returnMin > 0 && old.day < plan.days.length ? { returnMin: Math.round(drafted.returnMin), returnMode: drafted.returnMode } : { returnMin: undefined, returnMode: undefined };
    return { ...old, theme: drafted.theme || old.theme, notes: drafted.notes, stops: numbered, ...back };
  });

  const signature = (p: Pick<Plan, "days">) =>
    JSON.stringify(p.days.filter((d) => scope.includes(d.day)).map((d) => d.stops.map((s) => [s.place.providerPlaceId, s.start, s.end, s.inside ?? []])));
  if (!newStay && signature({ days }) === signature(plan)) {
    throw new EditError(output.summary || "Claude found nothing to change for that request.");
  }

  // Not "not found": nobody looked. The traveller gets the edit back rather than half of it.
  if (notFound.size > 0 && deps.provider.limitHit) throw editLimitReached();
  const warnings = [...plan.warnings];
  if (notFound.size > 0) {
    const names = [...notFound].slice(0, 3).join(", ");
    warnings.push(`Jom could not find ${names} on the map, so ${notFound.size > 1 ? "they were" : "it was"} left out of this edit.`);
  }
  const stays = newStay ? withStay(plan.stays, newStay, days) : plan.stays;
  // Only the edited days: the others stay exactly as they were.
  const timed = await withRoadTimes(
    days.filter((d) => scope.includes(d.day)),
    { hotelOn: (night) => stays.find((s) => s.booked && s.days.includes(night))?.center, tickets },
    deps.provider,
    runInline,
  );
  const proposal = Plan.parse({ ...plan, days: days.map((d) => timed.find((t) => t.day === d.day) ?? d), stays, warnings: [...new Set(warnings)] });
  const changes = output.changes
    .filter((c) => scope.includes(c.day) && !notFound.has(c.name))
    .map((c) => ({ ...c, reason: c.reason.slice(0, 200) }));
  return { proposal, changes, summary: output.summary, usage };
}

/** The plan's stays with a newly booked hotel covering its nights; other stays keep only the nights left. */
function withStay(stays: Plan["stays"], hotel: { name: string; lat: number; lng: number; nights: number[] }, days: Plan["days"]): Plan["stays"] {
  const kept = stays.map((s) => ({ ...s, days: s.days.filter((d) => !hotel.nights.includes(d)) })).filter((s) => s.days.length > 0);
  const firstLegs = days.filter((d) => hotel.nights.includes(d.day + 1) || hotel.nights.includes(d.day)).map((d) => d.stops.find((s) => s.kind !== "stay")?.travelMin).filter((m): m is number => m !== undefined);
  const avg = firstLegs.length ? Math.round(firstLegs.reduce((a, b) => a + b, 0) / firstLegs.length) : 0;
  const booked = { areaName: hotel.name, center: { lat: hotel.lat, lng: hotel.lng }, avgTravelMin: avg, days: hotel.nights, blurb: "Your booking.", booked: true };
  return [...kept, booked].sort((a, b) => a.days[0] - b.days[0]);
}

/** Within this distance of the stay Jom suggested, adding a booked hotel barely changes the plan. */
export const NEAR_SUGGESTED_KM = 2;

/**
 * AI edits for adding a booked hotel: 1 when it is within 2 km of a stay Jom
 * suggested for those nights (little to re-plan), otherwise 5 (Chew, Dec 16).
 */
export function stayUnits(plan: Plan, stay: { checkIn: string; checkOut: string }, at: { lat: number; lng: number }): { units: number; nearKm: number | null } {
  const nights = stayNights(stay, plan.days.map((d) => d.date));
  const suggested = plan.stays.filter((s) => !s.booked && s.days.some((d) => nights.includes(d)));
  if (suggested.length === 0) return { units: 5, nearKm: null };
  const nearKm = Math.min(...suggested.map((s) => haversineM(s.center, at) / 1000));
  return { units: nearKm <= NEAR_SUGGESTED_KM ? 1 : 5, nearKm: round(nearKm, 1) };
}
