import { describe, expect, it } from "vitest";
import { findProvider, providerIdForCountry, resolveProvider } from "@/lib/maps/registry";

const id = (country: string, env: Record<string, string>) => findProvider(country, env)?.id;
const ai = { ANTHROPIC_API_KEY: "a" };
const google = { GOOGLE_MAPS_API_KEY: "g" };
const naver = { NAVER_CLIENT_ID: "a", NAVER_CLIENT_SECRET: "b" };

describe("map provider registry", () => {
  it("routes China to Amap, Korea to NAVER and everything else to Google", () => {
    expect(providerIdForCountry("CN")).toBe("amap");
    expect(providerIdForCountry("kr")).toBe("naver");
    expect(providerIdForCountry("JP")).toBe("google");
    expect(providerIdForCountry("FR")).toBe("google");
  });

  it("uses a map service before Claude, and Google for Korea without NAVER", () => {
    expect(id("JP", { ...ai, ...google })).toBe("google");
    expect(id("KR", { ...ai, ...google })).toBe("google");
    expect(id("KR", { ...ai, ...google, ...naver })).toBe("naver");
  });

  it("takes China's places from Claude, never from Google", () => {
    expect(id("CN", { ...ai, ...google })).toBe("ai");
  });

  it("ignores an Amap key unless Amap is switched on, because its free terms don't cover a public app", () => {
    expect(id("CN", { ...ai, AMAP_WEB_SERVICE_KEY: "x" })).toBe("ai");
    expect(id("CN", { ...ai, AMAP_WEB_SERVICE_KEY: "x", JOM_USE_AMAP: "1" })).toBe("amap");
  });

  it("uses made-up sample places only without keys, and never in production", () => {
    expect(id("JP", {})).toBe("mock");
    expect(id("CN", { ...ai, JOM_USE_MOCK_LLM: "1" })).toBe("mock");
    expect(id("JP", { VERCEL_ENV: "production" })).toBeUndefined();
    expect(() => resolveProvider("JP", { VERCEL_ENV: "production" })).toThrow(/No place source/);
  });
});
