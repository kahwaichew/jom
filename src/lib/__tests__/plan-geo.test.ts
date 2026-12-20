import { describe, expect, it } from "vitest";
import { Plan } from "@/lib/domain/schemas";
import { boundsFor, planGeo } from "@/lib/maps/plan-geo";

const place = (name: string, lat: number, lng: number) => ({ provider: "curated", providerPlaceId: name, name, category: "sight", location: { lat, lng }, tags: [] });
const stop = (day: number, name: string, lat: number, lng: number) => ({ id: `${day}-${name}`, day, order: 0, start: "09:00", end: "10:00", kind: "visit", place: place(name, lat, lng), origin: "suggested", note: "" });

const plan = Plan.parse({
  title: "t",
  days: [
    { day: 1, date: "2027-01-01", stops: [stop(1, "Bund", 31.24, 121.49), stop(1, "Yuyuan", 31.227, 121.492)] },
    { day: 2, date: "2027-01-02", stops: [stop(2, "Broken", 0, 0), stop(2, "Zhujiajiao", 31.11, 121.05)] },
    { day: 3, date: "2027-01-03", stops: [] },
  ],
  stays: [{ areaName: "People's Square", center: { lat: 31.233, lng: 121.475 }, avgTravelMin: 15, days: [1, 2] }],
  warnings: [],
});

describe("plan geo for the tile map", () => {
  it("draws a line per day in lng/lat order and numbers stops within the day", () => {
    const g = planGeo(plan);
    expect(g.lines).toEqual([{ day: 1, coords: [[121.49, 31.24], [121.492, 31.227]] }]);
    expect(g.stops.map((s) => [s.day, s.n, s.name])).toEqual([
      [1, 1, "Bund"],
      [1, 2, "Yuyuan"],
      [2, 2, "Zhujiajiao"],
    ]);
    expect(g.stops[0].time).toBe("09:00 to 10:00");
    expect(g.stays[0]).toMatchObject({ name: "People's Square", booked: false, at: [121.475, 31.233] });
  });

  it("frames one day, the whole trip, or the trip when a day has no stops", () => {
    const g = planGeo(plan);
    expect(boundsFor(g, 1)).toEqual([[121.475, 31.227], [121.492, 31.24]]);
    expect(boundsFor(g, "all")).toEqual([[121.05, 31.11], [121.492, 31.24]]);
    expect(boundsFor(g, 3)).toEqual(boundsFor(g, "all"));
  });

  it("widens a single point so the camera does not zoom all the way in", () => {
    const one = planGeo(Plan.parse({ title: "t", days: [{ day: 1, date: "2027-01-01", stops: [stop(1, "Only", 10, 20)] }], stays: [], warnings: [] }));
    const [[w, s], [e, n]] = boundsFor(one, 1)!;
    expect(e - w).toBeCloseTo(0.004);
    expect(n - s).toBeCloseTo(0.004);
  });

  it("has nothing to frame for an empty plan", () => {
    expect(boundsFor(planGeo(Plan.parse({ title: "t", days: [], stays: [], warnings: [] })), "all")).toBeNull();
  });
});
