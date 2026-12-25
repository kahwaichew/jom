import type { ProviderId } from "./types";

/**
 * Country to provider rule. Mirrors the `country_providers` table in
 * supabase/migrations so the database can override it later without a deploy.
 * Google is the fallback for every country not listed. Kept free of adapter
 * imports so client components can use it.
 */
export const COUNTRY_PROVIDERS: Record<string, ProviderId> = {
  CN: "amap",
  KR: "naver",
};

export function providerIdForCountry(country: string): ProviderId {
  return COUNTRY_PROVIDERS[country.toUpperCase()] ?? "google";
}

/**
 * When a country's own provider has no key, these step in.
 * Korea falls back to Google: its place search covers Korea well (its routing
 * there is weak, but Jom estimates travel itself). China has no fallback.
 */
export const COUNTRY_FALLBACKS: Record<string, ProviderId[]> = {
  KR: ["google"],
};

/** Providers to try for a country, best first. */
export function providerChainForCountry(country: string): ProviderId[] {
  return [
    providerIdForCountry(country),
    ...(COUNTRY_FALLBACKS[country.toUpperCase()] ?? []),
    "mock", // only without any map keys, in local development
  ];
}
