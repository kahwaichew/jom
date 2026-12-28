import { describe, expect, it } from "vitest";
import { seoul } from "./fixtures/cities/seoul";
import { tokyo } from "./fixtures/cities/tokyo";
import { type Place, type PlanStop, TripPreferences } from "@/lib/domain/schemas";
import { MockPlanWriter } from "@/lib/llm/mock";
import type { TripPlanner, TripPlannerInput, TripPlannerOutput } from "@/lib/llm/trip-planner";
import { FixtureProvider } from "./fixtures/provider";
import type { MapProvider } from "@/lib/maps/types";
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
  const deps = (tripPlanner?: TripPlanner) => ({ provider: new FixtureProvider(), writer: new MockPlanWriter(), tripPlanner });
  const fakePlanner = (make: (input: TripPlannerInput) => TripPlannerOutput, seen: TripPlannerInput[] = []): TripPlanner => ({
    name: "fake",
    async plan(input) {
      seen.push(input);
      return { output: make(input), usage: { model: "fake", inputTokens: 5000, outputTokens: 3000, costUsd: 0.04 } };
    },
  });
  type DraftStop = TripPlannerOutput["days"][number]["stops"][number];
  const stop = (placeId: string, name: string, start: string, end: string, extra: Partial<DraftStop> = {}): DraftStop => ({
    placeId, name, category: "sight", kind: "visit", stayAction: "none", start, end, travelMin: 15, travelMode: "taxi", note: `Note for ${name}`, dishes: [], inside: [], ...extra,
  });
  const banaHills: Place = { provider: "curated", providerPlaceId: "bana", name: "Ba Na Hills", category: "play", location: { lat: 35.70, lng: 139.70 }, tags: [] };
  const fullDay = spot({ ...banaHills, durationMin: 480, tags: ["full-day"] }, { visitMin: 480, length: "full_day", bestTime: "morning" });

  it("uses Claude's whole plan: its days, times, meals, transport and stays", async () => {
    const seen: TripPlannerInput[] = [];
    const sights = tokyo.places.filter((p) => p.category !== "food");
    const lookups: string[] = [];
    const provider = Object.assign(new FixtureProvider(), {
      async findPlace(name: string) {
        lookups.push(name);
        return name === "Real Ramen" ? { place: { ...tokyo.places[0], providerPlaceId: "ramen", name: "Real Ramen", category: "sight" as const } } : null;
      },
    });
    const planner = fakePlanner((input) => ({
      title: "Tokyo, 2 days",
      days: [
        { day: 1, theme: "Cable cars and views", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: ["Book the cable car ahead."], noDinner: "", freeTime: "", stops: [stop("bana", "Ba Na Hills", "08:30", "17:00", { note: "Go early" }), stop("", "Real Ramen", "18:00", "19:00", { kind: "meal", category: "food", travelMode: "transit" })] },
        { day: 2, theme: "Old town", returnMin: 0, returnMode: "walk", city: "Tokyo", notes: [], noDinner: "", freeTime: "", stops: [stop(sights[1].providerPlaceId, sights[1].name, "09:00", "10:30"), stop("", "Made-up Diner", "12:00", "13:00", { kind: "meal", category: "food" }), stop(sights[2].providerPlaceId, sights[2].name, "13:20", "15:00")] },
      ],
      stays: [{ areaName: "Shinjuku", days: [1, 2], avgTravelMin: 20, stayType: "hotel", booked: false, blurb: "Central" }],
      warnings: [`Book ${input.places.find((p) => p.id === "bana")!.name} cable car tickets ahead.`],
    }), seen);
    const { plan, usage } = await generatePlan({ prefs: prefs({ days: 2 }), spotPool: [...pool, fullDay] }, { ...deps(planner), provider });

    // Claude saw the travel knowledge and the real opening data.
    expect(seen[0].places.find((p) => p.id === "bana")).toMatchObject({ visitMin: 480, length: "full_day", source: "spot" });
    expect(seen[0].days.map((d) => d.weekday)).toEqual(["Monday", "Tuesday"]);
    // Its times stand: Ba Na Hills is the whole day, not an hour.
    const bana = plan.days[0].stops[0];
    expect([bana.place.name, bana.start, bana.end, bana.note]).toEqual(["Ba Na Hills", "08:30", "17:00", "Go early"]);
    // A place Claude named is looked up; one the map cannot find is dropped with a note.
    expect(lookups.sort()).toEqual(["Made-up Diner", "Real Ramen"]);
    expect(plan.days[0].stops[1]).toMatchObject({ kind: "meal", travelMode: "transit", place: { name: "Real Ramen", category: "food" } });
    expect(plan.days[1].stops.map((s) => s.place.name)).toEqual([sights[1].name, sights[2].name]);
    expect(plan.stays).toMatchObject([{ areaName: "Shinjuku", days: [1, 2], avgTravelMin: 20, blurb: "Central" }]);
    expect(plan.title).toBe("Tokyo, 2 days");
    // The trip warning names Ba Na Hills, so it moves to Ba Na Hills' day.
    expect(plan.days.map((d) => d.notes)).toEqual([["Book the cable car ahead.", "Book Ba Na Hills cable car tickets ahead."],
      // The gap is explained on its own day, where the traveller sees it.
      ["Jom could not find Made-up Diner on the map, so it was left out.", "No dinner is planned this evening. Pick a place near your last stop, or ask Jom to add one."],
    ]);
    expect(usage.costUsd).toBeCloseTo(0.04);
  });

  describe("multi-city", () => {
    const tokyoPool = pool;
    const seoulPool = seoul.places.filter((p) => p.category !== "food").map((p) => spot(p));
    const multi = (over: Partial<TripPreferences> = {}) =>
      prefs({
        days: 4,
        legs: [{ city: "Tokyo", country: "JP", days: 2 }, { city: "Seoul", country: "KR", days: 2 }],
        bookedStays: [{ name: "Hotel Gracery Shinjuku", checkIn: "2027-03-15", checkOut: "2027-03-17" }],
        tickets: [{ mode: "flight", from: "Haneda", to: "Gimpo", departAt: "2027-03-17T09:00", arriveAt: "2027-03-17T11:30" }],
        ...over,
      });
    const spotPools = [{ city: "Tokyo", country: "JP", spots: tokyoPool }, { city: "Seoul", country: "KR", spots: seoulPool }];

    it("checks that the cities add up to the trip", () => {
      expect(() => multi({ days: 5 })).toThrow(/add up to 4 days/);
    });

    it("still plans by code when Claude fails on a trip with a day-by-day outline (Sentry, Dec 28)", async () => {
      const day = (city: string, country: string) => ({ sleepIn: { city, country }, kind: "explore" as const, goingTo: [], passingThrough: [], getAround: "any" as const, note: "" });
      const itinerary = [day("Tokyo", "JP"), day("Tokyo", "JP"), day("Seoul", "KR"), day("Seoul", "KR")];
      const broken: TripPlanner = { name: "broken", plan: async () => Promise.reject(new Error("400")) };
      const { plan } = await generatePlan({ prefs: multi({ itinerary }), spotPools }, { provider: new FixtureProvider(), writer: new MockPlanWriter(), tripPlanner: broken });
      expect(plan.days.map((d) => [d.day, d.city])).toEqual([[1, "Tokyo"], [2, "Tokyo"], [3, "Seoul"], [4, "Seoul"]]);
    });

    it("gives Claude every city, the booked stay and the ticket, and keeps its booked base", async () => {
      const seen: TripPlannerInput[] = [];
      const t = tokyoPool.filter((x) => x.kind === "spot")[0].place;
      const k = seoulPool[0].place;
      const planner = fakePlanner((input) => ({
        title: "Tokyo and Seoul, 4 days",
        days: input.days.map((d) => ({
          day: d.day, theme: "", noDinner: "Free evening.", freeTime: "", city: d.city, notes: d.day === 3 ? ["Flight HND to GMP at 09:00."] : [], returnMin: d.day === 1 ? 25 : 0, returnMode: "transit" as const,
          stops: [
            ...(d.day === 1 ? [stop("", "Hotel Gracery Shinjuku", "09:00", "09:20", { kind: "stay", stayAction: "check_in", note: "Drop your bags." })] : []),
            ...(d.day === 1 ? [stop("", "Made-up Inn", "21:00", "21:10", { kind: "stay", stayAction: "check_in" })] : []),
            ...[d.city === "Tokyo" ? stop(t.providerPlaceId, t.name, "10:00", "11:00") : stop(k.providerPlaceId, k.name, "14:00", "15:00")].filter(() => d.day !== 2),
          ],
        })),
        stays: [
          { areaName: "Hotel Gracery Shinjuku", days: [1, 2], avgTravelMin: 20, stayType: "hotel", booked: true, blurb: "Your hotel." },
          { areaName: "Myeongdong", days: [3, 4], avgTravelMin: 15, stayType: "hotel", booked: false, blurb: "Central." },
        ],
        warnings: [],
      }), seen);
      const curated = new FixtureProvider();
      const provider = Object.assign(curated, {
        geocode: async (text: string) => (text.includes("Gracery") ? { lat: 35.6946, lng: 139.7016 } : FixtureProvider.prototype.geocode.call(curated, text)),
      });
      const { plan } = await generatePlan({ prefs: multi(), spotPools }, { ...deps(planner), provider });
      const input = seen[0];
      expect(input.legs).toEqual([{ city: "Tokyo", country: "JP", firstDay: 1, days: 2 }, { city: "Seoul", country: "KR", firstDay: 3, days: 2 }]);
      expect(input.days.map((d) => d.city)).toEqual(["Tokyo", "Tokyo", "Seoul", "Seoul"]);
      expect(input.tickets[0]).toMatchObject({ mode: "flight", departAt: "2027-03-17T09:00" });
      expect(input.bookedStays[0].name).toBe("Hotel Gracery Shinjuku");
      expect(new Set(input.places.filter((p) => p.source !== "food_nearby").map((p) => p.city))).toEqual(new Set(["Tokyo", "Seoul"]));
      expect(plan.days.map((d) => d.city)).toEqual(["Tokyo", "Tokyo", "Seoul", "Seoul"]);
      expect(plan.stays[0]).toMatchObject({ areaName: "Hotel Gracery Shinjuku", booked: true, days: [1, 2] });
      expect(plan.days[2].notes).toEqual(["Flight HND to GMP at 09:00.", "Free evening."]);
      // Claude saw where the hotel is; its check-in is a stop on Day 1, and a made-up hotel is dropped.
      expect(input.bookedStays[0]).toMatchObject({ lat: 35.6946, lng: 139.7016 });
      const checkIn = plan.days[0].stops[0];
      expect(checkIn).toMatchObject({ kind: "stay", stayAction: "check_in", origin: "saved", note: "Drop your bags." });
      expect(checkIn.place).toMatchObject({ name: "Hotel Gracery Shinjuku", location: { lat: 35.6946, lng: 139.7016 } });
      expect(plan.days[0].stops.some((x) => x.place.name === "Made-up Inn")).toBe(false);
      expect(plan.days[0].returnMin).toBe(25);
      expect(plan.stays[0].center).toEqual({ lat: 35.6946, lng: 139.7016 });
    });

    it("without Claude, plans each city in order and uses the booked stay", async () => {
      const { plan } = await generatePlan({ prefs: multi(), spotPools }, deps());
      const tokyoIds = new Set(tokyoPool.map((x) => x.place.providerPlaceId));
      const seoulIds = new Set(seoulPool.map((x) => x.place.providerPlaceId));
      const visits = (d: number) => plan.days[d - 1].stops.filter((x) => x.kind === "visit").map((x) => x.place.providerPlaceId);
      expect([1, 2].every((d) => visits(d).length > 0 && visits(d).every((id) => tokyoIds.has(id)))).toBe(true);
      expect([3, 4].every((d) => visits(d).length > 0 && visits(d).every((id) => seoulIds.has(id)))).toBe(true);
      expect(plan.days.map((d) => d.day)).toEqual([1, 2, 3, 4]);
      expect(plan.days[3].stops[0].id.startsWith("d4-")).toBe(true);
      expect(plan.stays.find((x) => x.booked)).toMatchObject({ areaName: "Hotel Gracery Shinjuku", days: [1, 2] });
      expect(plan.stays.every((x) => x.days.every((d) => d >= 1 && d <= 4))).toBe(true);
    });
  });

  it("falls back to the code planner when Claude fails or plans too little", async () => {
    const broken: TripPlanner = { name: "broken", plan: async () => { throw new Error("org disabled"); } };
    const a = await generatePlan({ prefs: prefs({ days: 2 }), spotPool: pool }, deps(broken));
    expect(a.plan.days.every((d) => d.stops.some((s) => s.kind === "visit"))).toBe(true);
    const thin = fakePlanner(() => ({ title: "x", days: [], stays: [], warnings: [] }));
    const b = await generatePlan({ prefs: prefs({ days: 2 }), spotPool: pool }, deps(thin));
    expect(b.plan.days.every((d) => d.stops.some((s) => s.kind === "visit"))).toBe(true);
  });

  it("without Claude, code still gives a full-day place its whole day", async () => {
    const withBana = [...pool, fullDay];
    const code = await generatePlan({ prefs: prefs({ days: 3, focus: ["play", "sights"] }), spotPool: withBana }, deps());
    const day = code.plan.days.find((d) => d.stops.some((s) => s.place.providerPlaceId === "bana"));
    expect(day).toBeDefined();
    const stop = day!.stops.find((s) => s.place.providerPlaceId === "bana")!;
    expect(toMinutes(stop.end) - toMinutes(stop.start)).toBe(480);
    expect(day!.stops.filter((s) => s.kind === "visit")).toHaveLength(1);
    expect(day!.stops.some((s) => s.kind === "meal" && toMinutes(s.start) < 15 * 60)).toBe(false); // lunch is up there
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

describe("a state-level destination (Sabah regression)", () => {
  const at = (id: string, name: string, lat: number, lng: number, category: Place["category"] = "sight", area = "Unnamed Road, Kota Kinabalu"): Place =>
    ({ provider: "google", providerPlaceId: id, name, category, location: { lat, lng }, tags: [], rating: 4.5, reviewCount: 2000, area }) as Place;
  const s = (p: Place, kind: Spot["kind"] = "spot"): Spot => ({ kind, place: p, why: "", source: "ai" });
  const kk = [
    at("k1", "Signal Hill Observatory", 5.983, 116.078, "viewpoint", "Kota Kinabalu"),
    at("k2", "Sabah State Museum", 5.961, 116.077, "museum", "Kota Kinabalu"),
    at("k3", "Tanjung Aru Beach", 5.945, 116.044, "park", "Tanjung Aru, Kota Kinabalu"),
    at("k4", "Kota Kinabalu City Mosque", 5.997, 116.106, "sight", "Likas, Kota Kinabalu"),
    at("k5", "Gaya Street", 5.984, 116.074, "shopping", "Kota Kinabalu"),
    at("k6", "Mari Mari Cultural Village", 5.940, 116.170, "sight", "Unnamed Road, Inanam"),
    at("k7", "Jesselton Point", 5.990, 116.081, "sight", "Kota Kinabalu"),
  ];
  const lahadDatu = at("far1", "Menara Kayangan", 5.03, 118.33, "viewpoint", "Unnamed Road, Lahad Datu");
  const semporna = at("far2", "Semporna Islands", 4.48, 118.61, "park", "Semporna");
  const kundasang = at("dt1", "Kundasang", 5.98, 116.58, "park", "Kundasang");
  const pool = [...kk.map((p) => s(p)), s(lahadDatu), s(semporna), s(kundasang, "day_trip")];
  const sabah = (over: Partial<TripPreferences> = {}) =>
    TripPreferences.parse({ city: "Sabah", country: "MY", startDate: "2027-01-12", days: 3, focus: ["sights", "photo"], ...over });

  it("stays around one base, leaves far places out with a note, and keeps every day in daylight hours", async () => {
    const food = [at("f1", "Welcome Seafood", 5.981, 116.074, "food"), at("f2", "Kedai Kopi Fatt Kee", 5.985, 116.077, "food"), at("f3", "Tanjung Aru Food Court", 5.946, 116.046, "food"), at("f4", "Likas Hawker", 5.995, 116.104, "food"), at("f5", "Lahad Datu Seafood", 5.03, 118.33, "food")];
    const provider: MapProvider = {
      id: "google",
      // Google puts "Sabah" at the middle of the state, hours from Kota Kinabalu.
      geocode: async () => ({ lat: 5.4, lng: 117.0 }),
      searchPlaces: async ({ category }) => (category === "food" ? food : []),
      getPlace: async () => null,
      route: async () => ({ minutes: 0, meters: 0, mode: "walk" }),
    };
    const { plan } = await generatePlan({ prefs: sabah(), spotPool: pool }, { provider, writer: new MockPlanWriter() });
    const all = plan.days.flatMap((d) => d.stops);
    const ids = all.map((x) => x.place.providerPlaceId);
    expect(ids).not.toContain("far1");
    expect(ids).not.toContain("far2");
    expect(ids).not.toContain("f5");
    expect(ids).toContain("dt1"); // Kundasang: a day trip, within reach
    expect(plan.warnings.some((w) => w.includes("Menara Kayangan"))).toBe(true);
    for (const d of plan.days) {
      const starts = d.stops.map((x) => toMinutes(x.start));
      expect(starts).toEqual([...starts].sort((a, b) => a - b));
      for (const x of d.stops) {
        expect(toMinutes(x.start)).toBeGreaterThanOrEqual(8 * 60);
        expect(toMinutes(x.end)).toBeLessThanOrEqual(23 * 60 + 30);
        expect(x.travelMin ?? 0).toBeLessThanOrEqual(120);
      }
    }
    expect(plan.stays).toHaveLength(1);
    expect(plan.stays[0].areaName).not.toMatch(/unnamed/i);
  });
});

function toMinutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}
