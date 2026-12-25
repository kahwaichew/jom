import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { type LatLng, type Place, PlaceCategory } from "@/lib/domain/schemas";
import { costUsd } from "@/lib/llm/pricing";
import { jsonFormat, readJson } from "@/lib/llm/structured";
import { estimateTravel } from "../geo";
import type { FoundPlace, MapProvider, RouteMode, RouteResult, SearchPlacesInput } from "../types";

const Located = z.object({
  name: z.string().describe("Common English name, or the usual romanised name"),
  localName: z.string().nullable().describe("Name in the local script, exactly as signs and local map apps write it; null if the same"),
  category: PlaceCategory,
  area: z.string().nullable().describe("Neighbourhood or district"),
  lat: z.number().describe("WGS-84 latitude, as precise as you know it"),
  lng: z.number().describe("WGS-84 longitude, as precise as you know it"),
});
type Located = z.infer<typeof Located>;
const Answer = z.object({ places: z.array(Located) });

/** Stable across calls. Nothing about the trip here. */
const SYSTEM_PROMPT = `You are the place finder of Jom, a travel planner. No map service covers this destination, so your own knowledge is the only source and nobody checks it after you.

- Return only real places you are confident exist and are open to visitors. Fewer places, or none, is a good answer. Never invent a place, a branch or a location to fill a list.
- Prefer long-established, well-known places: they are the most likely to still be open.
- Coordinates are WGS-84 (what GPS uses), not GCJ-02 or BD-09. Leave a place out if you don't know which part of the city it is in.
- Put the best known first.`;

const ASK_MS = 60_000;

/** An id that stays the same when Claude names the same place again. */
const aiPlaceId = (country: string, city: string, name: string) =>
  ["ai", country, city, name].map((s) => s.trim().toLowerCase().replace(/\s+/g, " ")).join(":");

const onEarth = ({ lat, lng }: LatLng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);

/** A place as Claude knows it. No rating, price or opening hours: Claude can't know today's. Null if the position is unusable. */
export function aiPlace(where: { city: string; country: string }, p: Omit<Located, "localName" | "area"> & { localName?: string | null; area?: string | null }): Place | null {
  const location = { lat: p.lat, lng: p.lng };
  if (!p.name.trim() || !onEarth(location)) return null;
  return {
    provider: "ai",
    providerPlaceId: aiPlaceId(where.country, where.city, p.name),
    name: p.name.trim(),
    localName: p.localName || undefined,
    category: p.category,
    location,
    area: p.area || undefined,
    tags: [],
  };
}

/**
 * Places from Claude's own knowledge, for destinations no map service covers:
 * mainland China, where Google is thin and Amap's terms don't fit a public app
 * (ADR 0038). Nothing here is checked on a map, so the plan says so.
 */
export class AiProvider implements MapProvider {
  readonly id = "ai" as const;
  private readonly client: Anthropic;

  constructor(
    apiKey: string,
    private readonly model: string = "claude-sonnet-5-5",
    client?: Anthropic,
  ) {
    this.client = client ?? new Anthropic({ apiKey });
  }

  async searchPlaces(input: SearchPlacesInput): Promise<Place[]> {
    const { city, country, category, query, near, radiusM } = input;
    const limit = Math.min(input.limit ?? 10, 20);
    const places = await this.ask({
      task: `List up to ${limit} places that match.`,
      city,
      country,
      ...(query ? { lookingFor: query } : {}),
      ...(query && input.anyCategory ? {} : { category }),
      ...(near ? { near, withinMetres: radiusM ?? 3000 } : {}),
    });
    return places
      .filter((p) => input.anyCategory || p.category === category)
      .flatMap((p) => aiPlace(input, p) ?? [])
      .slice(0, limit);
  }

  async findPlace(name: string, city: string, country: string): Promise<FoundPlace | null> {
    const [hit] = await this.ask({ task: "Find this one place. Return an empty list if you are not confident it exists in or near this city.", name, city, country });
    const place = hit && aiPlace({ city, country }, hit);
    return place ? { place } : null;
  }

  async geocode(text: string, country: string): Promise<LatLng | null> {
    const [hit] = await this.ask({
      task: "Where is this city, area or hotel? Return it as one place (any category). For a city, give its centre. Return an empty list if you don't know.",
      name: text,
      country,
    });
    const at = hit && { lat: hit.lat, lng: hit.lng };
    return at && onEarth(at) ? at : null;
  }

  async getPlace(): Promise<Place | null> {
    // There is nothing to look an id up in; places are kept in the plan.
    return null;
  }

  async route(from: LatLng, to: LatLng, mode: RouteMode): Promise<RouteResult> {
    const est = estimateTravel(from, to);
    return { minutes: est.minutes, meters: est.meters, mode: mode === "drive" ? "drive" : est.mode === "walk" ? "walk" : "transit" };
  }

  private async ask(request: Record<string, unknown>): Promise<Located[]> {
    const response = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: 8000,
        system: SYSTEM_PROMPT,
        output_config: { effort: "low", format: jsonFormat(Answer) },
        messages: [{ role: "user", content: JSON.stringify(request) }],
      },
      { signal: AbortSignal.timeout(ASK_MS) },
    );
    console.info("[ai-places] ai cost", `US$${costUsd(this.model, response.usage).toFixed(5)}`);
    return readJson(response, Answer, {
      refusal: "The model declined to look up places.",
      cutOff: "Place list was cut off",
      mismatch: "The model returned text that did not match the place schema.",
    }).places;
  }
}
