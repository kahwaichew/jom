import "server-only";
import { enqueue } from "@/lib/jobs/queue";
import { cityPoolStore } from "@/lib/store";
import { getSpotSuggester } from "./suggester";
import { type CityPhoto, type CityPool, cityKey, needsBuild } from "./types";
import { reportError } from "@/lib/observability/report";

type CityRef = { city: string; country: string };

/**
 * Loads the pools for some cities and queues a build for any that are missing
 * or stale, so older trips get their photo and spot list too. Never throws:
 * a page without pools still works, with drawn covers.
 * Call only for trips the viewer owns (pools are read with the secret key).
 */
export async function loadCityPools(cities: CityRef[]): Promise<{ get(ref: CityRef): CityPool | undefined }> {
  const keys = [...new Set(cities.map((c) => cityKey(c.city, c.country)))];
  let pools = new Map<string, CityPool>();
  try {
    pools = await cityPoolStore().getMany(keys);
  } catch (e) {
    console.error("[pools] load failed", e);
    reportError(e, { area: "load-pools" });
    return { get: () => undefined };
  }
  const now = Date.now();
  const aiAvailable = Boolean(getSpotSuggester());
  const queued = new Set<string>();
  for (const c of cities) {
    const key = cityKey(c.city, c.country);
    if (!queued.has(key) && needsBuild(pools.get(key) ?? null, now, { aiAvailable })) {
      queued.add(key);
      await enqueue("build-city-pool", { city: c.city, country: c.country });
    }
  }
  return { get: (ref) => pools.get(cityKey(ref.city, ref.country)) };
}

/** City photos for public pages. Only reads what is already there: a visitor never starts a paid pool build. */
export async function cityPhotos(cities: CityRef[]): Promise<{ get(ref: CityRef): CityPhoto | null }> {
  const pools = await cityPoolStore()
    .getMany([...new Set(cities.map((c) => cityKey(c.city, c.country)))])
    .catch((e: unknown) => {
      console.error("[pools] photos not loaded", e);
      return new Map<string, CityPool>();
    });
  return { get: (ref) => pools.get(cityKey(ref.city, ref.country))?.photo ?? null };
}
