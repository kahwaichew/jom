# 0022. Spot photos, ratings, dishes and other ways to travel

Date: 2026-12-21 · Status: Proposed

## Context
UAT feedback (Dec 21): a tester had to open Google Maps for every stop just to see what it looked like; wanted restaurant ratings and photos of the dishes Jom recommends; and was given a taxi for a leg that a bus plus a short walk covered, with no way to see other options.

## Decision
- **Spot photos (Google places only).** Each stop card shows one photo from Google Places, loaded when the card scrolls near the screen. "More photos" fetches up to four more only when tapped. `GET /api/place-photos?id=&from=&count=` (signed-in only) asks Place Details with the `photos` field only (Essentials IDs Only SKU, no charge), then fetches each photo's media (Place Details Photos SKU: 1,000 free a month, then US$7 per 1,000).
- **Google terms.** Photo names may not be cached (Places docs; Maps Platform terms 3.2.3(b)), so nothing is stored on the server or in the plan; the route sends `Cache-Control: private, no-store`, the service worker never caches `/api/`, and the page only keeps answers in memory while it is open. Each photo names its photographer (`authorAttributions`), linked when Google gives a link, and the day list says "Photos and ratings from Google Maps".
- **Ratings.** Rating, review count and price level were already stored on each place from the Google lookup; the card now shows them for every stop that has them. No extra API calls.
- **Dishes.** Map APIs do not label photos by dish, and review photos are not returned separately, so Jom cannot show "the photo of dish X" reliably. Claude now names up to three dishes a restaurant is known for (`PlanStop.dishes`, meals only); each dish links to an image search for that dish at that restaurant (Google Images; Baidu Images in mainland China). The restaurant's own Google photos (mostly food) show through "More photos".
- **Other ways to travel.** Each leg keeps Claude's pick and minutes. "Other ways" lists walking, public transport plus walking and taxi/ride-hailing/drive with Jom's rough minutes from distance (`roughMinutes`, now in `lib/maps/geo.ts`, the same numbers `get_travel_times` gives Claude), each with a link to real directions in Google Maps (Amap in China; NAVER has no documented web link for routes). A walk over an hour, or a bus or taxi under 600 m, is not offered. This decides nothing: the plan is unchanged.

## Options rejected
- Storing photo URLs in the plan or a cache table: against Google's caching terms, and URLs expire.
- Google Routes API for real per-mode times on every leg: about US$5 per 1,000 legs and three calls per leg; the directions link gives real times for free when the traveller wants them.
- Custom image search API for dish photos: paid, and results are not tied to the restaurant.

## Consequences
- **Cost.** A day view loads about 4 to 6 photos. Past the free 1,000 a month that is about US$0.03 to 0.04 per day viewed, paid again on every fresh page load (no caching allowed). `JOM_SPOT_PHOTOS=0` turns photos off at once. A per-user monthly cap is a possible follow-up.
- Amap, NAVER and sample places show no photos yet.
- Older plans have no dishes; new plans and AI edits fill them.
