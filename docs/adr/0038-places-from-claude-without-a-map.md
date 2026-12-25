# 0038. Where no map service is set up, places come from Claude

Date: 2026-12-25 · Status: Accepted

## Context
Jom kept hand-made starter lists for Shanghai, Tokyo and Seoul. They filled gaps next to the map provider and were the only source for a country without a key, which in practice meant China: Shanghai could be planned and no other Chinese city could. Chew asked to remove them: everything should come from the AI.

Amap could cover China, but its terms offer free use to individuals for study and research only, ask for a paid licence otherwise, and don't allow storing its data. Google is thin in mainland China.

## Decision
- **The starter lists are gone.** The three cities remain only as test data under `src/lib/__tests__/fixtures`.
- **`AiProvider`** implements the `MapProvider` port with Claude's own knowledge. It is last in every country's chain, so any country with no map service can be planned. Today that is mainland China.
- **Amap is off unless `JOM_USE_AMAP=1`**, even with a key, until a licence is settled.
- **Elsewhere nothing changes.** Google (NAVER first in Korea, when it has keys) still checks every place the AI names (ADR 0011).
- **The city pool takes positions from the same Claude call** that names the spots. Asking Claude again about each name would check nothing. A spot more than 300 km from the middle of the list is dropped as misplaced.
- **No ratings, prices or opening hours** are made up. Visits show "check before you go".
- **The plan says so.** A note at the top explains that places were not checked on a map, the map label says pins are approximate, and "Open in Amap" searches by name instead of using the pin.
- **Without any keys**, local development uses `MockProvider`: plainly fake places ("Sample museum 2"), never in production.

## Consequences
- ADR 0011's promise that every place exists on a map no longer holds in China. Claude can name a place that has closed or put a pin in the wrong street; small restaurants are the likeliest to be wrong.
- If Claude is down, a plan for China fails and is refunded, instead of using a starter list.
- More Claude calls per plan in China: city centre, places to eat, places Claude names later, hotels. They are logged (`[ai-places]`) but not added to the trip's recorded cost.
- Plans and pools made earlier keep the `curated` provider value and still open. The stored Shanghai pool is rebuilt at its next use, because none of it came from the AI.
