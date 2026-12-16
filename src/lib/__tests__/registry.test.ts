import { describe, expect, it } from "vitest";
import { providerIdForCountry, resolveProvider } from "@/lib/maps/registry";
import { coverageFor } from "@/lib/maps/coverage";

describe("map provider registry", () => {
  it("routes China to Amap, Korea to NAVER and everything else to Google", () => {
    expect(providerIdForCountry("CN")).toBe("amap");
    expect(providerIdForCountry("kr")).toBe("naver");
    expect(providerIdForCountry("JP")).toBe("google");
    expect(providerIdForCountry("FR")).toBe("google");
  });

  it("falls back to curated data when the provider has no key", () => {
    const r = resolveProvider("JP", {});
    expect(r.wanted).toBe("google");
    expect(r.usingFallback).toBe(true);
    expect(r.provider.id).toBe("curated");
  });

  it("uses the real adapter when its key is present", () => {
    expect(
      resolveProvider("CN", { AMAP_WEB_SERVICE_KEY: "x" }).provider.id,
    ).toBe("amap");
    expect(
      resolveProvider("KR", { NAVER_CLIENT_ID: "a", NAVER_CLIENT_SECRET: "b" })
        .provider.id,
    ).toBe("naver");
    expect(
      resolveProvider("JP", { GOOGLE_MAPS_API_KEY: "x" }).provider.id,
    ).toBe("google");
  });

  it("uses Google for Korea when NAVER has no key, but never for China", () => {
    const kr = resolveProvider("KR", { GOOGLE_MAPS_API_KEY: "x" });
    expect(kr.provider.id).toBe("google");
    expect(kr.usingFallback).toBe(false);
    expect(
      resolveProvider("KR", {
        GOOGLE_MAPS_API_KEY: "x",
        NAVER_CLIENT_ID: "a",
        NAVER_CLIENT_SECRET: "b",
      }).provider.id,
    ).toBe("naver");
    expect(
      resolveProvider("CN", { GOOGLE_MAPS_API_KEY: "x" }).provider.id,
    ).toBe("curated");
    expect(
      coverageFor("Busan", "KR", {
        liveProviders: ["google"],
        sampleCities: [],
      }),
    ).toBe("live");
    expect(
      coverageFor("Chengdu", "CN", {
        liveProviders: ["google"],
        sampleCities: [],
      }),
    ).toBe("none");
  });
});
