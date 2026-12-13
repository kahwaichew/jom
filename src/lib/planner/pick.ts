import type { PlaceCategory, TripPreferences } from "@/lib/domain/schemas";
import type { Spot } from "@/lib/spots/types";
import type { TripNeeds } from "./needs";
import { passesFilters, scorePlace } from "./rank";

/** How many day trips fit: none on short trips, then about one per three days, at most two. */
export function dayTripSlots(prefs: TripPreferences): number {
  const gentle = prefs.elders > 0 || prefs.infants > 0;
  const minDays = gentle ? 4 : 3;
  if (prefs.days < minDays) return 0;
  return Math.min(2, Math.floor(prefs.days / 3));
}

/** Spots the traveller could go to at all: within budget and fit for the party. */
export function eligibleSpots(pool: Spot[], prefs: TripPreferences, needs: TripNeeds): Spot[] {
  return pool.filter((s) => passesFilters(s.place, prefs) && !needs.avoid.includes(s.place.category));
}

/** Famous (AI-named, map-verified) spots get a lift over plain search results. */
export function spotScore(s: Spot, prefs: TripPreferences): number {
  return scorePlace(s.place, prefs) + (s.source === "ai" ? 6 : 0);
}

/**
 * Picks the trip's spots from the city pool by code, used when the AI picker
 * is unavailable and to top up its choice. Day trips first (they take whole
 * days), then each focus category's share, then the best of the rest.
 */
export function pickSpotsByScore(
  pool: Spot[],
  prefs: TripPreferences,
  needs: TripNeeds,
  alreadyPicked: Spot[] = [],
  /** City spots wanted; defaults to a full schedule for the days not spent on day trips. */
  citySlots?: number,
): Spot[] {
  const picked = [...alreadyPicked];
  const taken = new Set(picked.map((s) => s.place.providerPlaceId));
  const ranked = eligibleSpots(pool, prefs, needs)
    .filter((s) => !taken.has(s.place.providerPlaceId))
    .sort((a, b) => spotScore(b, prefs) - spotScore(a, prefs));
  const take = (s: Spot) => {
    taken.add(s.place.providerPlaceId);
    picked.push(s);
  };

  const dayTrips = picked.filter((s) => s.kind === "day_trip").length;
  ranked.filter((s) => s.kind === "day_trip").slice(0, Math.max(0, dayTripSlots(prefs) - dayTrips)).forEach(take);

  const visitsWanted = () => citySlots ?? needs.visitsPerDay * Math.max(1, prefs.days - picked.filter((s) => s.kind === "day_trip").length);
  const cityVisits = () => picked.filter((s) => s.kind === "spot").length;
  const citySpots = ranked.filter((s) => s.kind === "spot");
  for (const [cat, n] of Object.entries(needs.categoryQuota) as [PlaceCategory, number][]) {
    const have = picked.filter((s) => s.kind === "spot" && s.place.category === cat).length;
    citySpots
      .filter((s) => s.place.category === cat && !taken.has(s.place.providerPlaceId))
      .slice(0, Math.max(0, n - have))
      .forEach((s) => cityVisits() < visitsWanted() && take(s));
  }
  for (const s of citySpots) {
    if (cityVisits() >= visitsWanted()) break;
    if (!taken.has(s.place.providerPlaceId)) take(s);
  }
  return picked;
}
