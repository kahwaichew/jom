import { Suspense } from "react";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { DeleteTrip } from "@/components/trip/DeleteTrip";
import { PlanView } from "@/components/trip/PlanView";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { TripStatus } from "@/components/trip/TripStatus";
import { loadOwnTrip } from "@/lib/trips/load";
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
  const trip = await loadOwnTrip(id);
  return (
    <>
      <TripHeader trip={trip} />
      <TripTabs tripId={trip.id} active="plan" />
      {trip.status === "ready" && trip.plan ? (
        <PlanView tripId={trip.id} plan={trip.plan} country={trip.preferences.country} mode="plan" {...planViewModel(trip)} />
      ) : (
        <TripStatus trip={trip} />
      )}
      <DeleteTrip tripId={trip.id} />
    </>
  );
}
