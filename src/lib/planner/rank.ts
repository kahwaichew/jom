import type { Budget, Place, TripPreferences } from "@/lib/domain/schemas";
import { haversineM } from "@/lib/maps/geo";

const MAX_PRICE: Record<Budget, number> = { low: 1, mid: 3, high: 4 };

/** Hard filters: drop places that break the traveller's constraints. */
export function passesFilters(place: Place, prefs: TripPreferences): boolean {
  if (place.priceLevel !== undefined && place.priceLevel > MAX_PRICE[prefs.budget]) return false;
  if (prefs.infants > 0 && place.category === "nightlife") return false;
  if ((prefs.elders > 0 || prefs.infants > 0) && place.tags.includes("full-day") && prefs.days < 3) return false;
  return true;
}

/**
 * Soft score used to pick between candidates. Rating and review volume first,
 * then fit for the party. Deterministic, so tests and evals are stable.
 */
export function scorePlace(place: Place, prefs: TripPreferences): number {
  let s = (place.rating ?? 3.8) * 10;
  if (place.reviewCount) s += Math.min(8, Math.log10(place.reviewCount + 1) * 2);
  if (place.provider === "curated") s += 2; // hand-checked
  if (prefs.elders > 0 && place.tags.includes("elder-friendly")) s += 4;
  if (prefs.infants > 0 && (place.tags.includes("kids") || place.tags.includes("kid-friendly"))) s += 4;
  if (prefs.focus.includes("photo") && place.tags.includes("photo")) s += 3;
  if (prefs.focus.includes("night") && place.tags.includes("night")) s += 2;
  if (prefs.budget === "low" && (place.tags.includes("free") || place.tags.includes("cheap"))) s += 3;
  return s;
}

/** Same place from two sources: within 80 m and a similar name. */
export function isSamePlace(a: Place, b: Place): boolean {
  if (a.provider === b.provider && a.providerPlaceId === b.providerPlaceId) return true;
  if (haversineM(a.location, b.location) > 80) return false;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9一-鿿]/g, "");
  const an = norm(a.name);
  const bn = norm(b.name);
  return an.includes(bn) || bn.includes(an) || (!!a.localName && a.localName === b.localName);
}

export function dedupe(places: Place[]): Place[] {
  const out: Place[] = [];
  for (const p of places) if (!out.some((q) => isSamePlace(p, q))) out.push(p);
  return out;
}
