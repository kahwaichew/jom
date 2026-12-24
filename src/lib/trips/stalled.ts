import "server-only";
import type { Trip } from "@/lib/domain/schemas";
import { failPlan, PlanStalledError } from "@/lib/jobs/generate-plan";
import { systemStores } from "@/lib/store";
import { isStalled } from "./progress";

/**
 * Safety net for a plan whose job died without a word (the server was stopped,
 * or the job was never picked up): fails the trip and gives the plan back, so
 * nobody watches a loader that will never finish (ADR 0031). Runs when a trip
 * is read; the caller must already have checked the viewer may see it.
 */
export async function settleStalled(trip: Trip): Promise<Trip> {
  if (!isStalled(trip)) return trip;
  try {
    await failPlan(trip.id, new PlanStalledError(trip));
    return (await systemStores().trips.get(trip.id)) ?? trip;
  } catch (e) {
    // The page still opens; the next read tries again.
    console.error(`[plan ${trip.id}] could not settle a stalled plan`, e);
    return trip;
  }
}
