# 0041. A daily limit on Google place searches, kept by Jom

Date: 2026-12-28 · Status: Accepted (uses the count from 0040)

## Context
Place searches are Jom's largest possible map bill: 1,000 a month are free, then about US$35 per 1,000 (Text Search with ratings and hours). Google's own limit is 75,000 a day, and the project can't lower it during the free trial. Chew agreed on Dec 28 to a limit inside Jom: 200 a day for now, lower before the Google account is upgraded.

## Decision
- **One limit for the whole app**, counted in the database by `take_map_requests` (service `google-places`), on Pacific time like Google's billing. No new migration.
- **`JOM_GOOGLE_PLACES_A_DAY`** sets it: 200 when empty, 0 stops searches. No code change, only a redeploy.
- **Counted before asking**, in the Google adapter, so no caller can forget. Finding a city or hotel counts too, although Google bills it at a lower price.
- **The last quarter is kept for plans already under way.** New plans, and spot lists nobody is waiting for, stop at 150 of 200. This needs no guess of how many searches a plan will use.
- **Refused before anything is used:** a new trip is checked before its plan is reserved. An edit that needs new places is checked before its AI edit is reserved. Moving, removing and more time still work.
- **Running out partway:** without its city, meals or booked hotel a plan stops with the reason, before the main Claude call, and is given back. Later than that it finishes, and a place that could not be checked is left out with a note saying why.
- A spot list cut short is not kept as finished, so a city doesn't stay short for 30 days.
- China (Amap) is never held up.

## When the count can't be read
Searches go on, and Sentry is told. Road times fall back to estimates (0040), but there is no estimate of a place: a missed migration would stop every plan. **Until the migration is run, there is no limit.**

## Limits
- A new city needs about 45 to 60 searches, a city Jom already has about 10 to 25 (counted from the code, not measured). So 200 a day is about three new cities.
- The free amount is only about 32 a day, less than one new city. Before upgrading, choose a number by what it may cost, not only by what is free.
- The city box on the new-trip form uses another Google service and is not counted.
