import { createHash } from "node:crypto";
import type { Place } from "@/lib/domain/schemas";
import type { PostImage, PostReader } from "@/lib/llm/post-reader";
import { PostReaderOutput } from "@/lib/llm/post-reader";
import type { LlmUsage } from "@/lib/llm/types";
import type { MapProvider } from "@/lib/maps/types";
import type { OpenedPost, PictureLoader, PostOpener } from "./open-post";
import type { NewSavedPlace, SavedStore } from "./store";
import { normaliseUrl, type SourceKind } from "./types";

export type ImportInput = {
  url?: string;
  images: PostImage[];
};

type ReadPlace = PostReaderOutput["places"][number];

export type ImportResult = {
  found: NewSavedPlace[];
  /** Places the post names that Jom could not find on the map. */
  notFound: { name: string; city: string }[];
  /** Places whose city the post doesn't say: the traveller picks it. */
  needsCity: ReadPlace[];
  /** Jom could not read the link. With no screenshots either, nothing was read. */
  linkUnread: boolean;
  /** The link went unread only because Jom's browser allowance is used up. */
  linkBusy: boolean;
  /**
   * Where the post may hold places Jom didn't read: a video, or pictures that
   * would not load. The traveller can add screenshots of them.
   */
  unseen?: "video" | "pictures";
  /** Something was read, so this counts as an import. */
  read: boolean;
  usage?: LlmUsage;
  linkHash: string;
  cached: boolean;
};

type Deps = {
  reader: PostReader;
  open: PostOpener;
  loadPictures: PictureLoader;
  store: Pick<SavedStore, "cached" | "cache">;
  /** The map provider for a country (Google, Amap, NAVER or sample data). */
  providerFor: (country: string) => MapProvider;
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

/**
 * Same post, same screenshots: same hash, so it is read once for everyone.
 * "v2" leaves behind readings from before Jom opened links, made from titles alone.
 */
export function contentHash(input: ImportInput): string {
  const h = createHash("sha256");
  h.update("v2\u0000");
  h.update(input.url ? normaliseUrl(input.url) : "");
  for (const img of input.images) {
    h.update("\u0000");
    h.update(img.base64);
  }
  return h.digest("hex");
}

/**
 * Reads a saved post from its link, its screenshots or both (ADR 0035), then
 * finds each named place on the map. Only places found on the map are returned
 * for saving (ADR 0011).
 */
export async function importPost(
  input: ImportInput,
  ownerId: string,
  sourceKind: SourceKind,
  deps: Deps,
): Promise<ImportResult> {
  const log = deps.log ?? (() => {});
  const linkHash = contentHash(input);
  let extracted: PostReaderOutput | null = null;
  const hit = await deps.store.cached(linkHash).catch(() => null);
  if (hit) {
    const parsed = PostReaderOutput.safeParse(hit);
    if (parsed.success) extracted = parsed.data;
  }
  const cached = extracted !== null;
  let usage: LlmUsage | undefined;
  let linkUnread = false;
  let linkBusy = false;
  let unseen: ImportResult["unseen"];
  if (!extracted) {
    let post: OpenedPost | undefined;
    if (input.url) {
      const opened = await deps.open(input.url);
      if (opened.ok) post = opened.post;
      else {
        linkUnread = true;
        linkBusy = opened.busy === true;
      }
      log("link-opened", opened.ok ? { ok: true } : opened);
    }
    if (!post && !input.images.length)
      return { found: [], notFound: [], needsCity: [], linkUnread, linkBusy, read: false, linkHash, cached };
    // Words first: most captions name the places, and pictures cost more to read.
    if (post?.caption || input.images.length) {
      const res = await deps.reader.read({ post, images: input.images });
      extracted = res.output;
      usage = res.usage;
    }
    if (post && (!extracted?.places.length || extracted.placesElsewhere)) {
      const urls = post.pictures.slice(0, MAX_PICTURES - input.images.length);
      const pictures = urls.length ? await deps.loadPictures(urls) : [];
      log("pictures", { on: post.pictures.length, loaded: pictures.length, video: post.video });
      if (pictures.length) {
        const res = await deps.reader.read({
          post,
          images: [...input.images, ...pictures],
        });
        extracted = res.output;
        usage = usage ? addUsage(usage, res.usage) : res.usage;
      } else unseen = post.video ? "video" : "pictures";
    }
    if (!extracted)
      return { found: [], notFound: [], needsCity: [], linkUnread, linkBusy, unseen, read: false, linkHash, cached };
    // Half a reading isn't kept: the rest may load next time.
    if (!linkUnread && !unseen && extracted.places.length)
      await deps.store
        .cache(
          linkHash,
          sourceKind,
          input.url && normaliseUrl(input.url),
          extracted,
        )
        .catch((e: Error) => log("cache-failed", { message: e.message }));
  }
  log("post-read", {
    places: extracted.places.length,
    cached,
    costUsd: usage?.costUsd,
  });

  const places = extracted.places.slice(0, MAX_PLACES);
  const hasCity = (p: ReadPlace) =>
    p.city.trim() !== "" && /^[A-Za-z]{2}$/.test(p.country);
  const located = await locateAll(
    places.filter(hasCity),
    { ownerId, sourceKind, url: input.url },
    deps.providerFor,
  );
  return {
    ...located,
    needsCity: places.filter((p) => !hasCity(p)),
    linkUnread,
    linkBusy,
    unseen,
    read: true,
    usage,
    linkHash,
    cached,
  };
}

/** Claude takes up to 20 pictures at full size in one request; a RedNote post has at most 18. */
const MAX_PICTURES = 20;

const addUsage = (a: LlmUsage, b: LlmUsage): LlmUsage => ({
  model: b.model,
  inputTokens: a.inputTokens + b.inputTokens,
  outputTokens: a.outputTokens + b.outputTokens,
  costUsd: a.costUsd + b.costUsd,
});

/** Most places taken from one post. */
export const MAX_PLACES = 15;

/** Looks each place up on its country's map. */
export async function locateAll(
  places: ReadPlace[],
  from: { ownerId: string; sourceKind: SourceKind; url?: string },
  providerFor: Deps["providerFor"],
): Promise<Pick<ImportResult, "found" | "notFound">> {
  const found: NewSavedPlace[] = [];
  const notFound: ImportResult["notFound"] = [];
  const seen = new Set<string>();
  const results = await Promise.all(
    places.map(async (p) => {
      const country = p.country.toUpperCase();
      const place = await locate(providerFor(country), p, country).catch(
        () => null,
      );
      return { p, country, place };
    }),
  );
  for (const { p, country, place } of results) {
    if (!place) {
      notFound.push({ name: p.name, city: p.city });
      continue;
    }
    const key = `${place.provider}|${place.providerPlaceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({
      ownerId: from.ownerId,
      city: p.city.trim(),
      country,
      place: {
        ...place,
        localName: place.localName ?? (p.localName || undefined),
      },
      tip: p.tip.trim() || undefined,
      sourceUrl: from.url ? normaliseUrl(from.url) : undefined,
      sourceKind: from.sourceKind,
    });
  }
  return { found, notFound };
}

async function locate(
  provider: MapProvider,
  p: ReadPlace,
  country: string,
): Promise<Place | null> {
  if (provider.findPlace) {
    const hit = await provider.findPlace(p.name, p.city, country);
    // The map knows the place's kind better than the post.
    if (hit) return hit.place;
    if (p.localName)
      return (
        (await provider.findPlace(p.localName, p.city, country))?.place ?? null
      );
    return null;
  }
  // Amap and NAVER search best in local script.
  const query =
    provider.id === "amap" || provider.id === "naver"
      ? p.localName || p.name
      : p.name;
  const [first] = await provider.searchPlaces({
    city: p.city,
    country,
    category: p.category,
    query,
    limit: 1,
    anyCategory: true,
  });
  return first ?? null;
}
