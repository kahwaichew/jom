import { atWidth, type GuidePhoto } from "@/lib/guide/photos";

/** What a page needs to show a cover and name its photographer. */
export type Cover = { url: string; srcSet: string; title: string; author: string; license: string; page: string };

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

/**
 * One photo per plan. Each plan ranks its photos in its own fixed order, so two
 * plans for one city usually differ and a plan keeps its cover between visits.
 * When two on the same page still want one photo, the later plan takes its next
 * choice, and shares only when it has no other.
 */
export function pickCovers(plans: { id: string; photos: GuidePhoto[] }[]): Map<string, Cover> {
  const used = new Set<string>();
  const out = new Map<string, Cover>();
  for (const { id, photos } of plans) {
    const ranked = [...photos].sort((a, b) => hash(id + a.page) - hash(id + b.page));
    const p = ranked.find((x) => !used.has(x.page)) ?? ranked[0];
    if (!p) continue;
    used.add(p.page);
    out.set(id, { url: p.url, srcSet: srcSet(p), title: p.title, author: p.author, license: p.license, page: p.page });
  }
  return out;
}

const srcSet = (p: GuidePhoto) => [`${p.url} 500w`, ...([960, 1280] as const).filter((w) => p.width > w).map((w) => `${atWidth(p, w)} ${w}w`)].join(", ");
