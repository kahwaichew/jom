import type { ReactNode } from "react";
import { JomLogo } from "@/components/brand/JomLogo";
import type { PackItem } from "@/lib/trips/loader-lines";

/**
 * A suitcase packing itself: one thing drops in for each loader line.
 * Decoration only. Motion lives in globals.css (.jom-pack-*); with reduced
 * motion the item simply sits in the open case.
 */
export function PackingScene({ item, beat }: { item: PackItem; beat: number }) {
  return (
    <div className="relative h-[164px] w-[240px]" aria-hidden="true">
      <svg viewBox="0 0 240 164" className="absolute inset-0 size-full overflow-visible">
        <ellipse cx="120" cy="158" rx="84" ry="5" className="fill-forest/15" />
        {/* open lid, behind the item */}
        <path d="M104 44v-4a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v4" fill="none" className="stroke-forest" strokeWidth="6" />
        <rect x="52" y="44" width="136" height="70" rx="16" className="fill-forest-2" />
        <rect x="61" y="53" width="118" height="61" rx="9" className="fill-lime-soft" />
        <path d="M61 74h118" className="stroke-forest-2/25" strokeWidth="2" strokeDasharray="4 5" />
        <g key={beat} className="jom-pack-item">
          <g transform="translate(120 66) scale(1.2)">{ITEMS[item]}</g>
        </g>
      </svg>
      {/* the case itself, in front, so things sink into it */}
      <div key={beat} className="jom-pack-case absolute inset-0">
        <svg viewBox="0 0 240 164" className="size-full">
          <rect x="66" y="150" width="16" height="9" rx="4" className="fill-ink" />
          <rect x="158" y="150" width="16" height="9" rx="4" className="fill-ink" />
          <rect x="42" y="92" width="156" height="62" rx="16" className="fill-forest" />
          <path d="M66 92v62M174 92v62" className="stroke-forest-2" strokeWidth="7" />
        </svg>
        <JomLogo className="absolute left-1/2 top-[112px] w-[60px] -translate-x-1/2 text-white" />
      </div>
    </div>
  );
}

/** Each is drawn around 0,0 at roughly 56 x 56, with a forest outline so it reads on lime and on the lining. */
const line = { className: "stroke-forest", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ITEMS: Record<PackItem, ReactNode> = {
  sunglasses: (
    <g {...line} fill="none">
      <path d="M-30-8-24-18M30-8 24-18" />
      <path d="M-6-4q6-5 12 0" />
      <path d="M-32-8h27v8a13 13 0 0 1-27 0zM5-8h27v8a13 13 0 0 1-27 0z" className="fill-coral stroke-forest" />
      <path d="M-25-2l5 6M12-2l5 6" className="stroke-white" />
    </g>
  ),
  noodles: (
    <g {...line} fill="none">
      <path d="M8-8 26-32M14-6 33-28" />
      <path d="M-20-4q3-14 10-4 4-14 11-3 5-9 9 5" className="fill-[#ffd66b] stroke-forest" />
      <path d="M-30-4h60a30 25 0 0 1-18 23h-24A30 25 0 0 1-30-4z" className="fill-coral stroke-forest" />
      <path d="M-20 5h12" className="stroke-white" />
    </g>
  ),
  camera: (
    <g {...line}>
      <path d="M-12-16l5-8h14l5 8" className="fill-white" />
      <rect x="-30" y="-16" width="60" height="38" rx="8" className="fill-white" />
      <circle cy="3" r="12" className="fill-day-2" />
      <path d="M-5 1q1-4 5-4" fill="none" className="stroke-white" />
      <path d="M21-8h.1" className="stroke-coral" strokeWidth="5" />
    </g>
  ),
  coffee: (
    <g {...line}>
      <path d="M-19-14h38l-5 38h-28z" className="fill-white" />
      <path d="M-17 0h34l-2 13h-30z" className="fill-coral" />
      <rect x="-23" y="-22" width="46" height="9" rx="4" className="fill-forest" />
    </g>
  ),
  icecream: (
    <g {...line}>
      <path d="M-15-3 0 28 15-3z" className="fill-[#ffd66b]" />
      <circle cx="-8" cy="-9" r="12" className="fill-white" />
      <circle cx="9" cy="-9" r="12" className="fill-coral" />
      <circle cy="-22" r="11" className="fill-lime-soft" />
    </g>
  ),
  sneaker: (
    <g {...line}>
      <path d="M-30-16q8 6 17-2l15 14q16 2 26 8 5 4 4 12h-62z" className="fill-white" />
      <path d="M-30 11h62v5q0 5-5 5h-52q-5 0-5-5z" className="fill-coral" />
      <path d="M-7-5l6-5M1 1l6-5" fill="none" />
    </g>
  ),
  map: (
    <g {...line}>
      <path d="M-30-15-10-22 10-15 30-22V13L10 20-10 13-30 20z" className="fill-white" />
      <path d="M-10-22v35M10-15v35" fill="none" />
      <path d="M-22 8q8-14 18-6t14-2 12-9" fill="none" className="stroke-coral" strokeDasharray="1 6" strokeWidth="4" />
    </g>
  ),
  clock: (
    <g {...line}>
      <path d="M-16 17l-5 8M16 17l5 8" fill="none" />
      <circle cx="-17" cy="-18" r="8" className="fill-coral" />
      <circle cx="17" cy="-18" r="8" className="fill-coral" />
      <circle r="23" className="fill-white" />
      <path d="M0-12V1l9 6" fill="none" />
    </g>
  ),
  ticket: (
    <g {...line}>
      <path d="M-32-15h64v9a7 7 0 0 0 0 14v9h-64V8a7 7 0 0 0 0-14z" className="fill-[#ffd66b]" transform="rotate(-10)" />
      <path d="M12-17l5 29" fill="none" strokeDasharray="2 6" />
      <path d="M-20-1l18-3M-18 8l11-2" fill="none" />
    </g>
  ),
  pin: (
    <g {...line}>
      <path d="M0 28C-13 11-22 3-22-8a22 22 0 0 1 44 0C22 3 13 11 0 28z" className="fill-coral" />
      <circle cy="-8" r="8" className="fill-white" />
    </g>
  ),
};
