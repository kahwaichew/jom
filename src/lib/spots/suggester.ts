import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { PlaceCategory } from "@/lib/domain/schemas";
import { costUsd } from "@/lib/llm/pricing";
import { jsonFormat, readJson } from "@/lib/llm/structured";
import { BestTime, SpotLength } from "./types";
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
        visitMinutes: z
          .number()
          .int()
          .describe("Typical time travellers spend there, including queues and cable cars but not the trip to get there"),
        length: SpotLength.describe("short: under 3 hours; half_day: 3 to 5 hours; full_day: takes the whole day"),
        bestTime: BestTime.describe("When to be there: morning (crowds, heat, sunrise), sunset, evening or night (night markets, lights), or any"),
        pairsWith: z.array(z.string()).describe("Names from this same list that travellers usually visit on the same day, at most 3"),
      }),
    )
    .describe("Famous spots, day trips and famous places to eat, best known first"),
});
export type SpotSuggestions = z.infer<typeof SpotSuggestions>;
/** lat and lng only when asked to locate the spots, because no map will. */
export type SpotSuggestion = SpotSuggestions["spots"][number] & { lat?: number; lng?: number };

const LocatedSuggestions = z.object({
  spots: z.array(
    SpotSuggestions.shape.spots.element.extend({
      lat: z.number().describe("WGS-84 latitude, as precise as you know it"),
      lng: z.number().describe("WGS-84 longitude, as precise as you know it"),
    }),
  ),
});

export interface SpotSuggester {
  readonly name: string;
  suggest(input: { city: string; country: string; locate?: boolean }): Promise<{ spots: SpotSuggestion[]; usage: LlmUsage }>;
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
- "why" is one plain English line, at most 90 characters, with no prices or opening hours.

Travel knowledge, as an experienced local guide would give it. Jom's planner builds the days from these, so be realistic:
- visitMinutes: the time a typical visitor actually spends there. A hilltop resort with a long cable car (Ba Na Hills), a theme park or a big national park takes most of a day (360 to 540). A large museum 120 to 180. A viewpoint, bridge or famous street 30 to 60. A meal 60 to 90.
- length: full_day when it fills a day by itself, half_day when it fills a morning or an afternoon.
- bestTime: sunset for sunset viewpoints and beaches people visit for the sunset; evening or night for night markets, light shows and bridges lit up at night; morning for places that get hot or crowded. Otherwise any.
- pairsWith: nearby places from your own list that combine well on the same day. Empty when none.`;

/** Added where no map service checks the names (ADR 0038). It overrides the line on Google Maps above. */
const LOCATE_PROMPT = `

For this city there is no map lookup: nobody checks your list, and your coordinates place each spot on the traveller's map.
- Leave out anything you are not sure exists, is still open, or whose location you don't know. A shorter list is fine.
- name: the common English name. localName: the name in local script, exactly as local map apps write it. Always give it.
- Coordinates are WGS-84 (what GPS uses), not GCJ-02 or BD-09.`;

/** Past this the city's spots come from map searches. */
const SUGGEST_MS = 80_000;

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

  async suggest({ city, country, locate = false }: { city: string; country: string; locate?: boolean }) {
    const schema: z.ZodType<{ spots: SpotSuggestion[] }> = locate ? LocatedSuggestions : SpotSuggestions;
    const response = await this.client.messages.create({
      model: this.model,
      // Sonnet thinks before answering even at low effort; leave room for it.
      max_tokens: 16000,
      cache_control: { type: "ephemeral" },
      system: locate ? SYSTEM_PROMPT + LOCATE_PROMPT : SYSTEM_PROMPT,
      output_config: { effort: "low", format: jsonFormat(schema) },
      messages: [{ role: "user", content: JSON.stringify({ city, country }) }],
    }, { signal: AbortSignal.timeout(SUGGEST_MS) });
    const output = readJson(response, schema, {
      refusal: "The model declined to list spots.",
      cutOff: "Spot list was cut off",
      mismatch: "The model returned text that did not match the spot schema.",
    });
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

/**
 * Claude when a key is set, otherwise none: the pool then comes from map searches alone.
 * Sonnet by default: one pool serves every trip to a city for 30 days, so its
 * travel knowledge is worth the few cents.
 */
export function getSpotSuggester(env: Partial<Record<string, string | undefined>> = process.env): SpotSuggester | null {
  if (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1") return null;
  return new AnthropicSpotSuggester(env.ANTHROPIC_API_KEY, env.JOM_SPOT_MODEL || "claude-sonnet-5-5");
}
