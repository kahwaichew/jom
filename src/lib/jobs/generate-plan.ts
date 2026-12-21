import { tripLegs } from "@/lib/domain/schemas";
import { getPlanWriter } from "@/lib/llm";
import { getTripPlanner } from "@/lib/llm/trip-agent";
import { resolveProvider } from "@/lib/maps/registry";
import type { Place } from "@/lib/domain/schemas";
import { generatePlan, PlanningError } from "@/lib/planner/pipeline";
import type { Spot } from "@/lib/spots/types";
import { cityPoolStore, systemSavedStore, systemStores } from "@/lib/store";
import { ensureCityPool } from "./build-city-pool";
import { reportError } from "@/lib/observability/report";
import type { RunStep } from "@/lib/planner/agent/run-step";

const PROVIDER_NAMES = { google: "Google Maps", amap: "Amap", naver: "NAVER", curated: "Jom" } as const;
const GENERIC_FAILURE = "Something went wrong while planning. Your free plan was not used.";

/** What the planner needs besides the trip itself. Plain JSON, so a durable step can store it. */
export type PlanInputs = {
  spotPools: { city: string; country: string; spots: Spot[] }[];
  savedPlaces: Place[];
};

const logFor = (tripId: string) => (step: string, detail?: unknown) => console.info(`[plan ${tripId}] ${step}`, detail ?? "");

/**
 * Background job: generate the plan for one trip, in-process (used when the
 * durable runner is not set up). The durable runner calls the same steps
 * below one by one, so a crash or timeout resumes at the step that failed
 * instead of losing the plan (ADR 0019).
 */
export async function runGeneratePlanJob(tripId: string): Promise<void> {
  try {
    const inputs = await gatherPlanInputs(tripId);
    if (inputs) await writePlan(tripId, inputs);
  } catch (e) {
    await failPlan(tripId, e);
  }
}

/**
 * Step 1: the city spot pools and the traveller's saved places.
 * Returns null when there is nothing to do (trip gone, or already planned).
 * Missing pools or saved places are not fatal: the planner searches instead.
 */
export async function gatherPlanInputs(tripId: string): Promise<PlanInputs | null> {
  const { trips } = systemStores();
  const trip = await trips.get(tripId);
  if (!trip || trip.status !== "generating") return null;
  const log = logFor(tripId);
  const legs = tripLegs(trip.preferences);
  const spotPools = await Promise.all(
    legs.map(async (leg) => ({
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
      legs.map((leg) =>
        saved.forCity(trip.ownerId, leg.city, leg.country).catch((e: unknown) => {
          log("saved places unavailable", { city: leg.city, error: e instanceof Error ? e.message : e });
          return [];
        }),
      ),
    )
  ).flatMap((list) => list.map((s) => s.place));
  log("saved places", { count: savedPlaces.length });
  return { spotPools, savedPlaces };
}

/**
 * Step 2: Claude plans the trip and it is saved. Idempotent: a trip that is
 * no longer generating is left alone, so a retry never plans (or bills) twice.
 * An explained PlanningError (city not found and the like) fails the trip
 * here; anything else is thrown so the runner can retry it.
 *
 * With `runStep` (the durable runner), every map call and every turn of the
 * planning agent is its own step (ADR 0021): a crash resumes at the turn it
 * was on. Without it, everything runs in this call.
 */
export async function writePlan(tripId: string, inputs: PlanInputs, runStep?: RunStep): Promise<void> {
  const { trips: repo, quota } = systemStores();
  const trip = await repo.get(tripId);
  if (!trip || trip.status !== "generating") return;

  const { provider, wanted, usingFallback } = resolveProvider(trip.preferences.country);
  const started = Date.now();
  const log = logFor(tripId);
  let result;
  try {
    result = await generatePlan(
      {
        prefs: trip.preferences,
        spotPool: inputs.spotPools[0]?.spots ?? [],
        spotPools: inputs.spotPools,
        savedPlaces: inputs.savedPlaces,
      },
      { provider, writer: getPlanWriter(), tripPlanner: getTripPlanner(process.env, log), log, runStep },
    );
  } catch (e) {
    if (e instanceof PlanningError) return failPlan(tripId, e);
    throw e;
  }
  const { plan, usage } = result;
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
}

/**
 * When planning failed for good: mark the trip failed and refund the reserved
 * plan (no charge on failure). Safe to call twice: a trip that is no longer
 * generating is left alone.
 */
export async function failPlan(tripId: string, error: unknown): Promise<void> {
  const { trips: repo, quota } = systemStores();
  const trip = await repo.get(tripId);
  if (!trip || trip.status !== "generating") return;
  const message = error instanceof PlanningError ? error.message : GENERIC_FAILURE;
  console.error(`[plan ${tripId}] failed`, error);
  // PlanningError is an expected, explained failure; anything else is a bug.
  if (!(error instanceof PlanningError)) reportError(error, { area: "generate-plan", ids: { tripId } });
  await repo.update(tripId, { status: "failed", error: message });
  await quota.refund(trip.ownerId, tripId);
}
