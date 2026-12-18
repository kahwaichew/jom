"use client";

import { clearOfflineCopies } from "@/lib/pwa/client";

/** Signing out also removes the trip plans saved on this device for offline use. */
export function SignOutButton({ action }: { action: () => Promise<void> }) {
  return (
    <form action={action} onSubmit={() => void clearOfflineCopies()}>
      <button className="h-10 rounded-xl px-3 text-sm font-bold text-forest ring-[1.5px] ring-line">Sign out</button>
    </form>
  );
}
