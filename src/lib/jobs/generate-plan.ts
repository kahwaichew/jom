import { tripLegs } from "@/lib/domain/schemas";
import { getPlanWriter } from "@/lib/llm";
import { getTripPlanner } from "@/lib/llm/trip-planner";
import { resolveProvider } from "@/lib/maps/registry";
import { generatePlan, PlanningError } from "@/lib/planner/pipeline";
import { cityPoolStore, systemSavedStore, systemStores } from "@/lib/store";
import { ensureCityPool } from "./build-city-pool";
import { reportError } from "@/lib/observability/report";

const PROVIDER_NAMES = { google: "Google Maps", amap: "Amap", naver: "NAVER", curated: "Jom" } as const;

/**
 * Background job: generate the plan for one trip.
 * Idempotent: a trip that is already ready is left alone, so a retry is safe.
 * On failure the reserved plan is refunded (no charge on failure).
 */
export async function runGeneratePlanJob(tripId: string): Promise<void> {
  const { trips: repo, quota } = systemStores();
  const trip = await repo.get(tripId);
  if (!trip || trip.status === "ready") return;

  const { provider, wanted, usingFallback } = resolveProvider(trip.preferences.country);
  const started = Date.now();
  try {
    const log = (step: string, detail?: unknown) => console.info(`[plan ${tripId}] ${step}`, detail ?? "");
    // Pools are shared per city; a missing table or failed build just means no pool for that city.
    const spotPools = await Promise.all(
      tripLegs(trip.preferences).map(async (leg) => ({
        city: leg.city,
        country: leg.country,
        spots: await ensureCityPool(leg, { store: cityPoolStore() }).catch((e: unknown) => {
          log("pool unavailable", { city: leg.city, error: e instanceof Error ? e.message : e });
          return [];
        }),
      })),
    );
    // The traveller's saved places in the trip's cities must be in the plan.
    const saved = systemSavedStore();
    const savedPlaces = (
      await Promise.all(
        tripLegs(trip.preferences).map((leg) =>
          saved.forCity(trip.ownerId, leg.city, leg.country).catch((e: unknown) => {
            log("saved places unavailable", { city: leg.city, error: e instanceof Error ? e.message : e });
            return [];
          }),
        ),
      )
    ).flatMap((list) => list.map((s) => s.place));
    log("saved places", { count: savedPlaces.length });
    const { plan, usage } = await generatePlan(
      { prefs: trip.preferences, spotPool: spotPools[0].spots, spotPools, savedPlaces },
      {
        provider,
        writer: getPlanWriter(),
        tripPlanner: getTripPlanner(),
        log,
      },
    );
    if (usingFallback) {
      plan.warnings.unshift(`Live ${PROVIDER_NAMES[wanted]} search isn't connected yet, so this plan uses Jom's hand-picked starter list for ${trip.preferences.city}.`);
    }
    await repo.update(tripId, {
      status: "ready",
      plan,
      error: null,
      usage: { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, costUsd: usage.costUsd },
    });
    await quota.record(trip.ownerId, tripId, usage).catch((e) => console.error(`[plan ${tripId}] usage log failed`, e));
    console.info(`[plan ${tripId}] done in ${Date.now() - started} ms, US$${usage.costUsd.toFixed(5)}`);
  } catch (e) {
    const message = e instanceof PlanningError ? e.message : "Something went wrong while planning. Your free plan was not used.";
    console.error(`[plan ${tripId}] failed`, e);
    // PlanningError is an expected, explained failure (city not found and the like); anything else is a bug.
    if (!(e instanceof PlanningError)) reportError(e, { area: "generate-plan", ids: { tripId } });
    await repo.update(tripId, { status: "failed", error: message });
    await quota.refund(trip.ownerId, tripId);
  }
}
