import { mapFetch } from "@/lib/maps/fetch";
import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import { SearchLimitError } from "../search-limit";
import type {
  FoundPlace,
  MapProvider,
  RouteMode,
  RoadTime,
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

type GooglePlace = {
  id: string;
  businessStatus?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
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
  /** Real road times cost money past a free amount: off unless given `takeRoutes`, which keeps the daily limit. */
  readonly driveTimes?: MapProvider["driveTimes"];
  readonly searchesLeft?: MapProvider["searchesLeft"];
  limitHit = false;
  /** Counts one search against the daily limit; false when none is left. */
  private readonly takeSearch?: () => Promise<boolean>;
  constructor(
    private readonly apiKey: string,
    { takeRoutes, searches }: { takeRoutes?: (wanted: number) => Promise<number>; searches?: { take: () => Promise<boolean>; left: NonNullable<MapProvider["searchesLeft"]> } } = {},
  ) {
    this.takeSearch = searches?.take;
    this.searchesLeft = searches?.left;
    if (takeRoutes) {
      this.driveTimes = async (pairs) => {
        if (pairs.length === 0) return [];
        // Counted before asking, so the limit holds even if this job stops halfway.
        const allowed = await takeRoutes(pairs.length);
        const times = await this.roadTimes(pairs.slice(0, allowed));
        return pairs.map((_, i) => times[i] ?? null);
      };
    }
  }

  /** Every paid place request goes through here, counted before asking. Throws SearchLimitError once the day's limit is reached. */
  private async askPlaces(path: string, init: RequestInit): Promise<Response> {
    if (this.limitHit || (this.takeSearch && !(await this.takeSearch()))) {
      this.limitHit = true;
      throw new SearchLimitError();
    }
    return mapFetch(`${PLACES_URL}/${path}`, init);
  }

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
    const res = await this.askPlaces("places:searchText", {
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
    const res = await this.askPlaces(
      `places/${encodeURIComponent(providerPlaceId)}`,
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

  /**
   * One Compute Routes request per leg, without live traffic (the cheapest kind).
   * Once Google refuses one (the daily limit is used up, or the API is off), the
   * rest are not asked: those legs keep Jom's estimates.
   */
  private async roadTimes(pairs: { from: LatLng; to: LatLng }[]): Promise<(RoadTime | null)[]> {
    const point = (p: LatLng) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });
    const one = async ({ from, to }: { from: LatLng; to: LatLng }): Promise<RoadTime | null> => {
      const res = await mapFetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": this.apiKey, "X-Goog-FieldMask": "routes.duration,routes.distanceMeters" },
        body: JSON.stringify({ origin: point(from), destination: point(to), travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" }),
      });
      if (!res.ok) throw new Error(`Google Routes failed: ${res.status}`);
      const route = ((await res.json()) as { routes?: { duration?: string; distanceMeters?: number }[] }).routes?.[0];
      const seconds = Number.parseFloat(route?.duration ?? "");
      return seconds > 0 ? { minutes: Math.ceil(seconds / 60), km: Math.round((route?.distanceMeters ?? 0) / 100) / 10 } : null;
    };
    const out: (RoadTime | null)[] = pairs.map(() => null);
    let refused = false;
    for (let i = 0; i < pairs.length && !refused; i += 10) {
      await Promise.all(
        pairs.slice(i, i + 10).map(async (pair, j) => {
          out[i + j] = await one(pair).catch((e: unknown) => {
            if (!refused) console.error("[google-routes] using estimates", e instanceof Error ? e.message : e);
            refused = true;
            return null;
          });
        }),
      );
    }
    return out;
  }

  async geocode(text: string, country: string): Promise<LatLng | null> {
    const res = await this.askPlaces("places:searchText", {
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
    const res = await this.askPlaces("places:searchText", {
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
