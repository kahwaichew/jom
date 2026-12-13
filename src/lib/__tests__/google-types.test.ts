import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleProvider, categoryFromTypes, fitsCategory } from "@/lib/maps/providers/google";

afterEach(() => vi.unstubAllGlobals());

const place = (id: string, name: string, types: string[]) => ({
  id, displayName: { text: name }, location: { latitude: 5.98, longitude: 116.07 }, types, primaryType: types[0],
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
