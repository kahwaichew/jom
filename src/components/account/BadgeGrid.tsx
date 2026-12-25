"use client";

import { useState } from "react";
import { BadgeIcon } from "@/components/public/badge-look";
import type { Badge } from "@/lib/badges/badges";

/** Phones start with this many, so the rest of Me stays within reach. */
const PHONE_FIRST = 4;

/** All badges from tablets up; the first few on phones, with a button for the rest. */
export function BadgeGrid({ badges }: { badges: Badge[] }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
        {badges.map((b, i) => (
          <li key={b.id} className={`flex-col gap-2 rounded-[18px] bg-card p-3 shadow-[0_0_0_1px_var(--color-line)] ${all || i < PHONE_FIRST ? "flex" : "hidden md:flex"}`}>
            <BadgeIcon id={b.id} earned={b.earned} />
            <div>
              <b className="block text-sm leading-tight">{b.name}</b>
              <span className="mt-0.5 block text-xs text-mute">{b.how}</span>
            </div>
            <span className={`mt-auto text-xs font-bold ${b.earned ? "text-lime-text" : "text-mute"}`}>{b.earned ? "Earned" : `${b.have} of ${b.goal}`}</span>
          </li>
        ))}
      </ul>
      {badges.length > PHONE_FIRST && (
        <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-3 h-11 w-full rounded-[14px] text-sm font-bold text-forest ring-[1.5px] ring-line md:hidden">
          {all ? "Show fewer badges" : `Show all ${badges.length} badges`}
        </button>
      )}
    </>
  );
}
