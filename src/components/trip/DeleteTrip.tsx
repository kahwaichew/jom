"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deleteTrip } from "@/app/actions";
import { Spinner } from "@/components/ui/Spinner";

/** Two-step delete: no browser dialogs, and the cost (no refund) is said up front. */
export function DeleteTrip({ tripId }: { tripId: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="mt-8 inline-flex items-center gap-1.5 text-sm font-bold text-coral-text">
        <Trash2 className="size-4" /> Delete trip
      </button>
    );
  }
  return (
    <section role="alertdialog" aria-labelledby="delete-title" className="mt-8 rounded-2xl bg-coral-soft p-4 text-coral-text">
      <h2 id="delete-title" className="font-extrabold">Delete this trip?</h2>
      <p className="mt-1 text-sm">It is removed for good. The plan it used this month is not given back.</p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={pending} onClick={() => setAsking(false)} className="h-10 flex-1 rounded-[12px] bg-card font-bold text-forest">
          Keep it
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => start(() => deleteTrip(tripId))}
          className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-[12px] bg-coral-text font-bold text-white"
        >
          {pending ? (
            <>
              <Spinner className="size-4" /> Deleting…
            </>
          ) : (
            "Delete"
          )}
        </button>
      </div>
    </section>
  );
}
