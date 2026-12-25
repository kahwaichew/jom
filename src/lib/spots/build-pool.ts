import type { PlaceCategory } from "@/lib/domain/schemas";
import type { LlmUsage } from "@/lib/llm/types";
import type { FoundPlace, MapProvider } from "@/lib/maps/types";
import type { SpotSuggester, SpotSuggestion } from "./suggester";
import { haversineM } from "@/lib/maps/geo";
import { aiPlace } from "@/lib/maps/providers/ai";
import type { Spot } from "./types";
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
/** Without a map to check it, a spot this far from the others is a wrong position, not a day trip. */
const MAX_STRAY_M = 300_000;

export type BuildPoolDeps = {
  provider: MapProvider;
  suggester: SpotSuggester | null;
  log?: (step: string, detail?: unknown) => void;
};

/**
 * Builds a city's spot pool: the AI names famous spots, day trips and places to eat, and the
 * map provider must find each one, or it is dropped (ADR 0011). When the AI is
 * unavailable, or too few of its names are found, map searches fill the pool.
 * Where Claude is the only source of places, it gives the positions too (ADR 0038).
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
  const aiOnly = provider.id === "ai";
  if (suggester && provider.findPlace) {
    try {
      ({ spots: suggestions, usage } = await suggester.suggest({ city, country, locate: aiOnly }));
      log("suggested", { count: suggestions.length, costUsd: usage.costUsd });
    } catch (e) {
      log("suggester failed, using map search only", e instanceof Error ? e.message : e);
      reportError(e, { area: "spot-suggester", ids: { city, country } });
    }
  }

  if (suggestions.length > 0 && provider.findPlace) {
    const located = aiOnly ? locatedByAi(suggestions, { city, country }) : null;
    const findPlace = provider.findPlace.bind(provider);
    let dropped = 0;
    for (let i = 0; i < suggestions.length; i += LOOKUPS_AT_ONCE) {
      const batch = suggestions.slice(i, i + LOOKUPS_AT_ONCE);
      const found = await Promise.all(batch.map((s) => (located ? (located.get(s) ?? null) : findPlace(s.name, city, country).catch(() => null))));
      batch.forEach((s, j) => {
        const hit = found[j];
        if (!hit) return void dropped++;
        const visitMin = clampVisit(s.visitMinutes, s.length);
        const tags = [...hit.place.tags, ...(s.length === "full_day" ? ["full-day"] : s.length === "half_day" ? ["half-day"] : [])];
        const place = { ...hit.place, localName: hit.place.localName ?? s.localName, durationMin: visitMin, tags };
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

/** The AI's own positions, without any that sit nowhere near the rest of its list. */
function locatedByAi(suggestions: SpotSuggestion[], where: { city: string; country: string }): Map<SpotSuggestion, FoundPlace> {
  const placed = suggestions.flatMap((s) => {
    const place = s.lat === undefined || s.lng === undefined ? null : aiPlace(where, { ...s, lat: s.lat, lng: s.lng });
    return place ? [{ s, place }] : [];
  });
  if (placed.length === 0) return new Map();
  const middle = (ns: number[]) => ns.sort((a, b) => a - b)[Math.floor(ns.length / 2)];
  const centre = { lat: middle(placed.map((p) => p.place.location.lat)), lng: middle(placed.map((p) => p.place.location.lng)) };
  return new Map(placed.filter((p) => haversineM(centre, p.place.location) <= MAX_STRAY_M).map((p) => [p.s, { place: p.place }]));
}

/** Keeps the AI's visit length sane and consistent with its own day-length label. */
export function clampVisit(minutes: number, length: SpotSuggestion["length"]): number {
  const [lo, hi] = length === "full_day" ? [300, 600] : length === "half_day" ? [150, 300] : [20, 180];
  return Math.round(Math.min(hi, Math.max(lo, Number.isFinite(minutes) ? minutes : lo)));
}
