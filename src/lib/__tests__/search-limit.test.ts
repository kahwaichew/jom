import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type EditRequest, Trip, TripPreferences } from "@/lib/domain/schemas";
import { GoogleProvider } from "@/lib/maps/providers/google";
import { outOfSearches, roomForNewPlan, SearchLimitError } from "@/lib/maps/search-limit";
import type { MapProvider } from "@/lib/maps/types";
import { hotelNotFound, needsSearches } from "@/lib/planner/ai-edit";
import { generatePlan, PlanningError } from "@/lib/planner/pipeline";
import { memoryQuotaStore } from "@/lib/quota/quota";
import { locateAll } from "@/lib/saved/import";
import { MemoryCityPoolStore } from "@/lib/spots/store";
import { cityKey } from "@/lib/spots/types";
import { memoryTripRepository } from "@/lib/store/trips";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/session/user", () => ({ currentUserId: async () => "limit-owner" }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect ${to}`); } }));
const enqueue = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/jobs/queue", () => ({ enqueue, durableJobsEnabled: () => false }));

const { placeSearchesADay, placeSearchesLeft, takePlaceSearch } = await import("@/lib/maps/place-budget");
const { createTrip } = await import("@/app/actions");
const { runBuildCityPoolJob } = await import("@/lib/jobs/build-city-pool");
const { failPlan } = await import("@/lib/jobs/generate-plan");

const googlePlace = (id: string) => ({ id, displayName: { text: `Place ${id}` }, location: { latitude: 35.7, longitude: 139.7 }, types: ["tourist_attraction"], primaryType: "tourist_attraction" });

/** Google and the database's count, both behind fetch. `used` is today's count. */
function world({ used = 0, limit = 200, broken = false } = {}) {
  const state = { used, google: 0, asked: [] as string[] };
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
  vi.stubEnv("SUPABASE_SECRET_KEY", "k");
  vi.stubEnv("JOM_GOOGLE_PLACES_A_DAY", String(limit));
  vi.stubEnv("GOOGLE_MAPS_API_KEY", "g");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://db.example")) {
      state.asked.push(url);
      if (broken) return Response.json({ message: "function not found" }, { status: 404 });
      if (url.includes("/rpc/take_map_requests")) {
        const { p_wanted, p_limit } = JSON.parse(String(init?.body));
        const given = Math.max(0, Math.min(p_wanted, p_limit - state.used));
        state.used += given;
        return Response.json(given);
      }
      return Response.json([{ used: state.used }]);
    }
    state.google++;
    return Response.json({ places: [googlePlace(`g${state.google}`)] });
  });
  return state;
}
const google = () => new GoogleProvider("k", { searches: { take: takePlaceSearch, left: placeSearchesLeft } });

beforeEach(() => {
  for (const m of ["error", "warn", "info"] as const) vi.spyOn(console, m).mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  enqueue.mockClear();
});

describe("the daily limit on Google place searches", () => {
  it("is 200 unless set, and an unreadable setting never removes it", () => {
    expect(["", "32", "0", "lots", "-1"].map((v) => placeSearchesADay({ JOM_GOOGLE_PLACES_A_DAY: v }))).toEqual([200, 32, 0, 200, 200]);
    expect(placeSearchesADay({})).toBe(200);
  });

  it("counts every kind of place request, and never asks Google past the limit", async () => {
    const w = world({ limit: 4 });
    const g = google();
    await g.searchPlaces({ city: "Tokyo", country: "JP", category: "sight" });
    await g.findPlace("Senso-ji", "Tokyo", "JP");
    await g.geocode("Tokyo", "JP");
    await g.getPlace("abc");
    expect([w.used, w.google, g.limitHit]).toEqual([4, 4, false]);
    await expect(g.findPlace("Senso-ji", "Tokyo", "JP")).rejects.toThrow(SearchLimitError);
    await expect(google().geocode("Tokyo", "JP")).rejects.toThrow(SearchLimitError);
    expect([w.used, w.google, g.limitHit]).toEqual([4, 4, true]);
  });

  it("keeps the last quarter for plans already under way", async () => {
    const at = async (used: number, limit = 200) => {
      world({ used, limit });
      return [await roomForNewPlan(google()), await outOfSearches(google())];
    };
    expect(await at(149)).toEqual([true, false]);
    expect(await at(150)).toEqual([false, false]);
    expect(await at(200)).toEqual([false, true]);
    expect(await at(0, 0)).toEqual([false, true]);
    // The day is written the way the database keeps it.
    const w = world();
    await placeSearchesLeft();
    expect(w.asked[0]).toMatch(/service=eq\.google-places&day=eq\.\d{4}-\d\d-\d\d/);
  });

  it("goes on searching, and says so, when the count can't be read", async () => {
    world({ broken: true });
    expect(await takePlaceSearch()).toBe(true);
    expect(await roomForNewPlan(google())).toBe(true);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("daily limit is not kept"), expect.anything());
  });

  it("does not hold up a map without a limit", async () => {
    expect(await roomForNewPlan({})).toBe(true);
    expect(await outOfSearches({})).toBe(false);
  });
});

describe("a new plan when the limit is reached", () => {
  const trip = (city: string, country: string) => ({ city, country, startDate: "2027-03-15", days: 2 });
  const used = async () => (await memoryQuotaStore().snapshot("limit-owner")).used.plans;

  it("is refused before the traveller's plan is used", async () => {
    world({ used: 200 });
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect((await createTrip(trip("Tokyo", "JP"))).error).toMatch(/try again tomorrow.*didn't use a plan/i);
    expect([await used(), enqueue.mock.calls.length]).toEqual([0, 0]);
  });

  it("still starts in China, which uses Amap", async () => {
    const w = world({ used: 200 });
    vi.stubEnv("AMAP_WEB_SERVICE_KEY", "a");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    await expect(createTrip(trip("Kunming", "CN"))).rejects.toThrow(/redirect \/trips\//);
    expect([await used(), enqueue.mock.calls.length, w.asked.length]).toEqual([1, 1, 0]);
  });
});

describe("running out partway", () => {
  const prefs = TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-03-15", days: 2 });
  const writer = { name: "none", write: async () => { throw new Error("not reached"); } };

  it("fails the plan with the reason and gives it back, before Claude is asked", async () => {
    for (const limit of [0, 1]) {
      world({ limit });
      const plan = vi.fn();
      const run = generatePlan({ prefs }, { provider: google(), writer, tripPlanner: { name: "claude", plan } as never });
      const e = await run.then(() => null, (e: unknown) => e);
      expect(e).toBeInstanceOf(PlanningError);
      expect((e as Error).message).toMatch(/map searches for today.*try again tomorrow/i);
      expect(plan).not.toHaveBeenCalled();

      vi.unstubAllEnvs();
      const id = `limit-${limit}`;
      await memoryTripRepository().create(Trip.parse({ id, ownerId: id, createdAt: new Date().toISOString(), status: "generating", preferences: prefs, plan: null }));
      await memoryQuotaStore().reserve(id, "generate_plan", id);
      await failPlan(id, e);
      expect((await memoryQuotaStore().snapshot(id)).used.plans).toBe(0);
      expect((await memoryTripRepository().get(id))?.error).toMatch(/not used up/);
    }
  });

  it("does not keep a spot list cut short as a finished one", async () => {
    const store = new MemoryCityPoolStore();
    const env = { GOOGLE_MAPS_API_KEY: "g" };
    const build = (forPlan: boolean) => runBuildCityPoolJob({ city: "Tokyo", country: "JP" }, { store, env, forPlan });
    // In the last quarter, only a plan already under way may build one.
    const w = world({ used: 197 });
    await build(false);
    expect([await store.get(cityKey("Tokyo", "JP")), w.google]).toEqual([null, 0]);
    await build(true);
    const pool = await store.get(cityKey("Tokyo", "JP"));
    expect(pool?.status).toBe("failed");
    expect([w.used, w.google, pool!.spots.length > 0]).toEqual([200, 3, true]);
  });

  it("tells places nobody looked for apart from places not found", async () => {
    world({ limit: 1 });
    const read = (name: string) => ({ name, localName: "", city: "Tokyo", country: "JP", category: "sight" as const, tip: "" });
    const r = await locateAll([read("A"), read("B"), read("C")], { ownerId: "o", sourceKind: "web" }, google);
    expect([r.found.length, r.notFound.length, r.notChecked]).toEqual([1, 0, 2]);
  });

  it("lets edits that only rearrange go on, and never calls a hotel missing when nobody looked", () => {
    const kinds = ["ask", "replace", "add_stay", "add_place", "move", "remove", "more_time"].filter((kind) => needsSearches({ kind } as EditRequest));
    expect(kinds).toEqual(["ask", "replace", "add_stay"]);
    expect(hotelNotFound("Hotel A", { limitHit: true } as MapProvider).message).toMatch(/try again tomorrow/);
    expect(hotelNotFound("Hotel A", { limitHit: false } as MapProvider).message).toMatch(/couldn't find Hotel A/);
  });
});
