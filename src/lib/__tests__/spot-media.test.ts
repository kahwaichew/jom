import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoQuery, spotPhotosEnabled } from "@/lib/maps/place-photos";
import { GoogleProvider } from "@/lib/maps/providers/google";
import { directionsUrl, travelOptions } from "@/lib/maps/travel-options";
import { dishesOf } from "@/lib/planner/ai-plan";

const hotel = { location: { lat: 46.4983, lng: 11.3548 }, name: "Hotel Bolzano" };
const near = { location: { lat: 46.5003, lng: 11.3568 }, name: "Piazza Walther", placeId: "ChIJ_walther_123" };
const far = { location: { lat: 46.53, lng: 11.4 }, name: "Renon", placeId: "ChIJ_renon_12345" };

describe("travel options", () => {
  it("keeps the plan's mode and minutes, and adds walking when it is close enough", () => {
    const opts = travelOptions(hotel, far, { mode: "taxi", minutes: 18 }, "IT");
    expect(opts.find((o) => o.picked)).toMatchObject({ mode: "taxi", minutes: 18 });
    expect(opts.map((o) => o.mode)).toEqual(["transit", "taxi"]); // ~6 km: walk is over an hour
    const short = travelOptions(hotel, { ...far, location: { lat: 46.512, lng: 11.37 } }, { mode: "taxi", minutes: 8 }, "IT");
    expect(short.map((o) => o.mode)).toEqual(["walk", "transit", "taxi"]);
  });

  it("drops bus and taxi for a few hundred metres, unless the plan picked one", () => {
    expect(travelOptions(hotel, near, { mode: "walk", minutes: 5 }, "IT").map((o) => o.mode)).toEqual(["walk"]);
    expect(travelOptions(hotel, near, { mode: "taxi", minutes: 5 }, "IT").map((o) => o.mode)).toEqual(["walk", "taxi"]);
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

describe("spot photos", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts only Google-style ids and small counts", () => {
    expect(PhotoQuery.safeParse({ id: "ChIJN1t_tDeuEmsRUsoyG83frY4" }).success).toBe(true);
    expect(PhotoQuery.safeParse({ id: "../places/x" }).success).toBe(false);
    expect(PhotoQuery.safeParse({ id: "ChIJN1t_tDeuEmsRUsoyG83frY4", count: "20" }).success).toBe(false);
  });

  it("are on with a Google key unless JOM_SPOT_PHOTOS=0", () => {
    expect(spotPhotosEnabled({ GOOGLE_MAPS_API_KEY: "k" })).toBe(true);
    expect(spotPhotosEnabled({ GOOGLE_MAPS_API_KEY: "k", JOM_SPOT_PHOTOS: "0" })).toBe(false);
    expect(spotPhotosEnabled({})).toBe(false);
  });

  it("asks Place Details for the photos field only, then fetches just the photos wanted, with credits", async () => {
    const calls: { url: string; mask?: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      const headers = (init?.headers ?? {}) as Record<string, string>;
      calls.push({ url, mask: headers["X-Goog-FieldMask"] });
      if (url.includes("/media")) return Response.json({ photoUri: `https://lh3.googleusercontent.com/${url.split("/photos/")[1].split("/")[0]}` });
      return Response.json({
        photos: [
          { name: "places/p1/photos/a", authorAttributions: [{ displayName: "Ana", uri: "https://maps.google.com/ana" }] },
          { name: "places/p1/photos/b", authorAttributions: [] },
          { name: "places/p1/photos/c" },
        ],
      });
    });
    const photos = await new GoogleProvider("key").placePhotos("p1", { from: 1, count: 2 });
    expect(calls[0].mask).toBe("photos");
    expect(calls.filter((c) => c.url.includes("/media"))).toHaveLength(2);
    expect(photos).toEqual([
      { uri: "https://lh3.googleusercontent.com/b", author: undefined, authorUri: undefined },
      { uri: "https://lh3.googleusercontent.com/c", author: undefined, authorUri: undefined },
    ]);
    const first = await new GoogleProvider("key").placePhotos("p1");
    expect(first).toEqual([{ uri: "https://lh3.googleusercontent.com/a", author: "Ana", authorUri: "https://maps.google.com/ana" }]);
  });
});
