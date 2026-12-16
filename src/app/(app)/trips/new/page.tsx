import type { Metadata } from "next";
import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { NewTripForm } from "@/components/form/NewTripForm";
import { PageHeader } from "@/components/ui/PageHeader";
import { CURATED_CITIES } from "@/fixtures/cities";
import { addDays } from "@/lib/planner/time";
import { confirmCopy, emptySnapshot, MAX_TRIP_DAYS } from "@/lib/quota/quota";
import { requestStores } from "@/lib/store";
import { liveProviders } from "@/lib/maps/registry";
import { currentUserId } from "@/lib/session/user";

export const metadata: Metadata = { title: "New trip" };
/** Claude plans the trip in the background after the form is sent (up to a few minutes). */
export const maxDuration = 300;

export default function NewTripPage() {
  return (
    <>
      <PageHeader eyebrow="Takes under a minute. Links are optional." title="Plan a trip" />
      <Suspense fallback={<div className="mt-6 grid gap-5 lg:grid-cols-2"><CardSkeleton media={false} /><CardSkeleton media={false} /></div>}>
        <FormWithQuota />
      </Suspense>
    </>
  );
}

async function FormWithQuota() {
  const userId = await currentUserId();
  const snapshot = userId ? await (await requestStores()).quota.snapshot(userId) : emptySnapshot();
  const copy = confirmCopy("generate_plan", snapshot);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <NewTripForm
      confirm={copy}
      maxDays={MAX_TRIP_DAYS[snapshot.tier]}
      maxDaysLabel={snapshot.tier === "free" ? `Free plan: up to ${MAX_TRIP_DAYS.free}` : `Up to ${MAX_TRIP_DAYS[snapshot.tier]}`}
      defaultStartDate={addDays(today, 30)}
      minDate={today}
      coverage={{ liveProviders: liveProviders(), sampleCities: CURATED_CITIES.map((c) => ({ city: c.city, country: c.country })) }}
    />
  );
}
