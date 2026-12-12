import type { PlanWriter, PlanWriterInput, PlanWriterOutput } from "./types";

const NOTE_BY_CATEGORY: Record<string, string> = {
  food: "Go just before the lunch or dinner rush to skip the queue.",
  cafe: "Good spot to rest your feet and recharge your phone.",
  sight: "Arrive early for fewer crowds and softer light for photos.",
  museum: "Check for a free locker and give yourself time for the top floor.",
  park: "An easy walk; benches and toilets near the main gate.",
  shopping: "Bring a tote bag and some cash for small stalls.",
  nightlife: "Best after dark; check the dress code before you go.",
  play: "Book tickets online ahead to skip the ticket line.",
  viewpoint: "Sunset slots sell out first, so book ahead if you want one.",
};

/**
 * Deterministic stand-in used when ANTHROPIC_API_KEY is not set, in tests,
 * and in CI. Lets the whole pipeline run with zero cost and zero network.
 */
export class MockPlanWriter implements PlanWriter {
  readonly name = "mock";

  async write(input: PlanWriterInput): Promise<{ output: PlanWriterOutput; usage: { inputTokens: number; outputTokens: number; costUsd: number; model: string } }> {
    const city = input.prefs.city;
    const output: PlanWriterOutput = {
      title: `${city}, ${input.prefs.days} ${input.prefs.days === 1 ? "day" : "days"}`,
      days: input.days.map((d) => {
        const areas = [...new Set(d.stops.filter((s) => s.kind === "visit").map((s) => s.area).filter(Boolean))];
        return { day: d.day, theme: areas.length ? areas.slice(0, 2).join(" and ") : "Free day" };
      }),
      stops: input.days.flatMap((d) =>
        d.stops.map((s) => ({ id: s.id, note: NOTE_BY_CATEGORY[s.category] ?? "Enjoy!" })),
      ),
      stays: input.stays.map((s) => ({
        index: s.index,
        blurb: "Central, with plenty of food nearby and easy transit to your stops.",
      })),
      warnings: input.prefs.allergies
        ? [`You listed allergies (${input.prefs.allergies}). Show an allergy card at every meal stop.`]
        : [],
    };
    return { output, usage: { inputTokens: 0, outputTokens: 0, costUsd: 0, model: "mock" } };
  }
}
