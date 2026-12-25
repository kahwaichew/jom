import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BadgeRow } from "@/components/public/badge-look";
import { Comments } from "@/components/public/Comments";
import { CountView, PlanActions, ReportButton } from "@/components/public/PlanActions";
import { PublicPlanView } from "@/components/public/PublicPlanView";
import { CoverCredits, PlanCover } from "@/components/trip/PlanCover";
import { BackButton } from "@/components/ui/BackButton";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { creatorBadges } from "@/lib/badges/badges";
import { loadCovers } from "@/lib/covers/load";
import { publicCover } from "@/lib/covers/plans";
import { loadPublicPlan } from "@/lib/public/load";
import { currentUserId } from "@/lib/session/user";
import { groupStore, publicPlanStore } from "@/lib/store";

type Props = PageProps<"/p/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const plan = await loadPublicPlan((await params).slug).catch(() => null);
  if (!plan) return { title: "Plan not found", robots: { index: false } };
  const description = plan.intro || `${days(plan.days)} in ${plan.city}: ${plan.places} places, day by day, by ${plan.authorName}.`;
  return { title: plan.title, description, openGraph: { title: plan.title, description, siteName: "Jom", type: "article" } };
}

/** A plan its owner made public. Readable signed out; likes, comments and copies ask to sign in. */
export default function PublicPlanPage({ params }: Props) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <PlanPage params={params} />
    </Suspense>
  );
}

async function PlanPage({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  const viewerId = await currentUserId();
  const plan = await loadPublicPlan(slug);
  if (!plan) notFound();
  const store = await publicPlanStore();
  const covers = loadCovers([publicCover(plan.id, plan.plan)]);
  const [liked, comments, stats, viewerName] = await Promise.all([
    viewerId ? store.liked([plan.id], viewerId) : new Set<string>(),
    store.comments(plan.id),
    store.authorStats(plan.ownerId),
    viewerId ? (await groupStore()).displayName(viewerId).catch(() => null) : null,
  ]);
  const mine = viewerId === plan.ownerId;
  return (
    <main>
      <CountView slug={slug} />
      <header className="flex items-start gap-3">
        {viewerId && <BackButton fallback="/explore" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-extrabold leading-tight tracking-tight md:text-3xl">{plan.title}</h1>
          <p className="mt-1 text-sm text-mute">
            {days(plan.days)} · {plan.places} places · {PACE[plan.plan.pace]}
            {plan.views > 0 && ` · ${plan.views.toLocaleString("en")} ${plan.views === 1 ? "view" : "views"}`}
          </p>
        </div>
      </header>
      <PlanCover id={plan.id} covers={covers} sizes="(min-width: 768px) 1100px, 100vw" className="mt-4 h-44 w-full rounded-[18px] md:h-64" />
      <div className="mt-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>
            by <b>{plan.authorName}</b>
          </span>
          <BadgeRow badges={creatorBadges(stats)} />
          {mine && (
            <Link href="/me/travels" className="text-xs font-bold text-forest underline underline-offset-2">
              This is yours: see your badges
            </Link>
          )}
        </div>
        {plan.intro && <p className="mt-3 max-w-prose whitespace-pre-line text-sm">{plan.intro}</p>}
      </div>
      <PlanActions slug={slug} title={plan.title} likes={plan.likes} liked={liked.has(plan.id)} mine={mine} />
      <PublicPlanView plan={plan.plan} />
      <Comments slug={slug} comments={comments} total={plan.comments} viewerId={viewerId} viewerName={viewerName} ownerId={plan.ownerId} />
      {!mine && (
        <div className="mt-8">
          <ReportButton slug={slug} />
        </div>
      )}
      <CoverCredits covers={covers} className="mt-6" />
    </main>
  );
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const PACE = { relaxed: "easy pace", normal: "balanced pace", packed: "packed days" } as const;
