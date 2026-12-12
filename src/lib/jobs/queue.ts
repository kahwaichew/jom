import { after } from "next/server";
import { runGeneratePlanJob } from "./generate-plan";

/**
 * Job queue port. The page returns immediately and the plan is written in the
 * background. Phase 1 runs jobs in-process with `after()`; a durable runner
 * (retries, resume after deploys) replaces this adapter without touching callers.
 * See docs/adr/0004-background-jobs.md.
 */
export type JobName = "generate-plan";

export function enqueue(name: JobName, payload: { tripId: string }): void {
  after(async () => {
    switch (name) {
      case "generate-plan":
        await runGeneratePlanJob(payload.tripId);
        break;
    }
  });
}
