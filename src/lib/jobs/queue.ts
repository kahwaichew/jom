import { after } from "next/server";
import { runBuildCityPoolJob } from "./build-city-pool";
import { cityPoolStore, systemStores } from "@/lib/store";
import { editPlanDeps, runEditPlanJob } from "./edit-plan";
import { runGeneratePlanJob } from "./generate-plan";
import { reportError } from "@/lib/observability/report";

/**
 * Job queue port. The page returns immediately and the work runs in the
 * background. Phase 1 runs jobs in-process with `after()`; a durable runner
 * (retries, resume after deploys) replaces this adapter without touching callers.
 * See docs/adr/0004-background-jobs.md.
 */
export type Jobs = {
  "generate-plan": { tripId: string };
  "build-city-pool": { city: string; country: string };
  "edit-plan": { tripId: string; editId: string };
};
export type JobName = keyof Jobs;

export function enqueue<N extends JobName>(name: N, payload: Jobs[N]): void {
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
