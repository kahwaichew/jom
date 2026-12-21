import { describe, expect, it } from "vitest";
import { TripPreferences } from "@/lib/domain/schemas";
import { blankDay, outlineProblems, outlineToTrip, splitDays } from "@/lib/trips/outline";

const coverage = { liveProviders: ["google" as const], sampleCities: [] };
const tokyo = { city: "Tokyo", country: "JP" };
const kyoto = { city: "Kyoto", country: "JP" };

describe("splitDays", () => {
  it("shares the days out in order, earlier places first", () => {
    expect(splitDays([tokyo, kyoto], 5).map((d) => d.sleepIn?.city)).toEqual(["Tokyo", "Tokyo", "Tokyo", "Kyoto", "Kyoto"]);
    expect(splitDays([tokyo, kyoto, { city: "Osaka", country: "JP" }], 2).map((d) => d.sleepIn?.city)).toEqual(["Tokyo", "Kyoto"]);
    expect(splitDays([], 2).every((d) => d.sleepIn === null && d.kind === "auto")).toBe(true);
  });
});

describe("outlineProblems", () => {
  it("is empty for a plannable outline", () => {
    expect(outlineProblems(splitDays([tokyo], 3), coverage, 8, "Free plan: up to 8")).toEqual([]);
  });

  it("names what to fix", () => {
    expect(outlineProblems([blankDay(), blankDay()], coverage, 8, "")).toEqual(["Say where you sleep on at least one day, so Jom knows where the trip is."]);
    expect(outlineProblems(splitDays([tokyo], 9), coverage, 8, "Free plan: up to 8")[0]).toBe("The trip is 9 days. Free plan: up to 8 days.");
    expect(outlineProblems(splitDays([{ city: "Beijing", country: "CN" }], 2), coverage, 8, "")).toEqual(["Jom can't plan Beijing yet."]);
    const hopping = ["A", "B", "C", "D", "E", "F"].map((c) => ({ city: c, country: "JP" }));
    expect(outlineProblems(splitDays(hopping, 6), coverage, 8, "")[0]).toMatch(/up to 5 stays/);
  });
});

describe("outlineToTrip", () => {
  it("gives preferences the trip schema accepts, with legs from the nights", () => {
    const days = splitDays([tokyo, kyoto], 4);
    days[3] = { ...days[3], kind: "day_trip", goingTo: ["Nara"] };
    const trip = outlineToTrip(days);
    expect(trip).toMatchObject({ city: "Tokyo", country: "JP", days: 4, legs: [{ ...tokyo, days: 2 }, { ...kyoto, days: 2 }] });
    expect(trip.itinerary[3]).not.toHaveProperty("key");
    expect(TripPreferences.safeParse({ ...trip, startDate: "2027-04-01" }).success).toBe(true);
  });

  it("sends no legs for a one-city trip", () => {
    expect(outlineToTrip(splitDays([tokyo], 2)).legs).toEqual([]);
  });
});
