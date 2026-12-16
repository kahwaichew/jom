import { describe, expect, it } from "vitest";
import { DemoPostReader, type PostReader } from "@/lib/llm/post-reader";
import { CuratedProvider } from "@/lib/maps/providers/curated";
import { contentHash, importPost } from "@/lib/saved/import";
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
      text: "hi",
      images: [],
    });
    expect(
      contentHash({
        url: "https://www.instagram.com/p/C1?utm_source=b",
        text: " hi ",
        images: [],
      }),
    ).toBe(one);
    expect(
      contentHash({
        url: "https://www.instagram.com/p/C2",
        text: "hi",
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
      providerFor: () => new CuratedProvider(),
    };
    const input = {
      url: "https://www.instagram.com/p/C1/",
      text: "Tokyo list",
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
      text: `${shrine.name}, Tokyo, JP\nhttps://x.com`,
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

describe("share text", () => {
  it("keeps the post title and drops the link and app boilerplate", async () => {
    const { shareTitle, stripShareBoilerplate } = await import("@/lib/saved/types");
    const share = "上海必吃小笼包🥟 http://xhslink.com/a/AbC123 复制本条信息，打开【小红书】App查看精彩内容！";
    expect(shareTitle(share, "http://xhslink.com/a/AbC123")).toBe("上海必吃小笼包🥟");
    expect(shareTitle("http://xhslink.com/a/AbC123", "http://xhslink.com/a/AbC123")).toBe("");
    expect(stripShareBoilerplate("Day 1\nYu Garden\nhttp://xhslink.com/a/x")).toBe("Day 1\nYu Garden");
  });
});
