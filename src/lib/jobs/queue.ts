import { after } from "next/server";
import { runBuildCityPoolJob } from "./build-city-pool";
import { cityPoolStore, systemStores } from "@/lib/store";
import { editPlanDeps, runEditPlanJob } from "./edit-plan";
import { IN_PROCESS_BUDGET_MS, runGeneratePlanJob } from "./generate-plan";
import { reportError } from "@/lib/observability/report";

/**
 * Job queue port. The page returns immediately and the work runs in the
 * background. With Inngest set up (INNGEST_EVENT_KEY, or INNGEST_DEV=1 locally)
 * jobs are durable: stored, retried, resumed step by step (ADR 0019). Without
 * it, or if Inngest can't be reached, they run in-process with `after()`
 * (ADR 0004), which is lost if the server instance stops mid-job.
 */
export type Jobs = {
  "generate-plan": { tripId: string };
  "build-city-pool": { city: string; country: string };
  "edit-plan": { tripId: string; editId: string };
};
export type JobName = keyof Jobs;

type Env = Partial<Record<string, string | undefined>>;

const on = (v: string | undefined) => v !== undefined && v !== "" && v !== "0";

export function durableJobsEnabled(env: Env = process.env): boolean {
  if (on(env.INNGEST_DEV)) return true;
  if (!env.INNGEST_EVENT_KEY) return false;
  // Vercel Deployment Protection hides preview URLs from Inngest, so an event
  // sent from a preview would never run. Previews run jobs in-process unless
  // the bypass secret is set up in Inngest and JOM_INNGEST_PREVIEWS=1.
  if (env.VERCEL_ENV === "preview" && !on(env.JOM_INNGEST_PREVIEWS)) return false;
  return true;
}

const EVENT_NAMES = {
  "generate-plan": "jom/plan.requested",
  "edit-plan": "jom/edit.requested",
  "build-city-pool": "jom/city-pool.requested",
} as const satisfies Record<JobName, string>;

export async function enqueue<N extends JobName>(name: N, payload: Jobs[N]): Promise<void> {
  if (durableJobsEnabled()) {
    try {
      // Loaded only when used, so local runs without Inngest never touch it.
      const { inngest } = await import("./inngest");
      await inngest.send({ name: EVENT_NAMES[name], data: payload });
      if (name === "generate-plan") after(() => rescueUnstarted((payload as Jobs["generate-plan"]).tripId));
      return;
    } catch (e) {
      // Never lose the job because Inngest is down: run it here instead.
      console.error(`[job ${name}] could not reach Inngest, running in-process`, e);
      reportError(e, { area: "job-queue", ids: { job: name } });
    }
  }
  runInProcess(name, payload);
}

/** Inngest normally starts a job within a second or two. */
export const RESCUE_AFTER_MS = 30_000;

/**
 * Inngest can take an event and never run it: the app isn't synced, or its
 * calls are blocked on the way in. Then not even onFailure runs, so nothing
 * would tell the traveller. If the plan is still queued after a while, this
 * instance plans it instead (ADR 0031). Should Inngest wake up later, its first
 * step sees that the plan is taken. Without the progress column there is no
 * telling, so it does nothing.
 */
export async function rescueUnstarted(tripId: string): Promise<void> {
  await new Promise((r) => setTimeout(r, RESCUE_AFTER_MS));
  try {
    const trip = await systemStores().trips.get(tripId);
    if (trip?.status !== "generating" || trip.progress?.stage !== "queued") return;
    reportError(new Error("Inngest accepted a plan but did not start it; planning in-process."), { area: "job-queue", ids: { tripId } });
    await runGeneratePlanJob(tripId, IN_PROCESS_BUDGET_MS - RESCUE_AFTER_MS);
  } catch (e) {
    console.error(`[plan ${tripId}] rescue failed`, e);
    reportError(e, { area: "job-queue", ids: { tripId } });
  }
}

function runInProcess<N extends JobName>(name: N, payload: Jobs[N]): void {
  after(async () => {
    try {
      if (name === "generate-plan") await runGeneratePlanJob((payload as Jobs["generate-plan"]).tripId);
      else if (name === "edit-plan") {
        const { tripId, editId } = payload as Jobs["edit-plan"];
        await runEditPlanJob(tripId, editId, editPlanDeps(systemStores(), cityPoolStore()));
      } else if (name === "build-city-pool") await runBuildCityPoolJob(payload as Jobs["build-city-pool"], { store: cityPoolStore() });
    } catch (e) {
      console.error(`[job ${name}] crashed`, e);
      reportError(e, { area: `job-${name}` });
    }
  });
}
