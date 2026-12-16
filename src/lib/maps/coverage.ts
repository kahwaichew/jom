import { providerChainForCountry } from "./registry-rules";
import type { ProviderId } from "./types";

/**
 * Which destinations Jom can plan right now. Free of server imports, so the
 * form can warn before anyone spends a plan.
 *  - "live": the country's map provider has a key, so any city works.
 *  - "sample": no key, but the city has a curated starter list.
 *  - "none": neither, so planning would fail.
 */
export type Coverage = "live" | "sample" | "none";

export type CoverageInfo = {
  liveProviders: ProviderId[];
  sampleCities: { city: string; country: string }[];
};

export function coverageFor(
  city: string,
  country: string,
  info: CoverageInfo,
): Coverage {
  if (
    providerChainForCountry(country).some((id) =>
      info.liveProviders.includes(id),
    )
  )
    return "live";
  const c = city.trim().toLowerCase();
  if (info.sampleCities.some((s) => s.city.toLowerCase() === c))
    return "sample";
  return "none";
}

export function sampleCityList(info: CoverageInfo): string {
  const names = info.sampleCities.map((s) => s.city);
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

export function notCoveredMessage(city: string, info: CoverageInfo): string {
  return `Jom can't plan ${city.trim() || "that city"} yet. For now it plans ${sampleCityList(info)}, and more cities open up once live maps are connected.`;
}
