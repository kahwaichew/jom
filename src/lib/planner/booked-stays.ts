import type { BookedStay, LatLng, Place, StaySuggestion } from "@/lib/domain/schemas";
import type { MapProvider } from "@/lib/maps/types";
import { haversineM } from "@/lib/maps/geo";
import { fold } from "@/lib/plan-notes";

/** The trip days whose nights a booked stay covers (check-in day up to the day before check-out). */
export function stayNights(stay: Pick<BookedStay, "checkIn" | "checkOut">, dates: string[]): number[] {
  return dates.flatMap((d, i) => (d >= stay.checkIn && d < stay.checkOut ? [i + 1] : []));
}

/** The days a booked stay touches: its nights plus the check-out day, within the trip. */
export function stayDays(stay: Pick<BookedStay, "checkIn" | "checkOut">, dates: string[]): number[] {
  return dates.flatMap((d, i) => (d >= stay.checkIn && d <= stay.checkOut ? [i + 1] : []));
}

/** A booked hotel as a place on the map, for check-in and check-out stops. */
export function stayPlace(name: string, location: LatLng, provider: Place["provider"]): Place {
  return { provider, providerPlaceId: `stay:${fold(name)}`, name, category: "sight", location, tags: ["stay"] };
}

/** Finds the booked hotel a stop names: exact name first, then either name containing the other. */
export function matchStay<T extends { name: string }>(name: string, stays: T[]): T | undefined {
  const n = fold(name);
  return stays.find((s) => fold(s.name) === n) ?? stays.find((s) => n.includes(fold(s.name)) || fold(s.name).includes(n));
}

/** Farther than this from the city of its nights, a hotel found by name alone is another one with that name. */
const OTHER_HOTEL_M = 300_000;

/** Where a booked hotel is. Null when the map does not have it: no pin is better than another branch's. */
export async function locateHotel(name: string, at: { city: string; country: string; center?: LatLng }, provider: MapProvider): Promise<LatLng | null> {
  if (provider.findStay) return provider.findStay(name, at.city, at.country).catch(() => null);
  const near = (p: LatLng | null) => (p && at.center && haversineM(p, at.center) > OTHER_HOTEL_M ? null : p);
  const found = near(await provider.geocode(name, at.country).catch(() => null));
  return found ?? (at.center ? near(await provider.geocode(`${name}, ${at.city}`, at.country).catch(() => null)) : null);
}

/** Places each booked stay on the map. The location is null for a hotel the map can't find. */
export async function locateStays<T extends BookedStay>(
  stays: T[],
  cityOf: (stay: T) => { city: string; country: string; center?: LatLng },
  provider: MapProvider,
): Promise<(T & { location: LatLng | null })[]> {
  return Promise.all(stays.map(async (s) => ({ ...s, location: await locateHotel(s.name, cityOf(s), provider) })));
}

/** Booked stays already in a plan, as hotels: name and position. */
export function bookedInPlan(stays: StaySuggestion[]): { name: string; location: LatLng; nights: number[] }[] {
  return stays.filter((s) => s.booked).map((s) => ({ name: s.areaName, location: s.center, nights: s.days }));
}

const providerIds = new Set<Place["provider"]>(["google", "amap", "naver", "curated", "mock"]);
export const placeProvider = (id: string): Place["provider"] => (providerIds.has(id as Place["provider"]) ? (id as Place["provider"]) : "mock");
