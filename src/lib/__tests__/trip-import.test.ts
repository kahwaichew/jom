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
  unclear: [],
};
const opts = { today: "2027-01-01", maxDays: 8 };

describe("toTripFill", () => {
  it("fills a multi-city trip with stays and tickets that the trip schema accepts", async () => {
    const { output } = await new DemoTripDetailsReader().read({ images: [], documents: [], today: "2027-01-01" });
    const fill = toTripFill(output, opts);
    expect(fill.legs.map((l) => [l.city, l.days])).toEqual([["Tokyo", 3], ["Kyoto", 2]]);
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
    });
    expect(prefs.success).toBe(true);
    expect(fillSummary(fill)).toBe("2 cities, dates, 2 stays, 3 tickets and travellers");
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
