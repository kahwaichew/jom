import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { TripPreferences } from "@/lib/domain/schemas";
import { costUsd } from "./pricing";
import type { LlmUsage } from "./types";

export type SpotPickerInput = {
  prefs: TripPreferences;
  /** How many city spots, day trips and famous places to eat to choose. */
  slots: { citySpots: number; dayTrips: number; placesToEat: number };
  /** Spots the traveller saved: always kept, listed so the AI can balance around them. */
  saved: { id: string; name: string; category: string }[];
  candidates: { id: string; name: string; kind: "spot" | "day_trip"; category: string; why: string; rating?: number }[];
};

export const SpotPickerOutput = z.object({
  picks: z.array(z.object({ id: z.string(), reason: z.string().describe("Why it suits this traveller, at most 80 characters") })),
});
export type SpotPickerOutput = z.infer<typeof SpotPickerOutput>;

export interface SpotPicker {
  readonly name: string;
  pick(input: SpotPickerInput): Promise<{ output: SpotPickerOutput; usage: LlmUsage }>;
}

const SYSTEM_PROMPT = `You are Jom's trip curator. Jom is a travel planner for independent travellers.

You receive the traveller's preferences, the spots they saved, and a list of real, map-verified candidate spots and day trips in their destination. Choose the ones that best fit this traveller:
- Choose up to slots.citySpots city spots (not food), up to slots.dayTrips day trips and up to slots.placesToEat famous places to eat (category food), by id, best first. Places to eat become that day's lunch or dinner; the rest of the meals are found near the route.
- Match their focus (food, sights, photo, play, shopping, nature, night), pace and budget. Must-see famous spots usually belong in a first visit.
- Think about the party: gentle choices with elders or infants, nothing late at night with infants.
- Balance around the saved spots; do not pick the same kind of place again and again.
- Only use ids from the candidates. Do not choose any saved spot again.
- reason: one plain line on why it suits them. Code decides the days and times, not you.`;

export class AnthropicSpotPicker implements SpotPicker {
  readonly name: string;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-haiku-5-5",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async pick(input: SpotPickerInput) {
    const response = await this.client.messages.parse({
      model: this.model,
      max_tokens: 4000,
      cache_control: { type: "ephemeral" },
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: zodOutputFormat(SpotPickerOutput) },
      messages: [{ role: "user", content: JSON.stringify(input) }],
    });
    if (response.stop_reason === "refusal") throw new Error("The model declined to pick spots.");
    if (response.stop_reason === "max_tokens") throw new Error("Spot picks were cut off (max_tokens).");
    const output = response.parsed_output;
    if (!output) throw new Error("The model returned text that did not match the pick schema.");
    return {
      output,
      usage: {
        model: this.model,
        inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0),
        outputTokens: response.usage.output_tokens,
        costUsd: costUsd(this.model, response.usage),
      },
    };
  }
}

export function getSpotPicker(env: Partial<Record<string, string | undefined>> = process.env): SpotPicker | null {
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  return new AnthropicSpotPicker(env.ANTHROPIC_API_KEY, env.JOM_PLAN_MODEL || "claude-haiku-5-5");
}
