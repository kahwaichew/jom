import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { tokyo } from "./fixtures/cities/tokyo";
import { TripPreferences } from "@/lib/domain/schemas";
import { MockPlanWriter } from "@/lib/llm/mock";
import { AgentTripPlanner, type AgentTrace, DEFAULT_LIMITS, getTripPlanner } from "@/lib/llm/trip-agent";
import { AnthropicTripPlanner, type PlannerPlace, type TripPlannerOutput } from "@/lib/llm/trip-planner";
import { FixtureProvider } from "./fixtures/provider";
import { type CheckContext, checkPlan, travelLegs } from "@/lib/planner/agent/check-plan";
import { roadKey, type Roads } from "@/lib/planner/road-times";
import type { RunStep } from "@/lib/planner/agent/run-step";
import { generatePlan } from "@/lib/planner/pipeline";
import type { Spot } from "@/lib/spots/types";

// 15 Mar 2027 is a Monday.
const prefs = (over: Partial<TripPreferences> = {}) =>
  TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-03-15", days: 2, ...over });

const MONDAY_CLOSED = ["Monday: Closed", "Tuesday: 9:30 AM – 5:00 PM"];
const byName = (name: string) => tokyo.places.find((p) => p.name === name)!;
const senso = byName("Senso-ji");
const museum = byName("Tokyo National Museum");
const ueno = byName("Ueno Park");
const shibuya = byName("Shibuya Crossing");
const soba = byName("Ueno Yabu Soba");

type DraftStop = TripPlannerOutput["days"][number]["stops"][number];
const stop = (placeId: string, name: string, start: string, end: string, extra: Partial<DraftStop> = {}): DraftStop => ({
  placeId, name, category: "sight", kind: "visit", stayAction: "none", start, end, travelMin: 10, travelMode: "walk", note: "", dishes: [], inside: [], ...extra,
});
const day = (n: number, stops: DraftStop[]): TripPlannerOutput["days"][number] => ({ day: n, theme: "", city: "Tokyo", notes: [], noDinner: "Free evening.", freeTime: "Free time.", stops, returnMin: 0, returnMode: "walk" });
const planOf = (days: TripPlannerOutput["days"]): TripPlannerOutput => ({
  title: "Tokyo, 2 days",
  days,
  stays: [{ areaName: "Ueno", days: [1, 2], avgTravelMin: 15, stayType: "hotel", booked: false, blurb: "" }],
  warnings: [],
});

const pp = (p: typeof senso, extra: Partial<PlannerPlace> = {}): PlannerPlace => ({
  id: p.providerPlaceId, name: p.name, source: "spot", city: "Tokyo", category: p.category, lat: p.location.lat, lng: p.location.lng, kmFromCentre: 3, priceLevel: p.priceLevel, ...extra,
});

function ctx(over: Partial<CheckContext> = {}): CheckContext {
  return {
    days: [
      { day: 1, date: "2027-03-15", weekday: "Monday", city: "Tokyo" },
      { day: 2, date: "2027-03-16", weekday: "Tuesday", city: "Tokyo" },
    ],
    places: new Map([pp(senso), pp(museum, { hours: MONDAY_CLOSED }), pp(ueno), pp(shibuya), pp(soba, { source: "food_nearby" })].map((p) => [p.id, p])),
    countryOf: () => "JP",
    savedIds: [],
    hotels: [],
    tickets: [],
    budget: "mid",
    pace: "normal",
    slow: false,
    infants: false,
    ...over,
  };
}

const goodPlan = () =>
  planOf([
    day(1, [stop(senso.providerPlaceId, "Senso-ji", "09:00", "10:00"), stop(ueno.providerPlaceId, "Ueno Park", "10:30", "11:30", { travelMin: 20, travelMode: "transit" })]),
    day(2, [stop(museum.providerPlaceId, "Tokyo National Museum", "10:00", "12:00"), stop(soba.providerPlaceId, "Ueno Yabu Soba", "12:30", "13:30", { kind: "meal", category: "food", travelMin: 15 })]),
  ]);

describe("plan checker", () => {
  it("passes a sound plan", () => {
    expect(checkPlan(goodPlan(), ctx()).filter((i) => i.severity === "fix")).toEqual([]);
  });

  it("hints, without blocking, when a car day plans taxis or transit", () => {
    const days = ctx().days.map((d) => ({ ...d, plan: { getAround: "car" } }));
    const plan = goodPlan();
    const issues = checkPlan(plan, ctx({ days }));
    expect(issues.filter((i) => i.severity === "fix")).toEqual([]);
    expect(issues).toContainEqual(expect.objectContaining({ severity: "hint", code: "transport_mode", day: 1, message: expect.stringMatching(/drives on day 1; transit is planned/) }));
    plan.days[0].stops[1].travelMode = "drive";
    expect(checkPlan(plan, ctx({ days })).filter((i) => i.code === "transport_mode")).toEqual([]);
  });

  it("catches a place on a day it is closed, and times outside its hours", () => {
    const plan = goodPlan();
    plan.days[0].stops.push(stop(museum.providerPlaceId, "Tokyo National Museum", "12:00", "13:00", { travelMin: 5 }));
    plan.days[1].stops = [stop(museum.providerPlaceId, "Tokyo National Museum", "08:00", "10:00")];
    const codes = checkPlan(plan, ctx()).map((i) => [i.code, i.day]);
    expect(codes).toContainEqual(["closed", 1]);
    expect(codes).toContainEqual(["outside_hours", 2]);
  });

  it("catches overlapping times and travel faster than physically possible", () => {
    const plan = goodPlan();
    // Ueno to Shibuya is about 10 km: not 5 minutes, and not starting before Ueno Park ends.
    plan.days[0].stops.push(stop(shibuya.providerPlaceId, "Shibuya Crossing", "11:20", "12:00", { travelMin: 5, travelMode: "transit" }));
    const codes = checkPlan(plan, ctx()).map((i) => i.code);
    expect(codes).toContain("overlap");
    expect(codes).toContain("impossible_travel");
  });

  it("judgement calls are only hints: they never block, and never say what to do", () => {
    const plan = goodPlan();
    // Transit in a city Jom's list marks as poor, a $$$$ meal on a low budget, a late day,
    // a saved place left out, a quick but possible transfer: all Claude's call.
    plan.days[0].stops[1] = stop(shibuya.providerPlaceId, "Shibuya Crossing", "11:00", "11:30", { travelMin: 25, travelMode: "transit" });
    const imahan = byName("Asakusa Imahan");
    plan.days[1].stops.push(stop(imahan.providerPlaceId, imahan.name, "21:00", "22:30", { kind: "meal", category: "food", travelMin: 30, travelMode: "taxi" }));
    const c = ctx({ countryOf: () => "ID", budget: "low", savedIds: [byName("Ginza").providerPlaceId] });
    c.places.set(imahan.providerPlaceId, pp(imahan));
    c.places.set(byName("Ginza").providerPlaceId, pp(byName("Ginza")));
    const issues = checkPlan(plan, c);
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(["transport_mode", "budget", "late_day", "saved_missing"]));
    expect(issues.filter((i) => i.severity === "fix")).toEqual([]);
  });

  it("states facts in every message, with no planning instructions", () => {
    const plan = goodPlan();
    plan.stays = [];
    plan.days[0].stops.push(stop(museum.providerPlaceId, "Tokyo National Museum", "11:20", "12:00", { travelMin: 1, travelMode: "walk" }));
    plan.days[1].stops.push(stop(shibuya.providerPlaceId, "Shibuya Crossing", "13:35", "14:00", { travelMin: 2, travelMode: "taxi" }));
    const tickets = [{ mode: "train" as const, from: "Tokyo", to: "Kyoto", departAt: "2027-03-16T13:00", arriveAt: "2027-03-16T15:15" }];
    const issues = checkPlan(plan, ctx({ tickets, countryOf: () => "ID", budget: "low" }));
    expect(issues.length).toBeGreaterThan(4);
    for (const i of issues) expect(i.message).not.toMatch(/\b(use|move|replace|should|instead|allow about|aim to)\b/i);
  });

  it("requires every night covered, known ids, and each place once", () => {
    const plan = goodPlan();
    plan.stays = [];
    plan.days[1].stops.push(stop("made-up-id", "Mystery", "14:00", "15:00"), stop(senso.providerPlaceId, "Senso-ji", "16:00", "17:00", { travelMin: 30, travelMode: "transit" }));
    const codes = checkPlan(plan, ctx({ savedIds: [shibuya.providerPlaceId] })).map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["night_uncovered", "unknown_place", "duplicate_place"]));
  });

  it("keeps stops clear of a booked train", () => {
    const plan = goodPlan();
    const tickets = [{ mode: "train" as const, from: "Tokyo", to: "Kyoto", departAt: "2027-03-16T13:00", arriveAt: "2027-03-16T15:15" }];
    const issues = checkPlan(plan, ctx({ tickets }));
    // Lunch ends at 13:30, after the 12:30 cut-off.
    expect(issues.filter((i) => i.code === "ticket_clash").map((i) => i.message)).toEqual([expect.stringMatching(/Ueno Yabu Soba.*train from Tokyo to Kyoto/)]);
  });

  it("reports a day without dinner unless Claude says why, and counts dinner inside a visit", () => {
    const noDinner = (d: Partial<TripPlannerOutput["days"][number]>) => {
      const plan = goodPlan();
      Object.assign(plan.days[1], { noDinner: "" }, d);
      return checkPlan(plan, ctx()).filter((i) => i.code === "no_dinner").map((i) => [i.severity, i.day]);
    };
    // Lunch at 12:30 is not dinner.
    expect(noDinner({})).toEqual([["fix", 2]]);
    expect(noDinner({ noDinner: "Your flight leaves at 17:00." })).toEqual([]);
    expect(noDinner({ stops: [stop(soba.providerPlaceId, "Ueno Yabu Soba", "18:30", "19:30", { kind: "meal", category: "food" })] })).toEqual([]);
    const park = (at: string) => [stop(ueno.providerPlaceId, "Ueno Park", "10:00", "19:30", { inside: [{ start: at, name: "Lakeside grill", kind: "eat", note: "" }] })];
    expect(noDinner({ stops: park("18:00") })).toEqual([]);
    expect(noDinner({ stops: park("12:00") })).toEqual([["fix", 2]]);
    // A step after the visit has ended does not count.
    expect(noDinner({ stops: park("20:30") })).toEqual([["fix", 2]]);
  });

  it("reports hours left open unless Claude says why (Chew's Yunnan plan, Dec 28)", () => {
    const open = (over: Partial<TripPlannerOutput["days"][number]>, c: Partial<CheckContext> = {}, n = 2) => {
      const plan = goodPlan();
      Object.assign(plan.days[n - 1], { freeTime: "" }, over);
      return checkPlan(plan, ctx(c)).filter((i) => i.code === "open_hours" && i.day === n).map((i) => i.message);
    };
    const meal = (start: string, end: string) => stop(soba.providerPlaceId, "Ueno Yabu Soba", start, end, { kind: "meal", category: "food" });
    const threeDays = { days: [...ctx().days, { day: 3, date: "2027-03-17", weekday: "Wednesday", city: "Tokyo" }] };
    // A day in the middle of the trip with nothing on it, and one with only lunch and dinner.
    expect(open({ stops: [] }, threeDays)).toEqual(["Day 2 has nothing planned from 09:00 to 18:00 (9 hours), and freeTime gives no reason."]);
    expect(open({ stops: [meal("12:30", "13:30"), stop("", "Dinner", "20:00", "21:00", { kind: "meal" })] }, threeDays)[0]).toMatch(/from 13:30 to 18:00/);
    expect(open({ stops: [], freeTime: "You asked for a rest day." }, threeDays)).toEqual([]);
    expect(open({ stops: [stop(ueno.providerPlaceId, "Ueno Park", "09:30", "12:00"), meal("12:30", "13:30"), stop(museum.providerPlaceId, "Tokyo National Museum", "14:00", "17:00")] }, threeDays)).toEqual([]);
    // Hours on a booked train are not open; the afternoon after it is.
    const train = { mode: "train" as const, from: "Kunming", to: "Dali", departAt: "2027-03-16T08:34", arriveAt: "2027-03-16T10:48" };
    expect(open({ stops: [meal("12:30", "13:30")] }, { ...threeDays, tickets: [train] })[0]).toMatch(/from 13:30 to 18:00/);
    // Before landing on the first day and after leaving on the last is not open time.
    const flight = (date: string, from: string, to: string) => ({ mode: "flight" as const, from: "KUL", to: "KMG", departAt: `${date}T${from}`, arriveAt: `${date}T${to}` });
    expect(open({ stops: [] }, { tickets: [flight("2027-03-15", "13:05", "17:00")] }, 1)).toEqual([]);
    expect(open({ stops: [] }, { tickets: [flight("2027-03-16", "13:00", "17:00")] }, 2)).toEqual([]);
  });

  it("reports a visit of 3 hours or more with no steps inside", () => {
    const long = (end: string, inside: DraftStop["inside"] = []) => {
      const plan = goodPlan();
      plan.days[0].stops = [stop(ueno.providerPlaceId, "Ueno Park", "09:00", end, { inside })];
      return checkPlan(plan, ctx()).filter((i) => i.code === "no_steps").map((i) => i.message);
    };
    expect(long("11:30")).toEqual([]);
    expect(long("17:30")).toEqual(["Ueno Park (day 1) takes 8.5 hours, and inside has no steps between 09:00 and 17:30."]);
    expect(long("17:30", [{ start: "09:00", name: "Shinobazu Pond", kind: "see", note: "" }])).toEqual([]);
  });

  it("reports a day with only places to eat, also a restaurant used as a viewpoint (Dali, Dec 28)", () => {
    const only = (stops: DraftStop[], over: Partial<TripPlannerOutput["days"][number]> = {}) => {
      const plan = goodPlan();
      Object.assign(plan.days[1], { stops, freeTime: "" }, over);
      return checkPlan(plan, ctx()).filter((i) => i.code === "only_food").map((i) => i.message);
    };
    const lunch = stop(soba.providerPlaceId, "Ueno Yabu Soba", "12:00", "13:15", { kind: "meal", category: "food" });
    // Called a sight by Claude; the map lists it as a restaurant.
    const view = stop(byName("Asakusa Imahan").providerPlaceId, "Asakusa Imahan", "14:00", "16:30", { category: "food" });
    expect(only([lunch, view])).toEqual([expect.stringMatching(/Every stop on day 2 is a place to eat/)]);
    expect(only([lunch, view], { freeTime: "You asked for a food day." })).toEqual([]);
    expect(only([lunch, stop(ueno.providerPlaceId, "Ueno Park", "14:00", "16:30")])).toEqual([]);
  });

  it("goes by the map's road times: across the lake is an hour, not 15 minutes (Dali, Dec 28)", () => {
    const hotels = [{ id: "hotel-1", name: "Lake Inn", lat: 35.7, lng: 139.6 }];
    const plan = goodPlan();
    plan.stays = [{ areaName: "Lake Inn", days: [1], avgTravelMin: 15, stayType: "hotel", booked: true, blurb: "" }];
    plan.days[0].returnMin = 25;
    plan.days[0].returnMode = "taxi";
    plan.days[1].stops[0] = { ...plan.days[1].stops[0], travelMin: 25, travelMode: "taxi" };
    const travel = (c: Partial<CheckContext>) => checkPlan(plan, ctx({ hotels, ...c })).filter((i) => i.code === "impossible_travel");
    expect(travel({})).toEqual([]);
    const roads: Roads = new Map(plan.days.flatMap((d) => travelLegs(d, plan, ctx({ hotels }))).map((l) => [roadKey(l), { minutes: 65, km: 38 }]));
    const found = travel({ roads });
    expect(found.map((i) => i.message)).toContainEqual(expect.stringMatching(/way back to Lake Inn.*38 km and takes about 65 min; 25 min by taxi is planned/));
    expect(found.map((i) => i.message)).toContainEqual(expect.stringMatching(/Tokyo National Museum \(day 2\).*from Lake Inn/));
    // A booked train between the hotel and the first stop: not a road trip.
    const train = { mode: "train" as const, from: "Kunming", to: "Dali", departAt: "2027-03-16T07:34", arriveAt: "2027-03-16T09:30" };
    expect(travelLegs(plan.days[1], plan, ctx({ hotels, tickets: [train] })).some((l) => l.fromName === "Lake Inn")).toBe(false);
  });

  it("reports dishes that clash with the diet, but leaves where to eat to route and popularity for no beef", () => {
    const diet = (dietary: string[], name: string, dishes: string[] = []) => {
      const plan = goodPlan();
      plan.days[1].stops[1] = { ...plan.days[1].stops[1], name, dishes };
      return checkPlan(plan, ctx({ dietary })).filter((i) => i.code === "diet").map((i) => i.message);
    };
    expect(diet(["no-beef"], "云岭清真餐馆", ["Chicken dishes"])).toEqual([]);
    expect(diet(["no-beef"], "Beef Noodle House", ["Dumplings"])).toEqual([]);
    expect(diet(["halal"], "Roast Pork House")).toHaveLength(1);
    expect(diet(["no-beef"], "Noodle House", ["Beef noodles", "Non-beef soup"])).toEqual([expect.stringMatching(/is listed for Beef noodles, and the traveller eats no beef/)]);
    expect(diet(["halal"], "Noodle House", ["Beef noodles"])).toEqual([]);
    expect(diet(["vegetarian"], "Noodle House", ["Mushroom hotpot", "Vegetarian duck"])).toEqual([]);
  });

  it("mentions pricey meals on a low budget as a hint", () => {
    const imahan = byName("Asakusa Imahan"); // price level 4
    const plan = goodPlan();
    plan.days[0].stops.push(stop(imahan.providerPlaceId, imahan.name, "12:00", "13:00", { kind: "meal", category: "food", travelMin: 25, travelMode: "transit" }));
    const c = ctx({ budget: "low" });
    c.places.set(imahan.providerPlaceId, pp(imahan));
    expect(checkPlan(plan, c).find((i) => i.code === "budget")).toMatchObject({ severity: "hint" });
  });
});

/**
 * A scripted Claude: each call to messages.stream returns the next turn. Records
 * the requests so tests can read what Claude was sent (tool results included).
 */
function scriptedClaude(turns: ((req: Anthropic.MessageCreateParams) => Anthropic.ContentBlock[])[], usage = { input: 20_000, output: 2_000 }) {
  const requests: Anthropic.MessageCreateParams[] = [];
  const client = {
    messages: {
      stream(params: Anthropic.MessageCreateParams) {
        requests.push(structuredClone(params));
        const next = turns[requests.length - 1];
        if (!next) throw new Error(`Claude was called for turn ${requests.length}, but the script has ${turns.length}.`);
        const content = next(params);
        return {
          finalMessage: async (): Promise<Anthropic.Message> =>
            ({
              id: `msg_${requests.length}`,
              type: "message",
              role: "assistant",
              model: "claude-sonnet-5-5",
              content,
              stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn",
              stop_sequence: null,
              usage: { input_tokens: 500, output_tokens: usage.output, cache_read_input_tokens: usage.input, cache_creation_input_tokens: 0 },
            }) as unknown as Anthropic.Message,
        };
      },
    },
  };
  return { client: client as unknown as Anthropic, requests };
}

let ids = 0;
const call = (name: string, input: unknown): Anthropic.ContentBlock => ({ type: "tool_use", id: `toolu_${++ids}`, name, input }) as unknown as Anthropic.ContentBlock;
/** The tool results Claude received in a request's last user message. */
const resultsIn = (req: Anthropic.MessageCreateParams) => {
  const last = req.messages.at(-1)!;
  return (last.content as Anthropic.ContentBlockParam[]).filter((b): b is Anthropic.ToolResultBlockParam => b.type === "tool_result").map((b) => String(b.content));
};

describe("planning agent", () => {
  const spot = (place: typeof senso, hours?: string[]): Spot => ({ kind: "spot", place, why: "", source: "ai", hours });
  const pool = [spot(senso), spot(museum, MONDAY_CLOSED), spot(ueno), spot(shibuya)];
  const deps = (planner: AgentTripPlanner, runStep?: RunStep) => ({ provider: new FixtureProvider(), writer: new MockPlanWriter(), tripPlanner: planner, runStep });

  // The museum is closed on Mondays: the first draft puts it on Monday, the checker says so, Claude moves it.
  const mondayMuseum = planOf([
    day(1, [stop(museum.providerPlaceId, "Tokyo National Museum", "10:00", "12:00"), stop(ueno.providerPlaceId, "Ueno Park", "12:15", "13:00")]),
    day(2, [stop(senso.providerPlaceId, "Senso-ji", "09:00", "10:00")]),
  ]);
  const fixedDays = [
    day(1, [stop(senso.providerPlaceId, "Senso-ji", "09:00", "10:00"), stop(ueno.providerPlaceId, "Ueno Park", "10:30", "11:30", { travelMin: 20, travelMode: "transit" })]),
    day(2, [stop(museum.providerPlaceId, "Tokyo National Museum", "10:00", "12:00")]),
  ];
  const script = () => [
    () => [call("get_opening_hours", { placeIds: [museum.providerPlaceId] }), call("get_travel_times", { pairs: [{ from: senso.providerPlaceId, to: ueno.providerPlaceId }] })],
    () => [call("submit_plan", mondayMuseum)],
    () => [call("revise_days", { days: fixedDays })],
  ];

  it("looks things up, submits, fixes what the checker finds, and stops when the plan passes", async () => {
    const { client, requests } = scriptedClaude(script());
    const traces: AgentTrace[] = [];
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client, (step, d) => step === "agent-done" && traces.push(d as AgentTrace));
    const { plan, usage } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(planner));

    expect(requests).toHaveLength(3);
    // Claude got real answers from its tools.
    const [hours, travel] = resultsIn(requests[1]);
    expect(JSON.parse(hours)).toEqual({ [museum.providerPlaceId]: MONDAY_CLOSED });
    // Distances and rough minutes per mode; no mode is chosen for Claude.
    expect(JSON.parse(travel)[0]).toEqual({ from: senso.providerPlaceId, to: ueno.providerPlaceId, straightLineKm: expect.any(Number), roughMinutes: { walk: expect.any(Number), transit: expect.any(Number), taxi: expect.any(Number), drive: expect.any(Number) } });
    // The checker caught the Monday closure and said so.
    const check = JSON.parse(resultsIn(requests[2])[0]);
    expect(check.accepted).toBe(false);
    expect(check.mustResolve.join(" ")).toMatch(/Google Maps lists Tokyo National Museum \(day 1\) as closed on Mondays/);
    // The revised plan is the one saved: museum on Tuesday.
    expect(plan.days[1].stops.map((s) => s.place.name)).toEqual(["Tokyo National Museum"]);
    expect(plan.days[0].stops.map((s) => s.place.name)).toEqual(["Senso-ji", "Ueno Park"]);
    expect(traces[0]).toMatchObject({ turns: 3, stop: "accepted", fixesPerCheck: [1, 0], leftover: [] });
    expect(traces[0].toolCalls).toEqual({ get_opening_hours: 1, get_travel_times: 1, submit_plan: 1, revise_days: 1 });
    // Usage adds up over the turns.
    expect(usage.outputTokens).toBe(6_000);
    expect(usage.costUsd).toBeGreaterThan(0);
    // The skill and tools are the same on every turn, so the cached prefix holds.
    expect(new Set(requests.map((r) => JSON.stringify([r.system, r.tools]))).size).toBe(1);
  });

  it("accepts a plan with only hints at once: hints never cost another turn", async () => {
    // Day 1 uses transit in a city Jom's list calls poor, and lunch is $$$$ on a low budget.
    const imahan = byName("Asakusa Imahan");
    const { client, requests } = scriptedClaude([
      () => [call("submit_plan", planOf([fixedDays[0], day(2, [stop(museum.providerPlaceId, "Tokyo National Museum", "10:00", "12:00"), stop(imahan.providerPlaceId, imahan.name, "12:40", "13:40", { kind: "meal", category: "food", travelMin: 25, travelMode: "transit" })])]))],
    ]);
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const { plan } = await generatePlan({ prefs: prefs({ budget: "low" }), spotPool: [...pool, spot(imahan)] }, deps(planner));
    expect(requests).toHaveLength(1);
    expect(plan.days[1].stops.at(-1)?.place.name).toBe(imahan.name);
  });

  it("asks the map about a restaurant Claude named, so Claude can replace one that isn't there", async () => {
    const dinner = (name: string) => day(1, [...fixedDays[0].stops, stop("", name, "18:30", "19:30", { kind: "meal", category: "food", travelMode: "transit", travelMin: 20 })]);
    const { client, requests } = scriptedClaude([
      () => [call("submit_plan", planOf([dinner("Made-up Diner"), fixedDays[1]]))],
      () => [call("revise_days", { days: [dinner("Real Ramen")] })],
    ]);
    const lookups: string[] = [];
    const provider = Object.assign(new FixtureProvider(), {
      async findPlace(name: string) {
        lookups.push(name);
        return name === "Real Ramen" ? { place: { ...soba, providerPlaceId: "ramen", name } } : null;
      },
    });
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, { ...deps(planner), provider });
    expect(JSON.parse(resultsIn(requests[1])[0]).mustResolve).toEqual([expect.stringMatching(/no place found by the name of Made-up Diner \(day 1\)/)]);
    expect(plan.days[0].stops.at(-1)?.place.name).toBe("Real Ramen");
    expect(plan.days[0].notes).toEqual(["Free time."]);
    // Each name is looked up once, not again when the plan is saved.
    expect(lookups).toEqual(["Made-up Diner", "Real Ramen"]);
  });

  it("asks the map for road times, tells Claude, and shows the road's minutes in the plan", async () => {
    const { client, requests } = scriptedClaude([
      () => [call("get_travel_times", { pairs: [{ from: senso.providerPlaceId, to: ueno.providerPlaceId }] })],
      () => [call("submit_plan", planOf([day(1, [fixedDays[0].stops[0], { ...fixedDays[0].stops[1], travelMode: "taxi" }]), fixedDays[1]]))],
      () => [call("revise_days", { days: [day(1, [fixedDays[0].stops[0], { ...fixedDays[0].stops[1], start: "11:10", end: "12:00", travelMode: "taxi", travelMin: 67 }])] })],
    ]);
    const asked: number[] = [];
    const steps: string[] = [];
    const provider = Object.assign(new FixtureProvider(), {
      driveTimes: async (pairs: unknown[]) => {
        asked.push(pairs.length);
        return pairs.map(() => ({ minutes: 70, km: 40 }));
      },
    });
    const runStep: RunStep = async (id, fn) => (steps.push(id), fn());
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, { ...deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client), runStep), provider });
    expect(JSON.parse(resultsIn(requests[1])[0])[0].byRoad).toEqual({ km: 40, minutes: 70 });
    expect(JSON.parse(resultsIn(requests[2])[0]).mustResolve).toEqual([expect.stringMatching(/Ueno Park \(day 1\): the map's driving route from Senso-ji is 40 km and takes about 70 min; 20 min by taxi is planned/)]);
    expect(plan.days[0].stops[1]).toMatchObject({ travelMin: 70, roadKm: 40, start: "11:10" });
    // The same leg is asked about once.
    expect(asked).toEqual([1]);
    expect(steps).toContain("agent-roads-1");
  });

  it("looks for places to eat around the booked hotel, not the city's point on the map", async () => {
    const near: unknown[] = [];
    class Counting extends FixtureProvider {
      override async geocode(text: string) {
        return text.startsWith("Lake Inn") ? { lat: 35.6, lng: 139.5 } : super.geocode(text);
      }
      override async searchPlaces(q: Parameters<FixtureProvider["searchPlaces"]>[0]) {
        if (q.category === "food") near.push(q.near);
        return super.searchPlaces(q);
      }
    }
    const { client } = scriptedClaude([() => [call("submit_plan", planOf(fixedDays))]]);
    await generatePlan({ prefs: prefs({ bookedStays: [{ name: "Lake Inn", checkIn: "2027-03-15", checkOut: "2027-03-16" }] }), spotPool: pool }, { ...deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client)), provider: new Counting() });
    expect(near).toEqual([{ lat: 35.6, lng: 139.5 }]);
  });

  it("looks for more places to eat on a long trip, where one list would run out", async () => {
    const queries: (string | undefined)[] = [];
    class Counting extends FixtureProvider {
      override async searchPlaces(q: Parameters<FixtureProvider["searchPlaces"]>[0]) {
        if (q.category === "food") queries.push(q.query);
        return super.searchPlaces(q);
      }
    }
    for (const days of [2, 8]) {
      const all = Array.from({ length: days }, (_, i) => day(i + 1, [stop(pool[i % 4].place.providerPlaceId, "x", "13:00", "14:00")]));
      const { client } = scriptedClaude([() => [call("submit_plan", { ...planOf(all) })], () => [call("revise_days", { days: all })], () => [call("revise_days", { days: all })], () => [call("revise_days", { days: all })]]);
      await generatePlan({ prefs: prefs({ days }), spotPool: pool }, { ...deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client)), provider: new Counting() });
    }
    expect(queries).toEqual([undefined, undefined, "dinner restaurants"]);
  });

  it("finds new places with search_places and can use them by id", async () => {
    const { client, requests } = scriptedClaude([
      () => [call("search_places", { city: "Tokyo", query: "soba" })],
      (req) => {
        const found = JSON.parse(resultsIn(req)[0]) as { id: string; name: string }[];
        const soba = found.find((p) => p.name === "Ueno Yabu Soba")!;
        return [call("submit_plan", planOf([...fixedDays.slice(0, 1), day(2, [stop(museum.providerPlaceId, "Tokyo National Museum", "10:00", "12:00"), stop(soba.id, soba.name, "12:20", "13:00", { kind: "meal", category: "food" })])]))];
      },
    ]);
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(planner));
    expect(requests).toHaveLength(2);
    expect(plan.days[1].stops.at(-1)).toMatchObject({ kind: "meal", place: { name: "Ueno Yabu Soba" } });
  });

  it("sends the traveller's outline, other bookings and notes, and searches a day trip's area", async () => {
    const searches: { city: string; near?: { lat: number; lng: number } }[] = [];
    class AreaProvider extends FixtureProvider {
      override async geocode(text: string) {
        return text === "Nikko" ? { lat: 36.75, lng: 139.6 } : super.geocode(text);
      }
      override async searchPlaces(q: Parameters<FixtureProvider["searchPlaces"]>[0]) {
        searches.push({ city: q.city, near: q.near });
        return super.searchPlaces({ ...q, city: "Tokyo" });
      }
    }
    const { client, requests } = scriptedClaude([() => [call("search_places", { city: "Nikko", query: "shrine" })], () => [call("submit_plan", planOf(fixedDays))]]);
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const tokyoNight = { sleepIn: { city: "Tokyo", country: "JP" } };
    const outlined = prefs({
      itinerary: [
        { ...tokyoNight, kind: "explore", goingTo: [], passingThrough: [], getAround: "transit", note: "" },
        { ...tokyoNight, kind: "day_trip", goingTo: ["Nikko"], passingThrough: [], getAround: "car", note: "Lake Chuzenji if time" },
      ],
      otherBookings: [{ kind: "car_rental", title: "Toyota Rent a Car", startAt: "2027-03-16T08:00", endAt: "2027-03-16T20:00", from: "Ueno", to: "", details: "" }],
      travellerNotes: "Day 2 is our Nikko drive.",
    });
    await generatePlan({ prefs: outlined, spotPool: pool }, { ...deps(planner), provider: new AreaProvider() });

    const sent = JSON.parse((requests[0].messages[0].content as string) ?? "{}");
    expect(sent.days[1].plan).toEqual({ kind: "day_trip", sleepIn: "Tokyo", goingTo: ["Nikko"], getAround: "car", note: "Lake Chuzenji if time" });
    expect(sent.otherBookings[0]).toMatchObject({ kind: "car_rental", title: "Toyota Rent a Car" });
    expect(sent.travellerNotes).toBe("Day 2 is our Nikko drive.");
    expect(sent.prefs.itinerary).toBeUndefined();
    // The search ran around Nikko, not the centre of Tokyo.
    expect(searches.at(-1)).toEqual({ city: "Nikko", near: { lat: 36.75, lng: 139.6 } });
  });

  it("stops at its cost cap with the best plan so far, and notes what is still wrong", async () => {
    const { client, requests } = scriptedClaude(script().slice(0, 2), { input: 20_000, output: 20_000 }); // US$0.2 a turn
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", { ...DEFAULT_LIMITS, maxCostUsd: 0.3 }, client);
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(planner));
    expect(requests).toHaveLength(2);
    // The traveller is told to check the museum's hours on day 1.
    expect(plan.days[0].notes.join(" ")).toMatch(/Check Tokyo National Museum's opening hours/);
  });

  /** Claude that never answers until the request is aborted, for the turns named; then follows the script. */
  function slowClaude(slowTurns: number[], turns: ((req: Anthropic.MessageCreateParams) => Anthropic.ContentBlock[])[]) {
    const inner = scriptedClaude(turns);
    const efforts: unknown[] = [];
    const client = {
      messages: {
        stream(params: Anthropic.MessageCreateParams, opts: { signal: AbortSignal }) {
          efforts.push(params.output_config?.effort);
          if (!slowTurns.includes(efforts.length)) return inner.client.messages.stream(params as never);
          return { finalMessage: () => new Promise((_, reject) => opts.signal.addEventListener("abort", () => reject(new Error("aborted")))) };
        },
      },
    } as unknown as Anthropic;
    return { client, efforts };
  }
  const quick = { ...DEFAULT_LIMITS, turnMs: 10_000, fixTurnMs: 10_000 };

  it("stops a turn that takes too long and asks once more with less thinking", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const c = new AbortController();
      setTimeout(() => c.abort(), 5);
      return c.signal;
    });
    try {
      const { client, efforts } = slowClaude([1], [() => [call("submit_plan", planOf(fixedDays))]]);
      const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", quick, client)));
      expect(efforts).toEqual(["medium", "low"]);
      expect(plan.days[1].stops[0].place.name).toBe("Tokyo National Museum");
    } finally {
      timeout.mockRestore();
    }
  });

  it("uses the draft when fixing it takes too long", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const c = new AbortController();
      setTimeout(() => c.abort(), 5);
      return c.signal;
    });
    try {
      const { client, efforts } = slowClaude([2], [() => [call("submit_plan", mondayMuseum)]]);
      const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", quick, client)));
      expect(efforts).toHaveLength(2);
      expect(plan.days[0].notes.join(" ")).toMatch(/Check Tokyo National Museum's opening hours/);
    } finally {
      timeout.mockRestore();
    }
  });

  it("tries one fix even when the draft used up its time, then stops; and doesn't call Claude without time left", async () => {
    const one = scriptedClaude([() => [call("submit_plan", mondayMuseum)], () => [call("revise_days", { days: mondayMuseum.days })]]);
    await generatePlan({ prefs: prefs(), spotPool: pool }, deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", { ...DEFAULT_LIMITS, maxMs: 0 }, one.client)));
    expect(one.requests).toHaveLength(2);

    // The time left is rarely a whole number of ms; the real timer must accept it.
    const some = scriptedClaude([() => [call("submit_plan", planOf(fixedDays))]]);
    const ok = await generatePlan({ prefs: prefs(), spotPool: pool }, { ...deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, some.client)), deadline: Date.now() + 100_001 });
    expect(some.requests).toHaveLength(1);
    expect(ok.plan.days[1].stops[0].place.name).toBe("Tokyo National Museum");

    const none = scriptedClaude([]);
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, { ...deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, none.client)), deadline: Date.now() + 20_000 });
    expect(none.requests).toHaveLength(0);
    expect(plan.days.every((d) => d.stops.length > 0)).toBe(true); // the code planner took over
  });

  it("falls back to the code planner when the agent never submits a plan", async () => {
    const text = (t: string) => [{ type: "text", text: t, citations: null }] as unknown as Anthropic.ContentBlock[];
    const { client, requests } = scriptedClaude([() => text("Here is your plan: ..."), () => text("Still text.")]);
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const { plan } = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(planner));
    expect(requests).toHaveLength(2); // one nudge, then give up
    expect(plan.days.every((d) => d.stops.length > 0)).toBe(true);
  });

  it("is durable: a replay reuses stored steps and calls neither Claude nor the map again", async () => {
    // First run: store every step's result as JSON, like Inngest does.
    const stored = new Map<string, unknown>();
    const recording: RunStep = async (id, fn) => {
      const out = await fn();
      stored.set(id, JSON.parse(JSON.stringify(out ?? null)));
      return out;
    };
    const first = scriptedClaude(script());
    const a = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, first.client), recording));
    expect([...stored.keys()]).toEqual(["find-city", "gather-map", "agent-input", "agent-turn-1", "agent-tools-1", "agent-turn-2", "agent-turn-3", "verify-places"]);

    // Replay: every step comes from the store. A Claude call would throw.
    const replaying: RunStep = async (id) => {
      if (!stored.has(id)) throw new Error(`step ${id} was not stored`);
      return stored.get(id) as never;
    };
    const none = scriptedClaude([]);
    const b = await generatePlan({ prefs: prefs(), spotPool: pool }, deps(new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, none.client), replaying));
    expect(none.requests).toHaveLength(0);
    expect(b.plan).toEqual(a.plan);
  });

  it("sends Claude the same words on every turn when Inngest resumes with sorted keys (Sentry, Dec 28)", async () => {
    // Inngest gives a step's own result back in the run that made it, but later runs get
    // it from its store, where object keys are sorted. Claude answers 400 when the text
    // before its earlier thinking differs in any way.
    const sorted = (v: unknown): unknown =>
      Array.isArray(v) ? v.map(sorted) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v;
    const stored = new Map<string, unknown>();
    const { client, requests } = scriptedClaude(script());
    const planner = new AgentTripPlanner("key", "claude-sonnet-5-5", "medium", DEFAULT_LIMITS, client);
    const stay = { name: "Hotel Gracery", checkIn: "2027-03-15", checkOut: "2027-03-16" };
    const PAUSED = Symbol("paused");
    let result: unknown = PAUSED;
    let runs = 0;
    while (result === PAUSED && ++runs < 10) {
      let pause = () => {};
      const paused = new Promise<typeof PAUSED>((resolve) => (pause = () => resolve(PAUSED)));
      let left = 4; // steps this run may do before it stops and is resumed
      const runStep: RunStep = async (id, fn) => {
        if (stored.has(id)) return structuredClone(stored.get(id)) as never;
        if (left-- === 0) {
          pause();
          return new Promise<never>(() => {});
        }
        const out = await fn();
        stored.set(id, sorted(JSON.parse(JSON.stringify(out ?? null))));
        return out;
      };
      result = await Promise.race([generatePlan({ prefs: prefs({ bookedStays: [stay] }), spotPool: pool }, deps(planner, runStep)), paused]);
    }
    expect(result).not.toBe(PAUSED);
    expect(runs).toBeGreaterThan(1);
    expect(requests).toHaveLength(3);
    for (let i = 1; i < requests.length; i++) {
      const before = requests[i - 1].messages;
      expect(JSON.stringify(requests[i].messages.slice(0, before.length))).toBe(JSON.stringify(before));
    }
  });
});

describe("getTripPlanner", () => {
  it("uses the agent by default and the one-call planner with JOM_TRIP_AGENT=0", () => {
    expect(getTripPlanner({})).toBeNull();
    expect(getTripPlanner({ ANTHROPIC_API_KEY: "k" })).toBeInstanceOf(AgentTripPlanner);
    expect(getTripPlanner({ ANTHROPIC_API_KEY: "k", JOM_TRIP_AGENT: "0" })).toBeInstanceOf(AnthropicTripPlanner);
    expect(getTripPlanner({ ANTHROPIC_API_KEY: "k", JOM_TRIP_MODEL: "claude-haiku-5-5" })?.name).toBe("agent:claude-haiku-5-5");
  });
});
