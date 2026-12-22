"use client";

import { useState, useTransition } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { deleteTrip } from "@/app/actions";
import { Spinner } from "@/components/ui/Spinner";
import type { Role } from "@/lib/groups/types";
import { LeaveTrip } from "./TripGroup";

/**
 * The ⋯ menu on a trip card. Delete asks first, in place (no browser dialogs),
 * and says the plan it used is not given back (Chew's rule). On a trip someone
 * else owns, the menu offers Leave trip instead.
 */
export function TripMenu({ tripId, title, role = "owner", className = "" }: { tripId: string; title: string; role?: Role; className?: string }) {
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const close = () => {
    setOpen(false);
    setAsking(false);
  };
  return (
    <div className={`z-20 ${className}`}>
      <button
        type="button"
        aria-label={`More for ${title}`}
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
        className="grid size-9 place-items-center rounded-full bg-card text-forest shadow ring-1 ring-line hover:text-ink"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div className="absolute right-0 top-11 w-64 rounded-2xl bg-card p-1.5 text-left shadow-lg ring-1 ring-line" role="menu">
          {role === "member" ? (
            <LeaveTrip tripId={tripId} compact />
          ) : !asking ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => setAsking(true)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm font-bold text-coral-text hover:bg-coral-soft"
            >
              <Trash2 className="size-4" /> Delete trip
            </button>
          ) : (
            <div role="alertdialog" aria-label="Delete this trip?" className="p-2 text-coral-text">
              <p className="font-extrabold">Delete this trip?</p>
              <p className="mt-1 text-xs">It is removed for good. The plan it used this month is not given back.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={pending} onClick={close} className="h-9 flex-1 rounded-[10px] bg-mist text-sm font-bold text-forest ring-1 ring-line">
                  Keep it
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => start(() => deleteTrip(tripId))}
                  className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-coral-text text-sm font-bold text-white"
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}
