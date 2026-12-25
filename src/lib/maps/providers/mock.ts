import type { LatLng, Place } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type { MapProvider, RouteMode, RouteResult, SearchPlacesInput } from "../types";

/** Cities the keyless demo can search for. Centres only: the places are made up. */
export const MOCK_CITIES: { city: string; country: string; center: LatLng }[] = [
  { city: "Shanghai", country: "CN", center: { lat: 31.2304, lng: 121.4737 } },
  { city: "Tokyo", country: "JP", center: { lat: 35.6812, lng: 139.7671 } },
  { city: "Seoul", country: "KR", center: { lat: 37.5665, lng: 126.978 } },
];

const PER_CATEGORY = 6;

/**
 * Plainly fake places ("Sample museum 2") so the app runs end to end with no
 * keys: local development and demos. Never used on the live site.
 */
export class MockProvider implements MapProvider {
  readonly id = "mock" as const;

  async searchPlaces({ city, country, category, near, limit }: SearchPlacesInput): Promise<Place[]> {
    const center = near ?? (await this.geocode(city));
    if (!center) return [];
    const turn = category.length; // spreads the categories around the centre
    return Array.from({ length: Math.min(PER_CATEGORY, limit ?? PER_CATEGORY) }, (_, i) => ({
      provider: "mock" as const,
      providerPlaceId: `mock:${country}:${city.trim().toLowerCase()}:${category}:${i + 1}`,
      name: `Sample ${category} ${i + 1}`,
      category,
      location: { lat: center.lat + 0.006 * (i + 1) * Math.sin(turn + i), lng: center.lng + 0.006 * (i + 1) * Math.cos(turn + i) },
      area: `Area ${(i % 3) + 1}`,
      tags: [],
    }));
  }

  async getPlace(): Promise<Place | null> {
    return null;
  }

  async route(from: LatLng, to: LatLng, mode: RouteMode): Promise<RouteResult> {
    const est = estimateTravel(from, to);
    return { minutes: est.minutes, meters: est.meters, mode: mode === "drive" ? "drive" : est.mode === "walk" ? "walk" : "transit" };
  }

  async geocode(text: string): Promise<LatLng | null> {
    const q = text.trim().toLowerCase();
    return MOCK_CITIES.find((c) => c.city.toLowerCase() === q)?.center ?? null;
  }
}
