import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { chineseWithClaude, needsChinese, withEnglishName } from "@/lib/maps/chinese-names";
import { haversineM, wgs84ToGcj02 } from "@/lib/maps/geo";
import { bestMatch } from "@/lib/maps/match-name";
import { AmapProvider } from "@/lib/maps/providers/amap";
import { locateHotel } from "@/lib/planner/booked-stays";

const gcj = (lat: number, lng: number) => {
  const g = wgs84ToGcj02({ lat, lng });
  return `${g.lng.toFixed(6)},${g.lat.toFixed(6)}`;
};
const KUNMING = { lat: 25.04, lng: 102.71 };
const poi = (name: string, typecode: string, lat = 25.02, lng = 102.72) => ({ id: name, name, typecode, location: gcj(lat, lng), biz_ext: [] });

/** Answers Amap calls and records them. `text` gets the search's parameters. */
function amap(text: (p: URLSearchParams) => unknown[], chinese: Record<string, string> = {}) {
  const calls: { path: string; params: URLSearchParams }[] = [];
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input));
    const path = url.pathname.replace("/v3/", "");
    calls.push({ path, params: url.searchParams });
    const body = path === "geocode/geo" ? { status: "1", geocodes: [{ location: gcj(KUNMING.lat, KUNMING.lng), citycode: "0871", adcode: "530100" }] } : { status: "1", pois: text(url.searchParams) };
    return new Response(JSON.stringify(body));
  });
  return { calls, provider: new AmapProvider("k", async (t) => chinese[t] ?? t, { gapMs: 0, busyWaitMs: 0 }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("matching a name to a map listing", () => {
  const branches = [{ name: "云栖酒店(昆明翠湖店)" }, { name: "云栖酒店(昆明车站北广场店)" }, { name: "云栖酒店(大理古城店)" }];

  it("picks the branch in the brackets, however the brackets are typed", () => {
    expect(bestMatch("云栖酒店(昆明车站北广场站)", branches)?.name).toBe("云栖酒店(昆明车站北广场店)");
    expect(bestMatch("云栖酒店（大理古城店）", branches)?.name).toBe("云栖酒店(大理古城店)");
  });

  it("never settles for another branch or another place", () => {
    expect(bestMatch("云栖酒店(景洪告庄店)", branches)).toBeNull();
    expect(bestMatch("滇味小馆", branches)).toBeNull();
  });
});

describe("Amap adapter", () => {
  it("finds a hotel's exact branch, looking past the first page's other branches", async () => {
    const { provider, calls } = amap((p) =>
      p.get("keywords")!.includes("(") ? [poi("云栖酒店(昆明翠湖店)", "100100", 25.05, 102.7)] : [poi("云栖酒店(昆明翠湖店)", "100100", 25.05, 102.7), poi("云栖酒店(昆明车站北广场店)", "100100", 25.017, 102.722)],
    );
    const at = await locateHotel("云栖酒店(昆明车站北广场站)", { city: "Kunming", country: "CN" }, provider);
    expect(haversineM(at!, { lat: 25.017, lng: 102.722 })).toBeLessThan(20);
    expect(calls[1].params.get("city")).toBe("0871");
    expect(calls[1].params.get("types")).toBe("100000");
  });

  it("gives no pin rather than another branch, or a namesake in another province", async () => {
    const { provider } = amap((p) => (p.get("citylimit") ? [poi("云栖酒店(昆明翠湖店)", "100100")] : [poi("云栖酒店(昆明车站北广场店)", "100100", 39.9, 116.4)]));
    expect(await locateHotel("云栖酒店(昆明车站北广场站)", { city: "Kunming", country: "CN" }, provider)).toBeNull();
  });

  it("finds a named sight by its Chinese name, and never a hotel or station named after it", async () => {
    const { provider } = amap(() => [poi("崇圣寺三塔酒店", "100100"), poi("崇圣寺三塔公交站", "150700"), poi("崇圣寺三塔", "110202")], { "Three Pagodas": "崇圣寺三塔" });
    expect((await provider.findPlace("Three Pagodas", "Dali"))?.place).toMatchObject({ name: "崇圣寺三塔", category: "sight", provider: "amap" });
  });

  it("searches in Chinese with the city's code, and by rank rather than distance", async () => {
    const { provider, calls } = amap(() => [], { "vegetarian lunch": "素食午餐" });
    await provider.searchPlaces({ city: "Kunming", country: "CN", category: "food", query: "vegetarian lunch" });
    expect(Object.fromEntries(calls[1].params)).toMatchObject({ keywords: "素食午餐", city: "0871", citylimit: "true" });
    await provider.searchPlaces({ city: "Kunming", country: "CN", category: "food", near: KUNMING });
    expect([calls[2].path, calls[2].params.get("sortrule")]).toEqual(["place/around", "weight"]);
  });

  it("reads real driving times, one request for each destination", async () => {
    const sent: URLSearchParams[] = [];
    vi.stubGlobal("fetch", async (input: string | URL) => {
      sent.push(new URL(String(input)).searchParams);
      return Response.json(sent.length === 1
        ? { status: "1", results: [{ origin_id: "1", dest_id: "1", distance: "38250", duration: "3900" }, { origin_id: "2", dest_id: "1", distance: "0", duration: "0", info: "x", code: "1" }] }
        : { status: "1", results: [{ origin_id: "1", dest_id: "1", distance: "4000", duration: "601" }] });
    });
    const [oldTown, eastShore, island] = [{ lat: 25.69, lng: 100.16 }, { lat: 25.66, lng: 100.26 }, { lat: 25.9, lng: 100.1 }];
    const provider = new AmapProvider("k", undefined, { gapMs: 0, busyWaitMs: 0 });
    const times = await provider.driveTimes([{ from: oldTown, to: eastShore }, { from: eastShore, to: oldTown }, { from: island, to: eastShore }]);
    expect(times).toEqual([{ minutes: 65, km: 38.3 }, { minutes: 11, km: 4 }, null]);
    expect(sent.map((p) => [p.get("origins")!.split("|").length, p.get("type")])).toEqual([[2, "1"], [1, "1"]]);
  });

  it("waits and asks again when Amap says it is busy, and reports any other refusal", async () => {
    const answers = [{ status: "0", info: "CUQPS_HAS_EXCEEDED_THE_LIMIT" }, { status: "1", geocodes: [{ location: gcj(KUNMING.lat, KUNMING.lng), citycode: [] , adcode: "530100" }] }, { status: "0", info: "INVALID_USER_KEY" }];
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(answers.shift())));
    const provider = new AmapProvider("k", undefined, { gapMs: 0, busyWaitMs: 0 });
    expect(await provider.geocode("昆明市")).not.toBeNull();
    await expect(provider.searchPlaces({ city: "昆明市", country: "CN", category: "sight" })).rejects.toThrow(/INVALID_USER_KEY/);
  });
});

describe("Chinese names", () => {
  const claude = (text: string, stop_reason = "end_turn") => {
    const create = vi.fn(async () => ({ stop_reason, content: [{ type: "text", text }] }));
    return { create, toChinese: chineseWithClaude("k", { messages: { create } } as unknown as Anthropic) };
  };

  it("asks only for text without Chinese or with an English gloss, and once per text", async () => {
    expect(needsChinese("云栖酒店(昆明车站北广场站)")).toBe(false);
    expect(needsChinese("云栖酒店 (Yunqi Hotel, Station North)")).toBe(true);
    const { create, toChinese } = claude("云南省昆明市");
    expect(await toChinese("昆明市", "address")).toBe("昆明市");
    expect([await toChinese("Kunming", "address"), await toChinese("Kunming", "address")]).toEqual(["云南省昆明市", "云南省昆明市"]);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("keeps the original text when Claude gives nothing usable", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await claude("I don't know").toChinese("Nowhere A", "name")).toBe("Nowhere A");
    expect(await claude("大理", "refusal").toChinese("Nowhere B", "name")).toBe("Nowhere B");
  });

  it("shows a place asked for in English under both names", () => {
    const place = { provider: "amap" as const, providerPlaceId: "1", name: "崇圣寺三塔", category: "sight" as const, location: KUNMING, tags: [] };
    expect(withEnglishName(place, "Three Pagodas")).toMatchObject({ name: "Three Pagodas", localName: "崇圣寺三塔" });
    expect(withEnglishName(place, "三塔")).toBe(place);
  });
});
