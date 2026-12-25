import { Focus } from "@/lib/domain/schemas";
import { type ExploreQuery, LENGTHS, type Length, PAGE_SIZE } from "./types";

export const MAX_SHOWN = PAGE_SIZE * 10;

/** The address holds the search, so it can be shared and Back works. Anything unknown is ignored. */
export function readQuery(params: Record<string, string | string[] | undefined>): ExploreQuery {
  const one = (key: string) => [params[key]].flat()[0];
  const length = one("length");
  const focus = Focus.safeParse(one("focus"));
  const show = Number(one("show"));
  return {
    q: one("q")?.trim().slice(0, 80) || undefined,
    length: length && Object.hasOwn(LENGTHS, length) ? (length as Length) : undefined,
    focus: focus.success ? focus.data : undefined,
    sort: one("sort") === "new" ? "new" : "popular",
    limit: Number.isInteger(show) && show > PAGE_SIZE ? Math.min(show, MAX_SHOWN) : PAGE_SIZE,
  };
}

export function exploreHref(query: ExploreQuery): string {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  if (query.length) p.set("length", query.length);
  if (query.focus) p.set("focus", query.focus);
  if (query.sort === "new") p.set("sort", "new");
  if (query.limit > PAGE_SIZE) p.set("show", String(query.limit));
  return p.size ? `/explore?${p}` : "/explore";
}
