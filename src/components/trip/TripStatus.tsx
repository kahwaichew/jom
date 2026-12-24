import type { Trip } from "@/lib/domain/schemas";
import { AutoRefresh } from "./AutoRefresh";
import { PlanningProgress } from "./PlanningProgress";
import { RetryPlan } from "./RetryPlan";

/** Shown instead of the plan while it is being generated or after a failure. `retry`: the cost sheet, for the owner. */
export function TripStatus({ trip, retry }: { trip: Trip; retry?: { title: string; detail: string; allowed: boolean } }) {
  if (trip.status === "generating" || trip.status === "draft") {
    return (
      <>
        <AutoRefresh />
        <PlanningProgress city={trip.preferences.city} stage={trip.progress?.stage ?? null} startedAt={trip.createdAt} />
      </>
    );
  }
  return (
    <section className="mt-6 rounded-[18px] bg-coral-soft p-6 text-coral-text">
      <h2 className="text-lg font-extrabold">We could not plan this trip</h2>
      <p className="mt-1 text-sm">{trip.error ?? "Something went wrong."}</p>
      {retry && <RetryPlan tripId={trip.id} confirm={retry} />}
    </section>
  );
}
