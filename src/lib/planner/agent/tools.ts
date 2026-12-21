import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { LatLng, Place } from "@/lib/domain/schemas";
import { type PlannerPlace, TripPlannerOutput } from "@/lib/llm/trip-planner";
import { haversineM } from "@/lib/maps/geo";
import type { MapProvider } from "@/lib/maps/types";
import { transitLevel, travelBetween } from "../transport";
import { type CheckContext, checkPlan, type Issue } from "./check-plan";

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
      "Search the map for more real places in one of the trip's cities, when the input has nothing that fits (for example 'halal dim sum', 'night market', 'vegetarian lunch near Hoi An old town'). Returns up to 6 places with ids you can then use. Use sparingly: each plan allows only a few searches.",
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
      "Estimated door-to-door minutes and the suitable mode (walk, transit or taxi) between pairs of place ids or booked hotel ids, given the city's public transport and the traveller's budget. Free and instant: batch all the legs you are unsure about into one call.",
    input_schema: schema(TravelInput),
  },
  {
    name: "submit_plan",
    description:
      "Submit the whole trip plan. Jom checks it (closed days, opening hours, overlapping times, travel times, transport for the city, budget, saved places, tickets, every night covered) and replies with problems to fix and notes. When nothing is left to fix, the plan is accepted and you are done.",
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

async function search(call: ToolCall, world: AgentWorld, used: { searches: number }, out: MapToolResults, seen: Set<string>): Promise<ToolOutput> {
  const input = SearchInput.safeParse(call.input);
  if (!input.success) return invalid(input.error);
  if (used.searches + out.searches >= MAP_LIMITS.searches) {
    return { content: "No searches left for this plan. Use the places you have, or name a well-known place with an empty placeId.", isError: true };
  }
  const leg = world.legs.find((l) => l.city.toLowerCase() === input.data.city.toLowerCase()) ?? world.legs[0];
  out.searches++;
  const places = await world.provider.searchPlaces({
    city: leg.city,
    country: leg.country,
    category: "sight",
    anyCategory: true,
    query: input.data.query,
    near: leg.center,
    radiusM: 20_000,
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

/** get_travel_times: rough minutes from straight-line distance, city transit level and budget. No map call. */
export function travelTimes(call: ToolCall, world: AgentWorld): ToolOutput {
  const input = TravelInput.safeParse(call.input);
  if (!input.success) return invalid(input.error);
  const at = (id: string) => {
    const p = world.check.places.get(id);
    if (p) return { loc: { lat: p.lat, lng: p.lng }, city: p.city };
    const h = world.check.hotels.find((x) => x.id === id);
    return h?.lat !== undefined && h.lng !== undefined ? { loc: { lat: h.lat, lng: h.lng }, city: undefined } : null;
  };
  const { budget, slow } = world.check;
  const rows = input.data.pairs.map(({ from, to }) => {
    const a = at(from);
    const b = at(to);
    if (!a || !b) return { from, to, error: `unknown id: ${!a ? from : to}` };
    const city = a.city ?? b.city ?? world.legs[0].city;
    const level = transitLevel(city, world.check.countryOf(city));
    const est = travelBetween(a.loc, b.loc, { slow, level, budget });
    return { from, to, minutes: est.minutes, mode: est.mode, km: Math.round(est.meters / 100) / 10 };
  });
  return { content: JSON.stringify(rows) };
}

/** What submit_plan and revise_days tell the agent. */
export function checkReply(issues: Issue[]): ToolOutput {
  const fix = issues.filter((i) => i.severity === "fix").map((i) => i.message);
  const notes = issues.filter((i) => i.severity === "note").map((i) => i.message);
  if (fix.length === 0) {
    return { content: JSON.stringify({ accepted: true, notes }) };
  }
  return { content: JSON.stringify({ accepted: false, fix, notes, next: "Call revise_days with the corrected days (each day in full)." }) };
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
