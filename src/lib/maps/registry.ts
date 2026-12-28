import type { MapProvider, ProviderId } from "./types";
import { chineseWithClaude } from "./chinese-names";
import { AmapProvider } from "./providers/amap";
import { GoogleProvider } from "./providers/google";
import { MockProvider } from "./providers/mock";
import { NaverProvider } from "./providers/naver";

export { COUNTRY_PROVIDERS, providerIdForCountry } from "./registry-rules";
import { providerChainForCountry } from "./registry-rules";

type Env = Partial<Record<string, string | undefined>>;

/**
 * Returns the adapter for a destination: the first in the country's chain that
 * has its key. Null means Jom can't plan there yet.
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
  if (!provider) throw new Error(`No map provider is set up for ${country}: add its map key.`);
  return provider;
}

/** Providers that are set up, so they can search any city in their countries. */
export function liveProviders(env: Env = process.env): ProviderId[] {
  return (["google", "amap", "naver", "mock"] as const).filter(
    (id) => makeProvider(id, env) !== null,
  );
}

/** Loaded when needed: it brings the database client, which only the server may load. */
const takeRoutes = async (wanted: number) => (await import("./route-budget")).takeGoogleRoutes(wanted);

const searches = {
  take: async () => (await import("./place-budget")).takePlaceSearch(),
  left: async () => (await import("./place-budget")).placeSearchesLeft(),
};

function makeProvider(id: ProviderId, env: Env): MapProvider | null {
  switch (id) {
    case "google":
      return env.GOOGLE_MAPS_API_KEY
        ? new GoogleProvider(env.GOOGLE_MAPS_API_KEY, { searches, takeRoutes: env.JOM_GOOGLE_ROUTES === "1" ? takeRoutes : undefined })
        : null;
    case "amap":
      return env.AMAP_WEB_SERVICE_KEY
        ? new AmapProvider(env.AMAP_WEB_SERVICE_KEY, env.ANTHROPIC_API_KEY && env.JOM_USE_MOCK_LLM !== "1" ? chineseWithClaude(env.ANTHROPIC_API_KEY) : undefined)
        : null;
    case "naver":
      return env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET
        ? new NaverProvider(env.NAVER_CLIENT_ID, env.NAVER_CLIENT_SECRET)
        : null;
    case "mock":
      // Local development with no map keys at all. Never on the live site.
      return env.VERCEL_ENV !== "production" && !env.GOOGLE_MAPS_API_KEY && !env.AMAP_WEB_SERVICE_KEY && !env.NAVER_CLIENT_ID
        ? new MockProvider()
        : null;
  }
}
