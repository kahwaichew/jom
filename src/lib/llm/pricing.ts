/**
 * US$ per million tokens, list prices checked 12 Dec 2026 (prompts under 100k).
 * Re-check before launch: https://platform.claude.com/docs/en/about-claude/pricing
 */
export const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

export function costUsd(
  model: string,
  usage: { input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null },
): number {
  const p = PRICES[model];
  if (!p) return 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  return (
    (usage.input_tokens * p.input + cacheRead * p.cacheRead + cacheWrite * p.input * 1.25 + usage.output_tokens * p.output) /
    1_000_000
  );
}
