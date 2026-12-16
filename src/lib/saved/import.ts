import { createHash } from "node:crypto";
import type { Place } from "@/lib/domain/schemas";
import type {
  PostImage,
  PostReader,
  PostReaderInput,
} from "@/lib/llm/post-reader";
import { PostReaderOutput } from "@/lib/llm/post-reader";
import type { LlmUsage } from "@/lib/llm/types";
import type { MapProvider } from "@/lib/maps/types";
import type { NewSavedPlace, SavedStore } from "./store";
import { normaliseUrl, type SourceKind } from "./types";

export type ImportInput = {
  url?: string;
  text?: string;
  images: PostImage[];
  cityHint?: string;
};

export type ImportResult = {
  found: NewSavedPlace[];
  /** Places the post names that Jom could not find on the map. */
  notFound: { name: string; city: string }[];
  usage?: LlmUsage;
  linkHash: string;
  cached: boolean;
};

type Deps = {
  reader: PostReader;
  store: Pick<SavedStore, "cached" | "cache">;
  /** The map provider for a country (Google, Amap, NAVER or sample data). */
  providerFor: (country: string) => MapProvider;
  log?: (step: string, detail?: Record<string, unknown>) => void;
};

/** Same post, same caption, same screenshots: same hash, so it is read once for everyone. */
export function contentHash(input: ImportInput): string {
  const h = createHash("sha256");
  h.update(input.url ? normaliseUrl(input.url) : "");
  h.update("\u0000");
  h.update((input.text ?? "").trim());
  for (const img of input.images) {
    h.update("\u0000");
    h.update(img.base64);
  }
  return h.digest("hex");
}

/**
 * Reads a saved post (ADR 0007: only what the traveller pasted or uploaded),
 * then finds each named place on the map. Only places found on the map are
 * returned for saving (ADR 0011).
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
  if (!extracted) {
    const readerInput: PostReaderInput = {
      url: input.url,
      text: input.text,
      images: input.images,
      cityHint: input.cityHint,
    };
    const res = await deps.reader.read(readerInput);
    extracted = res.output;
    usage = res.usage;
    await deps.store
      .cache(linkHash, sourceKind, input.url, extracted)
      .catch((e: Error) => log("cache-failed", { message: e.message }));
  }
  log("post-read", {
    places: extracted.places.length,
    cached,
    costUsd: usage?.costUsd,
  });

  const found: NewSavedPlace[] = [];
  const notFound: ImportResult["notFound"] = [];
  const seen = new Set<string>();
  const results = await Promise.all(
    extracted.places.slice(0, 15).map(async (p) => {
      const country = /^[A-Za-z]{2}$/.test(p.country)
        ? p.country.toUpperCase()
        : "";
      if (!country || !p.city.trim()) return { p, country, place: null };
      return {
        p,
        country,
        place: await locate(deps.providerFor(country), p, country).catch(
          () => null,
        ),
      };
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
      ownerId,
      city: p.city.trim(),
      country,
      place: {
        ...place,
        localName: place.localName ?? (p.localName || undefined),
      },
      tip: p.tip.trim() || undefined,
      sourceUrl: input.url ? normaliseUrl(input.url) : undefined,
      sourceKind,
    });
  }
  return { found, notFound, usage, linkHash, cached };
}

async function locate(
  provider: MapProvider,
  p: PostReaderOutput["places"][number],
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
