import { describe, expect, it } from "vitest";
import { TripPreferences } from "@/lib/domain/schemas";
import { DemoTripDetailsReader, getTripDetailsReader, type TripDetailsOutput } from "@/lib/llm/trip-details-reader";
import { fillSummary, toTripFill } from "@/lib/trips/fill";

const empty: TripDetailsOutput = {
  cities: [],
  startDate: "",
  endDate: "",
  stays: [],
  tickets: [],
  adults: null,
  elders: null,
  infants: null,
  pace: null,
  focus: [],
  budget: null,
  dietary: [],
  allergies: "",
  days: [],
  otherBookings: [],
  planNotes: "",
  questions: [],
  assumptions: [],
};
const opts = { today: "2027-01-01", maxDays: 8 };

describe("toTripFill", () => {
  it("fills a multi-city trip with stays and tickets that the trip schema accepts", async () => {
    const { output } = await new DemoTripDetailsReader().read({ images: [], documents: [], today: "2027-01-01" });
    const fill = toTripFill(output, opts);
    expect(fill.legs.map((l) => [l.city, l.days])).toEqual([["Tokyo", 2], ["Kyoto", 3]]);
    expect(fill.itinerary[3]).toMatchObject({ kind: "day_trip", goingTo: ["Nara"] });
    expect(fill.startDate).toBe("2027-01-31");
    expect(fill.notes).toEqual([]);
    const prefs = TripPreferences.safeParse({
      city: fill.legs[0].city,
      country: fill.legs[0].country,
      startDate: fill.startDate,
      days: 5,
      legs: fill.legs,
      bookedStays: fill.stays,
      tickets: fill.tickets.map((t) => ({ ...t, arriveAt: t.arriveAt || undefined })),
      itinerary: fill.itinerary,
      otherBookings: fill.otherBookings,
      travellerNotes: fill.travellerNotes,
    });
    expect(prefs.success).toBe(true);
    expect(fillSummary(fill)).toBe("5 days, 2 cities, dates, 2 stays, 3 tickets, 1 other booking and travellers");
  });

  it("shares the days the dates leave over between cities with no day count", () => {
    const fill = toTripFill(
      { ...empty, startDate: "2027-03-01", endDate: "2027-03-07", cities: [{ city: "Hanoi", country: "vn", days: 2 }, { city: "Ha Long", country: "VN", days: 0 }, { city: "Sapa", country: "VN", days: 0 }] },
      opts,
    );
    expect(fill.legs.map((l) => l.days)).toEqual([2, 3, 2]);
    expect(fill.legs[0].country).toBe("VN");
  });

  it("trusts the dates over the per-city counts", () => {
    const fill = toTripFill({ ...empty, startDate: "2027-03-01", endDate: "2027-03-05", cities: [{ city: "Seoul", country: "KR", days: 2 }, { city: "Busan", country: "KR", days: 2 }] }, opts);
    expect(fill.legs.map((l) => l.days)).toEqual([2, 3]);
  });

  it("uses the stays for dates when none are given, and drops bad values", () => {
    const fill = toTripFill(
      {
        ...empty,
        cities: [{ city: "Bali", country: "ID", days: 0 }],
        stays: [
          { name: "Ubud Villa", city: "Bali", checkIn: "2027-05-02", checkOut: "2027-05-06" },
          { name: "Bad dates", city: "Bali", checkIn: "2027-05-06", checkOut: "2027-05-01" },
          { name: "x", city: "Bali", checkIn: "", checkOut: "" },
        ],
        tickets: [{ mode: "flight", from: "KUL", to: "DPS", departAt: "2 May 9am", arriveAt: "" }],
        adults: 0,
        focus: ["food", "food", "nature"],
      },
      opts,
    );
    expect(fill.startDate).toBe("2027-05-02");
    expect(fill.legs[0].days).toBe(5);
    expect(fill.stays).toHaveLength(2);
    expect(fill.stays[1].checkOut).toBe("");
    expect(fill.tickets[0].departAt).toBe("");
    expect(fill.adults).toBeUndefined();
    expect(fill.focus).toEqual(["food", "nature"]);
    expect(fill.notes.join(" ")).toMatch(/stay dates were missing/);
    expect(fill.notes.join(" ")).toMatch(/departure times were missing/);
  });

  it("warns about past dates and trips over the account's limit", () => {
    const fill = toTripFill({ ...empty, startDate: "2026-12-01", endDate: "2026-12-12", cities: [{ city: "Paris", country: "FR", days: 0 }] }, opts);
    expect(fill.legs[0].days).toBe(12);
    expect(fill.notes.join(" ")).toMatch(/has passed/);
    expect(fill.notes.join(" ")).toMatch(/up to 8/);
  });

  it("keeps at most 5 cities", () => {
    const cities = Array.from({ length: 7 }, (_, i) => ({ city: `C${i}`, country: "JP", days: 1 }));
    const fill = toTripFill({ ...empty, cities }, opts);
    expect(fill.legs).toHaveLength(5);
    expect(fill.notes[0]).toMatch(/up to 5 cities/);
  });
});

describe("getTripDetailsReader", () => {
  it("is off without a key and demo with JOM_DEMO_IMPORT", () => {
    expect(getTripDetailsReader({})).toBeNull();
    expect(getTripDetailsReader({ JOM_DEMO_IMPORT: "1" })?.name).toBe("demo");
    expect(getTripDetailsReader({ ANTHROPIC_API_KEY: "k" })?.name).toBe("anthropic:claude-haiku-5-5");
  });
});

/** The tester's trip (Dec 2026 feedback): a Bolzano hotel, three self-drive days in the Dolomites, a rental car. */
const day = (d: Partial<TripDetailsOutput["days"][number]>): TripDetailsOutput["days"][number] => ({
  sleepIn: "",
  sleepInCountry: "",
  kind: "auto",
  goingTo: [],
  passingThrough: [],
  getAround: "any",
  note: "",
  ...d,
});
const bolzano: TripDetailsOutput = {
  ...empty,
  startDate: "2027-03-07",
  endDate: "2027-03-14",
  stays: [{ name: "Hotel Greif", city: "Bolzano", checkIn: "2027-03-09", checkOut: "2027-03-13" }],
  days: [
    day({ sleepIn: "Venice", sleepInCountry: "IT", kind: "travel" }),
    day({ sleepIn: "Venice", sleepInCountry: "it", kind: "explore" }),
    day({ sleepIn: "Bolzano", sleepInCountry: "IT", kind: "travel", passingThrough: ["Verona"], getAround: "car" }),
    day({ sleepIn: "Bolzano", sleepInCountry: "IT", kind: "day_trip", goingTo: ["Dolomites", "Seceda"], getAround: "car", note: "Sunrise if clear" }),
    day({ sleepIn: "Bolzano", sleepInCountry: "IT", kind: "day_trip", goingTo: ["Lago di Braies"], getAround: "car" }),
    day({ sleepIn: "Bolzano", sleepInCountry: "IT", kind: "day_trip", goingTo: ["Tre Cime di Lavaredo"], getAround: "car" }),
    day({ sleepIn: "Milan", sleepInCountry: "IT", kind: "travel", passingThrough: ["Sirmione"], getAround: "car" }),
    day({ kind: "explore", goingTo: ["Milan"] }),
  ],
  otherBookings: [
    { kind: "car_rental", title: "Hertz car rental", startAt: "2027-03-09T09:00", endAt: "2027-03-13T18:00", from: "Venice Piazzale Roma", to: "Milan Centrale", details: "" },
    { kind: "other", title: "", startAt: "", endAt: "", from: "", to: "", details: "" },
  ],
  planNotes: "Back to the hotel every night. Love food and views.",
  questions: [
    { question: "Keep the car on day 8?", options: ["Return on day 7", "Keep it"] },
    { question: "One option only?", options: ["Yes"] },
  ],
  assumptions: ["2 adults from the flight booking"],
};

describe("toTripFill with a day-by-day plan", () => {
  it("keeps day trips from a base, the car rental and the traveller's notes", () => {
    const fill = toTripFill(bolzano, opts);
    expect(fill.legs).toEqual([
      { city: "Venice", country: "IT", days: 2 },
      { city: "Bolzano", country: "IT", days: 4 },
      { city: "Milan", country: "IT", days: 2 },
    ]);
    expect(fill.itinerary).toHaveLength(8);
    expect(fill.itinerary[3]).toMatchObject({ kind: "day_trip", sleepIn: { city: "Bolzano", country: "IT" }, goingTo: ["Dolomites", "Seceda"], getAround: "car" });
    expect(fill.itinerary[7].sleepIn).toBeNull();
    expect(fill.otherBookings).toEqual([expect.objectContaining({ kind: "car_rental", title: "Hertz car rental", from: "Venice Piazzale Roma" })]);
    expect(fill.travellerNotes).toBe("Back to the hotel every night. Love food and views.");
    expect(fill.questions).toEqual([{ question: "Keep the car on day 8?", options: ["Return on day 7", "Keep it"] }]);
    expect(fill.assumptions).toEqual(["2 adults from the flight booking"]);
    expect(fillSummary(fill)).toBe("8 days, 3 cities, dates, 1 stay and 1 other booking");

    const prefs = TripPreferences.safeParse({
      city: "Venice",
      country: "IT",
      startDate: fill.startDate,
      days: 8,
      legs: fill.legs,
      bookedStays: fill.stays,
      itinerary: fill.itinerary,
      otherBookings: fill.otherBookings,
      travellerNotes: fill.travellerNotes,
    });
    expect(prefs.success).toBe(true);
  });

  it("falls back to the cities when no day says where the traveller sleeps", () => {
    const fill = toTripFill({ ...bolzano, cities: [{ city: "Rome", country: "IT", days: 3 }], startDate: "2027-03-01", endDate: "2027-03-03", stays: [], days: [day({ kind: "explore" })] }, opts);
    expect(fill.itinerary).toEqual([]);
    expect(fill.legs).toEqual([{ city: "Rome", country: "IT", days: 3 }]);
  });
});
