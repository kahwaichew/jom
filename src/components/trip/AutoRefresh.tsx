"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Re-fetches the page while a plan is being generated. Supabase Realtime replaces this later. */
export function AutoRefresh({ everyMs = 1500 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => router.refresh(), everyMs);
    return () => clearInterval(t);
  }, [router, everyMs]);
  return null;
}
