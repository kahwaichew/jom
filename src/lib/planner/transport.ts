import type { Budget, LatLng } from "@/lib/domain/schemas";
import { estimateTravel, haversineM, type TravelEstimate } from "@/lib/maps/geo";

/**
 * How well a traveller can get around by public transport.
 * - good: dense metro or rail that reaches most sights (Tokyo, Seoul, Singapore).
 * - partial: a useful metro or rail line, but many sights need a car (Kuala Lumpur, Bangkok).
 * - poor: little a visitor can rely on (most of Sabah, Bali): use taxis or ride-hailing.
 * Rough, hand-kept lists; unknown places default to partial in capitals and big
 * cities listed below, poor elsewhere.
 */
export type TransitLevel = "good" | "partial" | "poor";

const GOOD_COUNTRIES = new Set(["JP", "KR", "SG", "HK", "TW", "CN", "MO", "GB", "FR", "DE", "NL", "BE", "CH", "AT", "ES", "IT", "CZ", "DK", "SE", "NO", "FI"]);
/** Big cities with a usable metro or rail system, in countries not listed above. */
const PARTIAL_CITIES: Record<string, string[]> = {
  MY: ["kuala lumpur", "kl", "petaling jaya"],
  TH: ["bangkok"],
  VN: ["hanoi", "ho chi minh city", "saigon"],
  ID: ["jakarta"],
  PH: ["manila", "metro manila"],
  IN: ["delhi", "new delhi", "mumbai", "bangalore", "bengaluru", "kolkata", "chennai"],
  AE: ["dubai"],
  TR: ["istanbul"],
  US: ["new york", "new york city", "nyc", "washington", "chicago", "boston", "san francisco"],
  AU: ["sydney", "melbourne"],
  CA: ["toronto", "montreal", "vancouver"],
};
/** Places in "good" countries where visitors still need a car. */
const POOR_IN_GOOD: Record<string, string[]> = {
  JP: ["okinawa", "naha", "ishigaki", "hokkaido"],
  KR: ["jeju", "jeju-si", "jeju island"],
};

export function transitLevel(city: string, country: string): TransitLevel {
  const c = city.trim().toLowerCase();
  const cc = country.toUpperCase();
  if (POOR_IN_GOOD[cc]?.includes(c)) return "poor";
  if (GOOD_COUNTRIES.has(cc)) return "good";
  if (PARTIAL_CITIES[cc]?.includes(c)) return "partial";
  return "poor";
}

/**
 * How to get between two stops. Short hops are walked. Otherwise public
 * transport is suggested only where it really works: never in poor-transit
 * places, even on a low budget, and in partial ones only for low and mid
 * budgets and trips a train or bus covers well (under ~12 km).
 */
export function travelBetween(
  a: LatLng,
  b: LatLng,
  opts: { slow?: boolean; level: TransitLevel; budget: Budget },
): TravelEstimate {
  const est = estimateTravel(a, b, { slow: opts.slow });
  if (est.mode === "walk") return est;
  const useTransit =
    opts.level === "good" ? opts.budget !== "high" || haversineM(a, b) > 4000 : opts.level === "partial" && opts.budget !== "high" && est.meters < 12_000;
  if (useTransit) return est;
  // Taxi or ride-hailing: 5 minutes to get a car, then about 24 km/h in city
  // traffic, or about 60 km/h on longer out-of-town roads.
  const kmh = est.meters > 25_000 ? 60 : 24;
  return { meters: est.meters, mode: "taxi", minutes: Math.round(5 + (est.meters / 1000 / kmh) * 60) };
}
