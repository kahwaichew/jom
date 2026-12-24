import { Bus, Camera, Compass, Footprints, Globe, Heart, Landmark, Rocket, Utensils } from "lucide-react";
import type { Badge, BadgeId } from "@/lib/badges/badges";

const LOOK = {
  "pavement-pounder": { Icon: Footprints, bg: "#0e3b2e", fg: "#c6f432" },
  shutterbug: { Icon: Camera, bg: "#3b5bdb", fg: "#fff" },
  "dumpling-hunter": { Icon: Utensils, bg: "#d1451f", fg: "#fff" },
  "metro-master": { Icon: Bus, bg: "#9c36b5", fg: "#fff" },
  "culture-vulture": { Icon: Landmark, bg: "#a86400", fg: "#fff" },
  "border-hopper": { Icon: Globe, bg: "#0f7f70", fg: "#fff" },
  trailblazer: { Icon: Compass, bg: "#c6f432", fg: "#0e3b2e" },
  "crowd-pleaser": { Icon: Heart, bg: "#ff6b5b", fg: "#0e1f17" },
  "trip-starter": { Icon: Rocket, bg: "#2f6bff", fg: "#fff" },
} satisfies Record<BadgeId, unknown>;

export function BadgeIcon({ id, earned = true, className = "size-10 rounded-[14px]" }: { id: BadgeId; earned?: boolean; className?: string }) {
  const { Icon, bg, fg } = LOOK[id];
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center ${earned ? "" : "bg-mist text-mute ring-1 ring-line"} ${className}`} style={earned ? { background: bg, color: fg } : undefined}>
      <Icon className="size-[55%]" />
    </span>
  );
}

/** Earned badges beside an author's name. */
export function BadgeRow({ badges }: { badges: Badge[] }) {
  const earned = badges.filter((b) => b.earned);
  if (!earned.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Badges">
      {earned.map((b) => (
        <li key={b.id} className="inline-flex items-center gap-1 rounded-full bg-card py-0.5 pl-0.5 pr-2 text-xs font-bold ring-1 ring-line">
          <BadgeIcon id={b.id} className="size-5 rounded-full" /> {b.name}
        </li>
      ))}
    </ul>
  );
}
