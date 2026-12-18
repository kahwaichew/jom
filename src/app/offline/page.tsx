import type { Metadata } from "next";
import { JomLogo } from "@/components/brand/JomLogo";
import { OfflineTrips } from "@/components/pwa/OfflineTrips";

export const metadata: Metadata = { title: "Offline" };

/**
 * Shown by the service worker when a page is not saved on this device and
 * there is no connection. Static, so it can be cached when the app installs.
 */
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-lime px-6 pb-[max(2rem,env(safe-area-inset-bottom))] pt-12 text-forest">
      <div className="flex w-full max-w-sm flex-col items-center">
        <JomLogo className="w-40 text-white" />
        <div className="mt-8 w-full rounded-[22px] bg-card p-5 shadow-xl">
          <h1 className="text-xl font-extrabold tracking-tight">You&apos;re offline</h1>
          <p className="mt-1 text-sm text-mute">
            This page isn&apos;t saved on this device yet. Trip plans you have opened, or that were on your trip list, still work.
          </p>
          <OfflineTrips />
        </div>
      </div>
    </main>
  );
}
