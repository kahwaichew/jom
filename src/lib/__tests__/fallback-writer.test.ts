import { describe, expect, it, vi } from "vitest";
import { FALLBACK_WARNING, FallbackPlanWriter } from "@/lib/llm/fallback";
import { getPlanWriter } from "@/lib/llm";
import { MockPlanWriter } from "@/lib/llm/mock";
import type { PlanWriter, PlanWriterInput } from "@/lib/llm/types";

const input: PlanWriterInput = {
  prefs: {
    city: "Kuala Lumpur", country: "MY", startDate: "2027-01-10", days: 1, adults: 2, elders: 0, infants: 0,
    pace: "normal", focus: ["food"], budget: "mid", allergies: "", dietary: [], legs: [], bookedStays: [], tickets: [], itinerary: [], otherBookings: [], travellerNotes: "",
  } as PlanWriterInput["prefs"],
  days: [{ day: 1, date: "2027-01-10", stops: [{ id: "s1", name: "Batu Caves", category: "sight", start: "09:00", tags: [], kind: "visit" }] }],
  stays: [],
};

describe("FallbackPlanWriter", () => {
  it("uses the primary writer when it works", async () => {
    const w = new FallbackPlanWriter(new MockPlanWriter(), { name: "never", write: vi.fn() } as PlanWriter);
    const r = await w.write(input);
    expect(r.output.warnings).not.toContain(FALLBACK_WARNING);
  });

  it("falls back to the mock and says so when Claude fails (for example a disabled key)", async () => {
    const failing: PlanWriter = { name: "anthropic", write: async () => { throw new Error("401 organization disabled"); } };
    const onFallback = vi.fn();
    const r = await new FallbackPlanWriter(failing, new MockPlanWriter(), onFallback).write(input);
    expect(onFallback).toHaveBeenCalledOnce();
    expect(r.output.warnings[0]).toBe(FALLBACK_WARNING);
    expect(r.output.stops.map((s) => s.id)).toEqual(["s1"]);
    expect(r.usage.costUsd).toBe(0);
  });

  it("wraps Claude in the fallback only when a key is set", () => {
    expect(getPlanWriter({ ANTHROPIC_API_KEY: "x" }).name).toBe("anthropic:claude-haiku-5-5+fallback");
    expect(getPlanWriter({}).name).toBe("mock");
  });
});
