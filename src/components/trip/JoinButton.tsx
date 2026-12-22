"use client";

import { useState, useTransition } from "react";
import { joinTrip } from "@/app/group-actions";
import { Spinner } from "@/components/ui/Spinner";

export function JoinButton({ token }: { token: string }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await joinTrip(token);
            if (r && !r.ok) setError(r.error);
          })
        }
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-forest font-extrabold text-lime disabled:opacity-60"
      >
        {pending && <Spinner className="size-4" />} Join the trip
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-coral-text">
          {error}
        </p>
      )}
    </>
  );
}
