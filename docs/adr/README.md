# Architecture decision records

One short file per decision: context, decision, options rejected, consequences.
New decisions get the next number. A changed decision gets a new ADR that supersedes the old one.

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-nextjs-pwa-modular-monolith.md) | Next.js PWA as a modular monolith | Accepted |
| [0003](0003-code-first-planning-pipeline.md) | Code-first planning pipeline, one LLM call | Accepted |
| [0004](0004-background-jobs.md) | Background jobs behind a queue port | Accepted (runner: 0019) |
| [0005](0005-map-provider-per-country.md) | Map provider per destination country | Accepted |
| [0006](0006-storage-and-auth-order.md) | In-memory storage first, Supabase with RLS next | Superseded by 0009 |
| [0007](0007-no-scraping.md) | No scraping of RedNote or Instagram | Accepted, amended by 0035 |
| [0008](0008-confirm-before-ai-spend.md) | Confirm before any AI spend, reserve then refund | Accepted |
| [0009](0009-supabase-auth-guests-first.md) | Supabase Auth with guests first, email to keep trips | Superseded by 0010 |
| [0010](0010-sign-in-required-google-and-email.md) | Sign-in required: Google and email link, no guests | Accepted |
| [0011](0011-ai-suggests-map-verifies.md) | Spot pools: the AI suggests, the map verifies | Accepted |
| [0012](0012-planner-v2.md) | Planner v2: pick from the pool, route, meals, stay last | Fallback since 0013 |
| [0013](0013-claude-plans-the-trip.md) | Claude plans the whole trip; code gathers and verifies | Accepted |
| [0014](0014-ai-edits.md) | AI edits: affected days only, preview before saving | Accepted |
| [0015](0015-saved-places-import.md) | Saved places from posts (no scraping), and Add place | Accepted |
| [0016](0016-installable-offline-pwa.md) | Installable PWA with offline trip plans | Accepted |
| [0017](0017-error-tracking-and-analytics.md) | Errors to Sentry, page views to Vercel Web Analytics | Accepted |
| [0018](0018-fill-trip-form-from-bookings.md) | Fill the new-trip form from bookings | Accepted |
| [0019](0019-durable-jobs-inngest.md) | Durable background jobs on Inngest | Accepted |
| [0020](0020-tile-map-maplibre-openfreemap.md) | Real tile map: MapLibre with OpenFreeMap | Accepted |
| [0021](0021-planning-agent.md) | Planning agent: Claude uses tools and fixes its own plan | Proposed |
| [0022](0022-spot-photos-ratings-travel-options.md) | Restaurant ratings, dishes and cheaper ways to travel | Proposed |
| [0023](0023-day-by-day-trip-outline.md) | Day-by-day trip outline instead of days per city | Accepted |
| [0024](0024-trip-groups-and-invites.md) | Trip groups: invite links, members read, the owner changes the plan | Accepted |
| [0025](0025-group-chat-realtime.md) | Group chat per trip on Supabase Realtime | Accepted |
| [0026](0026-polls-in-group-chat.md) | Polls in the group chat; the owner applies results as AI edits | Accepted |
| [0027](0027-web-push-notifications.md) | Phone notifications with standard web push (VAPID), for new polls and @mentions | Accepted |
| [0028](0028-split-bill.md) | Split bill: whole minor units, saved rates, fewest payments | Accepted |
| [0029](0029-ready-to-settle-and-receipt-scan.md) | Settle once everyone is ready; receipts read by Claude, split by code | Accepted |
| [0030](0030-pdf-travel-guide.md) | PDF travel guide: Claude writes the words once, code draws the page | Accepted |
| [0031](0031-plans-never-hang.md) | A plan never loads forever: progress, time limits and a safety net | Accepted |
| [0032](0032-public-plans.md) | Public plans: a cleaned copy, never the trip itself | Accepted |
| [0033](0033-plan-covers-from-wikimedia.md) | Plan covers come from Wikimedia, one per plan | Accepted |
| [0034](0034-google-profile-pictures.md) | Google profile pictures, for trip mates only | Accepted |
| [0035](0035-open-the-pasted-link.md) | Jom opens the one link a traveller pastes | Accepted |
| [0036](0036-cloud-browser-for-rednote.md) | RedNote links open in a cloud browser | Accepted |
| [0037](0037-read-the-posts-pictures.md) | Jom always reads a post's pictures | Accepted |
| [0038](0038-dinners-and-long-visits.md) | A plan says where dinner is, and what to do inside a long visit | Accepted |
| [0039](0039-open-hours-and-chinese-maps.md) | No hours left empty without a reason, and real name search in mainland China | Accepted |
| [0040](0040-real-road-times.md) | Real road times, days that are more than meals, and honest diet notes | Accepted |
| [0041](0041-daily-limit-on-place-searches.md) | A daily limit on Google place searches, kept by Jom | Accepted |
