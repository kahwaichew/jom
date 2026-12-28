import type { LatLng } from "@/lib/domain/schemas";
import { haversineM, roughMinutes, wgs84ToGcj02 } from "./geo";
import { transitLevel } from "@/lib/planner/transport";
import { providerIdForCountry } from "./registry-rules";

export type TravelMode = "walk" | "transit" | "taxi" | "drive";

export type TravelOption = {
  mode: TravelMode;
  /** Jom's rough estimate from distance. */
  minutes: number;
  /** Directions in the destination's map app, when it has a web link for them. */
  url?: string;
};

type End = { location: LatLng; name: string; placeId?: string };

/** A walk up to this many minutes counts as walkable. */
const MAX_WALK_MIN = 30;

/**
 * Cheaper ways to make one leg than the plan's, so the traveller can choose
 * (a tester was given a taxi where a bus and a short walk worked). Chew's rules:
 * offer only walking or public transport plus walking, only when it is really
 * possible, and never repeat the plan's own mode. So:
 * - walk, when the plan rides and the walk is at most 30 minutes;
 * - public transport plus walking, when the plan takes a taxi, the leg is more
 *   than a short walk (600 m), and Jom's city list does not mark public
 *   transport there as poor (transitLevel).
 * This decides nothing: the plan keeps Claude's pick. Minutes are rough, from
 * distance; the directions link gives real routes and times.
 */
export function otherWays(from: End, to: End, picked: TravelMode | undefined, country: string, city: string, roadKm?: number): TravelOption[] {
  if (!picked || picked === "walk") return [];
  const line = haversineM(from.location, to.location) / 1000;
  // The estimates add 30% to a straight line for streets. A road far longer than that goes around something: water, a mountain.
  const km = Math.max(line, (roadKm ?? 0) / 1.3);
  const out: TravelOption[] = [];
  const walk = roughMinutes(km > line * 2 ? km : line, "walk");
  if (walk <= MAX_WALK_MIN) out.push({ mode: "walk", minutes: walk, url: directionsUrl(from, to, "walk", country) });
  if (picked === "taxi" && km >= 0.6 && transitLevel(city, country) !== "poor") {
    out.push({ mode: "transit", minutes: roughMinutes(km, "transit"), url: directionsUrl(from, to, "transit", country) });
  }
  return out;
}

/** Directions from one point to another: Amap in mainland China, Google Maps elsewhere. NAVER Map has no documented web link for routes. */
export function directionsUrl(from: End, to: End, mode: TravelMode, country: string): string | undefined {
  switch (providerIdForCountry(country)) {
    case "amap": {
      const a = wgs84ToGcj02(from.location);
      const b = wgs84ToGcj02(to.location);
      const m = mode === "walk" ? "walk" : mode === "transit" ? "bus" : "car";
      return `https://uri.amap.com/navigation?from=${a.lng},${a.lat},${encodeURIComponent(from.name)}&to=${b.lng},${b.lat},${encodeURIComponent(to.name)}&mode=${m}&coordinate=gaode&callnative=1`;
    }
    case "naver":
      return undefined;
    default: {
      const m = mode === "walk" ? "walking" : mode === "transit" ? "transit" : "driving";
      const dest = to.placeId ? `&destination_place_id=${encodeURIComponent(to.placeId)}` : "";
      return `https://www.google.com/maps/dir/?api=1&origin=${from.location.lat},${from.location.lng}&destination=${to.location.lat},${to.location.lng}${dest}&travelmode=${m}`;
    }
  }
}
