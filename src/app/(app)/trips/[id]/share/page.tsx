import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { ShareTrip } from "@/components/public/ShareTrip";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { privateStays } from "@/lib/public/bookings";
import { namesPerson, toPublicPlan } from "@/lib/public/convert";
import { PUBLIC_NOT_SET_UP } from "@/lib/public/types";
import { groupStore, publicPlanStore } from "@/lib/store";
import { loadTrip } from "@/lib/trips/load";

export const metadata: Metadata = { title: "Share publicly" };

export default function SharePage({ params }: PageProps<"/trips/[id]/share">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <Share params={params} />
    </Suspense>
  );
}

async function Share({ params }: Pick<PageProps<"/trips/[id]/share">, "params">) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  if (role !== "owner") notFound();
  const store = await publicPlanStore();
  const groups = await groupStore();
  const [ready, current, members] = await Promise.all([store.ready(), store.byTrip(id), groups.members(id)]);
  const people = members.filter((m) => m.userId !== viewerId).map((m) => m.name);
  const previews = [true, false].flatMap((tips) =>
    [true, false].flatMap((travel) => {
      const plan = toPublicPlan(trip, { includeTips: tips, includeTravel: travel, people });
      return plan ? [{ tips, travel, plan }] : [];
    }),
  );

  let body;
  if (!ready) body = <Notice text={PUBLIC_NOT_SET_UP} />;
  else if (trip.status !== "ready" || previews.length < 4) body = <Notice text="You can share this trip once its plan has places in it." />;
  else if (current?.hidden) body = <Notice text="Jom took this plan down after a report. Only you can see your trip. If you think that's a mistake, send feedback on Me." />;
  else {
    const same = (a: unknown) => JSON.stringify(a) === JSON.stringify(current?.plan);
    const looksLike = (tips: boolean, travel: boolean) => same(previews.find((p) => p.tips === tips && p.travel === travel)!.plan);
    const travelOn = Boolean(current?.plan.transport || current?.plan.stays.some((s) => s.hotel));
    // A plan with no tips to share looks the same either way: leave the box ticked.
    const tipsOn = !current || looksLike(true, travelOn) || !looksLike(false, travelOn);
    body = (
      <ShareTrip
        // Start again from the saved details after publishing or taking down.
        key={current?.slug ?? "new"}
        tripId={id}
        initial={{
          title: current?.title ?? trip.plan!.title.slice(0, 80),
          authorName: current?.authorName ?? (await groups.displayName(viewerId)) ?? "Traveller",
          intro: current?.intro ?? "",
        }}
        tipsOn={tipsOn}
        travelOn={travelOn}
        previews={previews}
        privateStays={privateStays(trip.plan!.stays.filter((s) => s.booked).map((s) => ({ name: s.areaName })), namesPerson(people))}
        published={current ? { slug: current.slug, upToDate: looksLike(true, travelOn) || looksLike(false, travelOn) } : null}
      />
    );
  }
  return (
    <>
      <header className="flex items-center gap-3">
        <Link href={`/trips/${id}`} aria-label="Back to the plan" className="grid size-10 shrink-0 place-items-center rounded-full bg-card shadow-[0_0_0_1px_var(--color-line)]">
          <ChevronLeft className="size-5" />
        </Link>
        <h1 className="text-lg font-extrabold md:text-2xl">Share publicly</h1>
      </header>
      {body}
    </>
  );
}

const Notice = ({ text }: { text: string }) => <p className="mt-6 rounded-[18px] bg-card p-5 text-sm shadow-[0_0_0_1px_var(--color-line)]">{text}</p>;
