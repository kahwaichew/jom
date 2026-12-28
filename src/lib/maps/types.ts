import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";

export type ProviderId = "google" | "amap" | "naver" | "mock";

export type SearchPlacesInput = {
  /** City name, used for text search and to scope results. */
  city: string;
  country: string;
  category: PlaceCategory;
  /** Free text such as "xiaolongbao" or "rooftop bar". */
  query?: string;
  /** Free search ("Add a place"): keep results of any category, each with its own. */
  anyCategory?: boolean;
  near?: LatLng;
  radiusM?: number;
  limit?: number;
};

export type RouteMode = "walk" | "transit" | "drive";
/** A drive along real roads. */
export type RoadTime = { minutes: number; km: number };
export type RouteResult = { minutes: number; meters: number; mode: RouteMode };

/**
 * One interface for every map provider. Jom picks the adapter from the trip's
 * destination country (see registry.ts). Every adapter returns WGS-84 coordinates,
 * so the planner and the LLM never see provider differences.
 */
/** A place found by name, with its opening hours when the provider has them. */
export type FoundPlace = { place: Place; hours?: string[] };

export interface MapProvider {
  readonly id: ProviderId;
  searchPlaces(input: SearchPlacesInput): Promise<Place[]>;
  getPlace(providerPlaceId: string): Promise<Place | null>;
  route(from: LatLng, to: LatLng, mode: RouteMode): Promise<RouteResult>;
  geocode(text: string, country: string): Promise<LatLng | null>;
  /** Finds one named place. Optional: providers without it are searched by category instead. */
  findPlace?(
    name: string,
    city: string,
    country: string,
  ): Promise<FoundPlace | null>;
  /** Driving time and distance along real roads for each pair; null where the map has no route. Optional: without it Jom estimates from distance. */
  driveTimes?(pairs: { from: LatLng; to: LatLng }[]): Promise<(RoadTime | null)[]>;
  /** Finds a hotel or homestay by name, the exact branch. Optional: others use geocode. */
  findStay?(name: string, city: string, country: string): Promise<LatLng | null>;
  /** What is left of Jom's daily limit on place searches. Optional: without it there is no limit (ADR 0041). */
  searchesLeft?(): Promise<{ left: number; limit: number }>;
  /** This provider was refused a search by that limit, so something it could not find may well exist. */
  readonly limitHit?: boolean;
}

export class ProviderNotConfiguredError extends Error {
  constructor(provider: ProviderId, envVar: string) {
    super(
      `${provider} map provider needs ${envVar}.`,
    );
    this.name = "ProviderNotConfiguredError";
  }
}
