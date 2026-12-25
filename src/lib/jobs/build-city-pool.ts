import { resolveProvider } from "@/lib/maps/registry";
import { buildSpotPool } from "@/lib/spots/build-pool";
import { claimBuild, type CityPoolStore } from "@/lib/spots/store";
import { getSpotSuggester } from "@/lib/spots/suggester";
import { cityKey } from "@/lib/spots/types";
import { reportError } from "@/lib/observability/report";

type Env = Partial<Record<string, string | undefined>>;

/**
 * Background job: build (or refresh) one city's spot pool.
 * Safe to call often: it does nothing while a fresh pool exists or another
 * build is running. The AI cost is Jom's, not the traveller's: one pool
 * serves every trip to that city for 30 days.
 */
export async function runBuildCityPoolJob(
  { city, country }: { city: string; country: string },
  { store, env = process.env, now = () => new Date() }: { store: CityPoolStore; env?: Env; now?: () => Date },
): Promise<void> {
  const key = cityKey(city, country);
  const suggester = getSpotSuggester(env);
  if (!(await claimBuild(store, key, city, country, now(), { aiAvailable: Boolean(suggester) }))) return;
  const log = (step: string, detail?: unknown) => console.info(`[pool ${key}] ${step}`, detail ?? "");

  const previous = await store.get(key);
  try {
    const { provider } = resolveProvider(country, env);
    const { spots, usage } = await buildSpotPool({ city, country }, { provider, suggester, log });
    if (usage) log("ai cost", `US$${usage.costUsd.toFixed(5)}`);
    await store.save({ cityKey: key, city, country, status: spots.length > 0 ? "ready" : "failed", spots, updatedAt: now().toISOString() });
    log("done", { spots: spots.length });
  } catch (e) {
    console.error(`[pool ${key}] failed`, e);
    reportError(e, { area: "build-city-pool", ids: { cityKey: key } });
    await store.save({ cityKey: key, city, country, status: "failed", spots: previous?.spots ?? [], updatedAt: now().toISOString() });
  }
}

/**
 * The city's spots for a plan: builds the pool if needed, or waits for a build
 * already running (up to `waitMs`). Returns what is there, possibly nothing;
 * the planner then searches by category instead.
 */
export async function ensureCityPool(
  { city, country }: { city: string; country: string },
  { store, env = process.env, waitMs = 90_000, pollMs = 2_000 }: { store: CityPoolStore; env?: Env; waitMs?: number; pollMs?: number },
) {
  const key = cityKey(city, country);
  await runBuildCityPoolJob({ city, country }, { store, env });
  const deadline = Date.now() + waitMs;
  let pool = await store.get(key);
  while (pool?.status === "building" && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, pollMs));
    pool = await store.get(key);
  }
  return pool?.spots ?? [];
}
