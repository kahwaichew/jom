import type { LatLng, Place } from "@/lib/domain/schemas";
import { CURATED_CITIES, findCuratedCity } from "@/fixtures/cities";
import { estimateTravel, haversineM } from "../geo";
import type {
  MapProvider,
  RouteMode,
  RouteResult,
  SearchPlacesInput,
} from "../types";

/**
 * Hand-checked starter lists per city. Used two ways:
 *  1. as a gap-filling source next to the real map provider (never LLM memory), and
 *  2. as the whole provider when no API key is set, so dev and CI run offline.
 */
export class CuratedProvider implements MapProvider {
  readonly id = "curated" as const;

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
