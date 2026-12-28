import type { Place } from "@/lib/domain/schemas";
import type { MapProvider } from "@/lib/maps/types";

const LOOKUPS_AT_ONCE = 5;

/** What the map knows about a place Claude named itself. */
export type NamedHit = { place: Place; hours?: string[] };

export const lookupKey = (name: string, city: string) => `${city}\u0000${name}`;

/** Looks up places Claude named itself. Without a name lookup (Amap, NAVER) they cannot be checked. */
export async function lookUp(named: { name: string; leg: { city: string; country: string } }[], provider: MapProvider) {
  const out = new Map<string, NamedHit>();
  if (!provider.findPlace) return out;
  const findPlace = provider.findPlace.bind(provider);
  const unique = [...new Map(named.map((n) => [lookupKey(n.name, n.leg.city), n])).values()];
  for (let i = 0; i < unique.length; i += LOOKUPS_AT_ONCE) {
    const batch = unique.slice(i, i + LOOKUPS_AT_ONCE);
    const hits = await Promise.all(batch.map((n) => findPlace(n.name, n.leg.city, n.leg.country).catch(() => null)));
    batch.forEach((n, j) => {
      const hit = hits[j];
      if (hit) out.set(lookupKey(n.name, n.leg.city), hit);
    });
  }
  return out;
}
