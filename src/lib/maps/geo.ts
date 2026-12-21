import type { LatLng } from "@/lib/domain/schemas";

const EARTH_RADIUS_M = 6_371_000;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres. */
export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function centroid(points: LatLng[]): LatLng {
  if (points.length === 0) throw new Error("centroid of empty list");
  const s = points.reduce(
    (acc, p) => ({ lat: acc.lat + p.lat, lng: acc.lng + p.lng }),
    { lat: 0, lng: 0 },
  );
  return { lat: s.lat / points.length, lng: s.lng / points.length };
}

export type TravelEstimate = {
  minutes: number;
  mode: "walk" | "transit" | "taxi";
  meters: number;
};

/**
 * Rough door-to-door estimate used until a provider's routes API is wired in.
 * Straight-line distance is inflated by 1.3 for real streets.
 */
export function estimateTravel(
  a: LatLng,
  b: LatLng,
  opts: { slow?: boolean } = {},
): TravelEstimate {
  const meters = Math.round(haversineM(a, b) * 1.3);
  const walkKmh = opts.slow ? 3.2 : 4.5;
  if (meters <= (opts.slow ? 800 : 1500)) {
    return {
      meters,
      mode: "walk",
      minutes: Math.max(2, Math.round((meters / 1000 / walkKmh) * 60)),
    };
  }
  // Out of town (over 25 km): highways and intercity trains, about 50 km/h door to door.
  if (meters > 25_000)
    return {
      meters,
      mode: "transit",
      minutes: Math.round(15 + (meters / 1000 / 50) * 60),
    };
  // Transit: 8 minutes to walk to and wait for a train, then about 22 km/h.
  return {
    meters,
    mode: "transit",
    minutes: Math.round(8 + (meters / 1000 / 22) * 60),
  };
}

/** Jom's rough door-to-door minutes for a straight-line distance (same formulas as the code planner). Used by the plan checker, get_travel_times and the travel options on the plan page. */
export function roughMinutes(km: number, mode: "walk" | "transit" | "taxi" | "drive", slow = false): number {
  const road = km * 1.3;
  if (mode === "walk") return Math.max(2, Math.round((road / (slow ? 3.2 : 4.5)) * 60));
  if (mode === "transit") return Math.round(road > 25 ? 15 + (road / 50) * 60 : 8 + (road / 22) * 60);
  // Taxi: about 5 min to get one. Driving yourself: about 5 min to park.
  return Math.round(5 + (road / (road > 25 ? 60 : 24)) * 60);
}

/*
 * GCJ-02 <-> WGS-84.
 * Mainland China map providers (Amap) return GCJ-02 coordinates, which are offset
 * by a few hundred metres from WGS-84. Jom stores WGS-84 only and converts at the
 * provider boundary. Standard published transform; accuracy about 1-2 m.
 */
const A = 6378245.0;
const EE = 0.00669342162296594323;

export function isOutsideChina({ lat, lng }: LatLng): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
}

function transformLat(x: number, y: number): number {
  let r =
    -100 +
    2 * x +
    3 * y +
    0.2 * y * y +
    0.1 * x * y +
    0.2 * Math.sqrt(Math.abs(x));
  r +=
    ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  r +=
    ((20 * Math.sin(y * Math.PI) + 40 * Math.sin((y / 3) * Math.PI)) * 2) / 3;
  r +=
    ((160 * Math.sin((y / 12) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30)) *
      2) /
    3;
  return r;
}

function transformLng(x: number, y: number): number {
  let r =
    300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r +=
    ((20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2) / 3;
  r +=
    ((20 * Math.sin(x * Math.PI) + 40 * Math.sin((x / 3) * Math.PI)) * 2) / 3;
  r +=
    ((150 * Math.sin((x / 12) * Math.PI) + 300 * Math.sin((x / 30) * Math.PI)) *
      2) /
    3;
  return r;
}

function offset({ lat, lng }: LatLng): LatLng {
  let dLat = transformLat(lng - 105, lat - 35);
  let dLng = transformLng(lng - 105, lat - 35);
  const radLat = toRad(lat);
  let magic = Math.sin(radLat);
  magic = 1 - EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180) / (((A * (1 - EE)) / (magic * sqrtMagic)) * Math.PI);
  dLng = (dLng * 180) / ((A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lat: dLat, lng: dLng };
}

export function wgs84ToGcj02(p: LatLng): LatLng {
  if (isOutsideChina(p)) return p;
  const d = offset(p);
  return { lat: p.lat + d.lat, lng: p.lng + d.lng };
}

/** Iterative inverse, converges to sub-metre accuracy in a few rounds. */
export function gcj02ToWgs84(p: LatLng): LatLng {
  if (isOutsideChina(p)) return p;
  let guess = { lat: p.lat, lng: p.lng };
  for (let i = 0; i < 5; i++) {
    const g = wgs84ToGcj02(guess);
    guess = {
      lat: guess.lat - (g.lat - p.lat),
      lng: guess.lng - (g.lng - p.lng),
    };
  }
  return guess;
}
