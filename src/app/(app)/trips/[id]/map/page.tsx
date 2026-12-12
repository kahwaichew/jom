import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { PlanView } from "@/components/trip/PlanView";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { TripStatus } from "@/components/trip/TripStatus";
import { loadOwnTrip } from "@/lib/trips/load";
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
  const trip = await loadOwnTrip(id);
  return (
    <>
      <TripHeader trip={trip} />
      <TripTabs tripId={trip.id} active="map" />
      {trip.status === "ready" && trip.plan ? (
        <PlanView tripId={trip.id} plan={trip.plan} country={trip.preferences.country} mode="map" {...planViewModel(trip)} />
      ) : (
        <TripStatus trip={trip} />
      )}
    </>
  );
}
