import { describe, expect, it } from "vitest";
import { tokyo } from "@/fixtures/cities/tokyo";
import { type Place, type PlanStop, TripPreferences } from "@/lib/domain/schemas";
import { MockPlanWriter } from "@/lib/llm/mock";
import type { SpotPicker } from "@/lib/llm/spot-picker";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import { hoursOn } from "@/lib/planner/hours";
import { dayTripSlots } from "@/lib/planner/pick";
import { generatePlan } from "@/lib/planner/pipeline";
import { assignDates, type Candidate } from "@/lib/planner/schedule";
import { suggestStays } from "@/lib/planner/stay";
import { transitLevel, travelBetween } from "@/lib/planner/transport";
import type { Spot } from "@/lib/spots/types";

const prefs = (over: Partial<TripPreferences> = {}) =>
  TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-03-15", days: 3, ...over }); // 15 Mar 2027 is a Monday

describe("opening hours", () => {
  const week = [
    "Monday: Closed",
    "Tuesday: 9:30 AM – 5:00 PM",
    "Wednesday: 9:00 AM – 12:00 PM, 1:00 – 6:00 PM",
    "Thursday: Open 24 hours",
    "Friday: 6:00 PM – 2:00 AM",
    "Saturday: 10:00 AM – 8:30 PM",
    "Sunday: 09:00–17:00",
  ];
  it("reads Google's weekday lines for a date", () => {
    expect(hoursOn(week, "2027-03-15")).toEqual({ closed: true });
    expect(hoursOn(week, "2027-03-16")).toEqual({ closed: false, opens: "09:30", closes: "17:00" });
    expect(hoursOn(week, "2027-03-17")).toEqual({ closed: false, opens: "09:00", closes: "18:00" });
    expect(hoursOn(week, "2027-03-18")).toEqual({ closed: false, opens: "00:00", closes: "23:59" });
    expect(hoursOn(week, "2027-03-19")).toEqual({ closed: false, opens: "18:00", closes: "23:59" });
    expect(hoursOn(week, "2027-03-20")).toEqual({ closed: false, opens: "10:00", closes: "20:30" });
    expect(hoursOn(week, "2027-03-21")).toEqual({ closed: false, opens: "09:00", closes: "17:00" });
    expect(hoursOn(undefined, "2027-03-21")).toBeNull();
  });

  it("moves a day so a museum is not visited on its closing day", () => {
    const museum: Candidate = { place: tokyo.places[3], origin: "suggested", hours: ["Monday: Closed", "Tuesday: 9:30 AM – 5:00 PM"] };
    const park: Candidate = { place: tokyo.places[2], origin: "suggested" };
    const [mon, tue] = assignDates([[museum], [park]], ["2027-03-15", "2027-03-16"]);
    expect(mon).toEqual([park]);
    expect(tue).toEqual([museum]);
  });
});

describe("transport", () => {
  const a = { lat: 5.98, lng: 116.07 };
  const far = { lat: 6.03, lng: 116.12 }; // ~8 km
  it("never suggests public transport where it is poor, even on a low budget", () => {
    expect(transitLevel("Kota Kinabalu", "MY")).toBe("poor");
    expect(travelBetween(a, far, { level: "poor", budget: "low" }).mode).toBe("taxi");
  });
  it("uses metro in good-transit cities, and in partial ones on low and mid budgets", () => {
    expect(transitLevel("Tokyo", "JP")).toBe("good");
    expect(transitLevel("Kuala Lumpur", "MY")).toBe("partial");
    expect(transitLevel("Jeju", "KR")).toBe("poor");
    expect(travelBetween(a, far, { level: "good", budget: "low" }).mode).toBe("transit");
    expect(travelBetween(a, far, { level: "partial", budget: "mid" }).mode).toBe("transit");
    expect(travelBetween(a, far, { level: "partial", budget: "high" }).mode).toBe("taxi");
    expect(travelBetween(a, { lat: 5.981, lng: 116.071 }, { level: "poor", budget: "high" }).mode).toBe("walk");
  });
});

describe("stays", () => {
  const stop = (day: number, lat: number, lng: number, id = `${day}-${lat}`): PlanStop =>
    ({ id, day, order: 0, start: "10:00", end: "11:00", kind: "visit", origin: "suggested", note: "", place: { ...tokyo.places[0], providerPlaceId: id, location: { lat, lng } } }) as PlanStop;
  it("adds a second base when later days are far away, and leaves day trips out", () => {
    const days = [
      { day: 1, stops: [stop(1, 5.98, 116.07), stop(1, 5.985, 116.075, "1b")] },
      { day: 2, stops: [stop(2, 6.2, 116.3, "trip")] }, // day trip: not a base
      { day: 3, stops: [stop(3, 5.99, 116.08)] },
      { day: 4, stops: [stop(4, 6.5, 116.6)] }, // ~70 km away
    ];
    const stays = suggestStays(days, [], { skipPlaceIds: new Set(["trip"]) });
    expect(stays.map((s) => s.days)).toEqual([[1, 2, 3], [4]]);
  });
});

describe("generatePlan from a spot pool", () => {
  const spot = (place: Place, extra: Partial<Spot> = {}): Spot => ({ kind: "spot", place, why: "", source: "ai", ...extra });
  const nikko: Place = { provider: "curated", providerPlaceId: "nikko", name: "Nikko", category: "sight", location: { lat: 36.75, lng: 139.6 }, tags: [] };
  const pool = [
    ...tokyo.places.filter((p) => p.category !== "food").map((p) => spot(p)),
    spot(nikko, { kind: "day_trip", why: "Shrines in the mountains" }),
  ];
  const deps = (picker?: SpotPicker) => ({ provider: new CuratedProvider(), writer: new MockPlanWriter(), picker });

  it("plans only from the pool, gives a day trip its own day with no city meals", async () => {
    const { plan } = await generatePlan({ prefs: prefs({ days: 3 }), spotPool: pool }, deps());
    const visits = plan.days.flatMap((d) => d.stops.filter((s) => s.kind === "visit"));
    const poolIds = new Set(pool.map((s) => s.place.providerPlaceId));
    expect(visits.every((s) => poolIds.has(s.place.providerPlaceId))).toBe(true);
    const tripDay = plan.days.find((d) => d.stops.some((s) => s.place.providerPlaceId === "nikko"))!;
    expect(tripDay.stops).toHaveLength(1);
    expect(plan.stays.flatMap((s) => s.days).sort()).toEqual([1, 2, 3]);
  });

  it("keeps the AI's valid picks, ignores unknown ids, and adds its cost", async () => {
    const picker: SpotPicker = {
      name: "fake",
      async pick() {
        return {
          output: { picks: [{ id: "made-up", reason: "" }, { id: tokyo.places[10].providerPlaceId, reason: "fits" }] },
          usage: { model: "fake", inputTokens: 100, outputTokens: 20, costUsd: 0.002 },
        };
      },
    };
    const { plan, usage } = await generatePlan({ prefs: prefs({ days: 2 }), spotPool: pool }, deps(picker));
    const ids = plan.days.flatMap((d) => d.stops.map((s) => s.place.providerPlaceId));
    expect(ids).toContain(tokyo.places[10].providerPlaceId);
    expect(ids).not.toContain("made-up");
    expect(usage.costUsd).toBeCloseTo(0.002);
  });

  it("still plans when the AI picker fails", async () => {
    const broken: SpotPicker = { name: "broken", pick: async () => { throw new Error("org disabled"); } };
    const { plan } = await generatePlan({ prefs: prefs({ days: 2 }), spotPool: pool }, deps(broken));
    expect(plan.days.every((d) => d.stops.some((s) => s.kind === "visit"))).toBe(true);
  });

  it("fills every day when the pool has no day trips", async () => {
    const cityOnly = pool.filter((s) => s.kind === "spot");
    const { plan } = await generatePlan({ prefs: prefs({ days: 4 }), spotPool: cityOnly }, deps());
    expect(plan.days.map((d) => d.stops.filter((s) => s.kind === "visit").length)).toEqual([3, 3, 3, 3]);
  });

  it("plans famous places to eat as meals for food lovers, and not for others", async () => {
    const famousFood = tokyo.places.filter((p) => p.category === "food").map((p) => spot(p));
    const withFood = [...pool, ...famousFood];
    const foodIds = new Set(famousFood.map((s) => s.place.providerPlaceId));
    const lover = await generatePlan({ prefs: prefs({ days: 2, focus: ["food", "sights"] }), spotPool: withFood }, deps());
    for (const d of lover.plan.days) {
      const famous = d.stops.filter((s) => foodIds.has(s.place.providerPlaceId));
      expect(famous.length).toBeGreaterThanOrEqual(1);
      expect(famous.every((s) => s.kind === "meal")).toBe(true);
    }
    const other = await generatePlan({ prefs: prefs({ days: 2, focus: ["sights"] }), spotPool: withFood }, deps());
    const visits = other.plan.days.flatMap((d) => d.stops.filter((s) => s.kind === "visit"));
    expect(visits.some((s) => s.place.category === "food")).toBe(false);
  });

  it("only offers day trips on longer trips", () => {
    expect(dayTripSlots(prefs({ days: 2 }))).toBe(0);
    expect(dayTripSlots(prefs({ days: 3 }))).toBe(1);
    expect(dayTripSlots(prefs({ days: 3, elders: 1 }))).toBe(0);
    expect(dayTripSlots(prefs({ days: 9 }))).toBe(2);
  });
});
