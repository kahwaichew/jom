"use client";

import { LogOut } from "lucide-react";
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
      <button className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-card text-sm font-bold text-forest ring-[1.5px] ring-line hover:bg-mist lg:w-48">
        <LogOut className="size-4" /> Sign out
      </button>
    </form>
  );
}
