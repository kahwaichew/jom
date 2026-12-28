import type { PlaceCategory } from "@/lib/domain/schemas";
import type { LlmUsage } from "@/lib/llm/types";
import type { MapProvider } from "@/lib/maps/types";
import type { SpotSuggester, SpotSuggestion } from "./suggester";
import type { Spot } from "./types";
import { withEnglishName } from "@/lib/maps/chinese-names";
import { reportError } from "@/lib/observability/report";

/**
 * Categories searched when the AI is unavailable or finds too little. Ordinary
 * restaurants are left out: meals are found along each day's route. Famous
 * places to eat come from the AI list.
 */
const SEARCH_CATEGORIES: PlaceCategory[] = ["sight", "museum", "park", "viewpoint", "play", "shopping"];
const MIN_FROM_AI = 8;
const MAX_SPOTS = 40;
const LOOKUPS_AT_ONCE = 5;

export type BuildPoolDeps = {
  provider: MapProvider;
  suggester: SpotSuggester | null;
  log?: (step: string, detail?: unknown) => void;
};

/**
 * Builds a city's spot pool: the AI names famous spots, day trips and places to eat, and the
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
    if (seen.has(key)) return false;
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
      reportError(e, { area: "spot-suggester", ids: { city, country } });
    }
  }

  if (suggestions.length > 0 && provider.findPlace) {
    const findPlace = provider.findPlace.bind(provider);
    let dropped = 0;
    for (let i = 0; i < suggestions.length; i += LOOKUPS_AT_ONCE) {
      const batch = suggestions.slice(i, i + LOOKUPS_AT_ONCE);
      const found = await Promise.all(batch.map((s) => findPlace(provider.id === "amap" ? (s.localName ?? s.name) : s.name, city, country).catch(() => null)));
      batch.forEach((s, j) => {
        const hit = found[j];
        if (!hit) return void dropped++;
        const visitMin = clampVisit(s.visitMinutes, s.length);
        const tags = [...hit.place.tags, ...(s.length === "full_day" ? ["full-day"] : s.length === "half_day" ? ["half-day"] : [])];
        const named = withEnglishName(hit.place, s.name);
        const place = { ...named, localName: named.localName ?? s.localName, durationMin: visitMin, tags };
        const spot: Spot = { kind: s.kind, place, why: s.why, source: "ai", hours: hit.hours, visitMin, length: s.length, bestTime: s.bestTime, pairsWith: s.pairsWith.slice(0, 3) };
        if (!add(spot)) dropped++;
      });
    }
    log("verified", { kept: spots.length, dropped });
  }

  if (spots.length < MIN_FROM_AI) {
    const results = await Promise.all(
      SEARCH_CATEGORIES.map((category) => provider.searchPlaces({ city, country, category, limit: 8 }).catch(() => [])),
    );
    const found = results.flat().sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    for (const place of found) add({ kind: "spot", place, why: "", source: "search" });
    log("searched", { total: spots.length });
  }

  return { spots: spots.slice(0, MAX_SPOTS), usage };
}

/** Keeps the AI's visit length sane and consistent with its own day-length label. */
export function clampVisit(minutes: number, length: SpotSuggestion["length"]): number {
  const [lo, hi] = length === "full_day" ? [300, 600] : length === "half_day" ? [150, 300] : [20, 180];
  return Math.round(Math.min(hi, Math.max(lo, Number.isFinite(minutes) ? minutes : lo)));
}
