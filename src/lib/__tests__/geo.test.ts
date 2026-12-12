import { describe, expect, it } from "vitest";
import { estimateTravel, gcj02ToWgs84, haversineM, wgs84ToGcj02 } from "@/lib/maps/geo";

describe("geo", () => {
  it("measures distance between two Shanghai landmarks", () => {
    const bund = { lat: 31.24, lng: 121.49 };
    const yuGarden = { lat: 31.2272, lng: 121.4921 };
    expect(haversineM(bund, yuGarden)).toBeGreaterThan(1300);
    expect(haversineM(bund, yuGarden)).toBeLessThan(1600);
  });

  it("shifts mainland China coordinates by a few hundred metres for GCJ-02", () => {
    const p = { lat: 31.2304, lng: 121.4737 };
    const g = wgs84ToGcj02(p);
    const shift = haversineM(p, g);
    expect(shift).toBeGreaterThan(200);
    expect(shift).toBeLessThan(800);
  });

  it("round-trips GCJ-02 back to WGS-84 within a metre", () => {
    const p = { lat: 31.2304, lng: 121.4737 };
    expect(haversineM(p, gcj02ToWgs84(wgs84ToGcj02(p)))).toBeLessThan(1);
  });

  it("leaves coordinates outside China untouched", () => {
    const tokyo = { lat: 35.68, lng: 139.76 };
    expect(wgs84ToGcj02(tokyo)).toEqual(tokyo);
  });

  it("walks short hops and takes transit for long ones", () => {
    expect(estimateTravel({ lat: 31.24, lng: 121.49 }, { lat: 31.2272, lng: 121.4921 }).mode).toBe("transit");
    expect(estimateTravel({ lat: 31.2272, lng: 121.4921 }, { lat: 31.2276, lng: 121.4915 }).mode).toBe("walk");
  });
});
