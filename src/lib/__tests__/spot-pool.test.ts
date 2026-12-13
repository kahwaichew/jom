import { afterEach, describe, expect, it, vi } from "vitest";
import type { Place, Plan } from "@/lib/domain/schemas";
import { runBuildCityPoolJob } from "@/lib/jobs/build-city-pool";
import { GoogleProvider } from "@/lib/maps/providers/google";
import type { FoundPlace, MapProvider } from "@/lib/maps/types";
import { buildSpotPool } from "@/lib/spots/build-pool";
import { spotListModel } from "@/lib/spots/list";
import { claimBuild, MemoryCityPoolStore } from "@/lib/spots/store";
import type { SpotSuggester, SpotSuggestion } from "@/lib/spots/suggester";
import { type CityPool, cityKey, needsBuild, type Spot } from "@/lib/spots/types";

afterEach(() => vi.unstubAllGlobals());

const place = (id: string, name: string, category: Place["category"] = "sight", reviewCount = 100): Place => ({
  provider: "google", providerPlaceId: id, name, category, location: { lat: 3.15, lng: 101.7 }, tags: [], reviewCount,
});

function fakeProvider(known: Record<string, FoundPlace>, searchResults: Place[] = []): MapProvider & { lookups: string[] } {
  const lookups: string[] = [];
  return {
    id: "google",
    lookups,
    async searchPlaces({ category }) {
      return searchResults.filter((p) => p.category === category);
    },
    async getPlace() { return null; },
    async route() { return { minutes: 10, meters: 800, mode: "walk" as const }; },
    async geocode() { return null; },
    async findPlace(name) {
      lookups.push(name);
      return known[name] ?? null;
    },
  };
}

const suggester = (spots: SpotSuggestion[]): SpotSuggester => ({
  name: "fake",
  async suggest() { return { spots, usage: { model: "fake", inputTokens: 1, outputTokens: 1, costUsd: 0.001 } }; },
});
const s = (name: string, kind: "spot" | "day_trip" = "spot", extra: Partial<SpotSuggestion> = {}): SpotSuggestion => ({
  name, kind, category: "sight", why: `Why ${name}`, visitMinutes: 60, length: "short", bestTime: "any", pairsWith: [], ...extra,
});

describe("spot pool", () => {
  it("keeps only AI suggestions the map can find, once each", async () => {
    const towers = place("p1", "Petronas Twin Towers");
    const known: Record<string, FoundPlace> = {
      "Petronas Twin Towers": { place: towers, hours: ["Monday: 9:00 AM – 9:00 PM"] },
      "KLCC Towers": { place: towers }, // same place under another name
      "Batu Caves": { place: place("p2", "Batu Caves") },
      "Jalan Alor": { place: place("p3", "Jalan Alor", "food") }, // famous food street: a spot too
      "Genting Highlands": { place: place("p4", "Genting Highlands", "play") },
    };
    const names = ["Petronas Twin Towers", "KLCC Towers", "Batu Caves", "Made-up Palace", "Jalan Alor"];
    const many = [...names.map((n) => s(n)), s("Genting Highlands", "day_trip", { visitMinutes: 2000, length: "full_day", bestTime: "morning", pairsWith: ["Batu Caves"] }), ...Array.from({ length: 6 }, (_, i) => s(`Real ${i}`))];
    for (let i = 0; i < 6; i++) known[`Real ${i}`] = { place: place(`r${i}`, `Real ${i}`) };

    const provider = fakeProvider(known);
    const { spots, usage } = await buildSpotPool({ city: "Kuala Lumpur", country: "MY" }, { provider, suggester: suggester(many) });

    const ids = spots.map((x) => x.place.providerPlaceId);
    expect(ids).toEqual(["p1", "p2", "p3", "p4", "r0", "r1", "r2", "r3", "r4", "r5"]);
    const genting = spots.find((x) => x.place.providerPlaceId === "p4")!;
    expect(genting).toMatchObject({ visitMin: 600, length: "full_day", bestTime: "morning", pairsWith: ["Batu Caves"] });
    expect(genting.place.durationMin).toBe(600); // clamped to a full day at most
    expect(genting.place.tags).toContain("full-day");
    expect(spots[0]).toMatchObject({ source: "ai", why: "Why Petronas Twin Towers", hours: ["Monday: 9:00 AM – 9:00 PM"] });
    expect(spots.find((x) => x.place.providerPlaceId === "p4")?.kind).toBe("day_trip");
    expect(usage?.costUsd).toBe(0.001);
    expect(provider.lookups).toHaveLength(many.length);
  });

  it("falls back to map searches when the AI fails", async () => {
    const broken: SpotSuggester = { name: "broken", suggest: async () => { throw new Error("org disabled"); } };
    const provider = fakeProvider({}, [place("m1", "Museum", "museum", 50), place("s1", "Square", "sight", 900), place("f1", "Noodles", "food")]);
    const { spots, usage } = await buildSpotPool({ city: "KL", country: "MY" }, { provider, suggester: broken });
    expect(spots.map((x) => x.place.name)).toEqual(["Square", "Museum"]);
    expect(spots.every((x) => x.source === "search")).toBe(true);
    expect(usage).toBeNull();
  });
});

describe("pool store and job", () => {
  const pool = (over: Partial<CityPool> = {}): CityPool => ({
    cityKey: "MY:kuala lumpur", city: "Kuala Lumpur", country: "MY", status: "ready", spots: [], photo: null, updatedAt: new Date().toISOString(), ...over,
  });

  it("keys cities the same however they are typed", () => {
    expect(cityKey("  Kuala   Lumpur ", "my")).toBe("MY:kuala lumpur");
  });

  it("rebuilds only when missing, stale or stuck", () => {
    const now = Date.parse("2026-12-13T00:00:00Z");
    const ago = (ms: number) => new Date(now - ms).toISOString();
    expect(needsBuild(null, now)).toBe(true);
    expect(needsBuild(pool({ updatedAt: ago(60_000) }), now)).toBe(false);
    expect(needsBuild(pool({ updatedAt: ago(31 * 864e5) }), now)).toBe(true);
    expect(needsBuild(pool({ status: "building", updatedAt: ago(60_000) }), now)).toBe(false);
    expect(needsBuild(pool({ status: "building", updatedAt: ago(11 * 60_000) }), now)).toBe(true);
  });

  it("rebuilds a pool made without the AI once the AI is back", () => {
    const now = Date.parse("2026-12-13T12:00:00Z");
    const searchOnly = pool({ updatedAt: new Date(now - 2 * 3600_000).toISOString(), spots: [{ kind: "spot", place: place("s", "Square"), why: "", source: "search" }] });
    expect(needsBuild(searchOnly, now)).toBe(false);
    expect(needsBuild(searchOnly, now, { aiAvailable: true })).toBe(true);
    // An AI pool from before visit lengths and best times is rebuilt straight away.
    const oldAi = { ...searchOnly, spots: [{ ...searchOnly.spots[0], source: "ai" as const }] };
    expect(needsBuild(oldAi, now, { aiAvailable: true })).toBe(true);
    expect(needsBuild(oldAi, now)).toBe(false);
    const withAi = { ...searchOnly, spots: [{ ...searchOnly.spots[0], source: "ai" as const, visitMin: 480 }] };
    expect(needsBuild(withAi, now, { aiAvailable: true })).toBe(false);
  });

  it("lets only one build run at a time", async () => {
    const store = new MemoryCityPoolStore();
    expect(await claimBuild(store, "MY:kuala lumpur", "Kuala Lumpur", "MY")).toBe(true);
    expect(await claimBuild(store, "MY:kuala lumpur", "Kuala Lumpur", "MY")).toBe(false);
  });

  it("builds a pool from the curated list with no keys", async () => {
    const store = new MemoryCityPoolStore();
    await runBuildCityPoolJob({ city: "Tokyo", country: "JP" }, { store, env: {} });
    const saved = await store.get(cityKey("Tokyo", "JP"));
    expect(saved?.status).toBe("ready");
    expect(saved?.spots.length).toBeGreaterThan(3);
    expect(saved?.spots.every((x) => x.source === "curated" && x.place.category !== "food")).toBe(true);
    expect(saved?.photo).toBeNull();
  });
});

describe("Google lookups", () => {
  it("finds a named place with hours, and refuses closed places and piers", async () => {
    const reply = (p: object) => new Response(JSON.stringify({ places: [p] }));
    const base = { id: "g1", displayName: { text: "Batu Caves" }, location: { latitude: 3.23, longitude: 101.68 } };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply({ ...base, types: ["hindu_temple", "tourist_attraction"], regularOpeningHours: { weekdayDescriptions: ["Monday: Open 24 hours"] } }))
      .mockResolvedValueOnce(reply({ ...base, types: ["tourist_attraction"], businessStatus: "CLOSED_PERMANENTLY" }))
      .mockResolvedValueOnce(reply({ ...base, types: ["ferry_terminal"] }));
    vi.stubGlobal("fetch", fetchMock);
    const g = new GoogleProvider("k");
    const found = await g.findPlace("Batu Caves", "Kuala Lumpur", "MY");
    expect(found).toMatchObject({ place: { providerPlaceId: "g1", category: "sight" }, hours: ["Monday: Open 24 hours"] });
    expect(await g.findPlace("Old Mall", "Kuala Lumpur", "MY")).toBeNull();
    expect(await g.findPlace("Jetty", "Kota Kinabalu", "MY")).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Goog-FieldMask"]).toContain("regularOpeningHours.weekdayDescriptions");
  });

  it("gets a city photo with its photographer", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ places: [{ photos: [{ name: "places/x/photos/y", authorAttributions: [{ displayName: "Ana", uri: "https://maps.google.com/ana" }] }] }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ photoUri: "https://lh3.googleusercontent.com/p/abc" })));
    vi.stubGlobal("fetch", fetchMock);
    const photo = await new GoogleProvider("k").cityPhoto("Kuala Lumpur", "MY");
    expect(photo).toEqual({ uri: "https://lh3.googleusercontent.com/p/abc", author: "Ana", authorUri: "https://maps.google.com/ana" });
    expect((fetchMock.mock.calls[1] as [string])[0]).toContain("places/x/photos/y/media?maxWidthPx=1200&skipHttpRedirect=true");
  });
});

describe("spot list", () => {
  const spot = (id: string, name: string, kind: Spot["kind"] = "spot"): Spot => ({ kind, place: place(id, name), why: "", source: "ai" });
  const plan = (stops: { day: number; place: Place; kind?: "visit" | "meal" }[]): Plan =>
    ({
      title: "KL", stays: [], warnings: [],
      days: [1, 2].map((day) => ({
        day, date: `2027-01-0${day}`, theme: "",
        stops: stops.filter((x) => x.day === day).map((x, i) => ({ id: `${day}-${i}`, day, order: i, start: "10:00", end: "11:00", kind: x.kind ?? "visit", place: x.place, origin: "suggested", note: "" })),
      })),
    }) as unknown as Plan;

  it("ticks spots the plan visits, puts them first, and adds plan stops missing from the pool", () => {
    const pool = [spot("a", "Merdeka Square"), spot("b", "Batu Caves"), spot("c", "Genting", "day_trip"), { ...spot("jl", "Jalan Alor"), place: place("jl", "Jalan Alor", "food") }];
    const list = spotListModel(pool, plan([
      { day: 2, place: place("b", "Batu Caves") },
      { day: 1, place: place("zz", "merdeka square!") }, // same place, other id
      { day: 1, place: place("x", "Central Market") },
      { day: 1, place: place("f", "Lunch spot", "food"), kind: "meal" }, // ordinary meal: not listed
      { day: 2, place: place("jl", "Jalan Alor", "food"), kind: "meal" }, // famous place to eat from the pool: ticked
    ]));
    expect(list.spots.map((r) => [r.spot.place.name, r.inPlan, r.days])).toEqual([
      ["Merdeka Square", true, [1]],
      ["Batu Caves", true, [2]],
      ["Central Market", true, [1]],
    ]);
    expect(list.food.map((r) => [r.spot.place.name, r.inPlan, r.days])).toEqual([["Jalan Alor", true, [2]]]);
    expect(list.dayTrips.map((r) => r.inPlan)).toEqual([false]);
    expect(list.planned).toBe(4);
  });
});
