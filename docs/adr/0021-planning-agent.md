# 0021. Planning agent: Claude uses tools and fixes its own plan

Date: 2026-12-21 · Status: Accepted, checker revised the same day (builds on 0013 and 0019)

## Context
Since ADR 0013, Claude plans the whole trip in one call. Code gathers the inputs, Claude writes the plan, and code checks only that each place exists on the map. That is an LLM workflow: the steps are fixed by code and Claude answers once.

The one-call planner has no way to notice its own mistakes. A museum closed on Mondays can land on a Monday. A 25-minute taxi ride can be written as 10 minutes. A saved place can be left out, a lunch can run into a 13:00 train, or "transit" can be chosen in a city where visitors can't rely on buses. Code can detect all of these, but the old pipeline found out only after the plan was written, when nobody could fix it any more.

Chew wants the planner to work like an agent: Claude decides what it needs to look up, and checks and fixes its plan until it is right.

## Decision
The trip planner is now an **agent with tools**, run as a manual tool-use loop on the Messages API (`src/lib/llm/trip-agent.ts`).

**Tools** (`src/lib/planner/agent/tools.ts`):

| Tool | What it does | Cost |
|---|---|---|
| `search_places` | Finds more real places on the map ("halal dim sum", "night market"), with ids Claude can use | 1 map search, max 4 per plan |
| `get_opening_hours` | Hours on this trip's weekdays for up to 10 places, looked up by name when missing | max 8 map lookups per plan |
| `get_travel_times` | Door-to-door minutes and mode between places or booked hotels, from distance, the city's transit level and the budget | free (code) |
| `submit_plan` | Submits the whole plan; Jom's checker replies with problems to fix and notes | free (code) |
| `revise_days` | Replaces only the days that change, then re-checks the whole plan | free (code) |

**The plan checker** (`src/lib/planner/agent/check-plan.ts`) is plain, deterministic code. It **makes no planning choices**. It never picks, moves, times or replaces a stop, and its messages state facts without saying what to do. Claude decides how to resolve every finding. Findings come in two kinds:

- **Must resolve (blocks acceptance): hard facts** a traveller would hit on the day.
  - A day missing or doubled; times that aren't HH:MM or end before they start.
  - Two stops overlapping, counting the planned travel time.
  - An id that isn't a known place, or a place used twice.
  - A place Google Maps lists as closed that weekday, or a stop outside its listed hours.
  - Travel faster than physically possible: the straight-line distance at 7 km/h on foot, 60 km/h by car in town, or 100 km/h out of town.
  - A stop while the traveller is on a booked train, flight, bus or ferry.
  - A night with no stay.
- **Hints (never block, Claude may ignore): Jom's rules of thumb**, which can be wrong.
  - Public transport in a city Jom's list calls poor, or a long taxi on a low budget where transit is good.
  - $$$+ meals on a low budget.
  - Travel much quicker than Jom's rough estimate (but still possible).
  - Stops within 30 minutes of a train, or 2 hours of a flight.
  - Days that end late, or more sights than the pace usually has.
  - A saved place left out (Claude may have a reason, such as too far for the trip).

A plan with only hints is accepted at once, so hints never cost another turn. `get_travel_times` returns the distance and rough minutes on foot, by transit and by taxi, and does not choose a mode.

*Why this split (Chew, 21 Dec):* the earlier code planner (ADR 0003, 0012) made planning decisions in code, and the plans were bad. The first version of this checker had judgement calls as blocking rules, with advice like "use taxi" or "allow about 48 min". That would have let code steer the plan again. Now code only holds Claude to facts it can't argue with.

**The loop:** Claude reads the inputs, calls lookup tools as needed (several per turn), then calls `submit_plan`. If the checker finds facts to resolve, Claude calls `revise_days`. The loop ends as soon as a check passes. Code never edits the plan: it answers tool calls and decides when to stop.

**Limits per plan** (`DEFAULT_LIMITS`): 10 Claude turns, 4 checks, US$0.25 (`JOM_AGENT_MAX_USD`), plus the map caps above. At a limit, the best plan so far is used. Problems with opening hours that are still in it become a "check opening hours" note on that day. On its last turn Claude is told it has no more turns, in a text block after the tool results, so the cached prefix is kept. The traveller pays 1 plan credit either way (ADR 0008).

**Durable** (extends ADR 0019): each Claude turn (`agent-turn-N`) and each turn's map lookups (`agent-tools-N`) is its own Inngest step. So are the map calls around them (`find-city`, `gather-map`, `verify-places`). A crash or a 300 s timeout resumes at the turn it was on, and finished turns are never paid for twice.
- Map tools never change state inside a step. They return what they found, and the loop records it outside the step, so a replay rebuilds the same state from stored results.
- The plan tools are pure code and simply run again on replay.
- A test replays a whole run from stored steps with a client that throws if it is called.

**Cost control:**
- The skill (system prompt) and tool list never change between turns, and `cache_control` moves the cache breakpoint forward each turn. Every turn reads the skill, the tools and all earlier turns from the cache, at a tenth of the input price.
- `revise_days` sends only the changed days, not the whole plan again.

**Fallbacks stay:** if the agent fails (API error, no plan submitted, refusal before a plan), the code planner makes the plan as before (ADR 0012). `JOM_TRIP_AGENT=0` switches back to the one-call planner of ADR 0013, for comparison or to save cost.

**Model:** Sonnet 5.5 at medium effort, as before (Chew's choice for plan quality, ADR 0013). `JOM_TRIP_MODEL` and `JOM_TRIP_EFFORT` still apply.

## Cost estimate
Sonnet 5.5 list prices: US$2 per million input tokens, US$10 output, cache reads US$0.10, cache writes US$2.50. These are estimates for a 3-day, one-city trip: about 13k tokens of skill, tools and inputs, and a 6 to 10k-token plan with its thinking.

| | One call (ADR 0013) | Agent, typical (1 lookup turn, 1 fix) | Agent, worst case |
|---|---|---|---|
| Claude turns | 1 | 3 | 10 (stopped by caps) |
| Claude cost | about US$0.07 to 0.12 | about US$0.10 to 0.16 | US$0.25 cap (plus the turn that crosses it) |
| Map calls added | 0 | 0 to 3 | 12 (4 searches, 8 lookups) |
| Inngest steps | 2 | about 7 | about 24 |

So a typical plan costs about US$0.03 to 0.05 more than the one-call planner: roughly 30 to 50% more. It buys a plan that has been checked against opening hours, travel times, tickets and the traveller's rules before anyone sees it. Real numbers will come from the eval set (B9) and the `agent-done` log line. That line records turns, tool calls, problems found on each check, why the loop stopped, and the cost.

At these prices, US$20 covers about 150 agent plans at the typical cost. The cheaper switch is `JOM_TRIP_MODEL=claude-haiku-5-5`, at about US$0.01 to 0.02 per agent plan, with weaker planning.

## Options rejected
- **SDK tool runner** (`client.beta.messages.toolRunner`): less code, but it owns the loop, so each turn could not be its own durable step. It is also a beta API.
- **Managed Agents**: Anthropic hosts the loop and a sandbox. Jom's tools need its own map adapters, quota and data, the cost model adds session runtime, and the plan job is already durable on Inngest. Not worth a second runtime for one loop.
- **Claude checks its own plan (a second "critic" call)**: costs another full read of the plan and still guesses. Opening hours and distances are facts that code can check exactly, for free.
- **Code fixes the plan itself, or blocks on rules of thumb** (move the closed museum, insist on taxis): this is how the old code planner worked. Chew decided that Claude makes every planning decision (ADR 0013), and a fix in one place often breaks another (move a stop, and the day overlaps). The agent fixes the whole day with the reason in front of it.
- **Real routing for travel times** (Google Routes API): about US$0.005 per route, and a day has many legs. The distance estimate, with the city's transit level, is close enough to catch the mistakes that matter. Routes can come later for the final plan only.

## Consequences
- Plans take longer: about 20 to 60 s more for the extra turns. The plan screen already shows a progress state, and the job runs in the background.
- The checker is now the single source of truth for what makes a valid plan, and it is unit-tested. New rules go there, and the agent picks them up without prompt changes.
- AI edits (ADR 0014) still use one call. They can move onto the same tools and checker later.
- Inngest: about 7 steps per plan instead of 2. The free plan's 50k executions a month still cover several thousand plans.

## Update, 2026-12-28: every turn repeats the same words
Claude ties its thinking to the exact conversation before it, and answers 400 if that text changes. Inngest gives a step's result back as it was in the run that made it, but with its object keys sorted in every later run, so a resumed job sent the booked hotels (and Claude's own tool calls) in another key order. The first message is now a step of its own (`agent-input`) and Claude's answers are stored as JSON text, so a resumed job sends them unchanged. Anything new that goes into the conversation must come from a step as text, or be built with a fixed key order.
