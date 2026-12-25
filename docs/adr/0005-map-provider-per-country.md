# 0005. Map provider per destination country

Date: 2026-12-12 · Status: Accepted, starter lists removed 2026-12-25

## Context
Jom is global. Google has the best coverage in most countries but is blocked and thin in mainland China, and has limited directions in South Korea. Amap uses GCJ-02 coordinates, which sit a few hundred metres off WGS-84. Provider terms usually require their data to be shown on their own map.

## Decision
- A `MapProvider` port (`searchPlaces`, `getPlace`, `route`, `geocode`) with one adapter per provider: Google Places API (New) by default, Amap for `CN`, NAVER Search (local) for `KR`.
- The rule lives in `registry-rules.ts` and mirrors the `country_providers` table, so the database can override it later.
- All coordinates are stored as WGS-84. Amap results are converted from GCJ-02 on the way in and back on the way out (`geo.ts`, round-trip tested to under 1 m).
- A `CuratedProvider` serves hand-checked starter lists (Shanghai, Tokyo, Seoul to start). It fills gaps next to the real provider and stands in completely when a key is missing, so dev, CI and preview deploys run without keys.
- (Removed on Chew's request, 2026-12-25: every place comes from the map and Claude, no city is built in. A country with no map key can't be planned. Local development with no map keys uses plainly fake sample places.)
- "Open in" links pick Amap, NAVER Map or Google Maps by country.

## Options rejected
- Google everywhere: fails in mainland China.
- OpenStreetMap only: free, but weak on ratings and opening hours, which ranking needs.

## Consequences
- Prompts and evals never see provider differences: the LLM gets the same normalised place list for every country.
- The map screen now draws a MapLibre tile map with OpenFreeMap tiles, with the schematic map as its offline fallback (ADR 0020).
- Routes use a distance-based estimate until each provider's routes API is wired in.
