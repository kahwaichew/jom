import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type { MapProvider, RouteMode, RouteResult, SearchPlacesInput } from "../types";

const PLACES_URL = "https://places.googleapis.com/v1";
/** Ask only for the fields Jom uses: Places API bills by field tier. */
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.priceLevel",
  "places.primaryType",
  "places.shortFormattedAddress",
].join(",");

const CATEGORY_QUERY: Record<PlaceCategory, string> = {
  food: "restaurant",
  cafe: "cafe",
  sight: "tourist attraction",
  museum: "museum",
  park: "park",
  shopping: "shopping street",
  nightlife: "bar",
  play: "amusement park",
  viewpoint: "observation deck",
};

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

type GooglePlace = {
  id: string;
  displayName?: { text: string };
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  shortFormattedAddress?: string;
};

/**
 * Google Places API (New) adapter, the default provider for most countries.
 * Routes use the local estimate for now; Google Routes API is a later step.
 */
export class GoogleProvider implements MapProvider {
  readonly id = "google" as const;
  constructor(private readonly apiKey: string) {}

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const body: Record<string, unknown> = {
      textQuery: `${input.query ?? CATEGORY_QUERY[input.category]} in ${input.city}`,
      pageSize: Math.min(input.limit ?? 10, 20),
      regionCode: input.country,
    };
    if (input.near) {
      body.locationBias = {
        circle: { center: { latitude: input.near.lat, longitude: input.near.lng }, radius: input.radiusM ?? 3000 },
      };
    }
    const res = await fetch(`${PLACES_URL}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": FIELD_MASK,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`Google Places search failed: ${res.status}`);
    const json = (await res.json()) as { places?: GooglePlace[] };
    return (json.places ?? []).flatMap((p) => (p.location ? [this.toPlace(p, input.category)] : []));
  }

  async getPlace(providerPlaceId: string): Promise<Place | null> {
    const res = await fetch(`${PLACES_URL}/places/${encodeURIComponent(providerPlaceId)}`, {
      headers: { "X-Goog-Api-Key": this.apiKey, "X-Goog-FieldMask": FIELD_MASK.replaceAll("places.", "") },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Google Places details failed: ${res.status}`);
    const p = (await res.json()) as GooglePlace;
    return p.location ? this.toPlace(p, "sight") : null;
  }

  async route(from: LatLng, to: LatLng, mode: RouteMode): Promise<RouteResult> {
    const est = estimateTravel(from, to);
    return { minutes: est.minutes, meters: est.meters, mode: mode === "drive" ? "drive" : est.mode === "walk" ? "walk" : "transit" };
  }

  async geocode(text: string, country: string): Promise<LatLng | null> {
    const res = await fetch(`${PLACES_URL}/places:searchText`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": this.apiKey, "X-Goog-FieldMask": "places.location" },
      body: JSON.stringify({ textQuery: text, regionCode: country, pageSize: 1 }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { places?: GooglePlace[] };
    const loc = json.places?.[0]?.location;
    return loc ? { lat: loc.latitude, lng: loc.longitude } : null;
  }


  private toPlace(p: GooglePlace, category: PlaceCategory): Place {
    return {
      provider: "google",
      providerPlaceId: p.id,
      name: p.displayName?.text ?? "Unnamed place",
      category,
      location: { lat: p.location!.latitude, lng: p.location!.longitude },
      area: p.shortFormattedAddress,
      rating: p.rating,
      reviewCount: p.userRatingCount,
      priceLevel: p.priceLevel ? PRICE[p.priceLevel] : undefined,
      tags: [],
    };
  }
}
