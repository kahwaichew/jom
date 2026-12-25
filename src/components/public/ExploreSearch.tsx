"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useOptimistic, useTransition } from "react";
import { Search } from "lucide-react";
import { CardSkeleton, LoadingLabel } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { Focus } from "@/lib/domain/schemas";
import { exploreHref } from "@/lib/public/explore-query";
import { type ExploreQuery, LENGTHS, type Length, PAGE_SIZE } from "@/lib/public/types";

const LENGTH_LABEL: Record<Length, string> = { short: "1 to 3 days", medium: "4 to 7 days", long: "8 days or more" };
const FOCUS_LABEL: Record<Focus, string> = { food: "Food", sights: "Sights", photo: "Photo spots", play: "Play", shopping: "Shopping", nature: "Nature", night: "Nightlife" };

/** Search and filters. A tap shows at once: the chip changes and placeholders stand in until the new results arrive. */
export function ExploreSearch({ query, more, children }: { query: ExploreQuery; more: boolean; children: ReactNode }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, show] = useOptimistic(query);
  const go = (next: ExploreQuery) =>
    start(() => {
      show(next);
      router.push(exploreHref(next), { scroll: false });
    });
  const loadingMore = pending && shown.limit > query.limit;
  // Links, so they still open in a new tab or before the page is ready.
  const chip = (key: string, label: string, on: boolean, change: Partial<ExploreQuery>) => {
    const next = { ...shown, limit: PAGE_SIZE, ...change };
    return (
      <Link
        key={key}
        href={exploreHref(next)}
        scroll={false}
        onNavigate={(e) => {
          e.preventDefault();
          go(next);
        }}
        aria-current={on ? "true" : undefined}
        className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${on ? "bg-forest text-lime" : "bg-card text-ink ring-1 ring-line"}`}
      >
        {label}
      </Link>
    );
  };
  return (
    <>
      <form
        action="/explore"
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
          go({ ...shown, q: q || undefined, limit: PAGE_SIZE });
        }}
      >
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-card px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-forest">
          <Search className="size-5 shrink-0 text-mute" aria-hidden="true" />
          <input key={query.q} type="search" name="q" maxLength={80} defaultValue={query.q} placeholder="Search a city or plan" aria-label="Search a city or plan" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        <button type="submit" className="h-12 rounded-[14px] bg-forest px-4 text-sm font-bold text-lime">
          Search
        </button>
      </form>
      <nav aria-label="Filters" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
        {chip("new", "Newest", shown.sort === "new", { sort: shown.sort === "new" ? "popular" : "new" })}
        {(Object.keys(LENGTHS) as Length[]).map((l) => chip(l, LENGTH_LABEL[l], shown.length === l, { length: shown.length === l ? undefined : l }))}
        {Focus.options.map((f) => chip(f, FOCUS_LABEL[f], shown.focus === f, { focus: shown.focus === f ? undefined : f }))}
      </nav>
      <div aria-busy={pending}>
        {pending && <LoadingLabel text="Loading plans" />}
        {pending && !loadingMore ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <CardSkeleton key={i} />
            ))}
          </div>
        ) : (
          children
        )}
      </div>
      {more && (!pending || loadingMore) && (
        <button
          type="button"
          disabled={pending}
          onClick={() => go({ ...query, limit: query.limit + PAGE_SIZE })}
          className="mx-auto mt-6 flex h-11 w-fit items-center gap-2 rounded-[14px] bg-card px-5 text-sm font-bold text-forest ring-1 ring-line"
        >
          {loadingMore && <Spinner className="size-4" />} {loadingMore ? "Loading more…" : "Show more"}
        </button>
      )}
    </>
  );
}
