import type { MapProvider, ProviderId } from "./types";
import { CuratedProvider } from "./providers/curated";
import { GoogleProvider } from "./providers/google";
import { AmapProvider } from "./providers/amap";
import { NaverProvider } from "./providers/naver";

export { COUNTRY_PROVIDERS, providerIdForCountry } from "./registry-rules";
import {
  providerChainForCountry,
  providerIdForCountry,
} from "./registry-rules";

type Env = Partial<Record<string, string | undefined>>;

export type ResolvedProvider = {
  provider: MapProvider;
  /** The provider the rule asked for, which may differ from the one used. */
  wanted: ProviderId;
  usingFallback: boolean;
};

/**
 * Returns the adapter for a destination. When the wanted provider has no API
 * key (local dev, CI, previews), it falls back to curated fixture data so the
 * whole app still runs end to end.
 */
export function resolveProvider(
  country: string,
  env: Env = process.env,
): ResolvedProvider {
  const wanted = providerIdForCountry(country);
  for (const id of providerChainForCountry(country)) {
    const real = makeProvider(id, env);
    if (real) return { provider: real, wanted, usingFallback: false };
  }
  return { provider: new CuratedProvider(), wanted, usingFallback: true };
}

/** Providers that have their API keys set, so they can search any city in their countries. */
export function liveProviders(env: Env = process.env): ProviderId[] {
  return (["google", "amap", "naver"] as const).filter(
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
      return env.AMAP_WEB_SERVICE_KEY
        ? new AmapProvider(env.AMAP_WEB_SERVICE_KEY)
        : null;
    case "naver":
      return env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET
        ? new NaverProvider(env.NAVER_CLIENT_ID, env.NAVER_CLIENT_SECRET)
        : null;
    case "curated":
      return new CuratedProvider();
  }
}
