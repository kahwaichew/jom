import { Camera, Coffee, Landmark, Moon, ShoppingBag, Ticket, Trees, Utensils, Binoculars } from "lucide-react";
import type { PlaceCategory } from "@/lib/domain/schemas";

const MAP = {
  food: { Icon: Utensils, bg: "#ffe8e5", fg: "#b3261e" },
  cafe: { Icon: Coffee, bg: "#f3e6d8", fg: "#7a4b1e" },
  sight: { Icon: Camera, bg: "#e6efff", fg: "#2f6bff" },
  museum: { Icon: Landmark, bg: "#f0e6fa", fg: "#7b2fb5" },
  park: { Icon: Trees, bg: "#eef8d3", fg: "#4d7c0f" },
  shopping: { Icon: ShoppingBag, bg: "#fde2ef", fg: "#b8306b" },
  nightlife: { Icon: Moon, bg: "#e3e6f7", fg: "#3b3f8f" },
  play: { Icon: Ticket, bg: "#fff1d6", fg: "#a86400" },
  viewpoint: { Icon: Binoculars, bg: "#dff4f1", fg: "#0f7f70" },
} satisfies Record<PlaceCategory, unknown>;

export function PlaceIcon({ category, className = "size-12" }: { category: PlaceCategory; className?: string }) {
  const { Icon, bg, fg } = MAP[category];
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl ${className}`} style={{ background: bg, color: fg }} aria-hidden="true">
      <Icon className="size-5" />
    </span>
  );
}
