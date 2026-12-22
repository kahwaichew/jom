import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { Trip } from "@/lib/domain/schemas";
import { dateRange, travellers } from "@/lib/format";

/** `group` (faces and Invite) sits at the far right of the back button row on wide screens, and under the title on phones. */
export function TripHeader({ trip, backHref = "/trips", group }: { trip: Trip; backHref?: string; group?: ReactNode }) {
  const p = trip.preferences;
  return (
    <header className="flex flex-wrap items-center gap-3 md:flex-nowrap">
      <Link href={backHref} aria-label="Back" className="grid size-10 shrink-0 place-items-center rounded-full bg-card shadow-[0_0_0_1px_var(--color-line)]">
        <ChevronLeft className="size-5" />
      </Link>
      <div className="min-w-0 flex-1 text-center md:text-left">
        <h1 className="truncate text-lg font-extrabold md:text-2xl">{trip.plan?.title ?? `${p.city}, ${p.days} ${p.days === 1 ? "day" : "days"}`}</h1>
        <p className="text-xs text-mute md:text-sm">
          {dateRange(p.startDate, p.days)} · {travellers(p)}
        </p>
      </div>
      <span className="size-10 shrink-0 md:hidden" aria-hidden="true" />
      {group}
    </header>
  );
}

const TABS = [
  { key: "plan", label: "Plan", href: (id: string) => `/trips/${id}` },
  { key: "map", label: "Map", href: (id: string) => `/trips/${id}/map` },
  { key: "chat", label: "Chat", href: (id: string) => `/trips/${id}/chat` },
  { key: "budget", label: "Budget", href: (id: string) => `/trips/${id}/budget` },
  { key: "guide", label: "Guide", soon: "PDF guide arrives in phase 4" },
] as const;

export function TripTabs({ tripId, active, chatUnread = 0 }: { tripId: string; active: "plan" | "map" | "chat" | "budget"; chatUnread?: number }) {
  return (
    <nav aria-label="Trip" className="mt-4 flex gap-1 rounded-[14px] bg-card p-1 shadow-[0_0_0_1px_var(--color-line)]">
      {TABS.map((t) =>
        "href" in t ? (
          <Link
            key={t.key}
            href={t.href(tripId)}
            aria-current={active === t.key ? "page" : undefined}
            className={`flex-1 rounded-[10px] py-2 text-center text-sm font-bold ${active === t.key ? "bg-forest text-lime" : "text-mute"} ${t.key === "map" ? "xl:hidden" : ""}`}
          >
            {t.label}
            {t.key === "chat" && chatUnread > 0 && active !== "chat" && (
              <>
                <span className="ml-1 inline-block size-2 rounded-full bg-coral align-middle" aria-hidden="true" />
                <span className="sr-only">, {chatUnread} new</span>
              </>
            )}
          </Link>
        ) : (
          <span key={t.key} title={t.soon} aria-disabled="true" className="flex-1 cursor-not-allowed rounded-[10px] py-2 text-center text-sm font-bold text-mute/50">
            {t.label}
          </span>
        ),
      )}
    </nav>
  );
}
