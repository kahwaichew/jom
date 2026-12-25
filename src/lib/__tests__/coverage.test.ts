import { describe, expect, it } from "vitest";
import { isCovered } from "@/lib/maps/coverage";
import { liveProviders } from "@/lib/maps/registry";

const covered = (country: string, env: Record<string, string>) => isCovered(country, { liveProviders: liveProviders({ VERCEL_ENV: "production", ...env }) });

describe("isCovered", () => {
  it("a Google key opens every country Google serves, and Korea (until NAVER is set), but not China", () => {
    const env = { GOOGLE_MAPS_API_KEY: "k" };
    expect(covered("MY", env)).toBe(true);
    expect(covered("KR", env)).toBe(true);
    expect(covered("CN", env)).toBe(false);
  });
  it("an Amap key opens China", () => {
    expect(covered("CN", { AMAP_WEB_SERVICE_KEY: "k" })).toBe(true);
  });
  it("nothing is covered on the live site without a map key", () => {
    expect(covered("JP", {})).toBe(false);
  });
});
