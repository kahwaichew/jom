import type { PlanProgress, PlanStage, Trip } from "@/lib/domain/schemas";

/** What the plan job is doing during a step, for the loading screen. Step ids are the durable steps of ADR 0021. */
export function stageOfStep(stepId: string): PlanStage {
  if (stepId === "agent-input" || stepId === "agent-turn-1") return "planning";
  if (stepId.startsWith("agent-")) return "checking";
  if (stepId === "verify-places") return "finishing";
  return "places";
}

export const progressAt = (stage: PlanStage, runner: PlanProgress["runner"], now = new Date()): PlanProgress => ({ stage, runner, updatedAt: now.toISOString() });

/**
 * How long a plan job may go without reporting before it counts as dead.
 * - In-process: the server stops the job at 300 s, so nothing is alive after that.
 * - Durable: a step reports as it starts and may take 300 s; then a retry waits up to a few minutes.
 * - No progress on the trip (made before progress existed, or migration 20261229
 *   not run): only the trip's age is known, so allow for every retry.
 */
export const SILENT_MS = { "in-process": 6 * 60_000, durable: 10 * 60_000, unknown: 20 * 60_000 } as const;
/** No plan takes this long, whatever it reports. */
export const MAX_PLANNING_MS = 40 * 60_000;

/** True when a trip says "generating" but nothing can still be working on it. */
export function isStalled(trip: Pick<Trip, "status" | "createdAt" | "progress">, now = Date.now()): boolean {
  if (trip.status !== "generating") return false;
  const age = now - Date.parse(trip.createdAt);
  if (age > MAX_PLANNING_MS) return true;
  const { progress } = trip;
  if (!progress) return age > SILENT_MS.unknown;
  return now - Date.parse(progress.updatedAt) > SILENT_MS[progress.runner];
}
