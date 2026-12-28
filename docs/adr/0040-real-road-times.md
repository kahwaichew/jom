# 0040. Real road times, days that are more than meals, and honest diet notes

Date: 2026-12-28 · Status: Accepted (builds on 0021, 0038 and 0039; replaces 0021's "no real routing" for mainland China)

## Context
After PR 76 the Yunnan plan was fuller, but one day in Dali had three restaurants and no sight, and a 15-minute taxi to dinner was over an hour in the map app. The hotel is on the west side of Erhai and dinner was on the east side.

- Every travel time came from a straight line, which crosses lakes and mountains.
- Places to eat were searched around the city's own point on the map. The restaurants on that plan are all on the east shore, which fits Amap putting that point there. This was not checked against Amap.
- Nothing noticed a day of only meals, or a restaurant used as the viewpoint.
- A note said a halal restaurant means "no beef worries". Halal rules out pork, not beef.

## Decision
- **Road times** (`driveTimes` on the map provider): the map's driving time and distance for each ridden leg over about 1 km, including from and back to the booked hotel. `get_travel_times` gives them to Claude, and the checker compares the plan with them. A taxi or drive planned well under the road's time must be resolved. For public transport it is only a hint, since trains can beat the road.
- **The plan page** shows at least the road's minutes, and the other ways to go use the road's length.
- A leg covered by a booked train or flight is not checked as a road trip.
- **Food** is searched around the booked hotels, otherwise around the middle of the city's spots.
- **Checker:** a day with 4 free hours or more and only places to eat must be resolved, or say why in `freeTime`.
- **Places to eat** are chosen by route first and popularity second (Chew's rule). No-beef and no-pork are about ordering: Jom suggests other dishes at a popular place on the route, and never looks for a special restaurant. Halal, vegetarian, vegan and allergies still decide where to eat.
- **Diet notes:** the skill says what halal means and never to call a place safe without knowing. The checker reports listed dishes that contradict the diet. It can't see menus, so no finding does not mean safe.
- Spot lists that are nearly empty and were made without the AI are rebuilt after 10 minutes, not an hour.

## Which countries
- **Mainland China (Amap):** on.
- **Google countries:** off by default in code; Chew agreed on Dec 28 to turn it on with a daily limit. Set `JOM_GOOGLE_ROUTES=1` after enabling the Routes API, allowing it on the key, and running migration `20270102000000_map_usage.sql`.
  - Google's console shows the Routes API daily limit as unlimited and not adjustable for this project, so **Jom keeps the limit itself**: 300 requests a day for the whole app (10,000 free a month / 31 is 322). The count is one row a day in the database, on Pacific time like Google's billing, and is taken before asking.
  - When the limit is reached, Google refuses, or the count can't be read, the remaining legs use estimates. The plan never fails for it.
- **South Korea (NAVER):** still estimates.

## Cost
- Amap: the distance service is in the group with 150,000 free requests a month for individual developers. An 8-day plan needs roughly 40 to 60 (estimate).
- Google: 10,000 free a month, then US$5 per 1,000. An 8-day plan is roughly US$0.20 to 0.30 once the free ones are used (estimate).
- Amap place searches have a much smaller free limit, 5,000 a month. Building a new city's spot list uses most of them, about 40 to 100 per city, kept for 30 days (estimate).

## Limits
- Amap gives ratings but no review counts, so popularity there is Amap's own order plus what Claude knows.
- Not run against real Amap or real Claude yet.
- Amap's time includes the traffic at the moment of planning.
- At most 150 legs are asked about per plan. If the map does not answer, the plan uses estimates as before.
- AI edits show real road times, but the edit is not sent back to Claude to fix; a tight day gets a note.

Sources: [Amap distance API](https://lbs.amap.com/api/webservice/guide/api/direction), [Amap quotas](https://lbs.amap.com/pages/base_service_price), [Google prices](https://developers.google.com/maps/billing-and-pricing/pricing).
