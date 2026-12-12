import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import { estimateTravel } from "../geo";
import type { MapProvider, RouteMode, RouteResult, SearchPlacesInput } from "../types";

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

type NaverItem = { title: string; link: string; category: string; roadAddress: string; mapx: string; mapy: string };

/**
 * NAVER adapter for South Korea. Place search uses the NAVER Search API (local),
 * which returns at most 5 results per call and WGS-84 coordinates scaled by 1e7.
 * Directions (NAVER Cloud Maps) come later; routes use the local estimate.
 */
export class NaverProvider implements MapProvider {
  readonly id = "naver" as const;
  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
  ) {}

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const query = `${input.city} ${input.query ?? CATEGORY_QUERY[input.category]}`;
    const params = new URLSearchParams({ query, display: "5", sort: "comment" });
    const res = await fetch(`https://openapi.naver.com/v1/search/local.json?${params}`, {
      headers: { "X-Naver-Client-Id": this.clientId, "X-Naver-Client-Secret": this.clientSecret },
    });
    if (!res.ok) throw new Error(`NAVER local search failed: ${res.status}`);
    const json = (await res.json()) as { items?: NaverItem[] };
    return (json.items ?? []).map((it) => {
      const name = it.title.replace(/<[^>]+>/g, "");
      return {
        provider: "naver" as const,
        providerPlaceId: `${name}|${it.mapx},${it.mapy}`,
        name,
        localName: name,
        category: input.category,
        location: { lat: Number(it.mapy) / 1e7, lng: Number(it.mapx) / 1e7 },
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
    return { minutes: est.minutes, meters: est.meters, mode: mode === "drive" ? "drive" : est.mode === "walk" ? "walk" : "transit" };
  }

  async geocode(): Promise<LatLng | null> {
    return null;
  }

}
