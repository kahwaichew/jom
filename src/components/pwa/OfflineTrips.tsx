"use client";

import { useEffect, useState } from "react";
import { ChevronRight, MapPinned } from "lucide-react";
import { listOfflineTrips, type OfflineTrip } from "@/lib/pwa/client";

/** Trip plans saved on this device, read straight from the service worker's cache. */
export function OfflineTrips() {
  const [trips, setTrips] = useState<OfflineTrip[] | null>(null);
  useEffect(() => {
    let live = true;
    listOfflineTrips()
      .catch(() => [])
      .then((t) => live && setTrips(t));
    return () => {
      live = false;
    };
  }, []);

  if (trips === null) return null;
  if (trips.length === 0) {
    return <p className="mt-4 text-sm font-semibold">No trip plans are saved here yet. Open Jom once online and they will be.</p>;
  }
  return (
    <>
      <h2 className="mt-5 text-xs font-bold uppercase tracking-wide text-mute">Saved on this device</h2>
      <ul className="mt-2 grid gap-2">
        {trips.map((t) => (
          <li key={t.path}>
            {/* A full page load (not <Link>), so the service worker answers with the saved copy. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href={t.path} className="flex items-center gap-3 rounded-[14px] bg-mist p-3 font-bold ring-1 ring-line">
              <MapPinned className="size-5 shrink-0 text-lime-text" />
              <span className="min-w-0 flex-1 truncate">{t.title}</span>
              <ChevronRight className="size-4 text-mute" />
            </a>
          </li>
        ))}
      </ul>
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/trips" className="mt-4 flex h-12 items-center justify-center rounded-[14px] bg-lime font-extrabold text-forest">
        Your trips
      </a>
    </>
  );
}
