import { describe, expect, it } from "vitest";
import { directionsUrl, otherWays } from "@/lib/maps/travel-options";
import { dishesOf } from "@/lib/planner/ai-plan";

const hotel = { location: { lat: 46.4983, lng: 11.3548 }, name: "Hotel Bolzano" };
const near = { location: { lat: 46.5003, lng: 11.3568 }, name: "Piazza Walther", placeId: "ChIJ_walther_123" };
const far = { location: { lat: 46.53, lng: 11.4 }, name: "Renon", placeId: "ChIJ_renon_12345" };

describe("other ways to travel", () => {
  const mid = { location: { lat: 46.506, lng: 11.362 }, name: "Mid", placeId: "ChIJ_mid_1234567" };
  it("offers public transport plus walking instead of a taxi, never the plan's own mode", () => {
    expect(otherWays(hotel, far, "taxi", "IT", "Bolzano").map((o) => o.mode)).toEqual(["transit"]); // ~6 km: too far to walk
    // The road goes around a lake: no walk across it, and longer by bus.
    expect(otherWays(hotel, mid, "taxi", "IT", "Bolzano", 30).map((o) => o.mode)).toEqual(["transit"]);
    expect(otherWays(hotel, far, "taxi", "IT", "Bolzano", 40)[0].minutes).toBeGreaterThan(otherWays(hotel, far, "taxi", "IT", "Bolzano")[0].minutes);
    expect(otherWays(hotel, mid, "taxi", "IT", "Bolzano").map((o) => o.mode)).toEqual(["walk", "transit"]);
    expect(otherWays(hotel, mid, "transit", "IT", "Bolzano").map((o) => o.mode)).toEqual(["walk"]);
    expect(otherWays(hotel, far, "transit", "IT", "Bolzano")).toEqual([]);
  });

  it("shows nothing when the plan already walks, or where public transport is poor", () => {
    expect(otherWays(hotel, mid, "walk", "IT", "Bolzano")).toEqual([]);
    expect(otherWays(hotel, far, "taxi", "MY", "Kota Kinabalu")).toEqual([]);
  });

  it("links Google Maps directions with the mode, Amap in China, nothing for NAVER", () => {
    const g = directionsUrl(hotel, near, "transit", "IT")!;
    expect(g).toContain("google.com/maps/dir/?api=1");
    expect(g).toContain("travelmode=transit");
    expect(g).toContain("destination_place_id=ChIJ_walther_123");
    expect(directionsUrl(hotel, near, "walk", "CN")).toContain("uri.amap.com/navigation");
    expect(directionsUrl(hotel, near, "walk", "KR")).toBeUndefined();
  });
});

describe("dishes", () => {
  it("are kept for meals only, at most 3, blanks dropped", () => {
    expect(dishesOf({ kind: "visit", dishes: ["Pizza"] })).toBeUndefined();
    expect(dishesOf({ kind: "meal", dishes: [" Speck ", "", "Canederli", "Strudel", "Kaiserschmarrn"] })).toEqual(["Speck", "Canederli", "Strudel"]);
    expect(dishesOf({ kind: "meal", dishes: [] })).toBeUndefined();
  });
});
