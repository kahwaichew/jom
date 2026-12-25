import "server-only";
import { enqueue } from "@/lib/jobs/queue";
import { reportError } from "@/lib/observability/report";
import { cityPoolStore } from "@/lib/store";
import { getSpotSuggester } from "./suggester";
import { cityKey, needsBuild } from "./types";

/**
 * Queues a build for cities whose spot pool is missing or stale, so the next
 * plan there starts sooner. Never throws.
 * Call only for trips the viewer owns (pools are read with the secret key).
 */
export async function refreshCityPools(cities: { city: string; country: string }[]): Promise<void> {
  const wanted = new Map(cities.map(({ city, country }) => [cityKey(city, country), { city, country }]));
  try {
    const pools = await cityPoolStore().getMany([...wanted.keys()]);
    const now = Date.now();
    const aiAvailable = Boolean(getSpotSuggester());
    for (const [key, ref] of wanted) if (needsBuild(pools.get(key) ?? null, now, { aiAvailable })) await enqueue("build-city-pool", ref);
  } catch (e) {
    console.error("[pools] refresh failed", e);
    reportError(e, { area: "load-pools" });
  }
}
