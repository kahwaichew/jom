import { z } from "zod";
import { Place } from "@/lib/domain/schemas";

/** Where a saved place came from. "text": typed or pasted without a link. */
export const SourceKind = z.enum([
  "rednote",
  "instagram",
  "web",
  "screenshot",
  "text",
]);
export type SourceKind = z.infer<typeof SourceKind>;

/** A real place the traveller saved, verified on the map. Added to new trips to its city. */
export const SavedPlace = z.object({
  id: z.string(),
  ownerId: z.string(),
  city: z.string(),
  country: z.string().length(2),
  place: Place,
  /** A short tip from the post, in Jom's words (never the creator's full caption). */
  tip: z.string().optional(),
  sourceUrl: z.string().url().optional(),
  sourceKind: SourceKind,
  createdAt: z.string(),
});
export type SavedPlace = z.infer<typeof SavedPlace>;

/** Free imports a month, no confirm sheet (Chew, Dec 16): reading a post costs about US$0.002. */
export const MONTHLY_IMPORTS = 20;
/** Screenshots per import, and the largest one accepted. */
export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

/** Which app a link is from, so the Saved tab can say "From RedNote". */
export function sourceKindOf(
  url: string | undefined,
  hasImages: boolean,
): SourceKind {
  if (url) {
    let host = "";
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch {
      return hasImages ? "screenshot" : "text";
    }
    if (/(^|\.)(xiaohongshu\.com|xhslink\.com|rednote\.com)$/.test(host))
      return "rednote";
    if (/(^|\.)(instagram\.com|instagr\.am)$/.test(host)) return "instagram";
    return "web";
  }
  return hasImages ? "screenshot" : "text";
}

export const SOURCE_LABEL: Record<SourceKind, string> = {
  rednote: "RedNote",
  instagram: "Instagram",
  web: "the web",
  screenshot: "a screenshot",
  text: "your notes",
};

/** Strips tracking parameters so the same post always hashes the same. */
export function normaliseUrl(url: string): string {
  try {
    const u = new URL(url.trim());
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) {
      if (
        /^(utm_|xsec_|share|app_|igsh|igshid|si$|source|author_share|apptime|exSource)/i.test(
          k,
        )
      )
        u.searchParams.delete(k);
    }
    return u.toString().replace(/\/$/, "");
  } catch {
    return url.trim();
  }
}

/** Pulls the first link out of what was pasted (RedNote share text wraps the link in words). */
export function findUrl(text: string): string | undefined {
  return text.match(/https?:\/\/[^\s，。、"'<>）)]+/)?.[0];
}

/** Removes links and the app's "copy this and open RedNote" boilerplate from shared text. */
export function stripShareBoilerplate(text: string, url?: string): string {
  return (url ? text.split(url).join(" ") : text)
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/复制(本条|这条)信息[\s\S]*$/, " ")
    .replace(/打开【?小红书】?\s*App[\s\S]*$/i, " ")
    .replace(/Copy (and|&) open (rednote|xiaohongshu)[\s\S]*$/i, " ")
    .trim();
}

/**
 * What the Share button copies, minus the link and boilerplate: usually the post's title.
 * "上海必吃小笼包 http://xhslink.com/a/x 复制本条信息，打开【小红书】App查看精彩内容！" -> "上海必吃小笼包".
 */
export function shareTitle(text: string, url?: string): string {
  return stripShareBoilerplate(text, url).replace(/\s+/g, " ").trim();
}
