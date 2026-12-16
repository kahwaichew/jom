import { z } from "zod";
import type { TripPreferences } from "@/lib/domain/schemas";

/** What the planner hands the LLM: a finished timetable of real places. */
export type PlanWriterInput = {
  prefs: TripPreferences;
  days: {
    day: number;
    date: string;
    stops: { id: string; name: string; localName?: string; category: string; start: string; area?: string; tags: string[]; kind: "visit" | "meal" | "stay" }[];
  }[];
  stays: { index: number; areaName: string; avgTravelMin: number }[];
};

/**
 * The LLM only writes words and flags problems. It never adds, removes or
 * moves places: the stop ids it returns must already exist.
 */
export const PlanWriterOutput = z.object({
  title: z.string().describe("Short trip title, for example 'Shanghai, 5 days'"),
  days: z.array(z.object({ day: z.number().int(), theme: z.string().describe("3 to 6 words") })),
  stops: z.array(z.object({ id: z.string(), note: z.string().describe("One practical sentence, at most 140 characters") })),
  stays: z.array(z.object({ index: z.number().int(), blurb: z.string().describe("One sentence on why this area suits the plan") })),
  warnings: z
    .array(z.string())
    .describe("Allergy, dietary, age or accessibility concerns about specific stops. Empty if none."),
});
export type PlanWriterOutput = z.infer<typeof PlanWriterOutput>;

export type LlmUsage = { inputTokens: number; outputTokens: number; costUsd: number; model: string };

export interface PlanWriter {
  readonly name: string;
  write(input: PlanWriterInput): Promise<{ output: PlanWriterOutput; usage: LlmUsage }>;
}
