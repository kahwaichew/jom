import { Suspense } from "react";
import { BillView } from "@/components/trip/BillView";
import { TripGroupSection } from "@/components/trip/TripGroupSection";
import { TripHeader, TripTabs } from "@/components/trip/TripHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { currencyOf } from "@/lib/bills/money";
import { BILL_NOT_SET_UP } from "@/lib/bills/store";
import { tripLegs } from "@/lib/domain/schemas";
import { billStore } from "@/lib/store";
import { loadTrip, unreadFor } from "@/lib/trips/load";

export default function TripBudgetPage({ params }: PageProps<"/trips/[id]/budget">) {
  return (
    <Suspense fallback={<CardSkeleton className="h-96" media={false} />}>
      <TripBudget params={params} />
    </Suspense>
  );
}

async function TripBudget({ params }: { params: PageProps<"/trips/[id]/budget">["params"] }) {
  const { id } = await params;
  const { trip, role, viewerId } = await loadTrip(id);
  const [bill, unread] = await Promise.all([(await billStore()).get(trip.id), unreadFor(trip.id, viewerId)]);
  return (
    <>
      <TripHeader trip={trip} group={<TripGroupSection tripId={trip.id} role={role} viewerId={viewerId} />} />
      <TripTabs tripId={trip.id} active="budget" chatUnread={unread} />
      {bill ? (
        <BillView tripId={trip.id} viewerId={viewerId} role={role} bill={bill} base={bill.currency ?? currencyOf(tripLegs(trip.preferences)[0].country)} />
      ) : (
        <p className="mt-4 rounded-[18px] bg-card p-4 text-sm text-mute shadow-[0_0_0_1px_var(--color-line)]">{BILL_NOT_SET_UP}</p>
      )}
    </>
  );
}
