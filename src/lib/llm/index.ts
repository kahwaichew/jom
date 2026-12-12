import { AnthropicPlanWriter } from "./anthropic";
import { MockPlanWriter } from "./mock";
import type { PlanWriter } from "./types";

/** Picks the real writer when a key is set, otherwise the free mock. */
export function getPlanWriter(env: Partial<Record<string, string | undefined>> = process.env): PlanWriter {
  if (env.ANTHROPIC_API_KEY && env.JOM_USE_MOCK_LLM !== "1") {
    return new AnthropicPlanWriter(env.ANTHROPIC_API_KEY, env.JOM_PLAN_MODEL || "claude-haiku-5-5");
  }
  return new MockPlanWriter();
}

export type { PlanWriter } from "./types";
