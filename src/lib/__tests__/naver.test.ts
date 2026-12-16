import { afterEach, describe, expect, it, vi } from "vitest";
import { NaverProvider, naverCoord } from "@/lib/maps/providers/naver";

afterEach(() => vi.unstubAllGlobals());

describe("NAVER API HUB adapter", () => {
  it("reads coordinates in degrees or scaled by 1e7", () => {
    expect(naverCoord("126.9770")).toBeCloseTo(126.977);
    expect(naverCoord("1269770000")).toBeCloseTo(126.977);
  });

  it("calls API HUB local search with NCP headers", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        items: [
          {
            title: "<b>경복궁</b>",
            link: "",
            category: "",
            roadAddress: "사직로 161",
            mapx: "1269770000",
            mapy: "375796000",
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const places = await new NaverProvider("id", "secret").searchPlaces({
      city: "서울",
      country: "KR",
      category: "sight",
      query: "경복궁",
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toMatch(
      /^https:\/\/naverapihub\.apigw\.ntruss\.com\/search\/v1\/local\?/,
    );
    expect(init.headers).toEqual({
      "X-NCP-APIGW-API-KEY-ID": "id",
      "X-NCP-APIGW-API-KEY": "secret",
    });
    expect(places[0].name).toBe("경복궁");
    expect(places[0].location.lat).toBeCloseTo(37.5796);
  });
});
