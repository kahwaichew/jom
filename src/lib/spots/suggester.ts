import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { PlaceCategory } from "@/lib/domain/schemas";
import { costUsd } from "@/lib/llm/pricing";
import type { LlmUsage } from "@/lib/llm/types";

export const SpotSuggestions = z.object({
  spots: z
    .array(
      z.object({
        name: z.string().describe("The name as it appears on Google Maps, in English where one exists"),
        localName: z.string().optional().describe("Local-script name, if the city uses another script"),
        kind: z.enum(["spot", "day_trip"]),
        category: PlaceCategory,
        why: z.string().describe("Why travellers go, at most 90 characters"),
      }),
    )
    .describe("Famous spots, day trips and famous places to eat, best known first"),
});
export type SpotSuggestions = z.infer<typeof SpotSuggestions>;
export type SpotSuggestion = SpotSuggestions["spots"][number];

export interface SpotSuggester {
  readonly name: string;
  suggest(input: { city: string; country: string }): Promise<{ spots: SpotSuggestion[]; usage: LlmUsage }>;
}

/** Stable across calls so prompt caching can reuse it. Nothing city-specific here. */
const SYSTEM_PROMPT = `You are Jom's spot scout. Jom is a travel planner for independent travellers.

Given a city and its country, list the places travellers most often go:
- 20 to 25 famous spots in or near the city: landmarks, museums, parks, viewpoints, markets, shopping streets, theme parks, nightlife streets.
- 4 to 8 popular day trips from the city, the kind sold as one-day tours on Klook or KKday (a nearby town, island, mountain or national park). Name the destination itself, not a tour product.
- 5 to 8 famous places to eat that travellers seek out: well-known restaurants, hawker centres, food markets or street-food streets. Use category "food" (or "cafe" for a famous cafe).

Rules:
- Only real, currently open places you are confident exist. Each name is searched on Google Maps; names that are not found are dropped, so use the name Google Maps uses.
- No hotels, stations, airports or tour agencies.
- Cover a mix of interests, best known first.
- "why" is one plain English line, at most 90 characters, with no prices or opening hours.`;

export class AnthropicSpotSuggester implements SpotSuggester {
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

  async suggest({ city, country }: { city: string; country: string }) {
    const response = await this.client.messages.parse({
      model: this.model,
      max_tokens: 6000,
      cache_control: { type: "ephemeral" },
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: zodOutputFormat(SpotSuggestions) },
      messages: [{ role: "user", content: JSON.stringify({ city, country }) }],
    });
    if (response.stop_reason === "refusal") throw new Error("The model declined to list spots.");
    if (response.stop_reason === "max_tokens") throw new Error("Spot list was cut off (max_tokens).");
    const output = response.parsed_output;
    if (!output) throw new Error("The model returned text that did not match the spot schema.");
    return {
      spots: output.spots,
      usage: {
        model: this.model,
        inputTokens: response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0),
        outputTokens: response.usage.output_tokens,
        costUsd: costUsd(this.model, response.usage),
      },
    };
  }
}

/** Claude when a key is set, otherwise none: the pool then comes from map searches alone. */
export function getSpotSuggester(env: Partial<Record<string, string | undefined>> = process.env): SpotSuggester | null {
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  return new AnthropicSpotSuggester(env.ANTHROPIC_API_KEY, env.JOM_SPOT_MODEL || "claude-haiku-5-5");
}
