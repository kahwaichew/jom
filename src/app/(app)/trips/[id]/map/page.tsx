import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { PlanView } from "@/components/trip/PlanView";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { TripStatus } from "@/components/trip/TripStatus";
import { TripGroupSection } from "@/components/trip/TripGroupSection";
import { loadTrip, unreadFor } from "@/lib/trips/load";
import { planViewModel } from "@/lib/trips/view-model";

export default function TripMapPage({ params }: PageProps<"/trips/[id]/map">) {
  return (
    <Suspense fallback={<Skeleton className="aspect-square" />}>
      <TripMap params={params} />
    </Suspense>
  );
}

async function TripMap({ params }: { params: PageProps<"/trips/[id]/map">["params"] }) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  return (
    <>
      <TripHeader trip={trip} group={<TripGroupSection tripId={trip.id} role={role} viewerId={viewerId} />} />
      <TripTabs tripId={trip.id} active="map" chatUnread={await unreadFor(trip.id, viewerId)} />
      {trip.status === "ready" && trip.plan ? (
        <PlanView tripId={trip.id} plan={trip.plan} country={trip.preferences.country} mode="map" {...planViewModel(trip)} />
      ) : (
        <TripStatus trip={trip} />
      )}
    </>
  );
}
