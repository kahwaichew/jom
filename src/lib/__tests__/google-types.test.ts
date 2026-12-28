import { afterEach, describe, expect, it, vi } from "vitest";
import { takeGoogleRoutes } from "@/lib/maps/route-budget";
import { GoogleProvider, categoryFromTypes, fitsCategory } from "@/lib/maps/providers/google";

vi.mock("server-only", () => ({}));

afterEach(() => vi.unstubAllGlobals());

const place = (id: string, name: string, types: string[]) => ({
  id, displayName: { text: name }, location: { latitude: 5.98, longitude: 116.07 }, types, primaryType: types[0],
});

describe("Google road times", () => {
  const leg = { from: { lat: 35.71, lng: 139.79 }, to: { lat: 35.66, lng: 139.7 } };

  it("are off unless switched on", () => {
    expect(new GoogleProvider("k").driveTimes).toBeUndefined();
  });

  it("asks only for as many legs as the daily limit has left, and for none when it is used up", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, Response.json({ routes: [{ duration: "600s", distanceMeters: 5000 }] })));
    const wanted: number[] = [];
    const provider = (left: number) => new GoogleProvider("k", { takeRoutes: async (n) => (wanted.push(n), Math.min(n, left)) });
    expect(await provider(2).driveTimes!([leg, leg, leg])).toEqual([{ minutes: 10, km: 5 }, { minutes: 10, km: 5 }, null]);
    expect(await provider(0).driveTimes!([leg])).toEqual([null]);
    expect([calls, wanted]).toEqual([2, [3, 1]]);
  });

  it("uses estimates, without calling Google, when the count can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetched = vi.fn(async () => Response.json({ message: "function not found" }, { status: 404 }));
    vi.stubGlobal("fetch", fetched);
    // No database set up, then a database without the migration.
    expect(await takeGoogleRoutes(5)).toBe(0);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://db.example");
    vi.stubEnv("SUPABASE_SECRET_KEY", "k");
    expect(await takeGoogleRoutes(5)).toBe(0);
    expect(fetched.mock.calls.every(([url]: unknown[]) => String(url).startsWith("https://db.example"))).toBe(true);
    fetched.mockImplementation(async () => Response.json(3));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await takeGoogleRoutes(5)).toBe(3);
    vi.unstubAllEnvs();
  });

  it("keeps the times it got and stops asking when Google refuses", async () => {
    let calls = 0;
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async () =>
      ++calls <= 5 ? Response.json({ routes: [{ duration: "1201s", distanceMeters: 12_340 }] }) : new Response("{}", { status: 429 }),
    );
    const times = await new GoogleProvider("k", { takeRoutes: async (n) => n }).driveTimes!(Array.from({ length: 30 }, () => leg));
    expect(times.slice(0, 5)).toEqual(Array(5).fill({ minutes: 21, km: 12.3 }));
    expect(times.slice(5)).toEqual(Array(25).fill(null));
    expect(calls).toBe(10);
  });
});

describe("Google place types", () => {
  it("never uses transport or lodging as a stop", () => {
    expect(categoryFromTypes(["ferry_terminal", "tourist_attraction"])).toBeNull();
    expect(fitsCategory("food", ["ferry_terminal", "point_of_interest"])).toBe(false);
    expect(fitsCategory("sight", ["lodging", "tourist_attraction"])).toBe(false);
  });

  it("only accepts real food places for meals", () => {
    expect(fitsCategory("food", ["seafood_restaurant", "restaurant"])).toBe(true);
    expect(fitsCategory("food", ["tourist_attraction"])).toBe(false);
    expect(fitsCategory("food", ["point_of_interest"])).toBe(false);
  });

  it("lets sights be any attraction without a clearer type", () => {
    expect(fitsCategory("sight", ["point_of_interest"])).toBe(true);
    expect(fitsCategory("sight", ["museum"])).toBe(true);
    expect(fitsCategory("sight", ["restaurant"])).toBe(false);
  });

  it("filters a restaurant search: the island-hopping jetty is dropped", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ places: [
        place("a", "Jesselton Point Ferry Terminal", ["ferry_terminal", "transit_station"]),
        place("b", "Welcome Seafood Restaurant", ["seafood_restaurant", "restaurant"]),
      ] })),
    );
    vi.stubGlobal("fetch", fetchMock);
    const results = await new GoogleProvider("k").searchPlaces({ city: "Sabah", country: "MY", category: "food" });
    expect(results.map((r) => r.name)).toEqual(["Welcome Seafood Restaurant"]);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ includedType: "restaurant", strictTypeFiltering: true });
  });
});

describe("cleanArea", () => {
  it("drops unnamed roads, plus codes and street numbers", async () => {
    const { cleanArea } = await import("@/lib/maps/providers/google");
    expect(cleanArea("Unnamed Road, Lahad Datu")).toBe("Lahad Datu");
    expect(cleanArea("7GXH+2Q, Tambunan")).toBe("Tambunan");
    expect(cleanArea("Unnamed Road")).toBeUndefined();
    expect(cleanArea("Jalan Gaya, Kota Kinabalu")).toBe("Jalan Gaya, Kota Kinabalu");
  });
});
