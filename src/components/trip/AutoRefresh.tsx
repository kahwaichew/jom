"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-fetches the page while a plan is being generated. Supabase Realtime replaces this later.
 *
 * Each refresh also re-prefetches the nav links, so it is several requests at once.
 * It pauses while the tab is hidden (a phone switching apps cuts those requests off,
 * which showed up in Sentry as "TypeError: network error") and catches up on return.
 */
export function AutoRefresh({ everyMs = 3000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const t = setInterval(tick, everyMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [router, everyMs]);
  return null;
}
