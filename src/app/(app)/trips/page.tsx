import type { Metadata } from "next";
import Link from "next/link";
import { TripMenu } from "@/components/trip/TripMenu";
import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ChevronRight, Plus } from "lucide-react";
import { CityArt } from "@/components/trip/CityArt";
import { CityPhoto } from "@/components/trip/CityPhoto";
import { loadCityPools } from "@/lib/spots/load";
import { PageHeader } from "@/components/ui/PageHeader";
import { dateRange, daysUntil, travellers } from "@/lib/format";
import { currentUserId } from "@/lib/session/user";
import { requestStores } from "@/lib/store";
import { WarmTrips } from "@/components/pwa/WarmTrips";
import { InstallBanner } from "@/components/pwa/install-ui";

export const metadata: Metadata = { title: "Your trips" };

export default function TripsPage() {
  return (
    <>
        <PageHeader eyebrow="Plan to go, go as planned." title="Your trips" />
        <Suspense fallback={<CardSkeleton className="mt-6" />}>
          <TripList />
        </Suspense>
    </>
  );
}

async function TripList() {
  const userId = await currentUserId();
  // Failed trips are not shown: their plan was refunded and they hold nothing to open.
  const trips = userId
    ? (await (await requestStores()).trips.listByOwner(userId)).filter(
        (t) => t.status !== "failed",
      )
    : [];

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

  const pools = await loadCityPools(trips.map((t) => t.preferences));
  const photoFor = (t: (typeof trips)[number]) =>
    pools.get(t.preferences)?.photo;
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
          title={next.plan?.title ?? next.preferences.city}
          className="absolute right-3 top-3"
        />
        <Link
          href={`/trips/${next.id}`}
          className="block overflow-hidden rounded-[18px] bg-card shadow-[0_0_0_1px_var(--color-line)]"
        >
          <div className="relative">
            <CityPhoto
              city={next.preferences.city}
              photo={photoFor(next)}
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
                title={`${t.preferences.city}, ${t.preferences.days} days`}
                className="absolute right-3 top-1/2 -translate-y-1/2"
              />
              <Link
                href={`/trips/${t.id}`}
                className="flex items-center gap-3 rounded-2xl bg-card p-3 pr-14 shadow-[0_0_0_1px_var(--color-line)]"
              >
                <CityPhoto
                  city={t.preferences.city}
                  photo={photoFor(t)}
                  credit={false}
                  className="size-12 shrink-0 rounded-xl"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold">
                    {t.preferences.city}, {t.preferences.days} days
                  </p>
                  <p className="text-xs text-mute">
                    {dateRange(t.preferences.startDate, t.preferences.days)}
                  </p>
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
