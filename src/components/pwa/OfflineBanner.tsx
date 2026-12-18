"use client";

import { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribe(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** A small pill while the device has no connection: plans shown are the copies saved on it. */
export function OfflineBanner() {
  const offline = useSyncExternalStore(subscribe, () => !navigator.onLine, () => false);
  if (!offline) return null;
  return (
    <div role="status" className="sticky top-[env(safe-area-inset-top)] z-40 mb-4 flex justify-center">
      <p className="inline-flex items-center gap-2 rounded-full bg-forest px-4 py-2 text-xs font-bold text-lime shadow-lg">
        <WifiOff className="size-4" /> Offline. Showing what&apos;s saved on this device.
      </p>
    </div>
  );
}
