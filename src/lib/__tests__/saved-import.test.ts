import { describe, expect, it } from "vitest";
import { DemoPostReader, type PostReader } from "@/lib/llm/post-reader";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import { contentHash, importPost, locateAll } from "@/lib/saved/import";
import type { OpenedPost, PostOpener } from "@/lib/saved/open-post";
import { MemorySavedStore } from "@/lib/saved/store";
import { findUrl, normaliseUrl, sourceKindOf } from "@/lib/saved/types";
import { tokyo } from "@/fixtures/cities/tokyo";

const [shrine] = tokyo.places.filter((p) => p.category !== "food");

const reader = (
  places: { name: string; city: string; country: string }[],
  calls: { n: number } = { n: 0 },
): PostReader => ({
  name: "fake",
  async read() {
    calls.n++;
    return {
      output: {
        places: places.map((p) => ({
          ...p,
          localName: "",
          category: "sight" as const,
          tip: "Go early",
        })),
        placesElsewhere: false,
      },
      usage: {
        model: "fake",
        inputTokens: 1000,
        outputTokens: 100,
        costUsd: 0.0002,
      },
    };
  },
});

const opens: PostOpener = async () => ({
  ok: true,
  post: { title: "Tokyo", caption: "Tokyo list", pictures: [], video: false },
});
const blocked: PostOpener = async () => ({ ok: false, reason: "status 461" });
const noPictures = async () => [];
const image = { mediaType: "image/png" as const, base64: "AAAA" };

describe("saved post import", () => {
  it("knows RedNote and Instagram links and cleans share parameters", () => {
    expect(
      sourceKindOf(
        "https://www.xiaohongshu.com/explore/abc?xsec_token=1",
        false,
      ),
    ).toBe("rednote");
    expect(sourceKindOf("http://xhslink.com/a/xyz", false)).toBe("rednote");
    expect(sourceKindOf("https://www.instagram.com/p/C1/?igsh=zz", true)).toBe(
      "instagram",
    );
    expect(sourceKindOf(undefined, true)).toBe("screenshot");
    expect(sourceKindOf(undefined, false)).toBe("text");
    expect(
      normaliseUrl("https://www.instagram.com/p/C1/?igsh=zz&utm_source=x"),
    ).toBe("https://www.instagram.com/p/C1");
    expect(
      findUrl("88 Shanghai food 🍜 http://xhslink.com/a/xyz，复制本条信息"),
    ).toBe("http://xhslink.com/a/xyz");
  });

  it("hashes the same post the same way, whatever the share parameters", () => {
    const one = contentHash({
      url: "https://www.instagram.com/p/C1/?igsh=a",
      images: [],
    });
    expect(
      contentHash({
        url: "https://www.instagram.com/p/C1?utm_source=b",
        images: [],
      }),
    ).toBe(one);
    expect(
      contentHash({
        url: "https://www.instagram.com/p/C2",
          images: [],
      }),
    ).not.toBe(one);
  });

  it("keeps only places found on the map, and reads a post once", async () => {
    const store = new MemorySavedStore();
    const calls = { n: 0 };
    const deps = {
      reader: reader(
        [
          { name: shrine.name, city: "Tokyo", country: "JP" },
          { name: "Nowhere Bar", city: "Tokyo", country: "JP" },
        ],
        calls,
      ),
      store,
      open: opens,
      loadPictures: noPictures,
      providerFor: () => new CuratedProvider(),
    };
    const input = {
      url: "https://www.instagram.com/p/C1/",
      images: [],
    };

    const first = await importPost(input, "u1", "instagram", deps);
    expect(first.found.map((f) => f.place.name)).toEqual([shrine.name]);
    expect(first.found[0]).toMatchObject({
      city: "Tokyo",
      country: "JP",
      tip: "Go early",
      sourceKind: "instagram",
      sourceUrl: "https://www.instagram.com/p/C1",
    });
    expect(first.notFound).toEqual([{ name: "Nowhere Bar", city: "Tokyo" }]);
    expect(first.usage?.costUsd).toBeGreaterThan(0);

    const again = await importPost(input, "u2", "instagram", deps);
    expect(calls.n).toBe(1);
    expect(again.cached).toBe(true);
    expect(again.found[0].ownerId).toBe("u2");
  });

  it("reads nothing, and counts nothing, when the link won't open and there are no screenshots", async () => {
    const calls = { n: 0 };
    const res = await importPost(
      { url: "https://www.rednote.com/explore/1", images: [] },
      "u1",
      "rednote",
      {
        reader: reader([], calls),
        store: new MemorySavedStore(),
        open: blocked,
        loadPictures: noPictures,
        providerFor: () => new CuratedProvider(),
      },
    );
    expect(res).toMatchObject({ read: false, linkUnread: true, found: [] });
    expect(calls.n).toBe(0);
  });

  it("falls back to the screenshots, and tries the link again next time", async () => {
    const calls = { n: 0 };
    const deps = {
      reader: reader([{ name: shrine.name, city: "Tokyo", country: "JP" }], calls),
      store: new MemorySavedStore(),
      open: blocked,
      loadPictures: noPictures,
      providerFor: () => new CuratedProvider(),
    };
    const input = { url: "https://www.rednote.com/explore/1", images: [image] };
    const res = await importPost(input, "u1", "rednote", deps);
    expect(res).toMatchObject({ read: true, linkUnread: true });
    expect(res.found).toHaveLength(1);
    await importPost(input, "u1", "rednote", deps);
    expect(calls.n).toBe(2);
  });

  it("hands back places with no city instead of guessing one", async () => {
    const res = await importPost({ images: [image] }, "u1", "screenshot", {
      reader: reader([
        { name: shrine.name, city: "", country: "" },
        { name: shrine.name, city: "Tokyo", country: "JP" },
      ]),
      store: new MemorySavedStore(),
      open: opens,
      loadPictures: noPictures,
      providerFor: () => new CuratedProvider(),
    });
    expect(res.needsCity.map((p) => p.name)).toEqual([shrine.name]);
    expect(res.found).toHaveLength(1);
    const sorted = await locateAll(
      res.needsCity.map((p) => ({ ...p, city: "Tokyo", country: "JP" })),
      { ownerId: "u1", sourceKind: "screenshot" },
      () => new CuratedProvider(),
    );
    expect(sorted.found[0]).toMatchObject({ city: "Tokyo", country: "JP" });
  });

  describe("a post whose places are on its pictures", () => {
    const place = {
      name: shrine.name, localName: "", city: "Tokyo", country: "JP",
      category: "sight" as const, tip: "",
    };
    const setup = (
      post: Partial<OpenedPost>,
      caption: { places: (typeof place)[]; placesElsewhere: boolean },
      loads = true,
    ) => {
      const reads: number[] = [];
      const asked: string[][] = [];
      const store = new MemorySavedStore();
      const run = () =>
        importPost({ url: "https://www.rednote.com/explore/1", images: [] }, "u1", "rednote", {
          reader: {
            name: "fake",
            async read({ images }) {
              reads.push(images.length);
              return {
                output: images.length
                  ? { places: [place], placesElsewhere: false }
                  : caption,
                usage: { model: "fake", inputTokens: 1, outputTokens: 1, costUsd: 0.001 },
              };
            },
          },
          store,
          open: async () => ({
            ok: true,
            post: { title: "", caption: "8 spots, see pictures", pictures: ["a", "b"], video: false, ...post },
          }),
          loadPictures: async (urls) => {
            asked.push(urls);
            return loads ? urls.map(() => image) : [];
          },
          providerFor: () => new CuratedProvider(),
        });
      return { run, reads, asked };
    };
    const none = { places: [], placesElsewhere: false };

    it("reads the pictures when the caption names no place, or fewer than it promises", async () => {
      for (const caption of [none, { places: [place], placesElsewhere: true }]) {
        const t = setup({}, caption);
        const res = await t.run();
        expect(t.reads).toEqual([0, 2]);
        expect(res.found).toHaveLength(1);
        expect(res.unseen).toBeUndefined();
        expect(res.usage?.costUsd).toBeCloseTo(0.002);
        await t.run();
        expect(t.reads).toHaveLength(2);
      }
    });

    it("goes straight to the pictures when there is no caption", async () => {
      const t = setup({ caption: "" }, none);
      await t.run();
      expect(t.reads).toEqual([2]);
    });

    it("leaves the pictures alone when the caption names the places", async () => {
      const t = setup({}, { places: [place], placesElsewhere: false });
      await t.run();
      expect(t.asked).toEqual([]);
    });

    it("says what it couldn't see, and doesn't keep that reading for others", async () => {
      const some = { places: [place], placesElsewhere: true };
      const video = setup({ video: true, pictures: [] }, some);
      expect(await video.run()).toMatchObject({ unseen: "video", read: true });
      const broken = setup({}, some, false);
      expect(await broken.run()).toMatchObject({ unseen: "pictures", read: true });
      expect((await broken.run()).cached).toBe(false);
      const silent = setup({ caption: "", video: true, pictures: [] }, none);
      expect(await silent.run()).toMatchObject({ unseen: "video", read: false });
      expect(silent.reads).toEqual([]);
    });
  });

  it("saves each map place once per traveller and lists them by city", async () => {
    const store = new MemorySavedStore();
    const item = {
      ownerId: "u1",
      city: "Tokyo",
      country: "JP",
      place: shrine,
      sourceKind: "text" as const,
    };
    expect(await store.add([item])).toHaveLength(1);
    expect(await store.add([item])).toHaveLength(0);
    expect(await store.forCity("u1", "tokyo", "jp")).toHaveLength(1);
    expect(await store.forCity("u2", "Tokyo", "JP")).toHaveLength(0);
    await store.logImport("u1");
    expect(await store.importsThisMonth("u1")).toBe(1);
  });

  it("demo reader turns 'Place, City, CC' lines into places", async () => {
    const { output } = await new DemoPostReader().read({
      post: { title: "", caption: `${shrine.name}, Tokyo, JP` },
      images: [],
    });
    expect(output.places).toEqual([
      {
        name: shrine.name,
        localName: "",
        city: "Tokyo",
        country: "JP",
        category: "sight",
        tip: "",
      },
    ]);
  });
});
