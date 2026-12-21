# 0022. Restaurant ratings, dishes and cheaper ways to travel (spot photos deferred)

Date: 2026-12-21 · Status: Proposed

## Context
UAT feedback (Dec 21): a tester had to open Google Maps for every stop to see what it looked like; wanted restaurant ratings and photos of the dishes Jom recommends; and was given a taxi for a leg that a bus plus a short walk covered, with no way to see that option.

## Decision
- **Ratings, restaurants only (Chew's call).** Places to eat (meal stops, food and cafe places) show rating, review count and price level, already stored from the Google lookup. No extra API calls. The day list says "Ratings from Google Maps".
- **Dishes.** Map APIs do not label photos by dish, so Jom cannot show "the photo of dish X" reliably. Claude names up to three dishes a restaurant is known for (`PlanStop.dishes`, meals only); each dish links to an image search for that dish at that restaurant (Google Images; Baidu Images in mainland China). Free.
- **Cheaper ways to travel (Chew's rules).** Each leg keeps Claude's pick and gets a Directions link. Underneath, only when it is really possible and not already the plan's mode: "Or walk" when the plan rides and the walk is at most 30 minutes; "Or public transport and walking" when the plan takes a taxi, the leg is over 600 m and Jom's city list does not mark public transport as poor (`transitLevel`). Minutes are Jom's rough estimate (`roughMinutes`, now in `lib/maps/geo.ts`, the same numbers `get_travel_times` gives Claude); the link (Google Maps, Amap in China, none for NAVER) gives real routes. The plan is unchanged.

## Deferred: spot photos
Built and then removed on Chew's call (cost). Each photo is a Place Details Photos call: 1,000 free a month, then US$7 per 1,000, and Google's terms do not allow caching photo names or photos, so every page load pays again (about US$0.03 to 0.04 per day viewed). The photo list itself is free (Place Details with only the `photos` field, Essentials IDs Only). If revisited: tap-to-load per stop, or a monthly cap. The code is in the history of PR 36.

## Options rejected
- Google Routes API for real per-mode times on every leg: about US$5 per 1,000 legs; the directions link gives real times for free.
- Custom image search API for dish photos: paid, and results are not tied to the restaurant.

## Consequences
- Older plans have no dishes; new plans and AI edits fill them.
- `transitLevel` is a rough hand-kept list, so "Or public transport" can be missing where it works, or shown where it is thin; the directions link shows the truth.
