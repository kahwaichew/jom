import type { Plan } from "@/lib/domain/schemas";

/**
 * Turns a plan into what the tile map draws (ADR 0020): one route line per day,
 * numbered stop pins and stay pins, plus the box to fit the camera to.
 * Coordinates are WGS-84, the same datum as OpenStreetMap tiles, so nothing is converted.
 */

export type LngLat = [number, number];
export type Bounds = [LngLat, LngLat];

export interface StopPin {
  id: string;
  day: number;
  /** 1-based position in that day, the number on the pin. */
  n: number;
  name: string;
  time: string;
  at: LngLat;
}

export interface StayPin {
  name: string;
  booked: boolean;
  days: number[];
  at: LngLat;
}

export interface DayLine {
  day: number;
  coords: LngLat[];
}

export interface PlanGeo {
  lines: DayLine[];
  stops: StopPin[];
  stays: StayPin[];
}

const valid = (p: { lat: number; lng: number }) =>
  Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180 && !(p.lat === 0 && p.lng === 0);

export function planGeo(plan: Plan): PlanGeo {
  const stops: StopPin[] = [];
  const lines: DayLine[] = [];
  for (const d of plan.days) {
    const coords: LngLat[] = [];
    d.stops.forEach((s, i) => {
      const loc = s.place.location;
      if (!valid(loc)) return;
      const at: LngLat = [loc.lng, loc.lat];
      coords.push(at);
      stops.push({ id: s.id, day: d.day, n: i + 1, name: s.place.name, time: s.start && s.end ? `${s.start} to ${s.end}` : s.start, at });
    });
    if (coords.length > 1) lines.push({ day: d.day, coords });
  }
  const stays = plan.stays
    .filter((s) => valid(s.center))
    .map((s) => ({ name: s.areaName, booked: Boolean(s.booked), days: s.days, at: [s.center.lng, s.center.lat] as LngLat }));
  return { lines, stops, stays };
}

/** The box around one day's stops (and that day's stays), or the whole trip for "all". */
export function boundsFor(geo: PlanGeo, day: number | "all"): Bounds | null {
  const pts: LngLat[] = [
    ...geo.stops.filter((s) => day === "all" || s.day === day).map((s) => s.at),
    ...geo.stays.filter((s) => day === "all" || s.days.includes(day)).map((s) => s.at),
  ];
  if (pts.length === 0) {
    if (day === "all") return null;
    return boundsFor(geo, "all");
  }
  let [w, s] = pts[0];
  let [e, n] = pts[0];
  for (const [x, y] of pts) {
    w = Math.min(w, x);
    e = Math.max(e, x);
    s = Math.min(s, y);
    n = Math.max(n, y);
  }
  // A single point (or a very tight day) still gets a street-level view, not max zoom.
  const MIN = 0.004;
  if (e - w < MIN) [w, e] = [(w + e) / 2 - MIN / 2, (w + e) / 2 + MIN / 2];
  if (n - s < MIN) [s, n] = [(s + n) / 2 - MIN / 2, (s + n) / 2 + MIN / 2];
  return [
    [w, s],
    [e, n],
  ];
}

/** OpenFreeMap: free vector tiles, no key, no request limits. Overridable per deploy. */
export const DEFAULT_MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const mapStyleUrl = () => process.env.NEXT_PUBLIC_MAP_STYLE_URL || DEFAULT_MAP_STYLE;
