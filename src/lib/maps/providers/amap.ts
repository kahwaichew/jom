import { mapFetch } from "@/lib/maps/fetch";
import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel, gcj02ToWgs84, wgs84ToGcj02 } from "../geo";
import type {
  MapProvider,
  RouteMode,
  RouteResult,
  SearchPlacesInput,
} from "../types";

const BASE = "https://restapi.amap.com/v3";

/** Amap POI type keywords. */
const CATEGORY_KEYWORDS: Record<PlaceCategory, string> = {
  food: "餐厅",
  cafe: "咖啡",
  sight: "风景名胜",
  museum: "博物馆",
  park: "公园",
  shopping: "购物街",
  nightlife: "酒吧",
  play: "游乐园",
  viewpoint: "观景台",
};

type AmapPoi = {
  id: string;
  name: string;
  location: string;
  adname?: string;
  biz_ext?: { rating?: string };
};

/**
 * Amap (Gaode) adapter for mainland China. Amap speaks GCJ-02, so coordinates
 * are converted to WGS-84 on the way in and back to GCJ-02 on the way out.
 */
export class AmapProvider implements MapProvider {
  readonly id = "amap" as const;
  constructor(private readonly key: string) {}

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const params = new URLSearchParams({
      key: this.key,
      keywords: input.query ?? CATEGORY_KEYWORDS[input.category],
      city: input.city,
      citylimit: "true",
      offset: String(Math.min(input.limit ?? 10, 25)),
      extensions: "all",
    });
    let url = `${BASE}/place/text?${params}`;
    if (input.near) {
      const g = wgs84ToGcj02(input.near);
      params.set("location", `${g.lng.toFixed(6)},${g.lat.toFixed(6)}`);
      params.set("radius", String(input.radiusM ?? 3000));
      url = `${BASE}/place/around?${params}`;
    }
    const res = await mapFetch(url);
    if (!res.ok) throw new Error(`Amap search failed: ${res.status}`);
    const json = (await res.json()) as {
      status: string;
      info?: string;
      pois?: AmapPoi[];
    };
    if (json.status !== "1")
      throw new Error(`Amap search error: ${json.info ?? "unknown"}`);
    return (json.pois ?? []).map((p) => this.toPlace(p, input.category));
  }

  async getPlace(providerPlaceId: string): Promise<Place | null> {
    const params = new URLSearchParams({ key: this.key, id: providerPlaceId });
    const res = await mapFetch(`${BASE}/place/detail?${params}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { pois?: AmapPoi[] };
    const p = json.pois?.[0];
    return p ? this.toPlace(p, "sight") : null;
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
    const params = new URLSearchParams({ key: this.key, address: text });
    const res = await mapFetch(`${BASE}/geocode/geo?${params}`);
    if (!res.ok) return null;
    const json = (await res.json()) as { geocodes?: { location: string }[] };
    const loc = json.geocodes?.[0]?.location;
    return loc ? parseGcj(loc) : null;
  }

  private toPlace(p: AmapPoi, category: PlaceCategory): Place {
    const rating = Number(p.biz_ext?.rating);
    return {
      provider: "amap",
      providerPlaceId: p.id,
      name: p.name,
      localName: p.name,
      category,
      location: parseGcj(p.location),
      area: p.adname,
      rating: Number.isFinite(rating) && rating > 0 ? rating : undefined,
      tags: [],
    };
  }
}

function parseGcj(s: string): LatLng {
  const [lng, lat] = s.split(",").map(Number);
  return gcj02ToWgs84({ lat, lng });
}
