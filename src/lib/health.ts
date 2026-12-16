import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { AmapProvider } from "@/lib/maps/providers/amap";
import { NaverProvider } from "@/lib/maps/providers/naver";

export type Check = { name: string; ok: boolean; detail: string };
type Env = Partial<Record<string, string | undefined>>;

/**
 * Makes one tiny Claude call (a few tokens, well under US$0.0001) with the
 * deployed key and model, so a tester can see whether AI is really running
 * and, if not, the exact reason (bad key, no credit, disabled org, model).
 */
export async function checkClaude(
  env: Env = process.env,
  client?: Anthropic,
): Promise<Check> {
  // The model that plans trips (ADR 0013); the same key serves the cheaper models too.
  const model = env.JOM_TRIP_MODEL || "claude-sonnet-5-5";
  if (!env.ANTHROPIC_API_KEY)
    return {
      name: "Claude",
      ok: false,
      detail: "ANTHROPIC_API_KEY is not set in this deployment.",
    };
  if (env.JOM_USE_MOCK_LLM === "1")
    return {
      name: "Claude",
      ok: false,
      detail: "JOM_USE_MOCK_LLM=1 turns Claude off.",
    };
  try {
    const c =
      client ??
      new Anthropic({
        apiKey: env.ANTHROPIC_API_KEY,
        maxRetries: 0,
        timeout: 20_000,
      });
    const res = await c.messages.create({
      model,
      max_tokens: 64,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Reply with the word ok." }],
    });
    return {
      name: "Claude",
      ok: true,
      detail: `${model} answered (${res.usage.input_tokens + res.usage.output_tokens} tokens).`,
    };
  } catch (e) {
    const status =
      e instanceof Anthropic.APIError ? `${e.status ?? "network"} ` : "";
    const message = e instanceof Error ? e.message : String(e);
    return {
      name: "Claude",
      ok: false,
      detail: `${model}: ${status}${message}`.slice(0, 300),
    };
  }
}

export function configChecks(env: Env = process.env): Check[] {
  const set = (v?: string) => Boolean(v);
  return [
    {
      name: "Google Maps",
      ok: set(env.GOOGLE_MAPS_API_KEY),
      detail: set(env.GOOGLE_MAPS_API_KEY)
        ? "Key set: live places outside China and Korea."
        : "GOOGLE_MAPS_API_KEY is not set: sample cities only.",
    },
    {
      name: "Amap (China)",
      ok: set(env.AMAP_WEB_SERVICE_KEY),
      detail: set(env.AMAP_WEB_SERVICE_KEY)
        ? "Key set."
        : "Not set: China uses sample cities.",
    },
    {
      name: "NAVER (Korea)",
      ok: set(env.NAVER_CLIENT_ID) && set(env.NAVER_CLIENT_SECRET),
      detail: set(env.NAVER_CLIENT_ID)
        ? "Keys set."
        : "Not set: Korea uses sample cities.",
    },
  ];
}

/**
 * One real place search per Amap / NAVER key that is set (free tiers, one call each),
 * so a tester can see the key works, or the provider's own error.
 */
export async function mapChecks(env: Env = process.env): Promise<Check[]> {
  const rows = configChecks(env);
  const live = async (
    name: string,
    run: () => Promise<{ name: string }[]>,
  ): Promise<Check> => {
    try {
      const found = await run();
      return found.length
        ? { name, ok: true, detail: `Key works: found ${found[0].name}.` }
        : {
            name,
            ok: false,
            detail: "Key accepted but the test search found nothing.",
          };
    } catch (e) {
      return {
        name,
        ok: false,
        detail: (e instanceof Error ? e.message : String(e)).slice(0, 300),
      };
    }
  };
  return Promise.all(
    rows.map((row) => {
      if (!row.ok) return row;
      if (row.name === "Amap (China)")
        return live(row.name, () =>
          new AmapProvider(env.AMAP_WEB_SERVICE_KEY!).searchPlaces({
            city: "上海",
            country: "CN",
            category: "sight",
            query: "外滩",
            limit: 1,
          }),
        );
      if (row.name === "NAVER (Korea)")
        return live(row.name, () =>
          new NaverProvider(
            env.NAVER_CLIENT_ID!,
            env.NAVER_CLIENT_SECRET!,
          ).searchPlaces({
            city: "서울",
            country: "KR",
            category: "sight",
            query: "경복궁",
          }),
        );
      return row;
    }),
  );
}
