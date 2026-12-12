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
