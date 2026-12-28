import { mapFetch } from "@/lib/maps/fetch";
import type { LatLng, Place, PlaceCategory } from "@/lib/domain/schemas";
import type { ToChinese } from "../chinese-names";
import { estimateTravel, gcj02ToWgs84, haversineM, wgs84ToGcj02 } from "../geo";
import { bestMatch, splitBranch } from "../match-name";
import type {
  FoundPlace,
  RoadTime,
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
  /** Amap's category code, for example 110202 (a scenic spot) or 050118 (a restaurant). */
  typecode?: string;
  adname?: string;
  biz_ext?: { rating?: string };
};

/** Amap sends an empty list instead of a missing string. */
type Text = string | [];
type AmapArea = { center: LatLng; code: string };

const LODGING = "10";
const TRANSPORT = "15";
/** A place found outside the city's own area (a day trip over the border) may be this far from its centre. */
const MAX_FROM_CITY_M = 200_000;
/** Amap limits requests per second per key: space them out, and wait when it says so. */
const GAP_MS = 350;
const BUSY_WAIT_MS = 1_100;
const BUSY_TRIES = 4;

let nextSlot = 0;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Amap (Gaode) adapter for mainland China. Amap speaks GCJ-02, so coordinates
 * are converted to WGS-84 on the way in and back to GCJ-02 on the way out. It
 * also searches in Chinese only, so English names go through `toChinese` first.
 */
export class AmapProvider implements MapProvider {
  readonly id = "amap" as const;
  private readonly areas = new Map<string, Promise<AmapArea | null>>();
  constructor(
    private readonly key: string,
    private readonly toChinese: ToChinese = async (text) => text,
    private readonly pace = { gapMs: GAP_MS, busyWaitMs: BUSY_WAIT_MS },
  ) {}

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const keywords = input.query ? await this.toChinese(input.query, "query", input.city) : CATEGORY_KEYWORDS[input.category];
    const common = { keywords: oneKeyword(keywords), offset: String(Math.min(input.limit ?? 10, 25)), extensions: "all" };
    let pois: AmapPoi[];
    if (input.near) {
      pois = await this.pois("place/around", {
        ...common,
        location: gcjText(input.near),
        radius: String(Math.min(input.radiusM ?? 3000, 50_000)),
        // The default is nearest first, which gives whatever is next door.
        sortrule: "weight",
      });
    } else {
      const area = await this.area(input.city);
      if (!area) return [];
      pois = await this.pois("place/text", { ...common, city: area.code, citylimit: "true" });
    }
    if (input.anyCategory) pois = pois.filter(isStop);
    return pois.map((p) => this.toPlace(p, input.anyCategory ? categoryOf(p, input.category) : input.category));
  }

  /** Finds one named place in or around a city. Null when no listing has that name. */
  async findPlace(name: string, city: string): Promise<FoundPlace | null> {
    const poi = await this.named(name, city, (p) => isStop(p));
    return poi ? { place: this.toPlace(poi, categoryOf(poi, "sight")) } : null;
  }

  /** Finds a hotel or homestay by name, down to the branch. */
  async findStay(name: string, city: string): Promise<LatLng | null> {
    const poi = await this.named(name, city, (p) => codeOf(p).startsWith(LODGING), { types: "100000" });
    return poi ? parseGcj(poi.location) : null;
  }

  private async named(name: string, city: string, fits: (p: AmapPoi) => boolean, extra: Record<string, string> = {}): Promise<AmapPoi | null> {
    const [area, wanted] = await Promise.all([this.area(city), this.toChinese(name, "name", city)]);
    if (!area) return null;
    const near = (p: AmapPoi) => haversineM(area.center, parseGcj(p.location)) <= MAX_FROM_CITY_M;
    const { base, branch } = splitBranch(wanted);
    const inCity = { city: area.code, citylimit: "true" };
    const tries = [{ keywords: wanted, ...inCity }, ...(branch ? [{ keywords: base, ...inCity }] : []), { keywords: wanted }];
    for (const t of tries) {
      const found = await this.pois("place/text", { ...extra, ...t, keywords: oneKeyword(t.keywords), offset: "20", extensions: "all" });
      const hit = bestMatch(wanted, found.filter((p) => fits(p) && near(p)));
      if (hit) return hit;
    }
    return null;
  }

  /** A city's centre, and the code Amap's city filter needs. The city code covers the whole prefecture (Dali with Shaxi). */
  private area(city: string): Promise<AmapArea | null> {
    const key = city.trim().toLowerCase();
    let area = this.areas.get(key);
    if (!area) {
      area = this.locate(city);
      this.areas.set(key, area);
      area.then((a) => a ?? this.areas.delete(key), () => this.areas.delete(key));
    }
    return area;
  }

  private async locate(text: string): Promise<AmapArea | null> {
    const address = await this.toChinese(text, "address");
    const json = await this.get<{ geocodes?: { location: string; citycode?: Text; adcode?: Text }[] }>("geocode/geo", { address });
    const hit = json.geocodes?.[0];
    if (!hit?.location) return null;
    return { center: parseGcj(hit.location), code: String(hit.citycode?.length ? hit.citycode : (hit.adcode ?? "")) };
  }

  private async pois(path: string, params: Record<string, string>): Promise<AmapPoi[]> {
    const { pois } = await this.get<{ pois?: AmapPoi[] }>(path, params);
    return (pois ?? []).filter((p) => typeof p.location === "string" && p.location.includes(","));
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    const url = `${BASE}/${path}?${new URLSearchParams({ key: this.key, ...params })}`;
    for (let attempt = 1; ; attempt++) {
      const now = Date.now();
      const at = Math.max(now, nextSlot);
      nextSlot = at + this.pace.gapMs;
      if (at > now) await wait(at - now);
      const res = await mapFetch(url);
      if (!res.ok) throw new Error(`Amap request failed: ${res.status}`);
      const json = (await res.json()) as T & { status: string; info?: string };
      if (json.status === "1") return json;
      if (json.info?.includes("QPS") && attempt < BUSY_TRIES) {
        await wait(this.pace.busyWaitMs * attempt);
        continue;
      }
      throw new Error(`Amap error: ${json.info ?? "unknown"}`);
    }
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

  /** Amap's distance service: many starts to one end in each request, with traffic as it is now. */
  async driveTimes(pairs: { from: LatLng; to: LatLng }[]): Promise<(RoadTime | null)[]> {
    const out: (RoadTime | null)[] = pairs.map(() => null);
    const byEnd = new Map<string, number[]>();
    pairs.forEach((p, i) => byEnd.set(gcjText(p.to), [...(byEnd.get(gcjText(p.to)) ?? []), i]));
    for (const [destination, indexes] of byEnd) {
      const { results } = await this.get<{ results?: { origin_id: string; distance?: string; duration?: string; code?: string }[] }>("distance", {
        origins: indexes.map((i) => gcjText(pairs[i].from)).join("|"),
        destination,
        type: "1",
      });
      for (const r of results ?? []) {
        const i = indexes[Number(r.origin_id) - 1];
        const seconds = Number(r.duration);
        if (i === undefined || r.code || !(seconds > 0)) continue;
        out[i] = { minutes: Math.ceil(seconds / 60), km: Math.round(Number(r.distance) / 100) / 10 };
      }
    }
    return out;
  }

  async geocode(text: string): Promise<LatLng | null> {
    return (await this.locate(text))?.center ?? null;
  }

  private toPlace(p: AmapPoi, category: PlaceCategory): Place {
    const rating = Number(p.biz_ext?.rating);
    return {
      provider: "amap",
      providerPlaceId: p.id,
      name: p.name,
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

function gcjText(p: LatLng): string {
  const g = wgs84ToGcj02(p);
  return `${g.lng.toFixed(6)},${g.lat.toFixed(6)}`;
}

/** Amap reads "|" as "or", and one name can hold one. */
const oneKeyword = (s: string) => s.replace(/[|｜]/g, " ").trim();

const codeOf = (p: AmapPoi) => String(p.typecode ?? "");
/** Hotels and stations are never a stop of the day. */
const isStop = (p: AmapPoi) => !codeOf(p).startsWith(LODGING) && !codeOf(p).startsWith(TRANSPORT);

/** Amap's category code to Jom's category; `other` when none fits. */
function categoryOf(p: AmapPoi, other: PlaceCategory): PlaceCategory {
  const code = codeOf(p);
  if (code.startsWith("0505")) return "cafe";
  if (code.startsWith("05")) return "food";
  if (code.startsWith("06")) return "shopping";
  if (code.startsWith("1401")) return "museum";
  if (code.startsWith("1101")) return "park";
  if (code.startsWith("11")) return "sight";
  return other;
}
