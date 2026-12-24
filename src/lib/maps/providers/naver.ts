import { mapFetch } from "@/lib/maps/fetch";
import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type {
  MapProvider,
  RouteMode,
  RouteResult,
  SearchPlacesInput,
} from "../types";

const CATEGORY_QUERY: Record<PlaceCategory, string> = {
  food: "맛집",
  cafe: "카페",
  sight: "관광지",
  museum: "박물관",
  park: "공원",
  shopping: "쇼핑",
  nightlife: "바",
  play: "놀이공원",
  viewpoint: "전망대",
};

type NaverItem = {
  title: string;
  link: string;
  category: string;
  roadAddress: string;
  mapx: string;
  mapy: string;
};

/** NAVER API HUB (NAVER Cloud). The old openapi.naver.com Search API stopped issuing keys on 31 Jul 2026. */
const LOCAL_SEARCH_URL = "https://naverapihub.apigw.ntruss.com/search/v1/local";

/** NAVER gives WGS-84 either in degrees or scaled by 1e7 (older Search API); accept both. */
export function naverCoord(v: string): number {
  const n = Number(v);
  return Math.abs(n) > 1000 ? n / 1e7 : n;
}

/**
 * NAVER adapter for South Korea. Place search uses NAVER API HUB local search,
 * which returns at most 5 results per call. Keys are the HUB Application's
 * Client ID and Client Secret. Routes use the local estimate for now.
 */
export class NaverProvider implements MapProvider {
  readonly id = "naver" as const;
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const query = `${input.city} ${input.query ?? CATEGORY_QUERY[input.category]}`;
    const params = new URLSearchParams({
      query,
      display: "5",
      sort: "comment",
    });
    const res = await mapFetch(`${LOCAL_SEARCH_URL}?${params}`, {
      headers: {
        "X-NCP-APIGW-API-KEY-ID": this.clientId,
        "X-NCP-APIGW-API-KEY": this.clientSecret,
      },
    });
    if (!res.ok)
      throw new Error(
        `NAVER local search failed: ${res.status} ${(await res.text()).slice(0, 200)}`,
      );
    const json = (await res.json()) as { items?: NaverItem[] };
    return (json.items ?? []).map((it) => {
      const name = it.title.replace(/<[^>]+>/g, "");
      return {
        provider: "naver" as const,
        providerPlaceId: `${name}|${it.mapx},${it.mapy}`,
        name,
        localName: name,
        category: input.category,
        location: { lat: naverCoord(it.mapy), lng: naverCoord(it.mapx) },
        area: it.roadAddress,
        tags: [],
      };
    });
  }

  async getPlace(): Promise<Place | null> {
    // The local search API has no details endpoint; places are cached by Jom after search.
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

  async geocode(): Promise<LatLng | null> {
    return null;
  }
}
