import type { Budget, LatLng, Ticket } from "@/lib/domain/schemas";
import type { PlannerPlace, TripPlannerOutput } from "@/lib/llm/trip-planner";
import { haversineM } from "@/lib/maps/geo";
import { matchStay } from "../booked-stays";
import { hoursOn } from "../hours";
import { toMin } from "../time";
import { type TransitLevel, transitLevel, travelBetween } from "../transport";

/**
 * Jom's plan checker: the rules a finished itinerary must pass, in plain code.
 * The planning agent calls it through the submit_plan and revise_days tools and
 * keeps fixing its plan until nothing marked "fix" is left (ADR 0021).
 *
 * It is deterministic and does no I/O, so a durable run can re-check a draft on
 * replay and always get the same answer.
 */

export type Issue = {
  /** fix: the plan is wrong and must change. note: worth a look, does not block. */
  severity: "fix" | "note";
  code:
    | "missing_day"
    | "bad_time"
    | "overlap"
    | "unknown_place"
    | "duplicate_place"
    | "wrong_city"
    | "closed"
    | "outside_hours"
    | "travel_too_short"
    | "transport_mode"
    | "budget"
    | "saved_missing"
    | "ticket_clash"
    | "night_uncovered"
    | "late_day"
    | "pace";
  day?: number;
  placeId?: string;
  /** Names the stop and says what to change, for the agent. */
  message: string;
};

export type Hotel = { id: string; name: string; lat?: number; lng?: number };

export type CheckContext = {
  days: { day: number; date: string; weekday: string; city: string }[];
  /** Every place the agent may use by id, including ones it found with search_places. */
  places: Map<string, PlannerPlace>;
  /** Country of each trip city, for the city's public transport level. */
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
/** A stop may start this many minutes "early" before we call it an overlap: travel times are estimates. */
const OVERLAP_SLACK = 10;
/** Claude's door-to-door minutes may be this much below our rough estimate before we flag them. */
const TRAVEL_RATIO = 0.6;
const TRAVEL_SLACK = 5;
/** Hours are checked with a little give: arriving 10 minutes after opening or leaving 15 after closing is fine. */
const HOURS_SLACK = 15;

export function checkPlan(plan: TripPlannerOutput, ctx: CheckContext): Issue[] {
  const issues: Issue[] = [];
  const used = new Map<string, number>();
  const level = new Map<string, TransitLevel>();
  const levelOf = (city: string) => {
    if (!level.has(city)) level.set(city, transitLevel(city, ctx.countryOf(city)));
    return level.get(city)!;
  };

  // Every trip day appears once.
  for (const d of ctx.days) {
    const found = plan.days.filter((x) => x.day === d.day);
    if (found.length === 0) issues.push({ severity: "fix", code: "missing_day", day: d.day, message: `Day ${d.day} (${d.weekday}) is missing.` });
    if (found.length > 1) issues.push({ severity: "fix", code: "missing_day", day: d.day, message: `Day ${d.day} appears ${found.length} times; send it once.` });
  }

  for (const day of plan.days) {
    const info = ctx.days.find((d) => d.day === day.day);
    if (!info) {
      issues.push({ severity: "fix", code: "missing_day", day: day.day, message: `Day ${day.day} is not a day of this trip (it has ${ctx.days.length}).` });
      continue;
    }
    checkDay(day, info, ctx, levelOf(info.city), used, issues);
  }

  // Saved places are the traveller's own picks: all of them belong in the plan.
  const missing = ctx.savedIds.filter((id) => !used.has(id)).map((id) => ctx.places.get(id)?.name ?? id);
  if (missing.length > 0) {
    issues.push({ severity: "fix", code: "saved_missing", message: `Saved places missing from the plan: ${missing.join(", ")}. Every saved place must be in it.` });
  }

  // Every night but the last is covered by one stay.
  const nights = ctx.days.slice(0, -1).map((d) => d.day);
  const uncovered = nights.filter((n) => !plan.stays.some((s) => s.days.includes(n)));
  if (uncovered.length > 0) {
    issues.push({ severity: "fix", code: "night_uncovered", message: `No stay covers the night of day ${uncovered.join(", ")}.` });
  }
  return issues;
}

function checkDay(day: DraftDay, info: CheckContext["days"][number], ctx: CheckContext, level: TransitLevel, used: Map<string, number>, issues: Issue[]) {
  const d = day.day;
  let prevEnd: number | null = null;
  let prevAt: LatLng | null = null;
  let visits = 0;

  for (const s of day.stops) {
    const label = `${s.name} (day ${d})`;
    if (!HHMM.test(s.start) || !HHMM.test(s.end)) {
      issues.push({ severity: "fix", code: "bad_time", day: d, message: `${label} needs HH:MM times, got "${s.start}" to "${s.end}".` });
      prevEnd = null;
      continue;
    }
    const start = toMin(s.start);
    const end = toMin(s.end);
    if (end < start || (end === start && s.kind !== "stay")) {
      issues.push({ severity: "fix", code: "bad_time", day: d, message: `${label} ends (${s.end}) before it starts (${s.start}).` });
    }
    if (prevEnd !== null && start + OVERLAP_SLACK < prevEnd + s.travelMin) {
      issues.push({
        severity: "fix",
        code: "overlap",
        day: d,
        message: `${label} starts at ${s.start}, but the stop before ends at ${hhmm(prevEnd)} and the trip there takes ${s.travelMin} min.`,
      });
    }

    const at = locate(s, ctx);
    if (s.kind !== "stay") checkPlace(s, label, info, ctx, used, issues, start, end);
    if (s.kind === "visit") visits++;

    // Travel from the previous stop: not shorter than the map distance allows.
    if (at && prevAt) {
      const est = travelBetween(prevAt, at, { slow: ctx.slow, level, budget: ctx.budget });
      if (s.travelMin < est.minutes * TRAVEL_RATIO - TRAVEL_SLACK) {
        issues.push({
          severity: "fix",
          code: "travel_too_short",
          day: d,
          placeId: s.placeId || undefined,
          message: `${label}: ${s.travelMin} min from the stop before is too short for ${km(prevAt, at)} km; allow about ${est.minutes} min (${est.mode}).`,
        });
      }
      checkMode(s, label, d, est.minutes, level, ctx.budget, info.city, issues);
    }
    prevEnd = end;
    prevAt = at ?? prevAt;
  }

  checkTickets(day, info, ctx.tickets, issues);

  const last = day.stops.at(-1);
  if (last && HHMM.test(last.end)) {
    const latest = ctx.infants ? "20:00" : day.stops.some((s) => /nightlife|night/i.test(s.category)) ? "23:30" : "22:00";
    if (toMin(last.end) > toMin(latest)) {
      issues.push({ severity: ctx.infants ? "fix" : "note", code: "late_day", day: d, message: `Day ${d} ends at ${last.end}; aim to finish by ${latest}${ctx.infants ? " with an infant" : ""}.` });
    }
  }
  const maxVisits = { relaxed: 3, normal: 5, packed: 8 }[ctx.pace];
  if (visits > maxVisits) {
    issues.push({ severity: "note", code: "pace", day: d, message: `Day ${d} has ${visits} sights, a lot for a ${ctx.pace} pace (about ${maxVisits} at most).` });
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
  if (!s.placeId) return; // A place the agent named itself: Jom looks it up on the map afterwards.
  const place = ctx.places.get(s.placeId);
  if (!place) {
    issues.push({
      severity: "fix",
      code: "unknown_place",
      day: d,
      placeId: s.placeId,
      message: `${label}: id "${s.placeId}" is not a known place. Use an id from the input or from search_places, or leave placeId empty and give its exact Google Maps name.`,
    });
    return;
  }
  const earlier = used.get(s.placeId);
  if (earlier !== undefined) {
    issues.push({ severity: "fix", code: "duplicate_place", day: d, placeId: s.placeId, message: `${label} is already on day ${earlier}; use each place once.` });
  } else used.set(s.placeId, d);

  if (place.city !== info.city && place.source !== "day_trip") {
    issues.push({ severity: "fix", code: "wrong_city", day: d, placeId: s.placeId, message: `${label} is in ${place.city}, but day ${d} is spent in ${info.city}.` });
  }

  const hours = hoursOn(place.hours, info.date);
  if (hours?.closed) {
    issues.push({ severity: "fix", code: "closed", day: d, placeId: s.placeId, message: `${label} is closed on ${info.weekday}s. Move it to another day or replace it.` });
  } else if (hours) {
    if (start + HOURS_SLACK < toMin(hours.opens) || end > toMin(hours.closes) + HOURS_SLACK) {
      issues.push({
        severity: "fix",
        code: "outside_hours",
        day: d,
        placeId: s.placeId,
        message: `${label} is planned ${s.start} to ${s.end}, but on ${info.weekday}s it is open ${hours.opens} to ${hours.closes}.`,
      });
    }
  }

  if (s.kind === "meal" && place.priceLevel !== undefined) {
    if (ctx.budget === "low" && place.priceLevel >= 3) {
      issues.push({
        severity: place.priceLevel >= 4 ? "fix" : "note",
        code: "budget",
        day: d,
        placeId: s.placeId,
        message: `${label} is ${"$".repeat(place.priceLevel)} on the map, pricey for a low budget.`,
      });
    }
  }
}

/** Transport must suit both the city's public transport and the budget (Chew's rule, ADR 0012). */
function checkMode(s: DraftStop, label: string, d: number, estMin: number, level: TransitLevel, budget: Budget, city: string, issues: Issue[]) {
  if (s.travelMode === "transit" && level === "poor" && estMin > 15) {
    issues.push({ severity: "fix", code: "transport_mode", day: d, message: `${label}: public transport is limited for visitors in ${city}; use taxi or ride-hailing.` });
  }
  if (s.travelMode === "taxi" && level === "good" && budget === "low" && estMin > 20) {
    issues.push({ severity: "note", code: "budget", day: d, message: `${label}: a ${estMin}-min taxi in ${city} adds up on a low budget; transit is good there.` });
  }
}

/**
 * No stops while travelling: reach a station or port about 30 minutes early and
 * an airport about 2 hours early, and nothing before arrival plus 20 minutes.
 */
function checkTickets(day: DraftDay, info: CheckContext["days"][number], tickets: Ticket[], issues: Issue[]) {
  for (const t of tickets) {
    const [departDate, departTime] = t.departAt.split("T");
    const [arriveDate, arriveTime] = t.arriveAt?.split("T") ?? [];
    if (departDate !== info.date && arriveDate !== info.date) continue;
    const early = t.mode === "flight" ? 120 : 30;
    // The busy window on this day, in minutes: from leaving for the station to settling in on arrival.
    const from = departDate === info.date ? toMin(departTime) - early : 0;
    const to = arriveDate === info.date ? toMin(arriveTime) + 20 : departDate === info.date && !t.arriveAt ? toMin(departTime) + 60 : 24 * 60;
    for (const s of day.stops) {
      if (s.kind === "stay" || !HHMM.test(s.start) || !HHMM.test(s.end)) continue;
      if (toMin(s.start) < to && toMin(s.end) > from) {
        issues.push({
          severity: "fix",
          code: "ticket_clash",
          day: info.day,
          message: `${s.name} (day ${info.day}, ${s.start} to ${s.end}) clashes with the ${t.mode} from ${t.from} to ${t.to} (departs ${departTime}${arriveTime ? `, arrives ${arriveTime}` : ""}); keep ${early} min before departure free.`,
        });
      }
    }
  }
}

/** Where a stop is: a known place, or a booked hotel. */
function locate(s: DraftStop, ctx: CheckContext): LatLng | null {
  if (s.kind === "stay") {
    const h = matchStay(s.name, ctx.hotels);
    return h?.lat !== undefined && h.lng !== undefined ? { lat: h.lat, lng: h.lng } : null;
  }
  const p = s.placeId ? ctx.places.get(s.placeId) : undefined;
  return p ? { lat: p.lat, lng: p.lng } : null;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const km = (a: LatLng, b: LatLng) => (haversineM(a, b) / 1000).toFixed(1);
