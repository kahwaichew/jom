# 0003. Code-first planning pipeline, one LLM call

Date: 2026-12-12 · Status: Accepted

## Context
The expensive and unreliable way to plan a trip with an LLM is one giant prompt that recalls places from memory and writes everything. That costs more per plan, invents closed or non-existent places, and cannot be tested.

## Decision
`src/lib/planner/pipeline.ts` runs these steps, and only the last one calls a model:

1. **Needs** (code): pace and focus become slot counts per category; elders or infants make days lighter.
2. **Gather** (map provider + curated lists): real places near the city, never from LLM memory.
3. **Filter and rank** (code): budget, infants, elders; rating, review volume and fit.
4. **Pick** (code): saved places first, then each focus's quota, then back-fill.
5. **Schedule** (code): balanced k-means groups each day by area, a nearest-neighbour route that starts with the earliest-closing place, opening hours respected, lunch and dinner slotted near wherever the traveller is.
6. **Where to stay** (code): geometric median of the stops, snapped to a named area; two bases for trips of 5 days or more.
7. **Write** (one call to Claude Haiku 5.5): day themes, one practical note per stop, area blurbs and allergy or age warnings. Structured output validated by the same Zod schema the app uses. It cannot add, remove or move places.

The writer sits behind a `PlanWriter` port. `MockPlanWriter` is used when no key is set, in tests and in CI.

Request settings: `effort: "low"` (short descriptive writing), a byte-stable system prompt with prompt caching, `max_tokens` 8000, and explicit handling of `refusal` and `max_tokens` stop reasons.

## Options rejected
- One prompt that plans everything: unbounded cost, hallucinated places, no unit tests.
- An agent with map tools: more tokens per plan and harder to evaluate, with no quality gain for a problem code can solve.
- Sonnet for every plan: about 7x the cost; kept for a paid tier if evals show it is clearly better.

## Consequences
- A plan costs a fraction of a cent in tokens and the planning logic has deterministic unit tests.
- Plan quality depends on place data, so curated lists and provider ranking matter more than prompt wording.
- Next: an evaluation set (real posts and trip forms) scored in CI.
