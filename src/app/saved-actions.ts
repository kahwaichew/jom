"use server";

import { refresh } from "next/cache";
import type { Place } from "@/lib/domain/schemas";
import { getPostReader, type PostImage } from "@/lib/llm/post-reader";
import { resolveProvider } from "@/lib/maps/registry";
import { importPost } from "@/lib/saved/import";
import {
  findUrl,
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  MAX_IMAGES,
  MONTHLY_IMPORTS,
  SOURCE_LABEL,
  shareTitle,
  sourceKindOf,
  stripShareBoilerplate,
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
  /** Only the share title was given: if nothing was found, suggest screenshots. */
  onlyTitle?: boolean;
};

/**
 * Reads what the traveller pasted or uploaded (never the linked page, ADR 0007),
 * finds each place on the map and saves the ones found. Called after the
 * traveller confirms; free, up to MONTHLY_IMPORTS a month.
 */
export async function importSaved(form: FormData): Promise<ImportState> {
  const userId = await currentUserId();
  if (!userId) return { error: "Please sign in again." };

  const pasted = String(form.get("text") ?? "").slice(0, 5000);
  const linkField = String(form.get("url") ?? "").trim();
  const url = linkField
    ? (findUrl(linkField) ??
      (linkField.startsWith("http") ? linkField : undefined))
    : findUrl(pasted);
  // Share-button text in either box keeps its title (often the only words a share gives).
  const title = linkField ? shareTitle(linkField, url) : "";
  const text = [title, stripShareBoilerplate(pasted, url)].filter(Boolean).join("\n");
  const cityHint =
    String(form.get("city") ?? "")
      .trim()
      .slice(0, 80) || undefined;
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
  if (!files.length && text.length < 3) {
    return {
      error: url
        ? "A share link alone doesn't say which places are in the post, and Jom doesn't open RedNote or Instagram itself. Add screenshots of the post (or copy its caption) with the link, and Jom will find the places."
        : "Paste a caption or a few place names, or add screenshots.",
    };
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
      { url, text: text || undefined, images, cityHint },
      userId,
      kind,
      {
        reader,
        store,
        providerFor: (country) => resolveProvider(country).provider,
        log: (step, detail) =>
          console.info(`[import ${importId}] ${step}`, detail ?? ""),
      },
    );
    const added = await store.add(result.found);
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
    const addedIds = new Set(
      added.map((a) => `${a.place.provider}|${a.place.providerPlaceId}`),
    );
    refresh();
    return {
      saved: added.map((a) => ({ id: a.id, name: a.place.name, city: a.city })),
      already: result.found
        .filter(
          (f) =>
            !addedIds.has(`${f.place.provider}|${f.place.providerPlaceId}`),
        )
        .map((f) => f.place.name),
      notFound: result.notFound,
      from: SOURCE_LABEL[kind],
      onlyTitle: images.length === 0 && pasted.trim() === "" && Boolean(title),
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
  const { provider } = resolveProvider(country);
  try {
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
