import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it, vi } from "vitest";
import { TripPreferences } from "@/lib/domain/schemas";
import { AnthropicPlanWriter } from "@/lib/llm/anthropic";
import type { PlanWriterInput } from "@/lib/llm/types";

const input: PlanWriterInput = {
  prefs: TripPreferences.parse({ city: "Tokyo", country: "JP", startDate: "2027-04-01", days: 1 }),
  days: [{ day: 1, date: "2027-04-01", stops: [{ id: "d1-s0", name: "Senso-ji", category: "sight", start: "09:00", tags: [], kind: "visit" }] }],
  stays: [],
};

const output = { title: "Tokyo, 1 day", days: [{ day: 1, theme: "Old Tokyo" }], stops: [{ id: "d1-s0", note: "Go early." }], stays: [], warnings: [] };

function fakeClient(response: Record<string, unknown>) {
  const create = vi.fn().mockResolvedValue(response);
  return { client: { messages: { create } } as unknown as Anthropic, parse: create };
}

describe("AnthropicPlanWriter", () => {
  it("asks Haiku 5.5 for structured output at low effort with a cached system prompt", async () => {
    const { client, parse } = fakeClient({
      stop_reason: "end_turn",
      content: [{ type: "text", text: JSON.stringify(output) }],
      usage: { input_tokens: 1000, output_tokens: 400, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 },
    });
    const res = await new AnthropicPlanWriter("k", "claude-haiku-5-5", client).write(input);
    const req = parse.mock.calls[0][0];
    expect(req.model).toBe("claude-haiku-5-5");
    expect(req.output_config.effort).toBe("low");
    expect(req.output_config.format).toBeDefined();
    expect(req.cache_control).toEqual({ type: "ephemeral" });
    expect(req.thinking).toBeUndefined();
    expect(res.output.title).toBe("Tokyo, 1 day");
    // 1000*0.10 + 2000*0.01 + 400*0.50 per million
    expect(res.usage.costUsd).toBeCloseTo(0.00032, 8);
  });

  it("throws on refusal and on truncated output", async () => {
    for (const stop_reason of ["refusal", "max_tokens"]) {
      const { client } = fakeClient({ stop_reason, content: [], usage: { input_tokens: 1, output_tokens: 1 } });
      await expect(new AnthropicPlanWriter("k", "claude-haiku-5-5", client).write(input)).rejects.toThrow();
    }
  });
});
