import { describe, expect, it } from "vitest";
import { legsFromItinerary, TripDay, TripPreferences } from "@/lib/domain/schemas";
import { dayPlanInput } from "@/lib/llm/trip-planner";

const d = (city: string | null, extra: Partial<TripDay> = {}) => TripDay.parse({ sleepIn: city ? { city, country: "it" } : null, ...extra });

describe("legsFromItinerary", () => {
  it("makes one leg per run of nights, with Jom-decides days joining the leg before", () => {
    expect(legsFromItinerary([d(null), d("Venice"), d(null), d("Bolzano"), d("Bolzano"), d("Venice")])).toEqual([
      { city: "Venice", country: "IT", days: 3 },
      { city: "Bolzano", country: "IT", days: 2 },
      { city: "Venice", country: "IT", days: 1 },
    ]);
  });

  it("is null when no day says where the traveller sleeps", () => {
    expect(legsFromItinerary([d(null), d(null)])).toBeNull();
  });
});

describe("TripPreferences outline", () => {
  const base = { city: "Bolzano", country: "IT", startDate: "2027-03-09", days: 2 };

  it("accepts older trips without an outline", () => {
    const p = TripPreferences.parse(base);
    expect(p.itinerary).toEqual([]);
    expect(p.otherBookings).toEqual([]);
    expect(p.travellerNotes).toBe("");
  });

  it("needs one outline day per trip day", () => {
    expect(TripPreferences.safeParse({ ...base, itinerary: [d("Bolzano")] }).success).toBe(false);
    expect(TripPreferences.safeParse({ ...base, itinerary: [d("Bolzano"), d("Bolzano", { kind: "day_trip", goingTo: ["Dolomites"] })] }).success).toBe(true);
  });

  it("checks other bookings' times", () => {
    const car = { kind: "car_rental", title: "Hertz", startAt: "2027-03-10T09:00", endAt: "2027-03-09" };
    expect(TripPreferences.safeParse({ ...base, otherBookings: [car] }).success).toBe(false);
    expect(TripPreferences.safeParse({ ...base, otherBookings: [{ ...car, startAt: "bad" }] }).success).toBe(false);
    expect(TripPreferences.safeParse({ ...base, otherBookings: [{ ...car, endAt: "2027-03-13T18:00" }] }).success).toBe(true);
  });
});

describe("dayPlanInput", () => {
  it("sends only what the traveller set", () => {
    expect(dayPlanInput(d(null))).toBeUndefined();
    expect(dayPlanInput(undefined)).toBeUndefined();
    expect(dayPlanInput(d("Bolzano", { kind: "day_trip", goingTo: ["Dolomites"], getAround: "car" }))).toEqual({
      kind: "day_trip",
      sleepIn: "Bolzano",
      goingTo: ["Dolomites"],
      getAround: "car",
    });
  });
});
