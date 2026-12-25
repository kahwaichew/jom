import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { SettingsCard, SettingsPage } from "@/components/account/settings";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { currentUserId } from "@/lib/session/user";
import { publicPlanStore, requestStores } from "@/lib/store";

export const metadata: Metadata = { title: "Privacy" };

const WHO_SEES = [
  { what: "Your email", who: "Only you" },
  { what: "Your trips", who: "You and people you invite" },
  { what: "Your profile picture", who: "People in your trips" },
  { what: "Your name on Jom", who: "People in your trips, and anyone reading your comments" },
];

export default function PrivacySettingsPage() {
  return (
    <SettingsPage title="Privacy">
      <SettingsCard title="Who can see what">
        <dl className="mt-2 divide-y divide-line text-sm">
          {WHO_SEES.map((r) => (
            <div key={r.what} className="grid grid-cols-2 gap-4 py-2.5 last:pb-0">
              <dt className="font-semibold">{r.what}</dt>
              <dd className="text-mute">{r.who}</dd>
            </div>
          ))}
        </dl>
      </SettingsCard>
      <SettingsCard title="Your public plans">
        <Suspense fallback={<CardSkeleton className="mt-3" media={false} />}>
          <PublicPlans />
        </Suspense>
      </SettingsCard>
      <p className="mt-4 px-1 text-sm text-mute">
        To delete everything Jom keeps about you, go to{" "}
        <Link href="/me/account" className="font-bold text-forest underline underline-offset-2">
          Account settings
        </Link>
        .
      </p>
    </SettingsPage>
  );
}

async function PublicPlans() {
  const userId = await currentUserId();
  if (!userId) return null;
  const plans = await myPublicPlans(userId).catch(() => null);
  if (!plans) return <p className="mt-1 text-sm text-mute">We couldn&apos;t load your public plans. Please try again.</p>;
  if (!plans.length) return <p className="mt-1 text-sm text-mute">None. Your trips stay private unless you share one publicly.</p>;
  return (
    <ul className="mt-2 divide-y divide-line text-sm">
      {plans.map((p) => (
        <li key={p.tripId} className="flex items-center justify-between gap-4 py-2.5 last:pb-0">
          <Link href={`/p/${p.slug}`} className="min-w-0 truncate font-semibold hover:underline">
            {p.title}
          </Link>
          <Link href={`/trips/${p.tripId}/share`} aria-label={`Manage ${p.title}`} className="shrink-0 font-bold text-forest underline underline-offset-2">
            Manage
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function myPublicPlans(userId: string) {
  const store = await publicPlanStore();
  if (!(await store.ready())) return [];
  const trips = await (await requestStores()).trips.listByOwner(userId);
  const pages = await Promise.all(trips.map(async (t) => ({ tripId: t.id, page: await store.byTrip(t.id) })));
  return pages.flatMap(({ tripId, page }) => (page ? [{ tripId, slug: page.slug, title: page.title }] : []));
}
