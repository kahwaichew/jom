"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { JomLogo } from "@/components/brand/JomLogo";
import { NAV_ITEMS } from "./nav-items";

const isActive = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

/** Reads the current path for the active state. Wrap in Suspense: the path is runtime data. */
export function AppNavActive() {
  return <AppNav path={usePathname()} />;
}

/** Bottom bar on phones, an icon rail on tablets, a full sidebar on desktop. */
export function AppNav({ path }: { path: string }) {
  const [trips, saved, explore, me] = NAV_ITEMS;

  return (
    <>
      {/* Phone: bottom navbar with the centre Add button */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 items-end bg-card px-2 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-1px_0_var(--color-line)] md:hidden"
      >
        {[trips, saved].map((item) => (
          <BottomItem key={item.href} item={item} active={isActive(path, item.href)} />
        ))}
        <Link href="/trips/new" className="flex flex-col items-center gap-1 text-[11px] font-semibold text-mute">
          <span className="-mt-7 grid size-13 place-items-center rounded-[18px] bg-lime text-forest shadow-[0_6px_14px_#0e3b2e40]">
            <Plus className="size-7" strokeWidth={2.6} />
          </span>
          Add
        </Link>
        {[explore, me].map((item) => (
          <BottomItem key={item.href} item={item} active={isActive(path, item.href)} />
        ))}
      </nav>

      {/* Tablet rail and desktop sidebar */}
      <nav
        aria-label="Main"
        className="fixed inset-y-0 left-0 z-30 hidden w-20 flex-col gap-2 bg-forest p-3 text-white md:flex xl:w-60 xl:p-4"
      >
        <Link href="/trips" className="mb-4 mt-2 px-2 text-lime">
          <JomLogo className="hidden w-24 xl:block" />
          <span className="grid size-12 place-items-center rounded-2xl bg-lime text-white xl:hidden">
            <JomLogo className="w-9" />
          </span>
        </Link>
        <Link
          href="/trips/new"
          className="mb-3 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-lime font-bold text-forest"
          aria-label="New trip"
        >
          <Plus className="size-5" />
          <span className="hidden xl:inline">New trip</span>
        </Link>
        {NAV_ITEMS.map((item) => {
          const active = isActive(path, item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex h-11 items-center justify-center gap-3 rounded-xl px-3 text-sm font-semibold xl:justify-start ${
                active ? "bg-forest-2 text-lime" : "text-white/85 hover:bg-forest-2"
              }`}
            >
              <Icon className="size-5" />
              <span className="hidden xl:inline">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}

function BottomItem({ item, active }: { item: (typeof NAV_ITEMS)[number]; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex flex-col items-center gap-1 text-[11px] font-semibold ${active ? "text-forest" : "text-mute"}`}
    >
      <span className={`grid h-7 w-10 place-items-center rounded-[10px] ${active ? "bg-lime" : ""}`}>
        <Icon className="size-5" />
      </span>
      {item.label}
    </Link>
  );
}
