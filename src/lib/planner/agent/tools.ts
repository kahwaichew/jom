import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { LatLng, Place } from "@/lib/domain/schemas";
import { type PlannerPlace, TripPlannerOutput } from "@/lib/llm/trip-planner";
import { haversineM } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import { type Pair, roadKey } from "../road-times";
import { type CheckContext, checkPlan, type Issue, roughMinutes } from "./check-plan";

/**
 * The planning agent's tools (ADR 0021). Claude decides which to call and when;
 * code runs them against the map and Jom's plan checker.
 *
 * Two kinds:
 * - Map tools (search_places, get_opening_hours) do I/O. A durable run executes
 *   them inside a step, so a replay reuses their stored answer instead of calling
 *   Google again. They never change state directly: they return what they found,
 *   and the agent loop records it outside the step, the same way on every replay.
 * - Plan tools (get_travel_times, submit_plan, revise_days) are pure code.
 */

/** A place found by a map tool, to be added to what the agent may use. */
export type Found = { place: Place; hours?: string[]; city: string };

export interface AgentWorld {
  check: CheckContext;
  legs: { city: string; country: string; center: LatLng }[];
  provider: MapProvider;
  /** Adds a place found by search, so the agent and the final check can use it by id. */
  addFound(found: Found): PlannerPlace;
  /** Trims opening hours lines to the weekdays of this trip. */
  tripHours(lines?: string[]): string[] | undefined;
}

export type ToolCall = Pick<Anthropic.ToolUseBlock, "id" | "name" | "input">;
export type ToolOutput = { content: string; isError?: boolean };

export type MapToolResults = {
  results: Record<string, ToolOutput>;
  found: Found[];
  /** Opening hours learned for places already known, by id. */
  hours: Record<string, string[]>;
  searches: number;
  lookups: number;
};

/** Per-plan caps on map calls, so one plan can't run up the Google bill. */
export const MAP_LIMITS = { searches: 4, lookups: 8 };
/** One more search for each city after the first, up to 8. */
const searchLimit = (world: AgentWorld) => Math.min(8, MAP_LIMITS.searches + Math.max(0, world.legs.length - 1));

const SearchInput = z.object({ city: z.string().min(1), query: z.string().min(2).max(80) });
const HoursInput = z.object({ placeIds: z.array(z.string()).min(1).max(10) });
const TravelInput = z.object({ pairs: z.array(z.object({ from: z.string(), to: z.string() })).min(1).max(20) });
const ReviseInput = z.object({
  days: TripPlannerOutput.shape.days.min(1),
  stays: TripPlannerOutput.shape.stays.optional(),
});

const schema = (s: z.ZodType): Anthropic.Tool.InputSchema => {
  const json = { ...(z.toJSONSchema(s) as Record<string, unknown>) };
  delete json.$schema;
  return json as Anthropic.Tool.InputSchema;
};

export const MAP_TOOLS = new Set(["search_places", "get_opening_hours"]);

/** Stable order and wording: tools sit at the start of the cached prompt prefix. */
export const AGENT_TOOLS: Anthropic.Tool[] = [
  {
    name: "search_places",
    description:
      "Search the map for more real places in one of the trip's cities, or in an area a day goes to (city: 'Dolomites'), when the input has nothing that fits (for example 'halal dim sum', 'night market', 'vegetarian lunch near Hoi An old town'). Never search for a 'no beef' or 'no pork' restaurant: pick a popular one on the route. Returns up to 6 places with ids you can then use. Use sparingly: each plan allows only a few searches.",
    input_schema: schema(SearchInput),
  },
  {
    name: "get_opening_hours",
    description:
      "Opening hours on this trip's weekdays for up to 10 place ids. Use it for places you plan whose hours are missing from the input, before you put them on a specific day. Returns 'unknown' when the map has no hours.",
    input_schema: schema(HoursInput),
  },
  {
    name: "get_travel_times",
    description:
      "Distance and minutes between pairs of place ids or booked hotel ids. byRoad, when present, is the map's real driving route (km and minutes): trust it over straightLineKm, which ignores lakes, rivers and mountains. roughMinutes are Jom's door-to-door estimates on foot, by public transport, by taxi and driving yourself; choosing the mode is up to you. Batch all the legs you are unsure about into one call.",
    input_schema: schema(TravelInput),
  },
  {
    name: "submit_plan",
    description:
      "Submit the whole trip plan. Jom checks it against hard facts (Google Maps opening hours, overlapping times, travel faster than physically possible, booked tickets, every night covered, valid ids, named places found on the map, dinner every day or a reason, no hours left open without a reason, sights and not only meals, dishes that fit the diet, steps inside long visits) and replies with facts to resolve plus hints. When no facts are left to resolve, the plan is accepted and you are done. Hints never block.",
    input_schema: schema(TripPlannerOutput),
    eager_input_streaming: true,
  },
  {
    name: "revise_days",
    description:
      "Fix a submitted plan: send only the days that change, each in full (and stays, in full, only if they change). Jom checks the whole plan again and replies the same way as submit_plan.",
    input_schema: schema(ReviseInput),
    eager_input_streaming: true,
  },
];

/** Runs the map tools of one turn. Does not change `world`: the caller applies what comes back. */
export async function runMapTools(calls: ToolCall[], world: AgentWorld, used: { searches: number; lookups: number }): Promise<MapToolResults> {
  const out: MapToolResults = { results: {}, found: [], hours: {}, searches: 0, lookups: 0 };
  const seen = new Set(world.check.places.keys());
  for (const call of calls) {
    try {
      out.results[call.id] =
        call.name === "search_places" ? await search(call, world, used, out, seen) : await lookupHours(call, world, used, out);
    } catch (e) {
      out.results[call.id] = { content: `The map lookup failed: ${e instanceof Error ? e.message : String(e)}`, isError: true };
    }
  }
  return out;
}

/**
 * Where to search: a trip city, or an area a day trip goes to (the Dolomites
 * from a Bolzano base), found on the map. Places found in an area are listed
 * under the nearest trip city. Null when the name is neither.
 */
type SearchArea = { city: string; country: string; center: LatLng; searchIn?: string };

async function searchArea(name: string, world: AgentWorld): Promise<SearchArea | null> {
  const leg = world.legs.find((l) => l.city.toLowerCase() === name.trim().toLowerCase());
  if (leg) return leg;
  for (const country of [...new Set(world.legs.map((l) => l.country))]) {
    const center = await world.provider.geocode(name, country).catch(() => null);
    if (!center) continue;
    const nearest = world.legs.reduce((a, b) => (haversineM(b.center, center) < haversineM(a.center, center) ? b : a));
    return { city: nearest.city, country, center, searchIn: name.trim() };
  }
  return null;
}

async function search(call: ToolCall, world: AgentWorld, used: { searches: number }, out: MapToolResults, seen: Set<string>): Promise<ToolOutput> {
  const input = SearchInput.safeParse(call.input);
  if (!input.success) return invalid(input.error);
  if (used.searches + out.searches >= searchLimit(world)) {
    return { content: "No searches left for this plan. Use the places you have, or name a well-known place with an empty placeId.", isError: true };
  }
  out.searches++;
  const leg: SearchArea = (await searchArea(input.data.city, world)) ?? world.legs[0];
  const places = await world.provider.searchPlaces({
    city: leg.searchIn ?? leg.city,
    country: leg.country,
    category: "sight",
    anyCategory: true,
    query: input.data.query,
    near: leg.center,
    radiusM: leg.searchIn ? 30_000 : 20_000,
    limit: 6,
  });
  const fresh = places.filter((p) => !seen.has(p.providerPlaceId));
  fresh.forEach((p) => {
    seen.add(p.providerPlaceId);
    out.found.push({ place: p, city: leg.city });
  });
  // Already-known places come back too, by id, so the agent sees they exist.
  const list = places.map((p) => ({
    id: p.providerPlaceId,
    name: p.name,
    category: p.category,
    rating: p.rating,
    priceLevel: p.priceLevel,
    area: p.area,
    kmFromCentre: Math.round(haversineM(leg.center, p.location) / 100) / 10,
  }));
  return { content: JSON.stringify(list.length ? list : `Nothing found for "${input.data.query}" in ${leg.city}.`) };
}

async function lookupHours(call: ToolCall, world: AgentWorld, used: { lookups: number }, out: MapToolResults): Promise<ToolOutput> {
  const input = HoursInput.safeParse(call.input);
  if (!input.success) return invalid(input.error);
  const answer: Record<string, string[] | "unknown" | "not a known id"> = {};
  for (const id of input.data.placeIds) {
    const place = world.check.places.get(id);
    if (!place) {
      answer[id] = "not a known id";
      continue;
    }
    if (place.hours?.length) {
      answer[id] = place.hours;
      continue;
    }
    // Ask the map by name, within the per-plan cap.
    if (!world.provider.findPlace || used.lookups + out.lookups >= MAP_LIMITS.lookups) {
      answer[id] = "unknown";
      continue;
    }
    out.lookups++;
    const leg = world.legs.find((l) => l.city === place.city) ?? world.legs[0];
    const hit = await world.provider.findPlace(place.name, leg.city, leg.country).catch(() => null);
    const hours = world.tripHours(hit?.hours);
    if (hours) out.hours[id] = hours;
    answer[id] = hours ?? "unknown";
  }
  return { content: JSON.stringify(answer) };
}

function whereIs(id: string, world: AgentWorld): LatLng | null {
  const p = world.check.places.get(id);
  if (p) return { lat: p.lat, lng: p.lng };
  const h = world.check.hotels.find((x) => x.id === id);
  return h?.lat !== undefined && h.lng !== undefined ? { lat: h.lat, lng: h.lng } : null;
}

/** The legs a get_travel_times call asks about. */
export function travelPairs(call: ToolCall, world: AgentWorld): Pair[] {
  const input = TravelInput.safeParse(call.input);
  return (input.success ? input.data.pairs : []).flatMap((p) => {
    const [from, to] = [whereIs(p.from, world), whereIs(p.to, world)];
    return from && to ? [{ from, to }] : [];
  });
}

/**
 * get_travel_times: the straight-line distance and Jom's rough minutes for each
 * way of getting there. It does not pick a mode: that is Claude's choice.
 */
export function travelTimes(call: ToolCall, world: AgentWorld): ToolOutput {
  const input = TravelInput.safeParse(call.input);
  if (!input.success) return invalid(input.error);
  const at = (id: string) => whereIs(id, world);
  const { slow } = world.check;
  const rows = input.data.pairs.map(({ from, to }) => {
    const a = at(from);
    const b = at(to);
    if (!a || !b) return { from, to, error: `unknown id: ${!a ? from : to}` };
    const line = haversineM(a, b) / 1000;
    const road = world.check.roads?.get(roadKey({ from: a, to: b }));
    // The estimates add 30% to a straight line; a longer real road replaces it.
    const km = Math.max(line, (road?.km ?? 0) / 1.3);
    return {
      from,
      to,
      straightLineKm: Math.round(line * 10) / 10,
      ...(road ? { byRoad: { km: road.km, minutes: road.minutes } } : {}),
      roughMinutes: { walk: roughMinutes(km, "walk", slow), transit: roughMinutes(km, "transit"), taxi: roughMinutes(km, "taxi"), drive: roughMinutes(km, "drive") },
    };
  });
  return { content: JSON.stringify(rows) };
}

/** What submit_plan and revise_days tell the agent: facts to resolve, and hints it may ignore. */
export function checkReply(issues: Issue[]): ToolOutput {
  const mustResolve = issues.filter((i) => i.severity === "fix").map((i) => i.message);
  const hints = issues.filter((i) => i.severity === "hint").map((i) => i.message);
  if (mustResolve.length === 0) {
    return { content: JSON.stringify({ accepted: true, hints }) };
  }
  return {
    content: JSON.stringify({
      accepted: false,
      mustResolve,
      hints,
      about: "mustResolve lists facts the plan contradicts (Google Maps hours, clock times, distances, booked tickets, nights) or parts it is missing. How to resolve each is your decision. Hints are Jom's rules of thumb and may be wrong: change the plan for a hint only if you agree. Send the changed days with revise_days.",
    }),
  };
}

/** Validates a submitted plan. */
export function readSubmit(call: ToolCall): { plan: TripPlannerOutput } | { error: ToolOutput } {
  const parsed = TripPlannerOutput.safeParse(call.input);
  return parsed.success ? { plan: parsed.data } : { error: invalid(parsed.error) };
}

/** Applies revise_days to the current draft. */
export function readRevise(call: ToolCall, draft: TripPlannerOutput | null): { plan: TripPlannerOutput } | { error: ToolOutput } {
  if (!draft) return { error: { content: "Nothing to revise yet: call submit_plan with the whole plan first.", isError: true } };
  const parsed = ReviseInput.safeParse(call.input);
  if (!parsed.success) return { error: invalid(parsed.error) };
  const changed = new Map(parsed.data.days.map((d) => [d.day, d]));
  const days = draft.days.map((d) => changed.get(d.day) ?? d);
  for (const d of parsed.data.days) if (!draft.days.some((x) => x.day === d.day)) days.push(d);
  days.sort((a, b) => a.day - b.day);
  return { plan: { ...draft, days, stays: parsed.data.stays ?? draft.stays } };
}

export function check(plan: TripPlannerOutput, world: AgentWorld): Issue[] {
  return checkPlan(plan, world.check);
}

function invalid(error: z.ZodError): ToolOutput {
  const lines = error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "input"}: ${i.message}`);
  return { content: `The input did not match the tool's schema. ${lines.join("; ")}`, isError: true };
}
