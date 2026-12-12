import Link from "next/link";
import { Loader2 } from "lucide-react";
import type { Trip } from "@/lib/domain/schemas";
import { AutoRefresh } from "./AutoRefresh";

/** Shown instead of the plan while it is being generated or after a failure. */
export function TripStatus({ trip }: { trip: Trip }) {
  if (trip.status === "generating" || trip.status === "draft") {
    return (
      <section className="mt-6 grid place-items-center gap-3 rounded-[18px] bg-card p-10 text-center shadow-[0_0_0_1px_var(--color-line)]">
        <AutoRefresh />
        <Loader2 className="size-8 animate-spin text-lime-text" />
        <h2 className="text-lg font-extrabold">Planning {trip.preferences.city}…</h2>
        <p className="max-w-sm text-sm text-mute">Finding well-rated places that fit your style, grouping them by area and timing each day.</p>
      </section>
    );
  }
  return (
    <section className="mt-6 rounded-[18px] bg-coral-soft p-6 text-coral-text">
      <h2 className="text-lg font-extrabold">We could not plan this trip</h2>
      <p className="mt-1 text-sm">{trip.error ?? "Something went wrong."}</p>
      <Link href="/trips/new" className="mt-4 inline-flex h-11 items-center rounded-[14px] bg-forest px-4 font-bold text-lime">
        Try again
      </Link>
    </section>
  );
}
