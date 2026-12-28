import { describe, expect, it } from "vitest";
import { tokyo } from "./fixtures/cities/tokyo";
import { Plan, type PlanStop } from "@/lib/domain/schemas";
import { hotelTimes, openNightsAround, staysToBook } from "@/lib/planner/hotel-days";

const [a, b] = tokyo.places;
const stop = (day: number, i: number, start: string, end: string, extra: Partial<PlanStop> = {}): PlanStop => ({
  id: `d${day}-s${i}`, day, order: i, start, end, kind: "visit", place: i ? b : a, origin: "suggested", note: "", travelMin: 22, ...extra,
});
const stay = (areaName: string, days: number[], booked?: boolean) => ({ areaName, center: a.location, avgTravelMin: 20, days, blurb: "", booked });
const planOf = (stays: ReturnType<typeof stay>[], days = 5) =>
  Plan.parse({
    title: "Tokyo",
    days: Array.from({ length: days }, (_, i) => ({
      day: i + 1, date: `2027-03-${15 + i}`, stops: [stop(i + 1, 0, "09:30", "11:00"), stop(i + 1, 1, "19:00", "20:30")], ...(i < days - 1 ? { returnMin: 18 } : {}),
    })),
    stays,
  });

describe("nights still to book", () => {
  it("asks on every day with a night while nothing is booked, not on the last day", () => {
    const plan = planOf([stay("Shinjuku", [1, 2, 3, 4, 5])]);
    for (const day of [1, 3, 4]) expect(openNightsAround(plan, day)).toEqual([1, 2, 3, 4]);
    expect(openNightsAround(plan, 5)).toEqual([]);
    expect(staysToBook(plan).map((s) => s.days)).toEqual([[1, 2, 3, 4]]);
  });

  it("stops asking once every night is booked, even when the suggestion still lists the last day", () => {
    const plan = planOf([stay("Shinjuku", [5]), stay("T4U", [1, 2, 3, 4], true)]);
    for (const day of [1, 2, 3, 4, 5]) expect(openNightsAround(plan, day)).toEqual([]);
    expect(staysToBook(plan)).toEqual([]);
  });

  it("asks only on the open nights around a booking, and never searches across it", () => {
    const plan = planOf([stay("Shinjuku", [1, 3, 4]), stay("T4U", [2], true)]);
    expect(openNightsAround(plan, 1)).toEqual([1]);
    expect(openNightsAround(plan, 2)).toEqual([]);
    expect(openNightsAround(plan, 3)).toEqual([3, 4]);
    expect(staysToBook(plan).map((s) => s.days)).toEqual([[1], [3, 4]]);
  });

  it("asks about the only night of a one-day trip", () => {
    expect(openNightsAround(planOf([stay("Shinjuku", [1])], 1), 1)).toEqual([1]);
  });
});

describe("hotel times", () => {
  const plan = planOf([stay("T4U", [1, 2, 3, 4], true)]);

  it("leaves in time for the first stop and comes back after the last, to 5 minutes", () => {
    expect(hotelTimes(plan, 2)).toEqual({ leave: { at: "09:05", hotel: "T4U" }, back: { at: "20:50", hotel: "T4U" } });
  });

  it("has no leaving time on the arrival day and no time back on the last day", () => {
    expect(hotelTimes(plan, 1)).toEqual({ back: { at: "20:50", hotel: "T4U" } });
    expect(hotelTimes(plan, 5)).toEqual({ leave: { at: "09:05", hotel: "T4U" } });
  });

  it("shows nothing for a suggested area", () => {
    expect(hotelTimes(planOf([stay("Shinjuku", [1, 2, 3, 4])]), 2)).toEqual({});
  });

  it("names each hotel on the day the traveller changes hotels", () => {
    const t = hotelTimes(planOf([stay("First", [1, 2], true), stay("Second", [3, 4], true)]), 3);
    expect([t.leave?.hotel, t.back?.hotel]).toEqual(["First", "Second"]);
  });

  it("leaves it to the check-in and check-out cards when the day starts or ends with one", () => {
    const p = planOf([stay("T4U", [1, 2, 3, 4], true)]);
    p.days[1].stops[0].kind = "stay";
    p.days[1].stops[1].kind = "stay";
    expect(hotelTimes(p, 2)).toEqual({});
  });

  it("skips an end of the day that is a booked train or flight", () => {
    expect(hotelTimes(plan, 2, [{ departAt: "2027-03-16T07:00" }]).leave).toBeUndefined();
    expect(hotelTimes(plan, 2, [{ departAt: "2027-03-16T21:00" }]).back).toBeUndefined();
    expect(hotelTimes(plan, 2, [{ departAt: "2027-03-17T07:00" }])).toEqual(hotelTimes(plan, 2));
  });

  it("estimates the way back when the plan has none, and passes midnight", () => {
    const p = planOf([stay("T4U", [1, 2, 3, 4], true)]);
    p.days[1].returnMin = undefined;
    expect(hotelTimes(p, 2).back!.at > "20:30").toBe(true);
    p.days[1].returnMin = 30;
    p.days[1].stops[1].end = "23:50";
    expect(hotelTimes(p, 2).back!.at).toBe("00:20");
  });
});
