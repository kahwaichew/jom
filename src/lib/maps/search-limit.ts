import type { MapProvider } from "./types";

/** The map answers no more searches today: Jom's own daily limit is used up (ADR 0041). */
export class SearchLimitError extends Error {
  constructor() {
    super("The daily limit on map searches is used up.");
    this.name = "SearchLimitError";
  }
}

/** Shown to the traveller, followed by what it means for what they were doing. */
export const SEARCH_LIMIT = "Jom has used up its map searches for today";

/**
 * The last quarter of the day's searches is kept for plans already being made,
 * so one that has started can normally finish.
 */
const KEPT_FOR_STARTED = 0.25;

type Limited = Pick<MapProvider, "searchesLeft">;

/** May a new plan, or a city's spot list nobody is waiting for, start now? Always yes on a map without a limit. */
export async function roomForNewPlan(provider: Limited | null): Promise<boolean> {
  const day = await provider?.searchesLeft?.();
  return !day || day.left > Math.floor(day.limit * KEPT_FOR_STARTED);
}

/** Not a single search left today. */
export async function outOfSearches(provider: Limited | null): Promise<boolean> {
  const day = await provider?.searchesLeft?.();
  return day !== undefined && day.left <= 0;
}
