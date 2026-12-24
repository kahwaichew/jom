"use client";

import { useState, useTransition } from "react";
import { retryTrip } from "@/app/actions";
import { ConfirmSheet } from "@/components/ui/ConfirmSheet";

/** Plans a failed trip again with the same details, after the usual cost sheet. */
export function RetryPlan({ tripId, confirm }: { tripId: string; confirm: { title: string; detail: string; allowed: boolean } }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = () =>
    start(async () => {
      const result = await retryTrip(tripId);
      setOpen(false);
      setError(result?.error);
    });
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-4 inline-flex h-11 items-center rounded-[14px] bg-forest px-4 font-bold text-lime">
        Try again
      </button>
      {error && <p className="mt-3 text-sm font-semibold">{error}</p>}
      {open && (
        <ConfirmSheet
          title={confirm.title}
          detail={confirm.detail}
          footnote="Uses the same trip details. If planning fails, the plan is not counted."
          allowed={confirm.allowed}
          pending={pending}
          onCancel={() => setOpen(false)}
          onConfirm={run}
        />
      )}
    </>
  );
}
