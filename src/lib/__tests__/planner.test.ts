import { describe, expect, it } from "vitest";
import { TripPreferences } from "@/lib/domain/schemas";
import { MockPlanWriter } from "@/lib/llm/mock";
import { haversineM } from "@/lib/maps/geo";
import { FixtureProvider } from "./fixtures/provider";
import { computeNeeds } from "@/lib/planner/needs";
import { generatePlan } from "@/lib/planner/pipeline";
import { clusterIntoDays } from "@/lib/planner/schedule";
import { toMin } from "@/lib/planner/time";

const base = (over: Partial<TripPreferences> = {}) =>
  TripPreferences.parse({ city: "Shanghai", country: "CN", startDate: "2027-03-14", days: 3, ...over });

const deps = () => ({ provider: new FixtureProvider(), writer: new MockPlanWriter() });

describe("computeNeeds", () => {
  it("scales stops with pace", () => {
    expect(computeNeeds(base({ pace: "relaxed" })).visitsPerDay).toBe(2);
    expect(computeNeeds(base({ pace: "normal" })).visitsPerDay).toBe(3);
    expect(computeNeeds(base({ pace: "packed" })).visitsPerDay).toBe(5);
  });

  it("makes days lighter when travelling with elders or infants", () => {
    expect(computeNeeds(base({ pace: "packed", elders: 1 })).visitsPerDay).toBe(4);
    expect(computeNeeds(base({ infants: 1 })).avoid).toContain("nightlife");
  });

  it("splits every visit slot across the focus mix", () => {
    const n = computeNeeds(base({ days: 4, focus: ["sights", "photo", "nature"] }));
    const total = Object.values(n.categoryQuota).reduce((s, x) => s + (x ?? 0), 0);
    expect(total).toBe(n.totalVisits);
  });
});

describe("clusterIntoDays", () => {
  it("keeps groups balanced and geographically tight", () => {
    const west = Array.from({ length: 4 }, (_, i) => ({ id: `w${i}`, location: { lat: 31.2, lng: 121.40 + i * 0.002 } }));
    const east = Array.from({ length: 4 }, (_, i) => ({ id: `e${i}`, location: { lat: 31.2, lng: 121.55 + i * 0.002 } }));
    const groups = clusterIntoDays([...west, ...east], 2);
    expect(groups.map((g) => g.length)).toEqual([4, 4]);
    for (const g of groups) expect(new Set(g.map((x) => x.id[0])).size).toBe(1);
  });
});

describe("generatePlan (mock writer, test data)", () => {
  it("builds a full plan from the form alone, with no links", async () => {
    const { plan, usage } = await generatePlan({ prefs: base() }, deps());
    expect(plan.days).toHaveLength(3);
    expect(plan.days.map((d) => d.date)).toEqual(["2027-03-14", "2027-03-15", "2027-03-16"]);
    for (const d of plan.days) {
      expect(d.stops.filter((s) => s.kind === "visit")).toHaveLength(3);
      expect(d.stops.filter((s) => s.kind === "meal").length).toBeGreaterThanOrEqual(1);
    }
    expect(usage.costUsd).toBe(0);
  });

  it("never repeats a place", async () => {
    const { plan } = await generatePlan({ prefs: base({ days: 4, pace: "packed" }) }, deps());
    const ids = plan.days.flatMap((d) => d.stops.map((s) => s.place.providerPlaceId));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("keeps stops in time order and starts visits after opening", async () => {
    const { plan } = await generatePlan({ prefs: base() }, deps());
    for (const d of plan.days) {
      const starts = d.stops.map((s) => toMin(s.start));
      expect([...starts].sort((a, b) => a - b)).toEqual(starts);
      for (const s of d.stops) if (s.place.opens) expect(toMin(s.start)).toBeGreaterThanOrEqual(toMin(s.place.opens));
    }
  });

  it("respects a low budget and infants", async () => {
    const { plan } = await generatePlan({ prefs: base({ budget: "low", infants: 1, focus: ["night", "sights"] }) }, deps());
    const places = plan.days.flatMap((d) => d.stops.map((s) => s.place));
    expect(places.every((p) => (p.priceLevel ?? 0) <= 1)).toBe(true);
    expect(places.some((p) => p.category === "nightlife")).toBe(false);
  });

  it("puts saved places in the plan and labels them", async () => {
    const provider = new FixtureProvider();
    const wukang = (await provider.getPlace("sha_008"))!;
    const { plan } = await generatePlan({ prefs: base(), savedPlaces: [wukang] }, { provider, writer: new MockPlanWriter() });
    const stop = plan.days.flatMap((d) => d.stops).find((s) => s.place.providerPlaceId === "sha_008");
    expect(stop?.origin).toBe("saved");
  });

  it("suggests a place to stay near the stops", async () => {
    const { plan } = await generatePlan({ prefs: base() }, deps());
    expect(plan.stays).toHaveLength(1);
    const pts = plan.days.flatMap((d) => d.stops.map((s) => s.place.location));
    const avgKm = pts.reduce((s, p) => s + haversineM(plan.stays[0].center, p), 0) / pts.length / 1000;
    expect(avgKm).toBeLessThan(5);
  });

  it("keeps one base when every day is within reach of it", async () => {
    const { plan } = await generatePlan({ prefs: base({ city: "Tokyo", country: "JP", days: 5 }) }, deps());
    expect(plan.stays).toHaveLength(1);
    expect(plan.stays[0].days).toEqual([1, 2, 3, 4, 5]);
  });

  it("finds the city by its sights when the map can't place its name", async () => {
    const provider = Object.assign(new FixtureProvider(), { geocode: async () => null });
    const { plan } = await generatePlan({ prefs: base({ days: 2 }) }, { ...deps(), provider });
    expect(plan.days).toHaveLength(2);
  });

  it("works for any city, not only Shanghai", async () => {
    const { plan } = await generatePlan({ prefs: base({ city: "Seoul", country: "KR" }) }, deps());
    expect(plan.title).toBe("Seoul, 3 days");
  });

  it("fails clearly for a city Jom does not know offline", async () => {
    await expect(generatePlan({ prefs: base({ city: "Atlantis", country: "GR" }) }, deps())).rejects.toThrow(/Atlantis/);
  });
});

describe("generatePlan fills every slot", () => {
  it("back-fills visits from other categories when the focus runs short", async () => {
    const { plan } = await generatePlan({ prefs: base({ days: 4 }) }, deps());
    for (const d of plan.days) expect(d.stops.filter((s) => s.kind === "visit")).toHaveLength(3);
  });
});
