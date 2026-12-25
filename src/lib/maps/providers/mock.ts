import type { LatLng, Place } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type { MapProvider, RouteMode, RouteResult, SearchPlacesInput } from "../types";

/** Every city sits here in the demo: no real city is built in. */
const DEMO_CENTER: LatLng = { lat: 1.29, lng: 103.85 };

const PER_CATEGORY = 6;

/**
 * Plainly fake places ("Sample museum 2") so the app runs end to end with no
 * keys: local development and demos. Never used on the live site.
 */
export class MockProvider implements MapProvider {
  readonly id = "mock" as const;

  async searchPlaces({ city, country, category, near, limit }: SearchPlacesInput): Promise<Place[]> {
    const center = near ?? DEMO_CENTER;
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

  async geocode(): Promise<LatLng | null> {
    return DEMO_CENTER;
  }
}
