"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";

/**
 * Goes back to where the reader came from inside Jom, with its filters and
 * scroll. Opened from a link elsewhere, it goes to `fallback` instead of
 * leaving Jom: the Navigation API only counts this site's own pages.
 */
export function BackButton({ fallback, label }: { fallback: string; label: string }) {
  const router = useRouter();
  return (
    <Link
      href={fallback}
      onNavigate={(e) => {
        const nav = (window as { navigation?: { canGoBack?: boolean } }).navigation;
        if (!nav?.canGoBack) return;
        e.preventDefault();
        router.back();
      }}
      className="inline-flex h-10 items-center gap-1 rounded-full bg-card pl-2 pr-4 text-sm font-bold text-forest shadow-[0_0_0_1px_var(--color-line)]"
    >
      <ChevronLeft className="size-5" /> {label}
    </Link>
  );
}
