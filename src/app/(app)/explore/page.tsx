import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { Heart, Luggage, Search } from "lucide-react";
import { CityPhoto } from "@/components/trip/CityPhoto";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { Focus } from "@/lib/domain/schemas";
import { type ExploreQuery, LENGTHS, type Length, PAGE_SIZE, type PublicPlanCard } from "@/lib/public/types";
import { cityPhotos } from "@/lib/spots/load";
import { currentUserId } from "@/lib/session/user";
import { publicPlanStore } from "@/lib/store";

export const metadata: Metadata = { title: "Explore" };

type Props = PageProps<"/explore">;

export default function ExplorePage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Explore" eyebrow="Plans from other travellers, yours to copy and change" />
      <Suspense fallback={<CardSkeleton className="mt-6" />}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const MAX_SHOWN = PAGE_SIZE * 10;

/** The address holds the search, so it can be shared and Back works. Anything unknown is ignored. */
function readQuery(params: Awaited<Props["searchParams"]>): ExploreQuery {
  const one = (key: string) => [params[key]].flat()[0];
  const length = one("length");
  const focus = Focus.safeParse(one("focus"));
  const show = Number(one("show"));
  return {
    q: one("q")?.trim().slice(0, 80) || undefined,
    length: length && length in LENGTHS ? (length as Length) : undefined,
    focus: focus.success ? focus.data : undefined,
    sort: one("sort") === "new" ? "new" : "popular",
    limit: Number.isInteger(show) && show > PAGE_SIZE ? Math.min(show, MAX_SHOWN) : PAGE_SIZE,
  };
}

function href(query: Omit<ExploreQuery, "limit"> & { limit?: number }) {
  const p = new URLSearchParams();
  if (query.q) p.set("q", query.q);
  if (query.length) p.set("length", query.length);
  if (query.focus) p.set("focus", query.focus);
  if (query.sort === "new") p.set("sort", "new");
  if (query.limit && query.limit > PAGE_SIZE) p.set("show", String(query.limit));
  return p.size ? `/explore?${p}` : "/explore";
}

const LENGTH_LABEL: Record<Length, string> = { short: "1 to 3 days", medium: "4 to 7 days", long: "8 days or more" };
const FOCUS_LABEL: Record<Focus, string> = { food: "Food", sights: "Sights", photo: "Photo spots", play: "Play", shopping: "Shopping", nature: "Nature", night: "Nightlife" };

async function Plans({ searchParams }: Pick<Props, "searchParams">) {
  const query = readQuery(await searchParams);
  const { limit, ...filters } = query;
  await currentUserId();
  // One more than shown, to know whether there are more.
  const found = await (await publicPlanStore()).explore({ ...query, limit: limit + 1 });
  const plans = found.slice(0, limit);
  const photos = await cityPhotos(plans);
  const filtered = Boolean(query.q || query.length || query.focus);
  return (
    <>
      <Form action="/explore" className="mt-5 flex gap-2">
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-[14px] bg-card px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-forest">
          <Search className="size-5 shrink-0 text-mute" aria-hidden="true" />
          <input key={query.q} type="search" name="q" defaultValue={query.q} placeholder="Search a city or plan" aria-label="Search a city or plan" className="min-w-0 flex-1 bg-transparent text-sm outline-none" />
        </label>
        {query.length && <input type="hidden" name="length" value={query.length} />}
        {query.focus && <input type="hidden" name="focus" value={query.focus} />}
        {query.sort === "new" && <input type="hidden" name="sort" value="new" />}
        <button type="submit" className="h-12 rounded-[14px] bg-forest px-4 text-sm font-bold text-lime">
          Search
        </button>
      </Form>
      <nav aria-label="Filters" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
        <FilterChip on={query.sort === "new"} href={href({ ...filters, sort: query.sort === "new" ? "popular" : "new" })}>
          Newest
        </FilterChip>
        {(Object.keys(LENGTHS) as Length[]).map((l) => (
          <FilterChip key={l} on={query.length === l} href={href({ ...filters, length: query.length === l ? undefined : l })}>
            {LENGTH_LABEL[l]}
          </FilterChip>
        ))}
        {Focus.options.map((f) => (
          <FilterChip key={f} on={query.focus === f} href={href({ ...filters, focus: query.focus === f ? undefined : f })}>
            {FOCUS_LABEL[f]}
          </FilterChip>
        ))}
      </nav>
      {plans.length === 0 ? (
        <section className="mt-6 rounded-[18px] bg-card p-6 shadow-[0_0_0_1px_var(--color-line)]">
          <h2 className="text-xl font-extrabold">{filtered ? "No plans match yet" : "Be the first to share a plan"}</h2>
          <p className="mt-1 max-w-prose text-sm text-mute">
            {filtered ? "Try fewer filters or another city." : "Open one of your trips and tap Share publicly. Your dates, bookings and notes stay private."}
          </p>
          <Link href={filtered ? "/explore" : "/trips"} className="mt-4 inline-flex h-11 items-center rounded-[14px] bg-lime px-4 font-extrabold text-forest">
            {filtered ? "Clear filters" : "Go to your trips"}
          </Link>
        </section>
      ) : (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} photo={photos.get(p)} />
          ))}
        </ul>
      )}
      {found.length > limit && limit < MAX_SHOWN && (
        <Link href={href({ ...filters, limit: limit + PAGE_SIZE })} scroll={false} className="mx-auto mt-6 flex h-11 w-fit items-center rounded-[14px] bg-card px-5 text-sm font-bold text-forest ring-1 ring-line">
          Show more
        </Link>
      )}
    </>
  );
}

function FilterChip({ on, href, children }: { on: boolean; href: string; children: React.ReactNode }) {
  return (
    <Link href={href} scroll={false} aria-current={on ? "true" : undefined} className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${on ? "bg-forest text-lime" : "bg-card text-ink ring-1 ring-line"}`}>
      {children}
    </Link>
  );
}

function PlanCard({ plan: p, photo }: { plan: PublicPlanCard; photo: React.ComponentProps<typeof CityPhoto>["photo"] }) {
  return (
    <li>
      <Link href={`/p/${p.slug}`} className="flex h-full flex-col overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
        <div className="relative">
          <CityPhoto city={p.city} photo={photo} className="h-32 w-full" />
          {p.featured && <span className="absolute left-3 top-3 rounded-full bg-lime px-2.5 py-1 text-xs font-bold text-forest">Jom pick</span>}
        </div>
        <div className="flex flex-1 flex-col p-4">
          <h2 className="font-extrabold leading-tight">{p.title}</h2>
          <p className="mt-1 text-xs text-mute">
            {p.city} · {p.days} {p.days === 1 ? "day" : "days"} · {p.places} places
          </p>
          <div className="mt-auto flex items-center gap-3 pt-3 text-xs text-mute">
            <span className="min-w-0 flex-1 truncate">by {p.authorName}</span>
            {p.copies > 0 && (
              <span className="inline-flex items-center gap-1 font-bold">
                <Luggage className="size-3.5" aria-hidden="true" /> {p.copies}
                <span className="sr-only"> copies</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-bold text-coral-text">
              <Heart className="size-3.5 fill-coral text-coral" aria-hidden="true" /> {p.likes}
              <span className="sr-only"> likes</span>
            </span>
          </div>
        </div>
      </Link>
    </li>
  );
}
