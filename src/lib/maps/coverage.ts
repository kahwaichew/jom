import { providerChainForCountry } from "./registry-rules";
import type { ProviderId } from "./types";

/** What the server has set up. Free of server imports, so the form can warn before anyone spends a plan. */
export type CoverageInfo = { liveProviders: ProviderId[] };

/** Can Jom plan in this country right now? */
export function isCovered(country: string, info: CoverageInfo): boolean {
  return providerChainForCountry(country).some((id) => info.liveProviders.includes(id));
}

export function notCoveredMessage(city: string): string {
  return `Jom can't plan ${city.trim() || "that city"} yet: no map is connected for that country.`;
}
