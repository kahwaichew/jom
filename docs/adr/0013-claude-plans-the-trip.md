# 0013. Claude plans the whole trip; code gathers real places and verifies them

Date: 2026-12-13 · Status: Accepted · Supersedes the planning steps of [0012](0012-planner-v2.md) (kept as the fallback) · Keeps [0011](0011-ai-suggests-map-verifies.md)

## Context
Chew tested Da Nang: Ba Na Hills, a hilltop resort with a long cable car that takes a whole day, was given one hour. Code had assigned a fixed visit length per category and done all the timing; Claude (Haiku, low effort) only picked spot ids. Asking Claude or ChatGPT directly gave better plans. Chew asked to give the whole plan to Claude, with every input and a proper planning skill, and to decide nothing in code.

## Decision
- **Claude plans everything** (`src/lib/llm/trip-planner.ts`, `src/lib/planner/ai-plan.ts`): which spots and day trips, which day, start and end times, meals along each day's route, transport mode and minutes between stops, where to stay (and when to split bases), titles, notes and warnings. The system prompt (`PLANNING_SKILL`) is Chew's own method: plot every spot, choose by preference, respect real visit lengths, group by area, fit opening hours and the best time of day, then meals along the route, then the stay from the whole plan, with transport by how mature the city's transit is and by budget.
- **Code only gathers and verifies.** It gives Claude the preferences, the trip's dates and weekdays, saved places, the city's spot pool (map-verified, with coordinates, opening hours on the trip's weekdays and Claude's travel knowledge) and well-rated places to eat found on the map. Claude uses those by id. A place Claude names itself (a restaurant on the route) is looked up on the map and dropped with a note if it is not found (ADR 0011 still holds). Stay areas are placed on the map for the card.
- **Travel knowledge in the pool.** When a city's pool is built, Claude adds per spot: typical visit minutes, short / half day / full day, best time (morning, sunset, evening, night) and the spots it pairs with. Pools built before this are rebuilt once.
- **Models.** Trip planning: Sonnet 5.5 at medium effort (`JOM_TRIP_MODEL`, `JOM_TRIP_EFFORT`). Pool knowledge: Sonnet 5.5 (`JOM_SPOT_MODEL`), once per city per 30 days. Estimated cost: about US$0.05 to 0.10 per plan (roughly 8k input and 5k to 9k output tokens including thinking), against about US$0.004 with Haiku. One Claude call replaces the old picker and writer calls.
- **Fallback.** If the call fails, or covers fewer than half the days, the code planner from ADR 0012 runs (now using the pool's visit lengths, full-day flags and best times), so a trip never fails because of the AI.

## Consequences
- Plans read like a guide's, and long places get real time. Times are Claude's; code does not move stops. A stop on a closed day or an odd time is possible and is the next thing to measure with an eval set.
- Planning takes longer (about 30 to 90 seconds) and costs roughly 20x more per plan than Haiku. At US$20 a month that is roughly 200 to 400 plans. `JOM_TRIP_EFFORT=low` or a Haiku model cuts cost if needed.
- AI edits (ticking a spot) will reuse the same planner with the current plan as input.
