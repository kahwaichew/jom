import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { resolveDestination, suggestDestinations } = await import("@/lib/maps/destinations");

afterEach(() => vi.unstubAllGlobals());

describe("destination search", () => {
  it("has no built-in cities: without a map key it takes what was typed, and nothing in production", async () => {
    expect(await suggestDestinations("tok", "t", {})).toEqual([{ id: "sample:tok", name: "tok", detail: "Demo" }]);
    expect(await suggestDestinations("tok", "t", { VERCEL_ENV: "production" })).toEqual([]);
    expect(await resolveDestination("sample:Tokyo", "t", {})).toMatchObject({ city: "Tokyo", country: "SG" });
  });

  it("asks Google for cities and regions, and drops countries and postcodes", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        suggestions: [
          { placePrediction: { placeId: "dn", types: ["locality"], structuredFormat: { mainText: { text: "Da Nang" }, secondaryText: { text: "Vietnam" } } } },
          { placePrediction: { placeId: "vn", types: ["country"], structuredFormat: { mainText: { text: "Vietnam" } } } },
          { placePrediction: { placeId: "sb", types: ["administrative_area_level_1"], structuredFormat: { mainText: { text: "Sabah" }, secondaryText: { text: "Malaysia" } } } },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const found = await suggestDestinations("da", "tok-1", { GOOGLE_MAPS_API_KEY: "k" });
    expect(found.map((f) => f.name)).toEqual(["Da Nang", "Sabah"]);
    const body = JSON.parse((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body).toMatchObject({ input: "da", includedPrimaryTypes: ["(regions)"], sessionToken: "tok-1" });
  });

  it("reads the country code of the chosen place", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      Response.json({ displayName: { text: "Da Nang" }, formattedAddress: "Da Nang, Vietnam", addressComponents: [{ shortText: "VN", types: ["country", "political"] }] }),
    ));
    expect(await resolveDestination("dn", "tok-1", { GOOGLE_MAPS_API_KEY: "k" })).toEqual({ city: "Da Nang", country: "VN", label: "Da Nang, Vietnam" });
  });
});
