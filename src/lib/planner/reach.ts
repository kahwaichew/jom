import type { LatLng } from "@/lib/domain/schemas";
import { centroid, haversineM } from "@/lib/maps/geo";

/** City spots must be within this distance of the trip's base area (straight line). */
export const CITY_RADIUS_KM = 30;
/** Day trips may go this far in a straight line: about 2 to 3 hours each way by train or road (Tokyo to Nikko is 120 km). */
export const DAY_TRIP_MAX_KM = 150;
const HUB_RADIUS_KM = 25;

/**
 * Where the trip is based. For a city this is its centre of interest; for a
 * state or region ("Sabah", "Hokkaido") it is the densest cluster of good
 * spots, so a 3-day trip is not stretched across a whole island.
 * Weights favour saved and better places.
 */
export function chooseHub(points: { location: LatLng; weight: number }[]): LatLng | null {
  if (points.length === 0) return null;
  let best = points[0];
  let bestScore = -1;
  for (const p of points) {
    const score = points.reduce((s, q) => s + (haversineM(p.location, q.location) <= HUB_RADIUS_KM * 1000 ? q.weight : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return centroid(points.filter((q) => haversineM(best.location, q.location) <= HUB_RADIUS_KM * 1000).map((q) => q.location));
}

export function withinReach(hub: LatLng, place: LatLng, dayTrip = false): boolean {
  return haversineM(hub, place) <= (dayTrip ? DAY_TRIP_MAX_KM : CITY_RADIUS_KM) * 1000;
}
