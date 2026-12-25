import type { Metadata } from "next";
import Link from "next/link";
import { TripMenu } from "@/components/trip/TripMenu";
import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ChevronRight, Plus } from "lucide-react";
import { CityArt } from "@/components/trip/CityArt";
import { CoverCredits, PlanCover } from "@/components/trip/PlanCover";
import { loadCovers } from "@/lib/covers/load";
import { tripCover } from "@/lib/covers/plans";
import { refreshCityPools } from "@/lib/spots/load";
import { PageHeader } from "@/components/ui/PageHeader";
import { JoinWithInvite } from "@/components/pwa/InviteHandoff";
import { dateRange, daysUntil, travellers } from "@/lib/format";
import { currentUserId } from "@/lib/session/user";
import { settleStalled } from "@/lib/trips/stalled";
import { chatStore, groupStore, requestStores } from "@/lib/store";
import { AvatarStack } from "@/components/trip/TripGroup";
import type { Member } from "@/lib/groups/types";
import { WarmTrips } from "@/components/pwa/WarmTrips";
import { InstallBanner } from "@/components/pwa/install-ui";

export const metadata: Metadata = { title: "Your trips" };

export default function TripsPage() {
  return (
    <>
        <PageHeader eyebrow="Plan to go, go as planned." title="Your trips" action={<JoinWithInvite />} />
        <Suspense fallback={<CardSkeleton className="mt-6" />}>
          <TripList />
        </Suspense>
    </>
  );
}

async function TripList() {
  const userId = await currentUserId();
  const { trips, members, unread } = userId
    ? await visibleTrips(userId)
    : { trips: [], members: new Map<string, Member[]>(), unread: new Map<string, number>() };
  const groupOf = (id: string) => members.get(id) ?? [];
  const roleOf = (t: (typeof trips)[number]): "owner" | "member" => (t.ownerId === userId ? "owner" : "member");

  if (trips.length === 0) {
    return (
      <section className="mt-6 overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]">
        <CityArt city="Jom" className="h-40 w-full" />
        <div className="p-5">
          <h2 className="text-xl font-extrabold tracking-tight">
            Where to next?
          </h2>
          <p className="mt-1 text-sm text-mute">
            Tell Jom where and when, and it builds a day-by-day plan from real
            places. Saved links are optional: add them now or later.
          </p>
          <Link
            href="/trips/new"
            className="mt-4 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-lime font-extrabold text-forest"
          >
            <Plus className="size-5" /> Plan a trip
          </Link>
        </div>
      </section>
    );
  }

  await refreshCityPools(trips.map((t) => t.preferences));
  const covers = loadCovers(trips.map(tripCover));
  const [next, ...rest] = trips;
  const n = daysUntil(next.preferences.startDate);
  return (
    <>
    {/* Travellers with plans: tell them Jom installs on their phone. */}
    <InstallBanner />
    <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
      {/* Keeps a copy of the newest plans on this device for offline use. */}
      <WarmTrips tripIds={trips.filter((t) => t.status === "ready").slice(0, 10).map((t) => t.id)} />
      <div className="relative">
        <TripMenu
          tripId={next.id}
          role={roleOf(next)}
          title={next.plan?.title ?? next.preferences.city}
          className="absolute right-3 top-3"
        />
        <Link
          href={`/trips/${next.id}`}
          className="block overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]"
        >
          <div className="relative">
            <PlanCover
              id={next.id}
              covers={covers}
              sizes="(min-width: 1280px) 800px, 100vw"
              className="h-44 w-full md:h-64"
            />
            {n > 0 && (
              <span className="absolute left-3 top-3 rounded-full bg-card px-2.5 py-1 text-xs font-bold text-forest shadow">
                In {n} days
              </span>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 p-4">
            <div>
              <h2 className="text-lg font-extrabold">
                {next.plan?.title ??
                  `${next.preferences.city}, ${next.preferences.days} days`}
              </h2>
              <p className="text-sm text-mute">
                {dateRange(next.preferences.startDate, next.preferences.days)} ·{" "}
                {travellers(next.preferences)}
              </p>
              <GroupLine members={groupOf(next.id)} mine={roleOf(next) === "owner"} unread={unread.get(next.id) ?? 0} />
            </div>
            <StatusPill status={next.status} />
          </div>
        </Link>
      </div>

      <section>
        <h2 className="mb-2 flex justify-between text-sm font-bold text-mute">
          Other trips
        </h2>
        <ul className="grid gap-3">
          {rest.map((t) => (
            <li key={t.id} className="relative">
              <TripMenu
                tripId={t.id}
                role={roleOf(t)}
                title={`${t.preferences.city}, ${t.preferences.days} days`}
                className="absolute right-3 top-1/2 -translate-y-1/2"
              />
              <Link
                href={`/trips/${t.id}`}
                className="flex items-center gap-3 rounded-2xl bg-card p-3 pr-14 shadow-[0_0_0_1px_var(--color-line)]"
              >
                <PlanCover
                  id={t.id}
                  covers={covers}
                  sizes="48px"
                  className="size-12 shrink-0 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {t.preferences.city}, {t.preferences.days} days
                  </p>
                  <p className="text-xs text-mute">
                    {dateRange(t.preferences.startDate, t.preferences.days)}
                  </p>
                  <GroupLine members={groupOf(t.id)} mine={roleOf(t) === "owner"} unread={unread.get(t.id) ?? 0} />
                </div>
                {t.status !== "ready" && <StatusPill status={t.status} />}
              </Link>
            </li>
          ))}
          <li>
            <Link
              href="/trips/new"
              className="flex h-16 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line font-bold text-forest"
            >
              <Plus className="size-5" /> New trip
            </Link>
          </li>
        </ul>
      </section>
    </div>
    <CoverCredits covers={covers} className="mt-6" />
    </>
  );
}

function StatusPill({ status }: { status: string }) {
  if (status === "generating")
    return (
      <span className="whitespace-nowrap rounded-full bg-lime-soft px-2.5 py-1 text-xs font-bold text-lime-text">
        Generating plan…
      </span>
    );
  if (status === "failed")
    return (
      <span className="whitespace-nowrap rounded-full bg-coral-soft px-2.5 py-1 text-xs font-bold text-coral-text">
        Needs a retry
      </span>
    );
  return <ChevronRight className="size-5 text-mute" />;
}

/**
 * Trips the viewer owns plus ones they joined, newest first, with who's in each.
 * If groups aren't set up yet (migration 20261222), this is just the owner's trips.
 */
async function visibleTrips(userId: string) {
  const { trips: repo } = await requestStores();
  const groups = await groupStore();
  const sharedIds = await groups.sharedTripIds(userId).catch(() => []);
  const own = await repo.listByOwner(userId);
  const shared = (await Promise.all(sharedIds.map((id) => repo.get(id).catch(() => null)))).filter((t) => t !== null);
  // A trip whose plan job died is failed and refunded here too (ADR 0031).
  const all = await Promise.all([...own, ...shared].map(settleStalled));
  // Your failed trips stay for a week, to try again; after that they hold nothing to open.
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const trips = all.filter((t) => t.status !== "failed" || (t.ownerId === userId && Date.parse(t.createdAt) > weekAgo)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const members = new Map<string, Member[]>(
    await Promise.all(trips.map(async (t) => [t.id, await groups.members(t.id).catch(() => [])] as const)),
  );
  const unread = await (await chatStore()).unreadCounts(userId).catch(() => new Map<string, number>());
  return { trips, members, unread };
}

/** "With Mei and Alex" on your trips; "Mei's trip" on ones you joined. */
function GroupLine({ members, mine, unread }: { members: Member[]; mine: boolean; unread: number }) {
  if (members.length < 2) return null;
  const owner = members.find((m) => m.role === "owner");
  const others = members.filter((m) => m.role !== "owner").map((m) => m.name);
  const text = mine ? `With ${others.length > 2 ? `${others.slice(0, 2).join(", ")} and ${others.length - 2} more` : others.join(" and ")}` : `${owner?.name ?? "A friend"}'s trip`;
  return (
    <span className="mt-1 flex items-center gap-2 text-xs font-semibold text-mute">
      <AvatarStack members={members} max={3} />
      <span className="truncate">{text}</span>
      {unread > 0 && (
        <span className="shrink-0 rounded-full bg-coral-soft px-2 py-0.5 text-[11px] font-bold text-coral-text">
          {unread > 99 ? "99+" : unread} new in chat
        </span>
      )}
    </span>
  );
}
