import Link from "next/link";
import { Suspense } from "react";
import { Globe } from "lucide-react";
import { FeedbackButton } from "@/components/account/FeedbackButton";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { PlanView } from "@/components/trip/PlanView";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { TripStatus } from "@/components/trip/TripStatus";
import { TripGroupSection } from "@/components/trip/TripGroupSection";
import { InstallSheet } from "@/components/pwa/install-ui";
import { getTripEditor } from "@/lib/llm/trip-editor";
import { confirmCopy } from "@/lib/quota/quota";
import { tripLegs } from "@/lib/domain/schemas";
import { groupStore, requestStores, savedStore } from "@/lib/store";
import { loadTrip, unreadFor } from "@/lib/trips/load";
import { planViewModel } from "@/lib/trips/view-model";

export default function TripPlanPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" />}>
      <TripPlan params={params} />
    </Suspense>
  );
}

async function TripPlan({ params }: { params: PageProps<"/trips/[id]">["params"] }) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  // AI edits show only to the owner (Chew, Dec 22) and only when Claude is connected; the cost sheet needs this month's count.
  const editConfirm =
    role === "owner" && trip.status === "ready" && getTripEditor() ? confirmCopy("edit_plan", await (await requestStores()).quota.snapshot(trip.ownerId)) : undefined;
  // A failed plan was given back, so trying again shows the cost first, like the first time.
  const retry = role === "owner" && trip.status === "failed" ? confirmCopy("generate_plan", await (await requestStores()).quota.snapshot(trip.ownerId)) : undefined;
  const legs = tripLegs(trip.preferences);
  // Saved places in this trip's cities that the plan doesn't have yet, for "Add a place".
  const inPlan = new Set(trip.plan?.days.flatMap((d) => d.stops.map((s) => s.place.providerPlaceId)) ?? []);
  const store = editConfirm ? await savedStore() : null;
  const saved = store
    ? (await Promise.all(legs.map((l) => store.forCity(trip.ownerId, l.city, l.country).catch(() => []))))
        .flat()
        .filter((s) => !inPlan.has(s.place.providerPlaceId))
        .map((s) => ({ place: s.place, tip: s.tip, city: s.city }))
    : [];
  return (
    <>
      <TripHeader
        trip={trip}
        group={
          <div className="flex w-full flex-wrap items-center justify-center gap-2 md:w-auto md:shrink-0 md:flex-nowrap">
            {role === "owner" && trip.status === "ready" && trip.plan && (
              <Link href={`/trips/${trip.id}/share`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3 text-sm font-bold text-forest ring-[1.5px] ring-line">
                <Globe className="size-4" /> Share publicly
              </Link>
            )}
            <TripGroupSection tripId={trip.id} role={role} viewerId={viewerId} />
          </div>
        }
      />
      <TripTabs tripId={trip.id} active="plan" chatUnread={await unreadFor(trip.id, viewerId)} />
      {trip.status === "ready" && trip.plan ? (
        <PlanView
          tripId={trip.id}
          plan={trip.plan}
          country={trip.preferences.country}
          mode="plan"
          edit={role === "owner" ? trip.edit : null}
          canUndo={role === "owner" && trip.versions.length > 0}
          editConfirm={editConfirm}
          saved={saved}
          legs={legs.map((l) => ({ city: l.city, country: l.country, firstDay: l.firstDay }))}
          group={(await (await groupStore()).members(trip.id).catch(() => [])).length > 1}
          {...planViewModel(trip)}
        />
      ) : (
        <TripStatus trip={trip} retry={retry} />
      )}
      {/* Once a plan is ready: offer to put Jom on the home screen (snoozed 30 days if dismissed). */}
      {trip.status === "ready" && trip.plan && <InstallSheet />}
      <div className="mt-8 flex justify-center pb-4">
        <FeedbackButton page={`/trips/${trip.id}`} />
      </div>
    </>
  );
}
