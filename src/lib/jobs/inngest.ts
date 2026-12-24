import { eventType, Inngest } from "inngest";
import { z } from "zod";
import { cityPoolStore, systemStores } from "@/lib/store";
import type { RunStep } from "@/lib/planner/agent/run-step";
import { runBuildCityPoolJob } from "./build-city-pool";
import { applyEdit, editPlanDeps, failEdit } from "./edit-plan";
import { failPlan, gatherPlanInputs, type PlanInputs, writePlan } from "./generate-plan";

/**
 * Durable background jobs on Inngest (ADR 0019). Inngest stores each event,
 * calls /api/inngest to run the function, keeps every finished step's result,
 * and retries a step that crashed or timed out. Only when retries run out does
 * onFailure mark the trip failed and refund the plan.
 *
 * Callers never import this file: they use enqueue() in queue.ts.
 */
export const inngest = new Inngest({ id: "jom" });

export const planRequested = eventType("jom/plan.requested", { schema: z.object({ tripId: z.string() }) });
export const editRequested = eventType("jom/edit.requested", { schema: z.object({ tripId: z.string(), editId: z.string() }) });
export const cityPoolRequested = eventType("jom/city-pool.requested", {
  schema: z.object({ city: z.string(), country: z.string() }),
});

/** Turns the JSON error Inngest hands onFailure back into an Error for logs and Sentry. */
function asError(error: { name?: string; message?: string } | undefined) {
  const e = new Error(error?.message ?? "Background job failed");
  e.name = error?.name ?? "Error";
  return e;
}

export const generatePlanFn = inngest.createFunction(
  {
    id: "generate-plan",
    triggers: [planRequested],
    // Each retry of an agent turn is a fresh Claude call, so keep this small.
    retries: 2,
    // One run per trip, even if the event were sent twice.
    idempotency: "event.data.tripId",
    onFailure: async ({ event, error }) => {
      await failPlan(event.data.event.data.tripId as string, asError(error));
    },
  },
  async ({ event, step }) => {
    const { tripId } = event.data;
    // Step 1 is saved once done, so a retry of a later step does not rebuild pools.
    const inputs = (await step.run("gather-places", () => gatherPlanInputs(tripId, "durable"))) as PlanInputs | null;
    if (!inputs) return { skipped: true };
    // The planner runs here, not inside one big step: its map calls and each of the
    // planning agent's turns are steps of their own (find-city, gather-map,
    // agent-turn-N, agent-tools-N, verify-places; ADR 0021). Code between steps
    // runs again on every replay, so it only reads the trip and does pure work.
    // Step results come back as stored JSON; the planner only returns plain JSON from steps.
    const runStep: RunStep = <T,>(id: string, fn: () => Promise<T>) => step.run(id, fn) as unknown as Promise<T>;
    await writePlan(tripId, inputs, { runner: "durable", runStep });
    return { tripId };
  },
);

export const editPlanFn = inngest.createFunction(
  {
    id: "edit-plan",
    triggers: [editRequested],
    retries: 2,
    idempotency: "event.data.editId",
    onFailure: async ({ event, error }) => {
      const { tripId, editId } = event.data.event.data as { tripId: string; editId: string };
      await failEdit(tripId, editId, asError(error), systemStores());
    },
  },
  async ({ event, step }) => {
    const { tripId, editId } = event.data;
    await step.run("apply-edit", () => applyEdit(tripId, editId, editPlanDeps(systemStores(), cityPoolStore())));
    return { editId };
  },
);

export const buildCityPoolFn = inngest.createFunction(
  {
    id: "build-city-pool",
    triggers: [cityPoolRequested],
    retries: 1,
    // Every load of the trips list can ask for the same city again. One run at a
    // time per city, so the second run finds the first one's pool and stops,
    // instead of both claiming the city at once and paying Claude twice.
    concurrency: { limit: 1, key: 'event.data.country + ":" + event.data.city' },
  },
  async ({ event, step }) => {
    // The job claims the city first, so a duplicate or retried run does nothing while a build is fresh.
    await step.run("build-pool", () => runBuildCityPoolJob(event.data, { store: cityPoolStore() }));
  },
);

export const functions = [generatePlanFn, editPlanFn, buildCityPoolFn];
