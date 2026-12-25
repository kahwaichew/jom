import type { MapProvider, ProviderId } from "./types";
import { AiProvider } from "./providers/ai";
import { AmapProvider } from "./providers/amap";
import { GoogleProvider } from "./providers/google";
import { MockProvider } from "./providers/mock";
import { NaverProvider } from "./providers/naver";

export { COUNTRY_PROVIDERS, providerIdForCountry } from "./registry-rules";
import { providerChainForCountry } from "./registry-rules";

type Env = Partial<Record<string, string | undefined>>;

/**
 * Returns the adapter for a destination: the first in the country's chain that
 * is set up. The chain ends with Claude's own knowledge (ADR 0038), so with an
 * Anthropic key every country has one. Null means Jom can't plan there.
 */
export function findProvider(country: string, env: Env = process.env): MapProvider | null {
  for (const id of providerChainForCountry(country)) {
    const real = makeProvider(id, env);
    if (real) return real;
  }
  return null;
}

export function resolveProvider(country: string, env: Env = process.env): MapProvider {
  const provider = findProvider(country, env);
  if (!provider) throw new Error(`No place source is set up for ${country}: add a map key or ANTHROPIC_API_KEY.`);
  return provider;
}

/** Providers that are set up, so they can search any city in their countries. */
export function liveProviders(env: Env = process.env): ProviderId[] {
  return (["google", "amap", "naver", "ai", "mock"] as const).filter(
    (id) => makeProvider(id, env) !== null,
  );
}

function makeProvider(id: ProviderId, env: Env): MapProvider | null {
  switch (id) {
    case "google":
      return env.GOOGLE_MAPS_API_KEY
        ? new GoogleProvider(env.GOOGLE_MAPS_API_KEY)
        : null;
    case "amap":
      // A key alone is not enough: Amap's free terms are for study and research,
      // so using it on a public site needs its commercial licence (ADR 0038).
      return env.JOM_USE_AMAP === "1" && env.AMAP_WEB_SERVICE_KEY
        ? new AmapProvider(env.AMAP_WEB_SERVICE_KEY)
        : null;
    case "naver":
      return env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET
        ? new NaverProvider(env.NAVER_CLIENT_ID, env.NAVER_CLIENT_SECRET)
        : null;
    case "ai":
      return env.ANTHROPIC_API_KEY && env.JOM_USE_MOCK_LLM !== "1"
        ? new AiProvider(env.ANTHROPIC_API_KEY, env.JOM_PLACE_MODEL || undefined)
        : null;
    case "mock":
      return env.VERCEL_ENV !== "production" && (!env.ANTHROPIC_API_KEY || env.JOM_USE_MOCK_LLM === "1")
        ? new MockProvider()
        : null;
  }
}
