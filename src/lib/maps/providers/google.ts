import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type {
  FoundPlace,
  MapProvider,
  RouteMode,
  RouteResult,
  SearchPlacesInput,
} from "../types";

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
  "places.types",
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

/**
 * Google's place type for searches where one type says it all. With
 * strictTypeFiltering, "restaurant in Sabah" can no longer return a jetty.
 */
const INCLUDED_TYPE: Partial<Record<PlaceCategory, string>> = {
  food: "restaurant",
  cafe: "cafe",
  museum: "museum",
  park: "park",
  nightlife: "bar",
};

/** Places that are never a stop: getting somewhere, sleeping, or services. */
const NEVER_A_STOP = new Set([
  "ferry_terminal",
  "transit_station",
  "bus_station",
  "bus_stop",
  "train_station",
  "subway_station",
  "light_rail_station",
  "airport",
  "international_airport",
  "taxi_stand",
  "parking",
  "car_rental",
  "gas_station",
  "lodging",
  "hotel",
  "hostel",
  "motel",
  "resort_hotel",
  "travel_agency",
  "tour_agency",
]);

/** Google place types (Places API New, Table A) to Jom categories. First match wins. */
const TYPE_RULES: [PlaceCategory, (t: string) => boolean][] = [
  [
    "cafe",
    (t) =>
      [
        "cafe",
        "coffee_shop",
        "tea_house",
        "bakery",
        "dessert_shop",
        "cafeteria",
      ].includes(t),
  ],
  [
    "food",
    (t) =>
      t === "restaurant" ||
      t.endsWith("_restaurant") ||
      ["food_court", "meal_takeaway", "diner", "food"].includes(t),
  ],
  ["museum", (t) => ["museum", "art_gallery"].includes(t)],
  ["viewpoint", (t) => ["observation_deck", "scenic_spot"].includes(t)],
  [
    "park",
    (t) =>
      [
        "park",
        "national_park",
        "state_park",
        "botanical_garden",
        "garden",
        "beach",
        "hiking_area",
      ].includes(t),
  ],
  [
    "play",
    (t) =>
      [
        "amusement_park",
        "zoo",
        "aquarium",
        "water_park",
        "amusement_center",
      ].includes(t),
  ],
  ["nightlife", (t) => ["bar", "night_club", "pub", "wine_bar"].includes(t)],
  [
    "shopping",
    (t) => ["shopping_mall", "market", "department_store", "store"].includes(t),
  ],
  [
    "sight",
    (t) =>
      [
        "tourist_attraction",
        "historical_landmark",
        "monument",
        "cultural_landmark",
        "place_of_worship",
        "church",
        "mosque",
        "hindu_temple",
        "buddhist_temple",
        "synagogue",
      ].includes(t),
  ],
];

/** Which Jom category Google's types point to, or null if it should not be a stop. */
export function categoryFromTypes(
  types: string[] = [],
  primaryType?: string,
): PlaceCategory | null | undefined {
  const all = primaryType ? [primaryType, ...types] : types;
  if (all.some((t) => NEVER_A_STOP.has(t))) return null;
  for (const t of all)
    for (const [category, test] of TYPE_RULES) if (test(t)) return category;
  return undefined; // unknown: no evidence either way
}

/**
 * Keep a result only if its types agree with what we searched for. Meals must
 * really be food places; sights may be any attraction with no clearer type.
 */
export function fitsCategory(
  requested: PlaceCategory,
  types: string[] = [],
  primaryType?: string,
): boolean {
  const found = categoryFromTypes(types, primaryType);
  if (found === null) return false;
  if (found === undefined)
    return (
      requested === "sight" ||
      requested === "viewpoint" ||
      requested === "shopping"
    );
  if (found === requested) return true;
  // Close cousins that work in either slot.
  const cousins: Partial<Record<PlaceCategory, PlaceCategory[]>> = {
    sight: ["museum", "viewpoint", "park"],
    viewpoint: ["sight", "park"],
    food: [],
    cafe: ["food"],
  };
  return cousins[requested]?.includes(found) ?? false;
}

/**
 * A readable area from Google's short address: drops "Unnamed Road", plus
 * codes ("7GXH+2Q") and street numbers, so stays and day titles never read
 * "Unnamed Road, Lahad Datu".
 */
export function cleanArea(address?: string): string | undefined {
  if (!address) return undefined;
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(
      (p) =>
        p &&
        !/^unnamed road$/i.test(p) &&
        !/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\b/i.test(
          p,
        ) &&
        !/^\d+[\w-]*$/.test(p),
    );
  return parts.length ? parts.join(", ") : undefined;
}

const PRICE: Record<string, number> = {
  PRICE_LEVEL_FREE: 0,
  PRICE_LEVEL_INEXPENSIVE: 1,
  PRICE_LEVEL_MODERATE: 2,
  PRICE_LEVEL_EXPENSIVE: 3,
  PRICE_LEVEL_VERY_EXPENSIVE: 4,
};

/** A photo ready to show, with the photographer Google asks us to name beside it. */
export type PlacePhoto = { uri: string; author?: string; authorUri?: string };

type GooglePlace = {
  id: string;
  businessStatus?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  photos?: {
    name: string;
    authorAttributions?: { displayName?: string; uri?: string }[];
  }[];
  displayName?: { text: string };
  location?: { latitude: number; longitude: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  primaryType?: string;
  types?: string[];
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
    const includedType = input.query
      ? undefined
      : INCLUDED_TYPE[input.category];
    if (includedType) {
      body.includedType = includedType;
      body.strictTypeFiltering = true;
    }
    if (input.near) {
      body.locationBias = {
        circle: {
          center: { latitude: input.near.lat, longitude: input.near.lng },
          radius: input.radiusM ?? 3000,
        },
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
    return (json.places ?? []).flatMap((p) => {
      if (!p.location) return [];
      if (input.anyCategory) {
        const own = categoryFromTypes(p.types, p.primaryType);
        return own === null ? [] : [this.toPlace(p, own ?? "sight")];
      }
      return fitsCategory(input.category, p.types, p.primaryType)
        ? [this.toPlace(p, input.category)]
        : [];
    });
  }

  async getPlace(providerPlaceId: string): Promise<Place | null> {
    const res = await fetch(
      `${PLACES_URL}/places/${encodeURIComponent(providerPlaceId)}`,
      {
        headers: {
          "X-Goog-Api-Key": this.apiKey,
          "X-Goog-FieldMask": FIELD_MASK.replaceAll("places.", ""),
        },
      },
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Google Places details failed: ${res.status}`);
    const p = (await res.json()) as GooglePlace;
    return p.location
      ? this.toPlace(p, categoryFromTypes(p.types, p.primaryType) ?? "sight")
      : null;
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

  async geocode(text: string, country: string): Promise<LatLng | null> {
    const res = await fetch(`${PLACES_URL}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": "places.location",
      },
      body: JSON.stringify({
        textQuery: text,
        regionCode: country,
        pageSize: 1,
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { places?: GooglePlace[] };
    const loc = json.places?.[0]?.location;
    return loc ? { lat: loc.latitude, lng: loc.longitude } : null;
  }

  /**
   * Looks up one named place, such as a spot the AI suggested. Returns null when
   * Google has no match, the place has closed for good, or it is not a stop
   * (a pier, station or hotel). Asks for opening hours as well: the pool needs them.
   */
  async findPlace(
    name: string,
    city: string,
    country: string,
  ): Promise<FoundPlace | null> {
    const mask = `${FIELD_MASK},places.businessStatus,places.regularOpeningHours.weekdayDescriptions`;
    const res = await fetch(`${PLACES_URL}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": mask,
      },
      body: JSON.stringify({
        textQuery: `${name}, ${city}`,
        regionCode: country,
        pageSize: 1,
      }),
    });
    if (!res.ok) throw new Error(`Google Places lookup failed: ${res.status}`);
    const p = ((await res.json()) as { places?: GooglePlace[] }).places?.[0];
    if (!p?.location || p.businessStatus === "CLOSED_PERMANENTLY") return null;
    const category = categoryFromTypes(p.types, p.primaryType);
    if (category === null) return null;
    return {
      place: this.toPlace(p, category ?? "sight"),
      hours: p.regularOpeningHours?.weekdayDescriptions,
    };
  }

  /**
   * A cover photo for a city: the first photo of Google's top result for the
   * city name, with the photographer's name, which Google requires us to show.
   */
  async cityPhoto(
    city: string,
    country: string,
    maxWidthPx = 1200,
  ): Promise<{ uri: string; author?: string; authorUri?: string } | null> {
    const res = await fetch(`${PLACES_URL}/places:searchText`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": "places.photos",
      },
      body: JSON.stringify({
        textQuery: city,
        regionCode: country,
        pageSize: 1,
      }),
    });
    if (!res.ok)
      throw new Error(`Google city photo search failed: ${res.status}`);
    const photo = ((await res.json()) as { places?: GooglePlace[] }).places?.[0]
      ?.photos?.[0];
    if (!photo) return null;
    const media = await fetch(
      `${PLACES_URL}/${photo.name}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`,
      {
        headers: { "X-Goog-Api-Key": this.apiKey },
      },
    );
    if (!media.ok)
      throw new Error(`Google photo fetch failed: ${media.status}`);
    const { photoUri } = (await media.json()) as { photoUri?: string };
    if (!photoUri) return null;
    const by = photo.authorAttributions?.[0];
    return { uri: photoUri, author: by?.displayName, authorUri: by?.uri };
  }

  /**
   * Photos of one place, for the plan's stop cards. The place's photo list
   * comes from Place Details with only the photos field (Essentials IDs Only
   * SKU, no charge); each photo then costs one Place Details Photos call
   * (US$7 per 1,000 after 1,000 free a month). Photo names may not be stored
   * (Google Maps Platform terms 3.2.3(b)), so they are fetched fresh each time
   * and nothing is kept on the server. `from` skips photos already shown.
   */
  async placePhotos(
    placeId: string,
    { from = 0, count = 1, maxWidthPx = 640 }: { from?: number; count?: number; maxWidthPx?: number } = {},
  ): Promise<PlacePhoto[]> {
    const res = await fetch(`${PLACES_URL}/places/${encodeURIComponent(placeId)}`, {
      headers: { "X-Goog-Api-Key": this.apiKey, "X-Goog-FieldMask": "photos" },
    });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`Google place photos lookup failed: ${res.status}`);
    const photos = ((await res.json()) as GooglePlace).photos ?? [];
    const picked = photos.slice(from, from + count);
    const out = await Promise.all(
      picked.map(async (photo): Promise<PlacePhoto | null> => {
        const media = await fetch(`${PLACES_URL}/${photo.name}/media?maxWidthPx=${maxWidthPx}&skipHttpRedirect=true`, {
          headers: { "X-Goog-Api-Key": this.apiKey },
        });
        if (!media.ok) return null;
        const { photoUri } = (await media.json()) as { photoUri?: string };
        if (!photoUri) return null;
        const by = photo.authorAttributions?.[0];
        return { uri: photoUri, author: by?.displayName, authorUri: by?.uri };
      }),
    );
    return out.filter((p): p is PlacePhoto => p !== null);
  }

  private toPlace(p: GooglePlace, category: PlaceCategory): Place {
    return {
      provider: "google",
      providerPlaceId: p.id,
      name: p.displayName?.text ?? "Unnamed place",
      category,
      location: { lat: p.location!.latitude, lng: p.location!.longitude },
      area: cleanArea(p.shortFormattedAddress),
      rating: p.rating,
      reviewCount: p.userRatingCount,
      priceLevel: p.priceLevel ? PRICE[p.priceLevel] : undefined,
      tags: (p.types ?? []).slice(0, 5).map((t) => t.replaceAll("_", " ")),
    };
  }
}
