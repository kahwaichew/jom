"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { RotateCw } from "lucide-react";

/** Shown inside the app shell when a page fails on the server, instead of a blank error screen. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
    Sentry.captureException(error);
  }, [error]);
  return (
    <section className="mt-10 rounded-[18px] bg-card p-6 text-center shadow-[0_0_0_1px_var(--color-line)]">
      <h1 className="text-xl font-extrabold">Something went wrong</h1>
      <p className="mt-1 text-sm text-mute">Jom couldn&apos;t load this page. Your trips are safe. Please try again.</p>
      <button
        onClick={reset}
        className="mx-auto mt-4 flex h-12 items-center gap-2 rounded-[14px] bg-lime px-5 font-extrabold text-forest"
      >
        <RotateCw className="size-4" /> Try again
      </button>
      {error.digest && <p className="mt-4 font-mono text-xs text-mute">Error {error.digest}</p>}
    </section>
  );
}
