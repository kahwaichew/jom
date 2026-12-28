import type { Budget, LatLng, Ticket } from "@/lib/domain/schemas";
import type { PlannerPlace, TripPlannerOutput } from "@/lib/llm/trip-planner";
import { haversineM, roughMinutes } from "@/lib/maps/geo";
import { matchStay } from "../booked-stays";
import { hasDinner, lacksSteps } from "../day-shape";
import { hoursOn } from "../hours";
import { lookupKey, type NamedHit } from "../look-up";
import { dietConflicts } from "../diet";
import { type Pair, rideBetween, roadKey, type Roads } from "../road-times";
import { toMin } from "../time";
import { type TransitLevel, transitLevel } from "../transport";

/**
 * Jom's plan checker (ADR 0021, revised). It makes no planning choices: it never
 * picks, moves, times or replaces a stop, and never says what to do instead.
 * Claude makes every decision; the checker only reports.
 *
 * Two kinds of finding:
 * - fix: a hard fact the plan contradicts, which a traveller would hit on the
 *   day. A place closed that day, two stops at the same time, travel faster than
 *   any car could go, a stop during a booked train, a night with nowhere to
 *   sleep. Or a part of the plan that is not there: a restaurant the map can't
 *   find (it would be dropped), a day with no dinner or with hours left empty and no reason given, a
 *   visit of hours with nothing said about it. The agent must resolve these before the plan is accepted.
 * - hint: a rule of thumb (public transport, prices, pace, how late a day ends,
 *   station buffers). Jom's rules of thumb can be wrong, so hints never block,
 *   never cost a turn on their own, and Claude is free to ignore them.
 *
 * Deterministic and no I/O, so a durable run gets the same answer on replay.
 */

export type Issue = {
  severity: "fix" | "hint";
  code:
    // fix: hard facts
    | "missing_day"
    | "bad_time"
    | "overlap"
    | "unknown_place"
    | "duplicate_place"
    | "closed"
    | "outside_hours"
    | "impossible_travel"
    | "ticket_clash"
    | "night_uncovered"
    | "not_on_map"
    | "no_dinner"
    | "no_steps"
    | "open_hours"
    | "only_food"
    | "diet"
    // hint: rules of thumb
    | "other_city"
    | "saved_missing"
    | "travel_estimate"
    | "transport_mode"
    | "budget"
    | "ticket_buffer"
    | "late_day"
    | "pace";
  day?: number;
  placeId?: string;
  /** States what was found, as a fact. Never an instruction. */
  message: string;
};

export type Hotel = { id: string; name: string; lat?: number; lng?: number };

export type CheckContext = {
  /** plan.getAround: how the traveller said they get around that day (trip outline). */
  days: { day: number; date: string; weekday: string; city: string; plan?: { getAround?: string } }[];
  /** Every place the agent may use by id, including ones it found with search_places. */
  places: Map<string, PlannerPlace>;
  /** Places Claude named itself that the map was asked about, by lookupKey. Null: not found. Missing: not asked. */
  named?: Map<string, NamedHit | null>;
  /** Driving times from the map, for the legs it was asked about. */
  roads?: Roads;
  dietary?: string[];
  /** Country of each trip city, for the transport hint. */
  countryOf: (city: string) => string;
  savedIds: string[];
  hotels: Hotel[];
  tickets: Ticket[];
  budget: Budget;
  pace: "relaxed" | "normal" | "packed";
  /** Elders or infants: slower walking, earlier evenings. */
  slow: boolean;
  infants: boolean;
};

type DraftDay = TripPlannerOutput["days"][number];
type DraftStop = DraftDay["stops"][number];

const HHMM = /^([01]?\d|2[0-3]):[0-5]\d$/;
/** Times may overlap by this much before it counts: arriving a few minutes late is normal. */
const OVERLAP_SLACK = 10;
/** Opening hours are checked with a little give either side. */
const HOURS_SLACK = 15;
/** With this many minutes free in a day, one with only meals is missing its sights. */
const ONLY_FOOD_MIN = 240;
/**
 * The fastest anyone can cover a straight-line distance, door to door, in km/h.
 * Real roads are longer than a straight line, so anything faster is impossible,
 * not merely optimistic.
 */
const MAX_KMH = { walk: 7, town: 60, highway: 100 };

export function checkPlan(plan: TripPlannerOutput, ctx: CheckContext): Issue[] {
  const issues: Issue[] = [];
  const used = new Map<string, number>();

  for (const d of ctx.days) {
    const found = plan.days.filter((x) => x.day === d.day);
    if (found.length === 0) issues.push({ severity: "fix", code: "missing_day", day: d.day, message: `Day ${d.day} (${d.weekday}) is missing from the plan.` });
    if (found.length > 1) issues.push({ severity: "fix", code: "missing_day", day: d.day, message: `Day ${d.day} appears ${found.length} times.` });
  }

  for (const day of plan.days) {
    const info = ctx.days.find((d) => d.day === day.day);
    if (!info) {
      issues.push({ severity: "fix", code: "missing_day", day: day.day, message: `Day ${day.day} is not a day of this trip (it has ${ctx.days.length}).` });
      continue;
    }
    checkDay(day, info, plan, ctx, used, issues);
  }

  const nights = ctx.days.slice(0, -1).map((d) => d.day);
  const uncovered = nights.filter((n) => !plan.stays.some((s) => s.days.includes(n)));
  if (uncovered.length > 0) {
    issues.push({ severity: "fix", code: "night_uncovered", message: `No stay covers the night of day ${uncovered.join(", ")}.` });
  }

  const missing = ctx.savedIds.filter((id) => !used.has(id)).map((id) => ctx.places.get(id)?.name ?? id);
  if (missing.length > 0) {
    issues.push({ severity: "hint", code: "saved_missing", message: `Saved by the traveller but not in the plan: ${missing.join(", ")}.` });
  }
  return issues;
}

function checkDay(day: DraftDay, info: CheckContext["days"][number], plan: TripPlannerOutput, ctx: CheckContext, used: Map<string, number>, issues: Issue[]) {
  const d = day.day;
  const level = transitLevel(info.city, ctx.countryOf(info.city));
  let prevEnd: number | null = null;
  let prevName = "";
  let visits = 0;

  for (const s of day.stops) {
    const label = `${s.name} (day ${d})`;
    if (!HHMM.test(s.start) || !HHMM.test(s.end)) {
      issues.push({ severity: "fix", code: "bad_time", day: d, message: `${label} has times "${s.start}" to "${s.end}", not HH:MM.` });
      prevEnd = null;
      continue;
    }
    const start = toMin(s.start);
    const end = toMin(s.end);
    if (end < start || (end === start && s.kind !== "stay")) {
      issues.push({ severity: "fix", code: "bad_time", day: d, message: `${label} ends at ${s.end}, before it starts at ${s.start}.` });
    }
    if (prevEnd !== null && start + OVERLAP_SLACK < prevEnd + s.travelMin) {
      issues.push({
        severity: "fix",
        code: "overlap",
        day: d,
        message: `${label} starts at ${s.start}, but ${prevName} ends at ${hhmm(prevEnd)} and the trip between them is planned at ${s.travelMin} min, so the traveller arrives at ${hhmm(prevEnd + s.travelMin)}.`,
      });
    }

    if (s.kind !== "stay") checkPlace(s, label, info, ctx, used, issues, start, end);
    if (s.kind === "visit") visits++;
    if (lacksSteps(s)) {
      issues.push({ severity: "fix", code: "no_steps", day: d, placeId: s.placeId || undefined, message: `${label} takes ${Math.round((end - start) / 6) / 10} hours, and inside has no steps between ${s.start} and ${s.end}.` });
    }

    prevEnd = end;
    prevName = s.name;
  }

  for (const leg of travelLegs(day, plan, ctx)) checkTravel(leg, d, level, info.city, ctx, issues);
  checkTickets(day, info, ctx.tickets, issues);
  if (!hasDinner(day.stops) && !day.noDinner.trim()) {
    issues.push({ severity: "fix", code: "no_dinner", day: d, message: `Day ${d} has no dinner (no meal from 16:30 on), and noDinner gives no reason.` });
  }

  // Hours the traveller is in the city, with every stop a place to eat.
  const free = longestOpenTime({ ...day, stops: [] }, info, ctx);
  const isFood = (s: DraftStop) => s.kind === "meal" || ["food", "cafe"].includes((s.placeId && ctx.places.get(s.placeId)?.category) || s.category);
  const out = day.stops.filter((s) => s.kind !== "stay");
  if (out.length > 0 && out.every((s) => isFood(s) && !s.inside.some((i) => i.kind === "see")) && free && free.to - free.from >= ONLY_FOOD_MIN && !(day.freeTime ?? "").trim()) {
    issues.push({ severity: "fix", code: "only_food", day: d, message: `Every stop on day ${d} is a place to eat (${out.map((s) => s.name).join(", ")}): it has no sight, and freeTime gives no reason.` });
  }

  const open = longestOpenTime(day, info, ctx);
  const most = ctx.pace === "relaxed" || ctx.slow ? 240 : 180;
  if (open && open.to - open.from >= most && !(day.freeTime ?? "").trim()) {
    issues.push({ severity: "fix", code: "open_hours", day: d, message: `Day ${d} has nothing planned from ${hhmm(open.from)} to ${hhmm(open.to)} (${Math.round((open.to - open.from) / 6) / 10} hours), and freeTime gives no reason.` });
  }

  // Rules of thumb about the shape of the day.
  const last = day.stops.at(-1);
  if (last && HHMM.test(last.end)) {
    const usual = ctx.infants ? "20:00" : day.stops.some((s) => s.category === "nightlife") ? "23:30" : "22:00";
    if (toMin(last.end) > toMin(usual)) {
      issues.push({ severity: "hint", code: "late_day", day: d, message: `Day ${d} ends at ${last.end}; days with ${ctx.infants ? "an infant" : "this mix of stops"} usually end by ${usual}.` });
    }
  }
  const usualVisits = { relaxed: 3, normal: 5, packed: 8 }[ctx.pace];
  if (visits > usualVisits) {
    issues.push({ severity: "hint", code: "pace", day: d, message: `Day ${d} has ${visits} sights; a ${ctx.pace} pace is usually up to about ${usualVisits}.` });
  }
}

function checkPlace(
  s: DraftStop,
  label: string,
  info: CheckContext["days"][number],
  ctx: CheckContext,
  used: Map<string, number>,
  issues: Issue[],
  start: number,
  end: number,
) {
  const d = info.day;
  if (s.kind === "meal") {
    const localName = ctx.places.get(s.placeId)?.localName;
    for (const why of dietConflicts({ name: s.name, localName, dishes: s.dishes }, ctx.dietary ?? [])) {
      issues.push({ severity: "fix", code: "diet", day: d, placeId: s.placeId || undefined, message: `${label} ${why}.` });
    }
  }
  if (!s.placeId) {
    // A place Claude named itself. One the map does not have can't be shown, so it would be dropped.
    if (ctx.named?.get(lookupKey(s.name, info.city)) === null) {
      issues.push({ severity: "fix", code: "not_on_map", day: d, message: `The map has no place found by the name of ${label}, so it will be left out of the plan.` });
    }
    return;
  }
  const place = ctx.places.get(s.placeId);
  if (!place) {
    issues.push({
      severity: "fix",
      code: "unknown_place",
      day: d,
      placeId: s.placeId,
      message: `${label}: "${s.placeId}" is not the id of any known place (ids come from the input or search_places; a place without one has an empty placeId and its Google Maps name).`,
    });
    return;
  }
  const earlier = used.get(s.placeId);
  if (earlier !== undefined) {
    issues.push({ severity: "fix", code: "duplicate_place", day: d, placeId: s.placeId, message: `${label} is also on day ${earlier}.` });
  } else used.set(s.placeId, d);

  // Opening hours from Google Maps: a fact. Unknown hours are not checked.
  const hours = hoursOn(place.hours, info.date);
  if (hours?.closed) {
    issues.push({ severity: "fix", code: "closed", day: d, placeId: s.placeId, message: `Google Maps lists ${label} as closed on ${info.weekday}s.` });
  } else if (hours && (start + HOURS_SLACK < toMin(hours.opens) || end > toMin(hours.closes) + HOURS_SLACK)) {
    issues.push({
      severity: "fix",
      code: "outside_hours",
      day: d,
      placeId: s.placeId,
      message: `${label} is planned ${s.start} to ${s.end}; Google Maps lists it as open ${hours.opens} to ${hours.closes} on ${info.weekday}s.`,
    });
  }

  if (place.city !== info.city && place.source !== "day_trip") {
    issues.push({ severity: "hint", code: "other_city", day: d, placeId: s.placeId, message: `${label} was listed under ${place.city}; day ${d} is in ${info.city}.` });
  }
  if (s.kind === "meal" && ctx.budget === "low" && (place.priceLevel ?? 0) >= 3) {
    issues.push({ severity: "hint", code: "budget", day: d, placeId: s.placeId, message: `${label} is ${"$".repeat(place.priceLevel!)} on Google Maps, and the budget is low.` });
  }
}

type Leg = Pair & { label: string; fromName: string; placeId?: string; travelMin: number; travelMode: DraftStop["travelMode"] };

/**
 * A day's trips between places on the map: from last night's booked hotel, stop
 * to stop, and back to tonight's. A trip on a booked train or flight is left out.
 */
export function travelLegs(day: DraftDay, plan: TripPlannerOutput, ctx: CheckContext): Leg[] {
  const info = ctx.days.find((x) => x.day === day.day);
  if (!info) return [];
  const hotelOn = (night: number) => {
    const stay = plan.stays.find((s) => s.booked && s.days.includes(night));
    const h = stay && matchStay(stay.areaName, ctx.hotels);
    return h?.lat !== undefined && h.lng !== undefined ? { name: h.name, lat: h.lat, lng: h.lng } : null;
  };
  const legs: Leg[] = [];
  let from: (LatLng & { name: string }) | null = hotelOn(day.day - 1);
  let left = 0;
  for (const s of day.stops) {
    const to = locate(s, info.city, ctx);
    const timed = HHMM.test(s.start) && HHMM.test(s.end);
    if (timed && rideBetween(ctx.tickets, info.date, left, toMin(s.start))) from = null;
    if (from && to) legs.push({ from, to, fromName: from.name, label: `${s.name} (day ${day.day})`, placeId: s.placeId || undefined, travelMin: s.travelMin, travelMode: s.travelMode });
    if (to) from = { ...to, name: s.name };
    if (timed) left = toMin(s.end);
  }
  const home = day.day < ctx.days.length ? hotelOn(day.day) : null;
  if (from && home && day.stops.length > 0 && !rideBetween(ctx.tickets, info.date, left, 24 * 60)) {
    legs.push({ from, to: home, fromName: from.name, label: `The way back to ${home.name} (day ${day.day}, returnMin)`, travelMin: day.returnMin, travelMode: day.returnMode });
  }
  return legs;
}

function checkTravel(
  s: Leg,
  d: number,
  level: TransitLevel,
  city: string,
  ctx: CheckContext,
  issues: Issue[],
) {
  const { label, fromName } = s;
  const km = haversineM(s.from, s.to) / 1000;
  if (km < 0.3) return;
  const road = s.travelMode === "walk" ? null : ctx.roads?.get(roadKey(s));
  // Impossible: faster than the top door-to-door speed over a straight line.
  const kmh = s.travelMode === "walk" ? MAX_KMH.walk : km > 30 ? MAX_KMH.highway : MAX_KMH.town;
  const fastest = Math.ceil((km / kmh) * 60);
  const byRoad = (r: { km: number; minutes: number }) => `${label}: the map's driving route from ${fromName} is ${r.km} km and takes about ${r.minutes} min; ${s.travelMin} min by ${s.travelMode} is planned.`;
  if (road && s.travelMode !== "transit" && s.travelMin + Math.max(5, road.minutes * 0.15) < road.minutes) {
    issues.push({ severity: "fix", code: "impossible_travel", day: d, placeId: s.placeId, message: byRoad(road) });
    return;
  }
  if (s.travelMin < fastest) {
    issues.push({
      severity: "fix",
      code: "impossible_travel",
      day: d,
      placeId: s.placeId,
      message: `${label}: ${fromName} is ${km.toFixed(1)} km away in a straight line, which takes at least ${fastest} min ${s.travelMode === "walk" ? "on foot" : "even by car with no traffic"}; ${s.travelMin} min is planned.`,
    });
    return;
  }
  // Possible but optimistic, against Jom's rough city estimate.
  const rough = roughMinutes(km, s.travelMode, ctx.slow);
  if (road) {
    // Trains can beat the road, buses can't: worth saying, not worth blocking.
    if (s.travelMode === "transit" && s.travelMin < road.minutes * 0.8) issues.push({ severity: "hint", code: "travel_estimate", day: d, message: byRoad(road) });
  } else if (km > 1 && s.travelMin < rough * 0.5) {
    issues.push({ severity: "hint", code: "travel_estimate", day: d, message: `${label}: ${s.travelMin} min by ${s.travelMode} for ${km.toFixed(1)} km is quick; Jom's rough estimate is about ${rough} min.` });
  }
  if (ctx.days[d - 1]?.plan?.getAround === "car" && s.travelMode !== "drive" && s.travelMode !== "walk") {
    issues.push({ severity: "hint", code: "transport_mode", day: d, message: `${label}: the traveller drives on day ${d}; ${s.travelMode} is planned.` });
  }
  if (s.travelMode === "transit" && level === "poor" && km > 2) {
    issues.push({ severity: "hint", code: "transport_mode", day: d, message: `${label}: Jom's city list marks public transport in ${city} as limited for visitors.` });
  }
  if (s.travelMode === "taxi" && level === "good" && ctx.budget === "low" && km > 5) {
    issues.push({ severity: "hint", code: "budget", day: d, message: `${label}: a ${km.toFixed(0)} km taxi on a low budget, in a city Jom's list marks as having good public transport.` });
  }
}

export { roughMinutes } from "@/lib/maps/geo";

/**
 * Booked trains, flights, buses and ferries. Fact: nothing can be planned while
 * the traveller is on board. Rule of thumb: time to reach the station (about 30
 * min) or airport (about 2 h) and to settle in after arrival.
 */
function checkTickets(day: DraftDay, info: CheckContext["days"][number], tickets: Ticket[], issues: Issue[]) {
  for (const t of tickets) {
    const [departDate, departTime] = t.departAt.split("T");
    const [arriveDate, arriveTime] = t.arriveAt?.split("T") ?? [];
    if (departDate !== info.date && arriveDate !== info.date) continue;
    // On board, on this day: from departure (or midnight) to arrival (or midnight).
    const from = departDate === info.date ? toMin(departTime) : 0;
    const to = arriveDate === info.date ? toMin(arriveTime) : t.arriveAt ? 24 * 60 : from;
    const buffer = t.mode === "flight" ? 120 : 30;
    const what = `the ${t.mode} from ${t.from} to ${t.to} (departs ${departTime}${arriveTime ? `, arrives ${arriveTime}` : ""})`;
    for (const s of day.stops) {
      if (s.kind === "stay" || !HHMM.test(s.start) || !HHMM.test(s.end)) continue;
      const a = toMin(s.start);
      const b = toMin(s.end);
      if (a < to && b > from) {
        issues.push({ severity: "fix", code: "ticket_clash", day: info.day, message: `${s.name} (day ${info.day}, ${s.start} to ${s.end}) is during ${what}.` });
      } else if ((departDate === info.date && b > from - buffer && a < from) || (arriveDate === info.date && a >= to && a < to + 20)) {
        issues.push({ severity: "hint", code: "ticket_buffer", day: info.day, message: `${s.name} (day ${info.day}, ${s.start} to ${s.end}) is within ${buffer} min of ${what}; Jom's rule of thumb is ${buffer} min at the ${t.mode === "flight" ? "airport" : "station"}.` });
      }
    }
  }
}

/**
 * The longest stretch between 09:00 and 18:00 with no stop, travel or booked
 * ticket in it. Before the traveller sets out on the first day, and after they
 * leave on the last, is not open time.
 */
function longestOpenTime(day: DraftDay, info: CheckContext["days"][number], ctx: CheckContext): { from: number; to: number } | null {
  const busy: [number, number][] = [];
  const onTheWay: [number, number][] = [];
  for (const t of ctx.tickets) {
    const [departDate, departTime] = t.departAt.split("T");
    const [arriveDate, arriveTime] = t.arriveAt?.split("T") ?? [];
    if (departDate !== info.date && arriveDate !== info.date) continue;
    const [before, after] = t.mode === "flight" ? [180, 90] : [45, 30];
    onTheWay.push([departDate === info.date ? toMin(departTime) - before : 0, arriveDate === info.date ? toMin(arriveTime) + after : 24 * 60]);
  }
  for (const s of day.stops) {
    if (HHMM.test(s.start) && HHMM.test(s.end)) busy.push([toMin(s.start) - s.travelMin, toMin(s.end)]);
  }
  let from = 9 * 60;
  let to = 18 * 60;
  const byTime = [...busy, ...onTheWay].sort((a, b) => a[0] - b[0]);
  if (info.day === 1 && byTime.length > 0) from = Math.max(from, onTheWay.length ? Math.min(...onTheWay.map((x) => x[1])) : byTime[0][0]);
  if (info.day === ctx.days.length && byTime.length > 0) to = Math.min(to, onTheWay.length ? Math.max(...onTheWay.map((x) => x[0])) : Math.max(...byTime.map((x) => x[1])));
  let best: { from: number; to: number } | null = null;
  let at = from;
  for (const [a, b] of [...byTime, [to, to] as const]) {
    const end = Math.min(a, to);
    if (end > at && (!best || end - at > best.to - best.from)) best = { from: at, to: end };
    at = Math.max(at, b);
  }
  return best;
}

/** Where a stop is: a known place, one the map found by name, or a booked hotel. */
function locate(s: DraftStop, city: string, ctx: CheckContext): LatLng | null {
  if (s.kind === "stay") {
    const h = matchStay(s.name, ctx.hotels);
    return h?.lat !== undefined && h.lng !== undefined ? { lat: h.lat, lng: h.lng } : null;
  }
  const p = s.placeId ? ctx.places.get(s.placeId) : undefined;
  return p ? { lat: p.lat, lng: p.lng } : (ctx.named?.get(lookupKey(s.name, city))?.place.location ?? null);
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
