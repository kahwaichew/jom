"use client";

import { clearOfflineCopies } from "@/lib/pwa/client";
import { unsubscribeDevice } from "@/lib/pwa/push-client";

/**
 * Signing out also removes the trip plans saved on this device for offline use,
 * and stops notifications here (the server drops the device on its next 410).
 */
export function SignOutButton({ action }: { action: () => Promise<void> }) {
  return (
    <form action={action} onSubmit={() => {
        void clearOfflineCopies();
        void unsubscribeDevice().catch(() => undefined);
      }}>
      <button className="h-10 rounded-xl px-3 text-sm font-bold text-forest ring-[1.5px] ring-line">Sign out</button>
    </form>
  );
}
