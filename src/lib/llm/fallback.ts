import type { PlanWriter, PlanWriterInput } from "./types";
import { reportError } from "@/lib/observability/report";

export const FALLBACK_WARNING =
  "AI trip notes are unavailable right now, so this plan has simple notes. Places, times and routes are unaffected.";

/**
 * Tries the primary writer (Claude) and, if it fails for any reason (bad or
 * disabled key, outage, refusal, rate limit), writes the plan with the backup
 * (the free mock) instead. The places and timetable are already decided by
 * code, so a traveller still gets a full plan; only the wording is simpler.
 */
export class FallbackPlanWriter implements PlanWriter {
  readonly name: string;

  constructor(
    private readonly primary: PlanWriter,
    private readonly backup: PlanWriter,
    private readonly onFallback: (error: unknown) => void = (e) => {
      console.error("[plan writer] falling back to mock", e);
      reportError(e, { area: "plan-writer" });
    },
  ) {
    this.name = `${primary.name}+fallback`;
  }

  async write(input: PlanWriterInput) {
    try {
      return await this.primary.write(input);
    } catch (e) {
      this.onFallback(e);
      const result = await this.backup.write(input);
      return { ...result, output: { ...result.output, warnings: [FALLBACK_WARNING, ...result.output.warnings] } };
    }
  }
}
