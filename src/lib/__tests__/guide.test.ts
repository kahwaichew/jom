import { afterEach, describe, expect, it, vi } from "vitest";
import { Trip } from "@/lib/domain/schemas";
import { breakWord, fontsFor } from "@/lib/guide/fonts";
import { LABELS } from "@/lib/guide/labels";
import { buildGuide, flightOrigin, guideVersion, staleness } from "@/lib/guide/model";
import { MAX_HEIGHT, renderGuide } from "@/lib/guide/pdf";
import { pickCovers } from "@/lib/covers/pick";
import { coverChoices, coverSize, findBackground, findPhotos, type GuidePhoto, loadPhotos, namesPlace, toPhoto } from "@/lib/guide/photos";
import { GuideText } from "@/lib/guide/types";
import { AnthropicGuideWriter, DemoGuideWriter, guideInput, guidePlaces, toGuideText } from "@/lib/guide/writer";
import { daNang, zhOutput } from "./guide-fixture";

const none = { cover: null, places: new Map() };
const zhText = () => toGuideText(zhOutput, daNang, "Malaysia");
const clone = () => structuredClone(daNang);

describe("what Claude is asked and what is kept", () => {
  it("describes each place once, leaves hotels, bookings and the traveller's own notes out", () => {
    const input = guideInput(daNang, "zh-Hans", "");
    expect(input.places.map((p) => p.name)).toEqual(["Linh Ung Pagoda", "My Khe Beach", "Bếp Cuốn Đà Nẵng", "Han Market", "Da Nang Cathedral", "Dragon Bridge"]);
    expect(input.days[1].stops).toEqual(["p2", "p4", "p5", "p6"]);
    expect(input).toMatchObject({ guideLanguage: "Simplified Chinese", travellersComeFrom: "not given", allergies: "peanuts", generalTips: ["November is the rainy season: pack a light raincoat."] });
    const sent = JSON.stringify(input);
    expect(sent).not.toContain("SECRET NOTE");
    expect(sent).not.toContain("Seashore Hotel");
    expect(sent).not.toContain("Kuala Lumpur");
  });

  it("knows where they come from by their flight there, not by later or home flights", () => {
    expect(flightOrigin(daNang)).toBe("Kuala Lumpur");
    const withTickets = (tickets: Partial<(typeof daNang.preferences.tickets)[number]>[]) => ({ preferences: { ...daNang.preferences, tickets: tickets.map((t) => ({ ...daNang.preferences.tickets[0], ...t })) } });
    expect(flightOrigin(withTickets([]))).toBe("");
    expect(flightOrigin(withTickets([{ mode: "train" }]))).toBe("");
    expect(flightOrigin(withTickets([{ from: "Da Nang (DAD)", to: "Kuala Lumpur" }]))).toBe("");
    expect(flightOrigin(withTickets([{ from: "Hanoi", departAt: "2027-11-03T09:00" }]))).toBe("");
    expect(flightOrigin(withTickets([{ from: "Bangkok" }, { from: "Singapore", departAt: "2027-11-01T22:00" }]))).toBe("Singapore");
  });

  it("gives a PDF a new version when the plan or the text changes", () => {
    const v = guideVersion(daNang, { en: { title: "A" } });
    expect(guideVersion(structuredClone(daNang), { en: { title: "A" } })).toBe(v);
    expect(guideVersion(daNang, { en: { title: "B" } })).not.toBe(v);
    expect(guideVersion({ ...daNang, plan: { ...daNang.plan!, title: "Changed" } }, { en: { title: "A" } })).not.toBe(v);
  });

  it("maps short ids back, drops unknown ones and repeated cards, and survives storage", () => {
    const text = toGuideText({ ...zhOutput, prep: [...zhOutput.prep, zhOutput.prep[0]], places: [...zhOutput.places, { ...zhOutput.places[0], id: "p99" }] }, daNang, "Malaysia");
    expect(Object.keys(text.places)).toHaveLength(6);
    expect(text.places["g-market"].name).toBe("韩市场");
    expect(text.prep).toHaveLength(5);
    expect(GuideText.parse(JSON.parse(JSON.stringify(text)))).toEqual(text);
  });

  it("never loses a day's note or mismatches dishes", () => {
    const text = toGuideText(
      { ...zhOutput, days: [{ day: 1, theme: "x", notes: ["只有一条"] }], places: zhOutput.places.map((p) => (p.id === "p3" ? { ...p, dishes: ["只有一个"] } : p)) },
      daNang,
      "",
    );
    expect(text.days[0].notes).toHaveLength(2);
    expect(text.places["g-bep"].dishes).toEqual([]);
  });

  it("prints the steps inside a long visit in the guide's language, or the plan's words when they don't match", () => {
    const t = clone();
    t.plan!.days[0].stops[1].inside = [{ start: "15:00", name: "Lady Buddha", kind: "see", note: "Go early." }, { start: "16:00", name: "Garden cafe", kind: "eat", note: "" }];
    const guide = (inside: { name: string; note: string }[]) =>
      buildGuide(t, "zh-Hans", toGuideText({ ...zhOutput, places: zhOutput.places.map((p) => (p.id === "p1" ? { ...p, inside } : p)) }, t, ""), none).days[0].places[0].inside;
    expect(guideInput(t, "zh-Hans", "").places[0].inside).toEqual([{ name: "Lady Buddha", note: "Go early." }, { name: "Garden cafe", note: "" }]);
    expect(guide([{ name: "观音像", note: "早点去。" }, { name: "花园咖啡馆", note: "" }])).toEqual([
      { time: "15:00", name: "观音像", note: "早点去。", eat: false },
      { time: "16:00", name: "花园咖啡馆", note: "", eat: true },
    ]);
    expect(guide([{ name: "只有一个", note: "" }]).map((x) => x.name)).toEqual(["Lady Buddha", "Garden cafe"]);
  });

  it("reads Claude's answer through the shared parser and logs its cost", async () => {
    const finalMessage = async () => ({ content: [{ type: "text", text: JSON.stringify(zhOutput) }], stop_reason: "end_turn", usage: { input_tokens: 3000, output_tokens: 4000 } });
    const stream = vi.fn(() => ({ finalMessage }));
    const { text, usage } = await new AnthropicGuideWriter("k", "claude-haiku-5-5", { messages: { stream } } as never).write(daNang, "zh-Hans", "Malaysia");
    expect(text.title).toBe("越南岘港之旅");
    expect(usage.costUsd).toBeCloseTo(0.0023);
    expect(JSON.stringify(stream.mock.calls[0])).toContain("Malaysia");
  });
});

describe("the guide's contents", () => {
  it("puts tickets in time order, translates meals and names, and prints each place once", () => {
    const g = buildGuide(daNang, "zh-Hans", zhText(), none);
    expect(g.days[0].rows.map((r) => r.text)).toEqual(["航班：Kuala Lumpur → Da Nang", "入住：Seashore Hotel", "山茶半岛灵应寺", "美溪海滩", "晚餐：Bếp Cuốn Đà Nẵng"]);
    expect(g.days[0].places.map((p) => p.name)).toEqual(["山茶半岛灵应寺（Linh Ung Pagoda）", "美溪海滩（My Khe Beach）", "Bếp Cuốn Đà Nẵng"]);
    expect(g.days[1].places.map((p) => p.id)).toEqual(["g-market", "g-cath", "g-bridge"]);
    expect(g.days[1].rows[1].hint).toBe("打车12分钟 · 请先确认营业时间");
    expect(g.dates).toBe("2027年11月2日 — 11月3日");
    expect(g.days[0].date).toBe("11月2日（星期二）");
    expect(g.highlights.split("  ·  ")).toHaveLength(4);
    expect(g.prep[0].foot).toBe(LABELS["zh-Hans"].entryCheck);
  });

  it("works with no written text, from the plan's own notes", () => {
    const g = buildGuide(daNang, "en", null, none);
    expect(g.title).toBe("2 days in Da Nang");
    expect(g.general).toEqual(["November is the rainy season: pack a light raincoat."]);
    expect(g.days[0].places[0]).toMatchObject({ name: "Linh Ung Pagoda (Chùa Linh Ứng)", about: "Go for the sea view and the tall Lady Buddha.", tip: null });
    expect(g.days[0].notes).toHaveLength(2);
    expect(g.dates).toBe("2 Nov to 3 Nov 2027");
  });

  it("falls back to the plan where it changed after writing, and counts the changes", () => {
    const text = zhText();
    expect(staleness(daNang, text)).toBe(0);
    const edited = clone();
    edited.plan!.days[1].stops[1].place = { ...edited.plan!.days[1].stops[1].place, providerPlaceId: "g-new", name: "Con Market" };
    edited.plan!.days[1].theme = "Markets";
    expect(staleness(edited, text)).toBe(2);
    const day = buildGuide(edited, "zh-Hans", text, none).days[1];
    expect(day.theme).toBe("Markets");
    expect(day.places[0]).toMatchObject({ name: "Con Market (Chợ Hàn)".replace(" (", "（").replace(")", "）"), about: "Bargain politely." });
    expect(day.places[1].name).toContain("粉红大教堂");
  });
});

describe("fonts and line breaks", () => {
  it("covers Vietnamese, Chinese, Japanese and Korean, and reports what it cannot print", () => {
    for (const lang of ["en", "zh-Hans"] as const) {
      const { families, missing } = fontsFor("Bếp Cuốn 豫园 渋谷 한옥 → 🍜 วัด", lang);
      expect(families).toContain("Noto Sans KR");
      expect(missing).toEqual(new Set(["🍜", "ว", "ั", "ด"]));
    }
    // One font for a whole Chinese guide: a second one would let lines break before "。".
    expect(fontsFor("灵应寺（Chùa Linh Ứng），很美。", "zh-Hans").families).toEqual(["Noto Sans SC"]);
  });
  it("breaks Chinese anywhere except before closing or after opening punctuation, and leaves English whole", () => {
    expect(breakWord("Temple")).toEqual(["Temple"]);
    expect(breakWord("你好，（VND）。").filter(Boolean)).toEqual(["你", "好，", "（VND）。"]);
    expect(breakWord("你好，（VND）。").join("")).toBe("你好，（VND）。");
  });
});

const file = (title: string, over: Record<string, unknown> = {}, license = "CC BY-SA 4.0") => ({
  title: `File:${title}.jpg`,
  imageinfo: [
    { thumburl: `https://upload.wikimedia.org/thumb/a/${encodeURIComponent(title)}.jpg/500px-x.jpg`, width: 3000, height: 2000, mime: "image/jpeg", descriptionurl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`, extmetadata: { Artist: { value: '<a href="#">Ann &amp; Bo</a>' }, LicenseShortName: { value: license } }, ...over },
  ],
});

describe("free photos", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("matches a photo to a place by its own name, never by the city alone", () => {
    const linh = { name: "Linh Ung Pagoda", localName: "Chùa Linh Ứng" };
    expect(namesPlace("File:Linh Ung temple Da Nang 2019.jpg", linh, ["Da Nang"])).toBe(true);
    expect(namesPlace("File:Chùa Linh Ứng.jpg", linh, ["Da Nang"])).toBe(true);
    expect(namesPlace("File:Da Nang skyline.jpg", linh, ["Da Nang"])).toBe(false);
    expect(namesPlace("File:Shanghai at night.jpg", { name: "Shanghai Museum" }, ["Shanghai"])).toBe(false);
    expect(namesPlace("File:Shanghai Museum hall.jpg", { name: "Shanghai Museum" }, ["Shanghai"])).toBe(true);
    expect(namesPlace("File:Old street market.jpg", { name: "Night Market" }, ["Da Nang"])).toBe(false);
  });

  it("accepts only reusable licences and real photos, and names the author", () => {
    expect(toPhoto(file("A"))).toMatchObject({ author: "Ann & Bo", license: "CC BY-SA 4.0" });
    expect(toPhoto(file("A", {}, "CC BY-NC 2.0"))).toBeNull();
    expect(toPhoto(file("A", {}, "Fair use"))).toBeNull();
    expect(toPhoto(file("A", { mime: "image/svg+xml" }))).toBeNull();
    expect(toPhoto(file("A", { width: 300 }))).toBeNull();
    expect(toPhoto(file("City map"))).toBeNull();
    expect(coverSize(toPhoto(file("A"))!)).toContain("/1280px-");
  });

  it("finds photos near each sight and for dishes that are food, and leaves out what fails", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 1, 2]);
    vi.stubGlobal("fetch", async (input: string) => {
      const u = new URL(input);
      const q = u.searchParams;
      if (u.hostname === "upload.wikimedia.org") return new Response(jpeg);
      if (q.get("generator") && q.get("ggscoord")!.startsWith("16.0667")) return new Response("broken", { status: 500 });
      if (u.hostname === "commons.wikimedia.org" && q.get("generator")) return Response.json({ query: { pages: [file("Linh Ung statue"), file("Da Nang harbour"), file("Dragon Bridge at night")] } });
      if (u.hostname === "commons.wikimedia.org") return Response.json({ query: { pages: q.get("titles")!.split("|").map((t) => file(t.replace(/^File:|\.jpg$/g, ""))) } });
      return Response.json({
        query: {
          redirects: [{ from: "Bánh xèo", to: "Banh xeo" }],
          pages: [
            { title: "Linh Ung Pagoda", pageimage: "Lady_Buddha.jpg", coordinates: [{ lat: 16.1, lon: 108.28 }] },
            { title: "Han Market", pageimage: "Another_country.jpg", coordinates: [{ lat: 1, lon: 1 }] },
            { title: "Banh xeo", description: "Vietnamese savoury pancake", pageimage: "Banh_xeo.jpg" },
            { title: "Gỏi cuốn", description: "Town in Vietnam", pageimage: "Town.jpg" },
          ],
        },
      });
    });
    const stops = guidePlaces(daNang);
    const { found, busy } = await findPhotos(stops, ["Da Nang"]);
    expect(busy).toBe(false);
    expect(found.has("g-market")).toBe(false);
    expect(found.get("g-linh")!.map((p) => p.title)).toEqual(["Lady Buddha", "Linh Ung statue"]);
    expect(found.get("g-bridge")!.map((p) => p.title)).toEqual(["Dragon Bridge at night"]);
    expect(found.get("g-bep")!.map((p) => p.caption)).toEqual(["Bánh xèo"]);
    expect(found.has("g-cath")).toBe(false);
    const loaded = await loadPhotos(found, stops);
    expect(loaded.cover?.title).toBe("Lady Buddha");
    expect(loaded.places.get("g-linh")).toHaveLength(2);
    const zh = buildGuide(daNang, "zh-Hans", zhText(), loaded);
    expect(zh.days[0].places[2].photos[0].caption).toBe("越南煎饼");
    expect(zh.credits).toHaveLength(4);
  });

  it("makes a guide without photos when Wikimedia is down", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    const { found, busy } = await findPhotos(guidePlaces(daNang), ["Da Nang"]);
    expect(busy).toBe(false);
    const loaded = await loadPhotos(found, guidePlaces(daNang));
    expect(loaded).toEqual({ cover: null, places: new Map<string, GuidePhoto[]>() });
  });
});

describe("more attractive photos", () => {
  afterEach(() => vi.unstubAllGlobals());
  const rated = (title: string, value: string, over = {}) => {
    const f = file(title, over);
    Object.assign(f.imageinfo[0].extmetadata!, { Artist: { value: title }, Assessments: { value } });
    return f;
  };

  it("reads how Commons reviewers rated a photo", () => {
    expect(toPhoto(rated("A", "featured|quality"))!.rating).toBe(2);
    expect(toPhoto(rated("A", "valued"))!.rating).toBe(1);
    expect(toPhoto(file("A"))!.rating).toBe(0);
  });

  it("puts rated photos of famous sights first, and uses the best one as the cover", async () => {
    const searches: string[] = [];
    vi.stubGlobal("fetch", async (input: string) => {
      const u = new URL(input);
      const q = u.searchParams;
      if (u.hostname === "upload.wikimedia.org") return new Response(Buffer.from([0xff, 0xd8, 1, 2]));
      if (q.get("generator") === "search") {
        searches.push(q.get("gsrsearch")!);
        return Response.json({ query: { pages: [rated("Dragon Bridge fire", "featured|quality"), rated("Marble lion statue", "quality")] } });
      }
      if (q.get("generator")) {
        const crowd = Array.from({ length: 47 }, (_, i) => file(`Street ${i}`));
        const bridge = [rated("Dragon Bridge parking lot", ""), rated("Dragon Bridge small", "", { width: 900, height: 700 }), rated("Dragon Bridge wide", "")];
        // Only the bridge is busy enough to fill an answer. The pagoda has one plain photo.
        return Response.json({ query: { pages: q.get("ggscoord")!.startsWith("16.1") ? [rated("Linh Ung statue", "")] : [...bridge, ...crowd] } });
      }
      return Response.json({ query: { pages: [] } });
    });
    const stops = guidePlaces(daNang).filter((s) => ["g-linh", "g-bridge"].includes(s.place.providerPlaceId));
    const { found } = await findPhotos(stops, ["Da Nang"]);
    expect(searches).toEqual([expect.stringMatching(/^nearcoord:1km,[\d.]+,[\d.]+ incategory:"Quality images\|Featured pictures on Wikimedia Commons"$/)]);
    expect(found.get("g-bridge")!.map((p) => p.title)).toEqual(["Dragon Bridge fire", "Dragon Bridge wide", "Dragon Bridge small"]);
    expect((await loadPhotos(found, stops)).cover?.title).toBe("Dragon Bridge fire");
  });
});

describe("history and culture", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("gives Claude the start of articles about the plan's own sights, not of namesakes", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({
        query: {
          pages: [
            { title: "Linh Ung Pagoda", extract: "A pagoda\n built by fishermen. ".repeat(60), coordinates: [{ lat: 16.1, lon: 108.28 }] },
            { title: "Han Market", extract: "Somewhere else.", coordinates: [{ lat: 1, lon: 1 }] },
          ],
        },
      }),
    );
    const background = await findBackground(guidePlaces(daNang));
    expect([...background.keys()]).toEqual(["g-linh"]);
    expect(background.get("g-linh")).toMatch(/^A pagoda built by fishermen\./);
    expect(background.get("g-linh")!.length).toBeLessThanOrEqual(700);
    const places = guideInput(daNang, "en", "", background).places;
    expect(places.filter((p) => p.background).map((p) => p.name)).toEqual(["Linh Ung Pagoda"]);
  });

  it("writes without them when Wikipedia is down", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    expect((await findBackground(guidePlaces(daNang))).size).toBe(0);
  });

  it("prints a place's story, and older guides without one still open", () => {
    const text = zhText();
    const none = { cover: null, places: new Map() };
    const stories = buildGuide(daNang, "zh-Hans", text, none).days.flatMap((d) => d.places.map((p) => p.story)).filter(Boolean);
    expect(stories).toEqual(["相传当地渔民曾在海边发现一尊佛像，便建庙供奉，祈求风平浪静。"]);
    const old = structuredClone(text) as unknown as { places: Record<string, { story?: string }> };
    for (const p of Object.values(old.places)) delete p.story;
    expect(Object.values(GuideText.parse(old).places).every((p) => p.story === "")).toBe(true);
  });
});

describe("when Wikimedia says too many requests", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("waits once, then stops asking and says so", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => (calls.push(u), new Response("slow down", { status: 429, headers: { "retry-after": "0" } })));
    const { found, busy } = await findPhotos(guidePlaces(daNang), ["Da Nang"]);
    expect(busy).toBe(true);
    expect(found.size).toBe(0);
    expect(calls).toHaveLength(2);
  });
});

describe("plan covers", () => {
  afterEach(() => vi.unstubAllGlobals());
  const photo = (n: string) => toPhoto(file(n))!;
  const plan = [{ stops: guidePlaces(daNang), cities: ["Da Nang"] }];

  it("chooses among photos of the plan's own sights, wide ones only", async () => {
    vi.stubGlobal("fetch", async (input: string) => {
      const u = new URL(input);
      if (u.hostname === "en.wikipedia.org") return Response.json({ query: { pages: [{ title: "Linh Ung Pagoda", pageimage: "Lady_Buddha.jpg", coordinates: [{ lat: 16.1, lon: 108.28 }] }] } });
      if (u.searchParams.get("generator")) return Response.json({ query: { pages: [file("Linh Ung statue"), file("Linh Ung tall", { width: 1000, height: 1500 }), file("Linh Ung parking lot"), file("Da Nang harbour")] } });
      return Response.json({ query: { pages: [file("Lady Buddha")] } });
    });
    expect((await coverChoices(plan))[0].map((p) => p.title)).toEqual(["Lady Buddha", "Linh Ung statue"]);
  });

  it("asks once and gives up when Wikimedia is busy, so pages don't wait", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, new Response("slow down", { status: 429, headers: { "retry-after": "1" } })));
    expect(await coverChoices([...plan, ...plan])).toEqual([[], []]);
    expect(calls).toBeLessThanOrEqual(2);
  });

  it("gives plans for one city different covers, and each plan the same one every time", () => {
    const photos = ["A", "B", "C"].map(photo);
    const plans = ["p1", "p2", "p3"].map((id) => ({ id, photos }));
    const covers = pickCovers(plans);
    expect(new Set([...covers.values()].map((c) => c.page)).size).toBe(3);
    expect(pickCovers([plans[0]]).get("p1")).toEqual(covers.get("p1"));
    expect(new Set(Array.from({ length: 30 }, (_, i) => pickCovers([{ id: `t${i}`, photos }]).get(`t${i}`)!.page)).size).toBe(3);
    expect(covers.get("p1")!.srcSet).toMatch(/500w, .*\/960px-.* 960w, .*\/1280px-.* 1280w$/);
    expect(pickCovers([{ id: "x", photos: [] }]).size).toBe(0);
    expect(pickCovers(["y", "z"].map((id) => ({ id, photos: [photo("A")] }))).size).toBe(2);
  });
});

describe("the PDF", () => {
  const boxes = (pdf: Buffer) => [...pdf.toString("latin1").matchAll(/\/MediaBox \[0 0 675 ([\d.]+)\]/g)].map((m) => Number(m[1]));

  it("is one long page", async () => {
    const pdf = await renderGuide(buildGuide(daNang, "zh-Hans", zhText(), none));
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(boxes(pdf)).toHaveLength(1);
    expect(boxes(pdf)[0]).toBeGreaterThan(1500);
  }, 30_000);

  it("continues on another page when a long trip would pass what PDF readers open", async () => {
    const days = 21;
    const trip = Trip.parse({
      ...daNang,
      preferences: { ...daNang.preferences, days },
      plan: {
        ...daNang.plan!,
        days: Array.from({ length: days }, (_, i) => ({
          ...daNang.plan!.days[0],
          day: i + 1,
          stops: daNang.plan!.days[0].stops.flatMap((s, j) => [0, 1].map((k) => ({ ...s, id: `${i}-${j}-${k}`, day: i + 1, place: { ...s.place, providerPlaceId: `${i}-${j}-${k}` } }))),
        })),
      },
    });
    const { text } = await new DemoGuideWriter().write(trip, "en", "");
    const heights = boxes(await renderGuide(buildGuide(trip, "en", text, none)));
    expect(heights.length).toBeGreaterThan(1);
    for (const h of heights) expect(h).toBeLessThanOrEqual(MAX_HEIGHT);
  }, 60_000);
});
