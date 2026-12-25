# 0011. Spot pools: the AI suggests, the map verifies

Date: 2026-12-13 · Status: Accepted, amended by 0038 (no map check in mainland China)

## Context
Planner v2 (Chew, Dec 13) starts from every spot worth visiting in a city: famous sights plus popular Klook/KKday-style day trips, then picks by preference. Map searches by category ("tourist attraction in X") miss what makes a city famous and never return day trips. LLM memory knows famous spots well, but can invent or mis-name places. ADR 0003 kept places out of LLM memory for that reason. Chew chose (decision card, Dec 13): let the AI name spots, but only if each is verified on Google Maps.

## Decision
- **One pool per city, shared by all users** (`city_pools`, key `CC:city`). Built in the background when a trip is created or a page needs it; refreshed after 30 days, the limit Google's terms allow for place details. A build that stalls for 10 minutes may restart.
- **AI suggests names only.** Claude Haiku 5.5 (structured output, effort low) lists 20 to 25 famous spots and 4 to 8 day trips, with a one-line reason each. No restaurants: meals are chosen later along each day's route.
- **The map decides what is real.** Each name goes through a Google Text Search (`findPlace`, 5 at a time). Not found, permanently closed, or not a stop (pier, station, hotel; see ADR for PR 9's type rules) means dropped. Duplicates are merged by place id. Coordinates, ratings and opening hours always come from Google, never from the AI.
- **Works without the AI.** If Claude is unavailable (today: Chew's org is disabled) or fewer than 8 names survive, category searches fill the pool; with no map key, the curated starter list does.
- **City photos** (replaced by ADR 0033) come from Google Place Photos (top result for the city name), cached with the pool for 7 days, with the photographer credited on the image. The drawn skyline stays as the fallback.
- **Server-only table.** RLS on with no policies and grants only to `service_role`; pages read a pool only after checking the viewer owns the trip.

## Cost
Per city build: one Haiku call (about US$0.002) and up to ~30 Text Search lookups with opening hours (Enterprise SKU, US$35 per 1,000 after 1,000 free a month), so about US$1 per new city once the free tier is used, then nothing for 30 days. Photo: one Pro search + one photo (US$0.039, within free tiers at current volume). The AI cost is Jom's, not the traveller's quota.

## Consequences
- The Spots tab can show the full list now; planner v2 (next PR) picks from this pool instead of raw category searches.
- AI-suggested day trips far outside the city are real places, so routing must treat them as a whole-day stop (planner v2).
