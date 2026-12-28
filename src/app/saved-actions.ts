"use server";

import { refresh } from "next/cache";
import type { Place } from "@/lib/domain/schemas";
import { z } from "zod";
import { getPostReader, PostReaderOutput, type PostImage } from "@/lib/llm/post-reader";
import { resolveProvider } from "@/lib/maps/registry";
import { SEARCH_LIMIT } from "@/lib/maps/search-limit";
import { importPost, locateAll, MAX_PLACES, type ImportResult } from "@/lib/saved/import";
import { getPostOpener, linkIn, loadPictures, openableUrl } from "@/lib/saved/open-post";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MONTHLY_IMPORTS,
  SOURCE_LABEL,
  sourceKindOf,
  type SavedPlace,
} from "@/lib/saved/types";
import { currentUserId } from "@/lib/session/user";
import { savedStore } from "@/lib/store";
import { reportError } from "@/lib/observability/report";

export type ImportState = {
  error?: string;
  saved?: { id: string; name: string; city: string }[];
  /** Already in Saved, so not added twice. */
  already?: string[];
  notFound?: { name: string; city: string }[];
  from?: string;
  /** Places whose city the post doesn't say, for the traveller to choose. */
  needsCity?: PlaceToSort[];
  /** The post's link, to keep with places sorted into a city afterwards. */
  url?: string;
  /** The link could not be read, so only the screenshots were. */
  linkUnread?: boolean;
  /** The post may hold more places in its video, or in pictures that would not load. */
  unseen?: ImportResult["unseen"];
};

export type PlaceToSort = PostReaderOutput["places"][number];

/**
 * Reads a post from its link, its screenshots or both (ADR 0035), finds each
 * place on the map and saves the ones found. Free, up to MONTHLY_IMPORTS a month.
 */
export async function importSaved(form: FormData): Promise<ImportState> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };

  // The Share button copies the post's title around the link: only the link is used.
  const linkField = String(form.get("url") ?? "").slice(0, 5000);
  const url = linkIn(linkField);
  const files = form
    .getAll("images")
    .filter((f): f is File => f instanceof File && f.size > 0);

  if (files.length > MAX_IMAGES)
    return { error: `Add up to ${MAX_IMAGES} screenshots at a time.` };
  for (const f of files) {
    if (!(IMAGE_TYPES as readonly string[]).includes(f.type))
      return {
        error: `${f.name} isn't a picture Jom can read (JPG, PNG, WebP or GIF).`,
      };
    if (f.size > MAX_IMAGE_BYTES)
      return { error: `${f.name} is over 5 MB. Try a smaller screenshot.` };
  }
  if (linkField.trim() && !url)
    return { error: "That doesn't look like a link. Paste what the Share button copies, or add screenshots." };
  if (!files.length) {
    if (!url) return { error: "Paste a link to a post, or add screenshots of it." };
    if (!openableUrl(url))
      return { error: "Jom can only open RedNote and Instagram links. Add screenshots of this page and Jom will read those." };
  }

  const reader = getPostReader();
  if (!reader)
    return {
      error: "Reading posts needs Claude, which isn't connected right now.",
    };
  const store = await savedStore();
  const used = await store.importsThisMonth(userId);
  if (used >= MONTHLY_IMPORTS)
    return {
      error: `You have used all ${MONTHLY_IMPORTS} free imports this month. They reset on the 1st.`,
    };

  const images: PostImage[] = await Promise.all(
    files.map(async (f) => ({
      mediaType: f.type as PostImage["mediaType"],
      base64: Buffer.from(await f.arrayBuffer()).toString("base64"),
    })),
  );
  const kind = sourceKindOf(url, images.length > 0);
  const importId = crypto.randomUUID();
  try {
    const result = await importPost(
      { url, images },
      userId,
      kind,
      {
        reader,
        open: getPostOpener(),
        loadPictures,
        store,
        providerFor: (country) => resolveProvider(country),
        log: (step, detail) =>
          console.info(`[import ${importId}] ${step}`, detail ?? ""),
      },
    );
    if (!result.read)
      return {
        error: result.linkBusy
          ? "Jom has opened as many links as it can for now. Add screenshots of the post, or try the link again later. This didn't use an import."
          : result.unseen === "video"
            ? "That post is a video, which Jom can't watch, and its caption is empty. Add screenshots of the places in it. This didn't use an import."
            : result.unseen
              ? "That post is all in its pictures, and Jom couldn't load them. Add screenshots of them. This didn't use an import."
              : `Jom couldn't open that ${kind === "web" ? "" : `${SOURCE_LABEL[kind]} `}post. Add screenshots of it and try again. This didn't use an import.`,
      };
    const added = await store.add(result.found);
    if (result.notChecked) {
      refresh();
      return { error: `${notCheckedMessage(result)} This didn't use an import.` };
    }
    await store
      .logImport(userId, {
        id: importId,
        linkHash: result.linkHash,
        found: result.found.length,
        usage: result.usage,
      })
      .catch((e: Error) =>
        console.error(`[import ${importId}] log failed`, e.message),
      );
    refresh();
    return {
      ...summary(added, result),
      needsCity: result.needsCity,
      url,
      from: SOURCE_LABEL[kind],
      linkUnread: result.linkUnread,
      unseen: result.unseen,
    };
  } catch (e) {
    console.error(`[import ${importId}] failed`, e);
    reportError(e, { area: "import", ids: { importId } });
    return {
      error:
        "Jom couldn't read that post just now. Nothing was used; please try again.",
    };
  }
}

/** The day's map searches ran out partway. What was found is saved. */
function notCheckedMessage({ found, notChecked }: Pick<ImportResult, "found" | "notChecked">): string {
  const places = notChecked === 1 ? "1 place" : `${notChecked} places`;
  return `${SEARCH_LIMIT}, so ${places} could not be looked up.${found.length ? " The ones it found are in Saved." : ""} Please try again tomorrow.`;
}

function summary(
  added: SavedPlace[],
  { found, notFound }: Pick<ImportResult, "found" | "notFound">,
): Pick<ImportState, "saved" | "already" | "notFound"> {
  const key = (p: Place) => `${p.provider}|${p.providerPlaceId}`;
  const addedKeys = new Set(added.map((a) => key(a.place)));
  return {
    saved: added.map((a) => ({ id: a.id, name: a.place.name, city: a.city })),
    already: found
      .filter((f) => !addedKeys.has(key(f.place)))
      .map((f) => f.place.name),
    notFound,
  };
}

const SortInput = z.object({
  places: PostReaderOutput.shape.places.min(1).max(MAX_PLACES),
  city: z.string().trim().min(1).max(80),
  country: z.string().regex(/^[A-Za-z]{2}$/),
  url: z.string().max(5000).regex(/^https?:\/\//i).optional(),
});

/** Saves places the post gave no city for, in the city the traveller chose. Not another import. */
export async function saveToCity(
  input: z.input<typeof SortInput>,
): Promise<ImportState> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };
  const parsed = SortInput.safeParse(input);
  if (!parsed.success) return { error: "Choose a city first." };
  const { places, city, country, url } = parsed.data;
  try {
    const result = await locateAll(
      places.map((p) => ({ ...p, city, country })),
      { ownerId: userId, sourceKind: sourceKindOf(url, true), url },
      (c) => resolveProvider(c),
    );
    const added = await (await savedStore()).add(result.found);
    refresh();
    if (result.notChecked) return { error: notCheckedMessage(result) };
    return summary(added, result);
  } catch (e) {
    console.error("[import] save to city failed", e);
    reportError(e, { area: "import" });
    return { error: "Jom couldn't save those just now. Please try again." };
  }
}

export async function removeSaved(id: string): Promise<{ error?: string }> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };
  await (await savedStore()).remove(userId, id);
  refresh();
  return {};
}

/** Free place search in a trip's city, for "Add place". */
export async function searchPlaces(
  city: string,
  country: string,
  query: string,
): Promise<{ places?: Place[]; error?: string }> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };
  const q = query.trim().slice(0, 100);
  if (q.length < 2) return { places: [] };
  try {
    const provider = resolveProvider(country);
    if (provider.findPlace) {
      const [one, list] = await Promise.all([
        provider.findPlace(q, city, country).catch(() => null),
        provider
          .searchPlaces({
            city,
            country,
            category: "sight",
            query: q,
            limit: 6,
            anyCategory: true,
          })
          .catch(() => [] as Place[]),
      ]);
      const all = [...(one ? [one.place] : []), ...list];
      if (!all.length && provider.limitHit) return { error: `${SEARCH_LIMIT}. Please try again tomorrow, or add one of your saved places.` };
      return {
        places: [
          ...new Map(all.map((p) => [p.providerPlaceId, p])).values(),
        ].slice(0, 6),
      };
    }
    return {
      places: await provider.searchPlaces({
        city,
        country,
        category: "sight",
        query: q,
        limit: 6,
        anyCategory: true,
      }),
    };
  } catch {
    return { error: "Search isn't working right now. Try again in a moment." };
  }
}
