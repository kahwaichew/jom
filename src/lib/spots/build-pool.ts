import type { PlaceCategory } from "@/lib/domain/schemas";
import type { LlmUsage } from "@/lib/llm/types";
import type { MapProvider } from "@/lib/maps/types";
import type { SpotSuggester, SpotSuggestion } from "./suggester";
import type { Spot } from "./types";

/** Categories searched when the AI is unavailable or finds too little. Meals are chosen later, along each day's route. */
const SEARCH_CATEGORIES: PlaceCategory[] = ["sight", "museum", "park", "viewpoint", "play", "shopping"];
const NOT_A_SPOT: PlaceCategory[] = ["food", "cafe"];
const MIN_FROM_AI = 8;
const MAX_SPOTS = 40;
const LOOKUPS_AT_ONCE = 5;

export type BuildPoolDeps = {
  provider: MapProvider;
  suggester: SpotSuggester | null;
  log?: (step: string, detail?: unknown) => void;
};

/**
 * Builds a city's spot pool: the AI names famous spots and day trips, and the
 * map provider must find each one, or it is dropped (ADR 0011). When the AI is
 * unavailable, or too few of its names are found, map searches fill the pool.
 */
export async function buildSpotPool(
  { city, country }: { city: string; country: string },
  { provider, suggester, log = () => {} }: BuildPoolDeps,
): Promise<{ spots: Spot[]; usage: LlmUsage | null }> {
  const spots: Spot[] = [];
  const seen = new Set<string>();
  const add = (spot: Spot) => {
    const key = spot.place.providerPlaceId;
    if (seen.has(key) || NOT_A_SPOT.includes(spot.place.category)) return false;
    seen.add(key);
    spots.push(spot);
    return true;
  };

  let usage: LlmUsage | null = null;
  let suggestions: SpotSuggestion[] = [];
  if (suggester && provider.findPlace) {
    try {
      ({ spots: suggestions, usage } = await suggester.suggest({ city, country }));
      log("suggested", { count: suggestions.length, costUsd: usage.costUsd });
    } catch (e) {
      log("suggester failed, using map search only", e instanceof Error ? e.message : e);
    }
  }

  if (suggestions.length > 0 && provider.findPlace) {
    const findPlace = provider.findPlace.bind(provider);
    let dropped = 0;
    for (let i = 0; i < suggestions.length; i += LOOKUPS_AT_ONCE) {
      const batch = suggestions.slice(i, i + LOOKUPS_AT_ONCE);
      const found = await Promise.all(batch.map((s) => findPlace(s.name, city, country).catch(() => null)));
      batch.forEach((s, j) => {
        const hit = found[j];
        if (!hit) return void dropped++;
        const place = { ...hit.place, localName: hit.place.localName ?? s.localName };
        if (!add({ kind: s.kind, place, why: s.why, source: "ai", hours: hit.hours })) dropped++;
      });
    }
    log("verified", { kept: spots.length, dropped });
  }

  if (spots.length < MIN_FROM_AI) {
    const source = provider.id === "curated" ? "curated" : "search";
    const results = await Promise.all(
      SEARCH_CATEGORIES.map((category) => provider.searchPlaces({ city, country, category, limit: 8 }).catch(() => [])),
    );
    const found = results.flat().sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    for (const place of found) add({ kind: "spot", place, why: "", source });
    log("searched", { total: spots.length });
  }

  return { spots: spots.slice(0, MAX_SPOTS), usage };
}
