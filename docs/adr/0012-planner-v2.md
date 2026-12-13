# 0012. Planner v2: pick from the spot pool, route, then meals, then the stay

Date: 2026-12-13 · Status: Accepted, now the fallback planner ([0013](0013-claude-plans-the-trip.md)) · Builds on [0003](0003-code-first-planning-pipeline.md) and [0011](0011-ai-suggests-map-verifies.md)

## Context
Chew plans trips like this: plot every spot worth going to, choose by preference, route each day by area, travel time and opening hours, then find food along each day's route, then choose where to stay to save travel time (a second base if days go far away), with transport that fits the budget and what the city really offers.

## Decision
The pipeline now follows that order (`src/lib/planner/pipeline.ts`):
1. **Pool.** The plan job makes sure the city's spot pool exists (`ensureCityPool`, waits for a running build). With fewer than 6 usable spots it falls back to category searches as before.
2. **Pick.** Saved places first. Then Claude picks spots and day trips by preference (`AnthropicSpotPicker`, Haiku, structured output, ids only); unknown ids are ignored and code tops up by score. Without Claude (now), code picks: day trips first (none under 3 days, or 4 with elders or infants; about one per three days, at most two), then each focus's share, with a lift for famous AI-named spots.
3. **Route.** Balanced clustering by area as before; day trips take a whole day (7 h, no city meals). Day groups are matched to dates so places are not visited on their closing day (Google weekday hours, read once per city into the pool). Stops without real hours are marked "check before you go".
4. **Famous places to eat are spots too** (Chew, Dec 13). The pool lists 5 to 8 famous restaurants, hawker centres or food streets. For travellers with the food focus, about one a day is picked and routed with the day's spots; it becomes that day's lunch or dinner.
5. **Meals along the route** fill the remaining meals. After a first routing pass, one food search near each day's centre; meal choice now weighs distance heavily (1 km costs a full rating point).
6. **Stay last.** Geometric median of each stretch of days, day trips left out; a new base when days move more than 15 km away.
7. **Transport.** `transitLevel(city, country)`: good (Japan, Korea, Singapore, China, much of Europe), partial (KL, Bangkok, Jakarta, NYC…), poor (everywhere else, plus Jeju, Okinawa). Poor means taxi or ride-hailing even on a low budget; partial uses transit on low and mid budgets for trips under 12 km.

Pools built while Claude was unavailable (search results only) are rebuilt an hour or more later, once Claude is back.

## Cost
Per plan: one extra Haiku call for picking (about US$0.001 to 0.003) and one Google food search per day (Enterprise, US$0.035 each after the free tier). Hours cost nothing extra: they come with the pool lookups.

## Later
Booked stays, train times and multi-city legs as anchors (form v2), stay preferences (hotel or homestay, quiet or central), Google Routes travel times instead of estimates.
