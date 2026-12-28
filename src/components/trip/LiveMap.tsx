"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import * as maplibregl from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Plan } from "@/lib/domain/schemas";
import { boundsFor, mapStyleUrl, planGeo, type PlanGeo } from "@/lib/maps/plan-geo";
import { dayColor } from "./day-colors";

/** Give up on tiles after this long and show the schematic map instead. */
const LOAD_TIMEOUT_MS = 10_000;
const FIT = { padding: 48, maxZoom: 15.5 };

// MapLibre 6 loads its worker from beside its own file, which the bundler moves.
// scripts/copy-map-worker.mjs puts a copy in public/ before dev and build.
maplibregl.setWorkerUrl(`/maplibre/maplibre-gl-worker.mjs?v=${maplibregl.getVersion()}`);

/**
 * Real map (ADR 0020): MapLibre GL with OpenFreeMap vector tiles, no key.
 * Day routes are a GeoJSON line layer; stops and stays are HTML pins so they match the plan list.
 * Calls onFail if the map cannot start or its tiles do not load, so PlanMap can fall back.
 */
export default function LiveMap({
  plan,
  selectedDay,
  cooperative = false,
  shared = false,
  onFail,
}: {
  plan: Plan;
  selectedDay: number | "all";
  /** Page-scroll friendly: ctrl/two-finger to move the map (for maps beside a scrolling list). */
  cooperative?: boolean;
  /** On a public plan: the booked hotels are the author's, not the reader's. */
  shared?: boolean;
  onFail: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef<Pin[]>([]);
  /** The map whose style has loaded. Not a yes or no: for one render after the plan changes, the old answer would be used on the new map. */
  const [ready, setReady] = useState<maplibregl.Map | null>(null);
  // Rebuilt only when what it draws changes, not for a new tip or a kept stop.
  const drawn = JSON.stringify(planGeo(plan));
  const geo = useMemo(() => JSON.parse(drawn) as PlanGeo, [drawn]);
  const sharedRef = useRef(shared);
  const failRef = useRef(onFail);
  useEffect(() => {
    failRef.current = onFail;
  }, [onFail]);
  const dayRef = useRef(selectedDay);
  useEffect(() => {
    dayRef.current = selectedDay;
  }, [selectedDay]);

  // Build the map once per plan.
  useEffect(() => {
    if (!box.current) return;
    let m: maplibregl.Map;
    try {
      const start = boundsFor(geo, dayRef.current);
      m = new maplibregl.Map({
        container: box.current,
        style: mapStyleUrl(),
        bounds: start ?? undefined,
        fitBoundsOptions: FIT,
        attributionControl: { compact: true },
        cooperativeGestures: cooperative,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
      });
    } catch {
      // No WebGL, or the browser blocked it.
      failRef.current();
      return;
    }
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left");

    let loaded = false;
    const timer = window.setTimeout(() => {
      if (!loaded) failRef.current();
    }, LOAD_TIMEOUT_MS);
    m.on("error", () => {
      // Errors after load (one missing tile) are harmless; before load, the style itself failed.
      if (!loaded) failRef.current();
    });
    m.on("load", () => {
      loaded = true;
      window.clearTimeout(timer);
      // Start with the credit folded to its (i) button; it opens on tap.
      m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      addRoutes(m, geo);
      pins.current = addPins(m, geo, sharedRef.current);
      setReady(m);
    });
    return () => {
      window.clearTimeout(timer);
      pins.current = [];
      map.current = null;
      setReady(null);
      m.remove();
    };
  }, [geo, cooperative]);

  // Highlight and frame the selected day.
  useEffect(() => {
    const m = map.current;
    if (!m || ready !== m) return;
    for (const { day } of geo.lines) {
      const on = selectedDay === "all" || selectedDay === day;
      m.setPaintProperty(`day-${day}`, "line-opacity", on ? 0.95 : 0.25);
      m.setPaintProperty(`day-${day}`, "line-width", on ? 4 : 2.5);
    }
    highlightPins(pins.current, selectedDay);
    const b = boundsFor(geo, selectedDay);
    if (b) m.fitBounds(b, { ...FIT, duration: 600 });
  }, [selectedDay, ready, geo]);

  // Inline position: MapLibre's own CSS sets .maplibregl-map to position: relative.
  return <div ref={box} className="jom-map" style={{ position: "absolute", inset: 0 }} aria-label="Map of the plan's stops" role="region" />;
}

type Pin = { day: number[]; el: HTMLElement };

function highlightPins(pins: Pin[], selectedDay: number | "all") {
  for (const p of pins) {
    const on = selectedDay === "all" || p.day.includes(selectedDay);
    p.el.dataset.on = String(on);
    p.el.style.zIndex = on ? "2" : "1";
  }
}

function addRoutes(m: maplibregl.Map, geo: PlanGeo) {
  for (const l of geo.lines) {
    m.addSource(`day-${l.day}`, {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: l.coords } },
    });
    m.addLayer({
      id: `day-${l.day}`,
      type: "line",
      source: `day-${l.day}`,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": dayColor(l.day), "line-width": 4, "line-opacity": 0.95 },
    });
  }
}

function addPins(m: maplibregl.Map, geo: PlanGeo, shared: boolean) {
  const out: Pin[] = [];
  for (const s of geo.stops) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "jom-pin";
    el.style.background = dayColor(s.day);
    el.textContent = String(s.n);
    el.setAttribute("aria-label", `Day ${s.day}, stop ${s.n}: ${s.name}`);
    new maplibregl.Marker({ element: el })
      .setLngLat(s.at)
      .setPopup(popup(`Day ${s.day} · ${s.time}`, s.name))
      .addTo(m);
    out.push({ day: [s.day], el });
  }
  for (const s of geo.stays) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "jom-pin jom-pin-stay";
    el.innerHTML = BED_SVG;
    el.setAttribute("aria-label", `${s.booked ? (shared ? "Stayed at" : "Your stay") : "Stay near"} ${s.name}`);
    const nights = s.days.length > 1 ? `Days ${s.days[0]} to ${s.days[s.days.length - 1]}` : `Day ${s.days[0]}`;
    new maplibregl.Marker({ element: el })
      .setLngLat(s.at)
      .setPopup(popup(`${s.booked ? (shared ? "Stayed here" : "Your stay") : "Suggested stay"} · ${nights}`, s.name))
      .addTo(m);
    out.push({ day: s.days, el });
  }
  return out;
}

/** Built with textContent: place names come from map providers and the AI, never as HTML. */
function popup(label: string, name: string) {
  const root = document.createElement("div");
  root.className = "jom-pop";
  const small = document.createElement("span");
  small.className = "jom-pop-label";
  small.textContent = label;
  const big = document.createElement("b");
  big.textContent = name;
  root.append(small, big);
  return new maplibregl.Popup({ offset: 16, closeButton: false, maxWidth: "240px" }).setDOMContent(root);
}

/** lucide BedDouble, inlined so pins need no React root. */
const BED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8"/><path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4"/><path d="M12 4v6"/><path d="M2 18h20"/></svg>';
