"use client";

import { useEffect } from "react";
import { warmOfflineCopies } from "@/lib/pwa/client";

/**
 * Keeps a copy of each listed trip plan on the device, so it opens offline
 * even if it was never opened before. The service worker skips copies under 6 hours old.
 */
export function WarmTrips({ tripIds }: { tripIds: string[] }) {
  const key = tripIds.join(",");
  useEffect(() => {
    if (!key) return;
    // Wait for the page to settle so warming never competes with what the user is doing.
    const t = setTimeout(() => warmOfflineCopies(key.split(",").map((id) => `/trips/${id}`)), 3000);
    return () => clearTimeout(t);
  }, [key]);
  return null;
}
