import type { LatLng, PlanStop, StaySuggestion } from "@/lib/domain/schemas";
import { centroid, estimateTravel, haversineM } from "@/lib/maps/geo";

export type NamedArea = { name: string; lat: number; lng: number };

/** A new base pays off once a stretch of days is this far from the current one. */
export const SPLIT_BASE_KM = 15;

/**
 * Where to stay, chosen last from the finished routes, the way a traveller
 * would: the point that keeps travel to the planned stops shortest (the
 * geometric median), snapped to the nearest named neighbourhood. Day trips
 * are left out (you go and come back). When the days move far away (another
 * part of the island, a far district), those days get a second base, so
 * nobody spends hours a day getting back to one hotel.
 */
export function suggestStays(
  days: { day: number; stops: PlanStop[] }[],
  areas: NamedArea[],
  { skipPlaceIds = new Set<string>() }: { skipPlaceIds?: Set<string> } = {},
): StaySuggestion[] {
  const cityDays = days
    .map((d) => {
      const places = d.stops.filter((s) => !skipPlaceIds.has(s.place.providerPlaceId)).map((s) => s.place);
      return { day: d.day, places, pts: places.map((p) => p.location) };
    })
    .filter((d) => d.pts.length > 0);
  if (cityDays.length === 0) return [];

  const groups: (typeof cityDays)[] = [];
  for (const d of cityDays) {
    const current = groups[groups.length - 1];
    const here = geometricMedian(d.pts);
    if (current && haversineM(geometricMedian(current.flatMap((x) => x.pts)), here) / 1000 <= SPLIT_BASE_KM) current.push(d);
    else groups.push([d]);
  }

  // Day trip days belong to the base of the day before (or the first base).
  const dayTripDays = days.filter((d) => !cityDays.some((c) => c.day === d.day) && d.stops.length > 0).map((d) => d.day);

  return groups.map((group, gi) => {
    const pts = group.flatMap((d) => d.pts);
    const center = geometricMedian(pts);
    const area = nearestArea(center, areas);
    const base = area && haversineM(center, area) < 2500 ? { lat: area.lat, lng: area.lng } : center;
    const avg = Math.round(pts.reduce((s, p) => s + estimateTravel(base, p).minutes, 0) / pts.length);
    const own = group.map((d) => d.day);
    const extra = dayTripDays.filter((t) => {
      const prev = cityDays.filter((c) => c.day < t).pop();
      return prev ? own.includes(prev.day) : gi === 0;
    });
    return {
      areaName: area?.name ?? nearestNamed(base, group.flatMap((d) => d.places)) ?? "City centre",
      center: base,
      avgTravelMin: avg,
      days: [...own, ...extra].sort((a, b) => a - b),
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

/** The area of the planned place closest to the base, for cities without a named-areas list. */
function nearestNamed(p: LatLng, places: { location: LatLng; area?: string }[]): string | undefined {
  const named = places.filter((x) => x.area);
  named.sort((a, b) => haversineM(p, a.location) - haversineM(p, b.location));
  return named[0]?.area;
}

function nearestArea(p: LatLng, areas: NamedArea[]): NamedArea | undefined {
  return [...areas].sort((a, b) => haversineM(p, a) - haversineM(p, b))[0];
}
