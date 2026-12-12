import type { LatLng, PlanStop, StaySuggestion } from "@/lib/domain/schemas";
import { centroid, estimateTravel, haversineM } from "@/lib/maps/geo";

export type NamedArea = { name: string; lat: number; lng: number };

/**
 * Where to stay, worked out by code: the point that keeps travel to the
 * planned stops shortest, snapped to the nearest named neighbourhood.
 * Trips of 5 days or more get two bases, split by day.
 */
export function suggestStays(days: { day: number; stops: PlanStop[] }[], areas: NamedArea[]): StaySuggestion[] {
  const withStops = days.filter((d) => d.stops.length > 0);
  if (withStops.length === 0) return [];
  const splits =
    withStops.length >= 5
      ? [withStops.slice(0, Math.ceil(withStops.length / 2)), withStops.slice(Math.ceil(withStops.length / 2))]
      : [withStops];

  return splits.map((group) => {
    const pts = group.flatMap((d) => d.stops.map((s) => s.place.location));
    const center = geometricMedian(pts);
    const area = nearestArea(center, areas);
    const base = area && haversineM(center, area) < 2500 ? { lat: area.lat, lng: area.lng } : center;
    const avg = Math.round(pts.reduce((s, p) => s + estimateTravel(base, p).minutes, 0) / pts.length);
    return {
      areaName: area?.name ?? group[0].stops[0].place.area ?? "City centre",
      center: base,
      avgTravelMin: avg,
      days: group.map((d) => d.day),
      blurb: "",
    };
  });
}

/** Weiszfeld's algorithm: the point with the least total distance to all stops. */
export function geometricMedian(points: LatLng[]): LatLng {
  let p = centroid(points);
  for (let i = 0; i < 50; i++) {
    let wx = 0;
    let wy = 0;
    let w = 0;
    for (const q of points) {
      const d = Math.max(1, haversineM(p, q));
      wx += q.lat / d;
      wy += q.lng / d;
      w += 1 / d;
    }
    p = { lat: wx / w, lng: wy / w };
  }
  return p;
}

function nearestArea(p: LatLng, areas: NamedArea[]): NamedArea | undefined {
  return [...areas].sort((a, b) => haversineM(p, a) - haversineM(p, b))[0];
}
