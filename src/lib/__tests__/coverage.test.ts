import { describe, expect, it } from "vitest";
import { coverageFor, notCoveredMessage } from "@/lib/maps/coverage";
import { liveProviders } from "@/lib/maps/registry";

const sample = [
  { city: "Shanghai", country: "CN" },
  { city: "Tokyo", country: "JP" },
  { city: "Seoul", country: "KR" },
];

describe("coverageFor", () => {
  it("without keys, only sample cities can be planned", () => {
    const info = { liveProviders: [], sampleCities: sample };
    expect(coverageFor("tokyo ", "JP", info)).toBe("sample");
    expect(coverageFor("Kuala Lumpur", "MY", info)).toBe("none");
    expect(notCoveredMessage("Kuala Lumpur", info)).toContain("Shanghai, Tokyo and Seoul");
  });
  it("a Google key opens every country Google serves, and Korea (until NAVER is set), but not China", () => {
    const info = { liveProviders: liveProviders({ GOOGLE_MAPS_API_KEY: "k" }), sampleCities: sample };
    expect(coverageFor("Kuala Lumpur", "MY", info)).toBe("live");
    expect(coverageFor("Chengdu", "CN", info)).toBe("none");
    expect(coverageFor("Shanghai", "CN", info)).toBe("sample");
    expect(coverageFor("Busan", "KR", info)).toBe("live");
  });
});
