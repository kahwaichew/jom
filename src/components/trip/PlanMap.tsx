"use client";

import { BedDouble } from "lucide-react";
import type { Plan } from "@/lib/domain/schemas";
import { dayColor } from "./day-colors";

const W = 400;
const H = 400;
const PAD = 36;

/**
 * Schematic map: stops plotted by their real coordinates, one colour per day.
 * It needs no map key, so it works in dev and as a fallback. The provider's own
 * map SDK (Google, Amap or NAVER, as their terms require) replaces the backdrop
 * when keys are configured.
 */
export function PlanMap({
  plan,
  selectedDay,
  providerLabel,
  className = "",
}: {
  plan: Plan;
  selectedDay: number | "all";
  providerLabel: string;
  className?: string;
}) {
  const pts = plan.days.flatMap((d) => d.stops.map((s) => s.place.location));
  const stayPts = plan.stays.map((s) => s.center);
  const all = [...pts, ...stayPts];
  if (all.length === 0) return null;

  const lat0 = all.reduce((s, p) => s + p.lat, 0) / all.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xs = all.map((p) => p.lng * kx);
  const ys = all.map((p) => p.lat);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const span = Math.max(maxX - minX, maxY - minY, 0.005);
  const scale = (Math.min(W, H) - PAD * 2) / span;
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const project = (p: { lat: number; lng: number }) => ({
    x: W / 2 + (p.lng * kx - cx) * scale,
    y: H / 2 - (p.lat - cy) * scale,
  });

  return (
    <figure className={`relative overflow-hidden rounded-[18px] bg-[#eef3e3] shadow-[0_0_0_1px_var(--color-line)] ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-full w-full" role="img" aria-label="Map of the plan's stops">
        <defs>
          <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M40 0H0V40" fill="none" stroke="#dfe8cd" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#grid)" />
        {plan.days.map((d) => {
          const on = selectedDay === "all" || selectedDay === d.day;
          const line = d.stops.map((s) => project(s.place.location));
          return (
            <g key={d.day} opacity={on ? 1 : 0.22}>
              <polyline
                points={line.map((p) => `${p.x},${p.y}`).join(" ")}
                fill="none"
                stroke={dayColor(d.day)}
                strokeWidth={on ? 3 : 2}
                strokeDasharray={on ? undefined : "4 5"}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {d.stops.map((s, i) => {
                const p = project(s.place.location);
                return (
                  <g key={s.id} transform={`translate(${p.x},${p.y})`}>
                    <circle r={on ? 11 : 8} fill={dayColor(d.day)} stroke="#fff" strokeWidth="2.5" />
                    {on && (
                      <text textAnchor="middle" dy="4" fontSize="11" fontWeight="800" fill="#fff">
                        {i + 1}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {plan.stays.map((s, i) => {
          const p = project(s.center);
          return (
            <g key={i} transform={`translate(${p.x - 13},${p.y - 13})`}>
              <rect width="26" height="26" rx="8" fill="#0e3b2e" />
              <foreignObject x="5" y="5" width="16" height="16">
                <BedDouble color="#c6f432" size={16} />
              </foreignObject>
            </g>
          );
        })}
      </svg>
      <figcaption className="absolute right-2 top-2 rounded-full bg-card/90 px-2.5 py-1 text-[11px] font-semibold text-mute">
        {providerLabel}
      </figcaption>
    </figure>
  );
}
