import { describe, expect, it } from "vitest";
import { isCovered } from "@/lib/maps/coverage";
import { liveProviders } from "@/lib/maps/registry";

describe("isCovered", () => {
  it("covers every country once Claude is connected, China included", () => {
    const info = { liveProviders: liveProviders({ ANTHROPIC_API_KEY: "k" }) };
    for (const c of ["MY", "CN", "KR", "JP"]) expect(isCovered(c, info)).toBe(true);
  });
  it("with only a Google key, covers what Google serves and Korea, but not China", () => {
    const info = { liveProviders: liveProviders({ GOOGLE_MAPS_API_KEY: "k", VERCEL_ENV: "production" }) };
    expect(isCovered("MY", info)).toBe(true);
    expect(isCovered("KR", info)).toBe(true);
    expect(isCovered("CN", info)).toBe(false);
  });
});
