import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ExploreSearch } from "@/components/public/ExploreSearch";
import { Heart, Luggage } from "lucide-react";
import { CoverCredits, PlanCover } from "@/components/trip/PlanCover";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { MAX_SHOWN, readQuery } from "@/lib/public/explore-query";
import type { PublicPlanCard } from "@/lib/public/types";
import { loadCovers } from "@/lib/covers/load";
import { publicCover } from "@/lib/covers/plans";
import { currentUserId } from "@/lib/session/user";
import { publicPlanStore } from "@/lib/store";

export const metadata: Metadata = { title: "Explore" };

type Props = PageProps<"/explore">;

export default function ExplorePage({ searchParams }: Props) {
  return (
    <>
      <PageHeader title="Explore" />
      <Suspense fallback={<CardSkeleton className="mt-6" />}>
        <Plans searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Plans({ searchParams }: Pick<Props, "searchParams">) {
  const query = readQuery(await searchParams);
  await currentUserId();
  // One more than shown, to know whether there are more.
  const store = await publicPlanStore();
  const found = await store.explore({ ...query, limit: query.limit + 1 });
  const plans = found.slice(0, query.limit);
  // The cards don't wait for their covers.
  const covers = loadCovers(store.plansOf(plans.map((p) => p.id)).then((all) => plans.flatMap(({ id }) => (all.has(id) ? [publicCover(id, all.get(id)!)] : []))));
  const filtered = Boolean(query.q || query.length || query.focus);
  return (
    <ExploreSearch query={query} more={found.length > query.limit && query.limit < MAX_SHOWN}>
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
        <>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {plans.map((p) => (
            <PlanCard key={p.id} plan={p} covers={covers} />
          ))}
        </ul>
        <CoverCredits covers={covers} className="mt-6" />
        </>
      )}
    </ExploreSearch>
  );
}

function PlanCard({ plan: p, covers }: { plan: PublicPlanCard; covers: ReturnType<typeof loadCovers> }) {
  return (
    <li>
      <Link href={`/p/${p.slug}`} className="flex h-full flex-col overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
        <div className="relative">
          <PlanCover id={p.id} covers={covers} sizes="(min-width: 1280px) 25vw, (min-width: 640px) 50vw, 100vw" className="h-36 w-full" />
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
