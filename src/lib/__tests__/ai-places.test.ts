import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { AiProvider } from "@/lib/maps/providers/ai";
import { openInMapUrl } from "@/lib/maps/open-in-app";
import { buildSpotPool } from "@/lib/spots/build-pool";
import { AnthropicSpotSuggester, type SpotSuggester, type SpotSuggestion } from "@/lib/spots/suggester";

const reply = (json: unknown) => ({ content: [{ type: "text", text: JSON.stringify(json) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
const claude = (json: unknown) => {
  const create = vi.fn(async (...args: unknown[]) => (void args, reply(json)));
  return { create, client: { messages: { create } } as unknown as Anthropic };
};
const bund = { name: "The Bund", localName: "外滩", category: "sight", area: "Huangpu", lat: 31.24, lng: 121.49 };

describe("places from Claude (ADR 0038)", () => {
  it("keeps the category asked for and drops unusable positions", async () => {
    const { client } = claude({ places: [bund, { ...bund, name: "Null Island", lat: 0, lng: 0 }, { ...bund, name: "Noodles", category: "food" }] });
    const found = await new AiProvider("k", undefined, client).searchPlaces({ city: "Shanghai", country: "CN", category: "sight" });
    expect(found).toEqual([
      { provider: "ai", providerPlaceId: "ai:cn:shanghai:the bund", name: "The Bund", localName: "外滩", category: "sight", location: { lat: 31.24, lng: 121.49 }, area: "Huangpu", tags: [] },
    ]);
  });

  it("finds nothing when Claude is not confident", async () => {
    const { client } = claude({ places: [] });
    const p = new AiProvider("k", undefined, client);
    expect(await p.findPlace("Made-up Palace", "Shanghai", "CN")).toBeNull();
    expect(await p.geocode("Nowhere Hotel", "CN")).toBeNull();
  });

  it("opens an AI place in Amap by name, since its pin is approximate", async () => {
    const { client } = claude({ places: [bund] });
    const hit = await new AiProvider("k", undefined, client).findPlace("The Bund", "Shanghai", "CN");
    expect(openInMapUrl(hit!.place, "CN").url).toBe(`https://uri.amap.com/search?keyword=${encodeURIComponent("外滩")}&callnative=1`);
  });

  it("builds the pool from one list with positions, without a lookup per spot", async () => {
    const s = (name: string, lat = 31.2, lng = 121.4): SpotSuggestion => ({ name, localName: name, kind: "spot", category: "sight", why: "", visitMinutes: 60, length: "short", bestTime: "any", pairsWith: [], lat, lng });
    const suggest = vi.fn(async () => ({ spots: [...Array.from({ length: 9 }, (_, i) => s(`Spot ${i}`, 31.2 + i / 100)), s("In Beijing", 39.9, 116.4)], usage: { model: "x", inputTokens: 1, outputTokens: 1, costUsd: 0 } }));
    const { client, create } = claude({ places: [] });
    const { spots } = await buildSpotPool({ city: "Shanghai", country: "CN" }, { provider: new AiProvider("k", undefined, client), suggester: { name: "f", suggest } as SpotSuggester });
    expect(suggest).toHaveBeenCalledWith({ city: "Shanghai", country: "CN", locate: true });
    expect(spots.map((x) => x.place.name)).toEqual(Array.from({ length: 9 }, (_, i) => `Spot ${i}`));
    expect(spots.every((x) => x.source === "ai" && x.place.provider === "ai" && x.visitMin === 60)).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });

  it("asks for positions only where no map will supply them", async () => {
    const { client, create } = claude({ spots: [] });
    const scout = new AnthropicSpotSuggester("k", "claude-sonnet-5-5", client);
    await scout.suggest({ city: "Tokyo", country: "JP" });
    await scout.suggest({ city: "Shanghai", country: "CN", locate: true });
    const sent = create.mock.calls.map((c) => JSON.stringify((c[0] as { output_config: unknown }).output_config));
    expect(sent[0]).not.toContain('"lat"');
    expect(sent[1]).toContain('"lat"');
  });
});
