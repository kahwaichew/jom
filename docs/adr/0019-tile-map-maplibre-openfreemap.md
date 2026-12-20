# 0019. Real tile map: MapLibre with OpenFreeMap

Date: 2026-12-20 · Status: Accepted

## Context
The Map tab (and the map beside the plan on wide screens) drew a schematic: stops plotted from their real coordinates on a plain grid (ADR 0005). It shows the shape of each day but no streets, rivers or district names, so travellers cannot tell where they are. Chew asked for a real map using MapLibre and the free OpenFreeMap tiles, as the last phase 1 item before groups.

## Decision
- **Renderer:** MapLibre GL JS 6 (open source, WebGL vector maps). It loads only in the browser and only on pages that show a map (`next/dynamic`, `ssr: false`), so it adds nothing to other pages.
- **Tiles:** OpenFreeMap's `positron` style (light grey, so the day colours stand out). Free, no key, no request limit, OpenStreetMap data with credit shown in the map's (i) button. `NEXT_PUBLIC_MAP_STYLE_URL` swaps in another style without a code change.
- **Drawing:** one GeoJSON line per day in its day colour, numbered HTML pins per stop and a forest bed pin per stay, matching the plan list. Tapping a pin shows the day, time and place name (built with `textContent`, never HTML). The day chips dim the other days and fit the camera to the chosen day. Geometry lives in `lib/maps/plan-geo.ts` (unit tested).
- **Same datum everywhere:** plans store WGS-84 (ADR 0005, Amap results already converted from GCJ-02), which is what OpenStreetMap uses, so pins sit on the right streets in China too.
- **Fallback:** the old schematic (`SchematicMap`) shows when the browser is offline (saved plans, ADR 0016), has no WebGL, or the tiles fail or take over 10 s (for example where OpenFreeMap is blocked). The plan's shape always shows.
- **Gestures:** the Map tab map moves with one finger and scroll-wheel zoom. The map beside the plan list uses cooperative gestures (ctrl + scroll, two fingers) so the page still scrolls. No rotation or tilt.
- **Worker:** MapLibre 6 loads its web worker from beside its own file, which the bundler moves. `scripts/copy-map-worker.mjs` (run by `predev` and `prebuild`) copies it to `public/maplibre/` (git-ignored), `LiveMap` points `setWorkerUrl` there, and the proxy matcher skips `/maplibre/`.

## Options rejected
- Google Maps JavaScript API, Amap JS and NAVER Maps JS per country: paid past free tiers, three SDKs, and Amap/NAVER need extra verified accounts (ADR 0005 notes).
- Raster OpenStreetMap tiles from tile.openstreetmap.org: its usage policy forbids heavy app use.
- Leaflet: lighter, but raster-first; vector tiles look sharper and MapLibre is the common choice for OpenFreeMap.

## Consequences
- **Terms to watch:** Google's Places API policies say Places results shown on a map must be shown on a Google map. Most Jom places are verified with Google Places, and this map is not Google's. Pins come from Jom's plan, but the names and coordinates originally came from Google. Before a public launch, either move Google-sourced countries to the Google Maps JavaScript API (Map ID style, has a free monthly allowance) or confirm the current terms allow this. Amap and NAVER display rules need the same check.
- OpenFreeMap is a donation-funded community service with no SLA. If it goes down, the schematic fallback shows; a self-hosted or paid style can replace it through `NEXT_PUBLIC_MAP_STYLE_URL`.
- Tiles are not cached for offline use (the service worker only handles same-origin requests); offline plans show the schematic.
