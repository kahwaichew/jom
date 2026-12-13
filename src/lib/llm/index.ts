import { AnthropicPlanWriter } from "./anthropic";
import { FallbackPlanWriter } from "./fallback";
import { MockPlanWriter } from "./mock";
import type { PlanWriter } from "./types";

/**
 * Picks Claude when a key is set (falling back to the free mock if a call
 * fails), otherwise the mock alone.
 */
export function getPlanWriter(env: Partial<Record<string, string | undefined>> = process.env): PlanWriter {
  if (env.ANTHROPIC_API_KEY && env.JOM_USE_MOCK_LLM !== "1") {
    const claude = new AnthropicPlanWriter(env.ANTHROPIC_API_KEY, env.JOM_PLAN_MODEL || "claude-haiku-5-5");
    return new FallbackPlanWriter(claude, new MockPlanWriter());
  }
  return new MockPlanWriter();
}

export type { PlanWriter } from "./types";
