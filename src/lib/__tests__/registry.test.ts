import { describe, expect, it } from "vitest";
import { findProvider, providerIdForCountry, resolveProvider } from "@/lib/maps/registry";

const id = (country: string, env: Record<string, string>) => findProvider(country, env)?.id;
const google = { GOOGLE_MAPS_API_KEY: "g" };
const naver = { NAVER_CLIENT_ID: "a", NAVER_CLIENT_SECRET: "b" };

describe("map provider registry", () => {
  it("routes China to Amap, Korea to NAVER and everything else to Google", () => {
    expect(providerIdForCountry("CN")).toBe("amap");
    expect(providerIdForCountry("kr")).toBe("naver");
    expect(providerIdForCountry("JP")).toBe("google");
    expect(providerIdForCountry("FR")).toBe("google");
  });

  it("uses the real adapter when its key is present", () => {
    expect(id("CN", { ...google, AMAP_WEB_SERVICE_KEY: "x" })).toBe("amap");
    expect(id("KR", { ...google, ...naver })).toBe("naver");
    expect(id("JP", google)).toBe("google");
  });

  it("uses Google for Korea when NAVER has no key, but never for China", () => {
    expect(id("KR", google)).toBe("google");
    expect(id("CN", google)).toBeUndefined();
    expect(() => resolveProvider("CN", google)).toThrow(/No map provider/);
  });

  it("uses made-up sample places only without any map key, and never on the live site", () => {
    expect(id("JP", {})).toBe("mock");
    expect(id("JP", { VERCEL_ENV: "production" })).toBeUndefined();
  });
});
