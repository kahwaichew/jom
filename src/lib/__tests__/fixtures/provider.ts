import type { LatLng, Place } from "@/lib/domain/schemas";
import { CURATED_CITIES, findCuratedCity } from "./cities";
import { estimateTravel, haversineM } from "@/lib/maps/geo";
import type {
  MapProvider,
  RouteMode,
  RouteResult,
  SearchPlacesInput,
} from "@/lib/maps/types";

/** Test data: a few real places per city, so planner tests run offline. Not part of the app. */
export class FixtureProvider implements MapProvider {
  readonly id = "mock" as const;

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const city = findCuratedCity(input.city);
    if (!city) return [];
    const q = input.query?.toLowerCase();
    let results = input.anyCategory
      ? city.places
      : city.places.filter((p) => p.category === input.category);
    if (q) {
      results = results.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.tags.some((t) => t.includes(q)) ||
          p.localName?.includes(q),
      );
    }
    if (input.near && input.radiusM) {
      const { near, radiusM } = input;
      results = results.filter((p) => haversineM(near, p.location) <= radiusM);
    }
    const near = input.near;
    results = [...results].sort((a, b) =>
      near
        ? haversineM(near, a.location) - haversineM(near, b.location)
        : (b.rating ?? 0) - (a.rating ?? 0),
    );
    return results.slice(0, input.limit ?? 20);
  }

  async getPlace(providerPlaceId: string): Promise<Place | null> {
    for (const c of CURATED_CITIES) {
      const p = c.places.find((x) => x.providerPlaceId === providerPlaceId);
      if (p) return p;
    }
    return null;
  }

  async route(from: LatLng, to: LatLng, mode: RouteMode): Promise<RouteResult> {
    const est = estimateTravel(from, to);
    return {
      minutes: est.minutes,
      meters: est.meters,
      mode:
        mode === "drive" ? "drive" : est.mode === "walk" ? "walk" : "transit",
    };
  }

  async geocode(text: string): Promise<LatLng | null> {
    return findCuratedCity(text)?.center ?? null;
  }
}
