"use client";

import dynamic from "next/dynamic";
import { useCallback, useState, useSyncExternalStore } from "react";
import type { Plan } from "@/lib/domain/schemas";
import { SchematicMap } from "./SchematicMap";

// MapLibre (about 250 KB gzipped) loads only in the browser, only where a map is shown.
const LiveMap = dynamic(() => import("./LiveMap"), { ssr: false });

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/**
 * The plan's map (ADR 0020). A real tile map (MapLibre + OpenFreeMap) when the
 * browser can show one; the schematic map while it loads, when offline (saved
 * plans, ADR 0016), or when tiles fail, so the plan's shape always shows.
 */
export function PlanMap({
  plan,
  selectedDay,
  providerLabel,
  cooperative = false,
  shared = false,
  className = "",
}: {
  plan: Plan;
  selectedDay: number | "all";
  providerLabel: string;
  /** For a map beside a scrolling list: ctrl+scroll or two fingers to move it. */
  cooperative?: boolean;
  /** On a public plan. */
  shared?: boolean;
  className?: string;
}) {
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => false);
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const hasPoints = plan.days.some((d) => d.stops.length > 0) || plan.stays.length > 0;
  if (!hasPoints) return null;

  if (!online || failed) {
    return <SchematicMap plan={plan} selectedDay={selectedDay} providerLabel={providerLabel} className={className} />;
  }
  return (
    <figure className={`relative overflow-hidden rounded-[18px] bg-[#eef3e3] shadow-[0_0_0_1px_var(--color-line)] ${className}`}>
      <LiveMap plan={plan} selectedDay={selectedDay} cooperative={cooperative} shared={shared} onFail={onFail} />
      <figcaption className="pointer-events-none absolute right-2 top-2 z-10 rounded-full bg-card/90 px-2.5 py-1 text-[11px] font-semibold text-mute">
        {providerLabel}
      </figcaption>
    </figure>
  );
}
