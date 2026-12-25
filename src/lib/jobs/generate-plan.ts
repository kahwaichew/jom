import { tripLegs } from "@/lib/domain/schemas";
import { getPlanWriter } from "@/lib/llm";
import { getTripPlanner } from "@/lib/llm/trip-agent";
import { resolveProvider } from "@/lib/maps/registry";
import type { PlanProgress, Place, Trip } from "@/lib/domain/schemas";
import { progressAt, stageOfStep } from "@/lib/trips/progress";
import { generatePlan, PlanningError } from "@/lib/planner/pipeline";
import type { Spot } from "@/lib/spots/types";
import { cityPoolStore, systemSavedStore, systemStores } from "@/lib/store";
import { ensureCityPool } from "./build-city-pool";
import { reportError } from "@/lib/observability/report";
import { type RunStep, runInline } from "@/lib/planner/agent/run-step";

/** Shown on every plan whose places nobody checked on a map (ADR 0038). */
const FROM_AI = "The AI chose these places from its own knowledge, and they were not checked on a map. Pins are approximate, and a place may have moved or closed: check it in your maps app before you go.";
const TOO_LONG = "Planning took too long, so we stopped it. Your plan was not used up. Trying again usually works.";
const GENERIC_FAILURE = "Something went wrong while planning. Your free plan was not used.";

/**
 * How long the in-process job gives itself. The server stops it at 300 s
 * without running another line, so it must finish, or fail and refund, before.
 */
export const IN_PROCESS_BUDGET_MS = 280_000;

/** Longest wait for a city's spot list. Past it, Claude plans from its own knowledge and map searches. */
const POOL_WAIT_MS = 100_000;

/** The in-process job ran out of time. */
export class PlanTimeoutError extends Error {
  constructor() {
    super("Planning took too long and was stopped.");
    this.name = "PlanTimeoutError";
  }
}

/** The job stopped without reporting: found by the trip page (ADR 0031). */
export class PlanStalledError extends Error {
  constructor(trip: Pick<Trip, "progress">) {
    super(`The plan job stopped without finishing (runner: ${trip.progress?.runner ?? "unknown"}, last stage: ${trip.progress?.stage ?? "unknown"}).`);
    this.name = "PlanStalledError";
  }
}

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
export async function runGeneratePlanJob(tripId: string, budgetMs = IN_PROCESS_BUDGET_MS): Promise<void> {
  const deadline = Date.now() + budgetMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
    const inputs = await gatherPlanInputs(tripId, "in-process");
    if (inputs) await writePlan(tripId, inputs, { runner: "in-process", deadline });
  };
  try {
    await Promise.race([
      work(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new PlanTimeoutError()), budgetMs);
      }),
    ]);
  } catch (e) {
    await failPlan(tripId, e);
  } finally {
    clearTimeout(timer);
  }
}

function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Not ready after ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * Step 1: the city spot pools and the traveller's saved places.
 * Returns null when there is nothing to do (trip gone, or already planned).
 * Missing pools or saved places are not fatal: the planner searches instead.
 */
export async function gatherPlanInputs(tripId: string, runner: PlanProgress["runner"]): Promise<PlanInputs | null> {
  const { trips } = systemStores();
  const trip = await trips.get(tripId);
  if (!trip || trip.status !== "generating") return null;
  // Inngest started late and this plan is already being made in-process (see rescueUnstarted).
  if (runner === "durable" && trip.progress?.runner === "in-process") return null;
  await trips.reportProgress(tripId, progressAt("places", runner));
  const log = logFor(tripId);
  const legs = tripLegs(trip.preferences);
  const spotPools = await Promise.all(
    legs.map(async (leg) => ({
      city: leg.city,
      country: leg.country,
      spots: await within(POOL_WAIT_MS, ensureCityPool(leg, { store: cityPoolStore() })).catch((e: unknown) => {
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
export async function writePlan(
  tripId: string,
  inputs: PlanInputs,
  { runner, runStep = runInline, deadline }: { runner: PlanProgress["runner"]; runStep?: RunStep; deadline?: number },
): Promise<void> {
  const { trips: repo, quota } = systemStores();
  const trip = await repo.get(tripId);
  if (!trip || trip.status !== "generating") return;

  const provider = resolveProvider(trip.preferences.country);
  const started = Date.now();
  const log = logFor(tripId);
  // Reports inside the step, so a replay of finished steps reports nothing and each retry does.
  const reportingStep: RunStep = (id, fn) =>
    runStep(id, async () => {
      await repo.reportProgress(tripId, progressAt(stageOfStep(id), runner));
      return fn();
    });
  let result;
  try {
    result = await generatePlan(
      {
        prefs: trip.preferences,
        spotPool: inputs.spotPools[0]?.spots ?? [],
        spotPools: inputs.spotPools,
        savedPlaces: inputs.savedPlaces,
      },
      { provider, writer: getPlanWriter(), tripPlanner: getTripPlanner(process.env, log), log, runStep: reportingStep, deadline },
    );
  } catch (e) {
    if (e instanceof PlanningError) return failPlan(tripId, e);
    throw e;
  }
  const { plan, usage } = result;
  const from = new Set(plan.days.flatMap((d) => d.stops.map((s) => s.place.provider)));
  if (from.has("ai")) plan.warnings.unshift(FROM_AI);
  if (from.has("mock")) plan.warnings.unshift("Demo mode: these are made-up sample places.");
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
  const message = error instanceof PlanningError ? error.message : error instanceof PlanTimeoutError || error instanceof PlanStalledError ? TOO_LONG : GENERIC_FAILURE;
  console.error(`[plan ${tripId}] failed`, error);
  // PlanningError is an expected, explained failure; anything else is a bug.
  if (!(error instanceof PlanningError)) reportError(error, { area: "generate-plan", ids: { tripId } });
  await repo.update(tripId, { status: "failed", error: message });
  await quota.refund(trip.ownerId, tripId);
}
