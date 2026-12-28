<p align="center"><img src="public/jom-wordmark.svg" alt="Jom" width="160"></p>

<p align="center"><b>Plan to go, go as planned.</b></p>

Jom is a travel planner for self travellers. Tell it where, when and how you like to travel, optionally drop in the places you saved on RedNote or Instagram, and it builds a day-by-day plan from real places: grouped by area, timed around opening hours, with meals, an area to stay and booking links.

## Status

Phase 1 (core plan) in progress. Works today with no API keys, on made-up sample places:

- Trip setup form with smart defaults (dates, party with elders and infants, pace, focus, budget, allergies, diet)
- Confirm sheet before any AI spend, with a free-tier quota that refunds on failure
- Day-by-day plan, map view, and "where to stay" with Trip.com, Booking.com, Agoda and Klook links
- Map provider picked by destination country: Google by default, Amap for mainland China, NAVER for South Korea

- Sign in with Google or an email link; every trip belongs to an account (Supabase Auth, row-level security tested in CI)

Next: an evaluation suite.

## Run it

```bash
npm install
cp .env.example .env.local   # optional: every key is optional
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm test` | Unit tests (planner, geo, providers, quota, booking links, LLM writer) |
| `npm run typecheck` | Generates route types and runs `tsc` |
| `npm run lint` | ESLint |
| `npm run build` | Production build |
| `npm run test:db` | Applies migrations to a throwaway Postgres database and runs the row-level security tests (needs `psql` and `PGHOST`/`PGUSER`) |

Without Supabase keys, the app runs in demo mode: the landing page offers "Try the demo" and trips are kept in memory. Without `ANTHROPIC_API_KEY`, a free mock writes the plan text. Without any map key, local development uses made-up sample places. On the live site, a country with no map key can't be planned, and the form says so before any plan is spent.

## Set up Supabase and sign-in

Do these in order. Keys go in `.env.local` and in Vercel (**Project > Settings > Environment Variables**), never in chat or git.

**1. Supabase project**
1. Copy the Project URL, publishable key and secret key from **Project Settings > API Keys** into the env vars named in `.env.example`.
2. Run every file in `supabase/migrations/` in order in the **SQL Editor** (or `supabase db push`). New Supabase projects don't expose tables to the API automatically; the `grant_data_api_access` migration does it.
3. **Authentication > Sign In / Providers**: leave **Allow anonymous sign-ins** off. Keep **Email** on (it powers the email link).
4. Open the **Google** provider and copy its **Callback URL** (`https://<project-ref>.supabase.co/auth/v1/callback`). Keep the page open.

**2. Google Cloud** ([console.cloud.google.com](https://console.cloud.google.com))
1. Create a project called Jom.
2. **Google Auth Platform > Branding**: app name Jom, support email, logo (optional). Add `supabase.co` and your app's domain under Authorized domains.
3. **Audience**: External. While in Testing, add your own Google account as a test user. Publish the app when ready for everyone.
4. **Data Access**: keep the default `openid`, `email` and `profile` scopes. Nothing else, so no Google review is needed.
5. **Clients > Create client**: type **Web application**.
   - Authorized JavaScript origins: your Vercel URL (for example `https://jom-xxxx.vercel.app`) and `http://localhost:3000`.
   - Authorized redirect URIs: the Supabase Callback URL from step 1.4.
6. Copy the Client ID and Client secret.

**3. Back in Supabase**
1. **Authentication > Sign In / Providers > Google**: turn it on, paste the Client ID and Client secret, save.
2. **Authentication > URL Configuration**: Site URL = your production URL. Redirect URLs: add `http://localhost:3000/**` and `https://*-<your-vercel-team>.vercel.app/**` (preview deploys) plus your production URL with `/**`.

### Test accounts (no monthly limit)
Free accounts get 3 plans and 10 AI edits a month. To lift that for a tester, sign in once with that account, then run in the Supabase **SQL Editor** (needs migration `20261217000000_quota_overrides.sql`):

```sql
insert into public.quota_overrides (user_id, plans, ai_edits, note)
select id, 1000, 1000, 'test account' from auth.users where lower(email) = lower('tester@example.com')
on conflict (user_id) do update set plans = excluded.plans, ai_edits = excluded.ai_edits
returning *;
```

It must return one row. The SQL Editor says "Success" even when nothing was inserted, so no row back means that email has no account in this Supabase project: list them with `select id, email, created_at from auth.users order by created_at desc;`.

Remove it with `delete from public.quota_overrides where user_id = (select id from auth.users where email = 'tester@example.com');`. Users can read their own limits but never change them.

## Map keys (unlock any city)

| Key | Unlocks | Where |
|---|---|---|
| `GOOGLE_MAPS_API_KEY` | Every country except mainland China and South Korea | Google Cloud > APIs & Services: enable **Places API (New)**, create an API key, restrict it to that API, and set a billing budget alert. Server-side only. |
| `JOM_GOOGLE_PLACES_A_DAY` | Optional | Most Google place searches Jom makes a day, for everyone together. 200 when not set. Needs `supabase/migrations/20270102000000_map_usage.sql`: without it nothing is counted and there is no limit. Redeploy after changing it. To see today's count: `select * from public.map_usage order by day desc;` (ADR 0041). |
| `JOM_GOOGLE_ROUTES` | Optional | `1` uses real road times outside China and Korea. Enable the **Routes API**, allow it on the Google key, and run `supabase/migrations/20270102000000_map_usage.sql` first. Jom stops at 300 requests a day to stay in the free amount (ADR 0040). |
| `AMAP_WEB_SERVICE_KEY` | Mainland China | Amap open platform (lbs.amap.com), a "Web Service" key. Needs a verified Amap developer account. |
| `NAVER_CLIENT_ID` / `NAVER_CLIENT_SECRET` | South Korea (optional: without them Korea uses Google) | NAVER Cloud **API HUB** Application (tick local search, 지역). The old NAVER Developers Search API stopped issuing keys on 31 Jul 2026. |

Add keys in Vercel (all environments) and redeploy.

The trip map itself needs no key: it uses MapLibre with free [OpenFreeMap](https://openfreemap.org) tiles, and falls back to a simple schematic map when offline. `NEXT_PUBLIC_MAP_STYLE_URL` can point it at another MapLibre style. See [ADR 0020](docs/adr/0020-tile-map-maplibre-openfreemap.md).

## Opening RedNote and Instagram links

RedNote, and sometimes Instagram, show a plain page load their sign-in page, so Jom opens the one link a traveller pastes in Cloudflare's hosted browser (Browser Run). The Workers Free plan gives 10 browser minutes a day, one page every 10 seconds; past that, Jom asks for screenshots and nothing is charged.

1. Create a free account at [dash.cloudflare.com](https://dash.cloudflare.com). No domain or paid plan is needed.
2. Copy the **Account ID** into `CLOUDFLARE_ACCOUNT_ID`.
3. **My Profile > API Tokens > Create Token > Create Custom Token**, with one permission: Account, **Browser Run**, **Edit**. Copy it into `CLOUDFLARE_BROWSER_TOKEN`.
4. Add both in Vercel (Production and Preview) and redeploy.

See [ADR 0036](docs/adr/0036-cloud-browser-for-rednote.md).

## Error tracking and analytics (optional)

Both are off until you turn them on, and both are free at Jom's size. See [ADR 0017](docs/adr/0017-error-tracking-and-analytics.md).

| Setting | What it does | Where |
|---|---|---|
| `NEXT_PUBLIC_SENTRY_DSN` | Sends crashes and failed plans, edits and imports to Sentry (errors only, no IP, cookies or plan text) | sentry.io: create a **Next.js** project, copy its DSN. Add it in Vercel (Production and Preview) and redeploy. |
| `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` | Optional. Uploads source maps at build time so stack traces show real file and line names | Sentry > Settings > Auth Tokens (org token). Org and project are the slugs in the Sentry URL. |
| Vercel Web Analytics | Cookie-free page-view counts | Vercel > jom > **Analytics** tab > Enable, then redeploy. No key needed. |

## Split bill

The Budget tab needs `supabase/migrations/20261226000000_split_bill.sql`, then `20261227000000_bill_ready_and_percent.sql` (run them in the Supabase SQL Editor, in that order). No keys: daily exchange rates come from ExchangeRate-API's free open endpoint, which asks for the credit link shown on the tab. See [ADR 0028](docs/adr/0028-split-bill.md).

Receipt scanning uses `ANTHROPIC_API_KEY` and is open to [test accounts](#test-accounts-no-monthly-limit) only until there is a paid plan; free accounts see it locked. To try the screens without a key, set `JOM_DEMO_RECEIPT=1`. See [ADR 0029](docs/adr/0029-ready-to-settle-and-receipt-scan.md).

## PDF travel guide

Run `20261228000000_trip_guides.sql` in the SQL Editor. Writing uses `ANTHROPIC_API_KEY` (`JOM_GUIDE_MODEL`, Haiku 5.5 by default); to try it without a key, set `JOM_DEMO_GUIDE=1`. Photos come from Wikimedia, which needs no key but counts requests per server address, and Vercel shares those between apps. Covers on Trips, Explore and shared plans use the same photos ([ADR 0033](docs/adr/0033-plan-covers-from-wikimedia.md)). If guides keep saying the photo library was busy, or most covers are drawn skylines, create a free personal API token at [api.wikimedia.org](https://api.wikimedia.org) and set it as `WIKIMEDIA_ACCESS_TOKEN`. See [ADR 0030](docs/adr/0030-pdf-travel-guide.md).

## Profile pictures

Run `20261231000000_profile_pictures.sql` in the SQL Editor. People in the same trip then see each other's Google picture; everyone else, and anyone who signs in by email link, gets a letter. No keys, no cost. See [ADR 0034](docs/adr/0034-google-profile-pictures.md).

## Public plans

Run `20261230000000_public_plans.sql` in the SQL Editor. Owners can then tap **Share publicly** on a trip; the plan opens at `/p/<code>`, signed in or not, and shows on Explore. No keys. See [ADR 0032](docs/adr/0032-public-plans.md).

Looking after them, in the SQL Editor (`<code>` is the last part of the plan's address):

```sql
-- Mark a plan as a Jom pick, shown first on Explore
update public.public_plans set featured = true where slug = '<code>';
-- See what was reported (each report also shows in Sentry as "Public plan reported" or "Public comment reported")
select r.created_at, r.reason, p.slug, p.title, c.id as comment_id, c.body as comment
from public.plan_reports r join public.public_plans p on p.id = r.plan_id left join public.plan_comments c on c.id = r.comment_id
order by r.created_at desc;
-- Take a plan down. Its owner can't publish that trip again until this is set back to false
update public.public_plans set hidden = true where slug = '<code>';
-- Delete one comment
delete from public.plan_comments where id = '<comment_id>';
```

## Server region

`vercel.json` runs Jom's server in Singapore (`sin1`), beside the Supabase database. Vercel's default is Washington, D.C., which adds a trip across the world to every database query. If the database moves, change the region with it.

## Phone notifications (optional)

Group trips can send a notification for a new poll, and when someone @mentions you in a trip's chat. It's standard web push with free VAPID keys, no paid service. Off until both keys are set. See [ADR 0027](docs/adr/0027-web-push-notifications.md).

1. Run `supabase/migrations/20261225000000_push_subscriptions.sql` in the Supabase SQL Editor.
2. Make a key pair once on your computer: `npx web-push generate-vapid-keys`.
3. In Vercel > jom > Settings > Environment Variables (Production and Preview), add:

| Setting | Value |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | The **Public Key** from step 2 |
| `VAPID_PRIVATE_KEY` | The **Private Key** from step 2 (server only, never share it) |
| `VAPID_SUBJECT` | Optional. `mailto:` your contact address, or the site URL (default) |

4. Redeploy. Me now shows **Notifications on this device**. Keep the same keys: new keys mean everyone has to turn notifications on again.

On iPhone and iPad, notifications only work once Jom is added to the Home Screen (iOS 16.4 or later).

## Durable background jobs (Inngest)

Plans, AI edits and city pools run as Inngest jobs, so a plan survives a timeout, crash or deploy and is retried step by step. Without Inngest set up they run in-process as before. See [ADR 0019](docs/adr/0019-durable-jobs-inngest.md).

1. Sign up at inngest.com (free plan, no card).
2. Vercel > jom > **Integrations** > Browse Marketplace > **Inngest** > Install, and connect it to the `jom` project. It adds `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY` and syncs the app on every deploy.
3. Vercel > jom > Settings > Environment Variables: add `INNGEST_SERVE_ORIGIN` = `https://jom.global` for **Production** only. Inngest then calls the public domain instead of the deployment URL, which Deployment Protection would block.
4. Redeploy production. In the Inngest dashboard > Apps, `jom` should show 3 functions (generate-plan, edit-plan, build-city-pool).
5. Make a plan, then open Inngest > Runs to watch its steps.

Vercel previews keep running jobs in-process (Deployment Protection hides them from Inngest). Locally: `npx inngest-cli@latest dev -u http://localhost:3000/api/inngest` and `INNGEST_DEV=1` in `.env.local`; the dashboard is at http://localhost:8288.

## How planning works

Claude plans the trip as an **agent with tools** ([ADR 0021](docs/adr/0021-planning-agent.md)). Code gathers real places (saved places, each city's map-verified famous spots, places to eat nearby). Claude looks up what it is unsure of: opening hours, travel times, and more places on the map. It then submits a plan to Jom's plan checker. The checker makes no planning choices: it holds the plan to hard facts (Google Maps hours, overlapping times, travel faster than possible, booked tickets, nights without a stay), and passes on rules of thumb only as hints Claude may ignore. Claude resolves the facts its own way until the plan passes. Each Claude turn is a durable Inngest step.

```
form -> saved places + city spot pools + food nearby
     -> Claude: look up hours / travel times / places -> submit_plan -> checker -> revise_days -> ... -> accepted
     -> verify every place on the map -> save
```

Limits per plan: 10 turns, 4 checks, US$0.25 (`JOM_AGENT_MAX_USD`), and time limits so a plan never loads forever ([ADR 0031](docs/adr/0031-plans-never-hang.md); needs `supabase/migrations/20261229000000_trip_progress.sql` for live progress). If Claude is unavailable, the code planner ([ADR 0012](docs/adr/0012-planner-v2.md)) makes the plan; `JOM_TRIP_AGENT=0` switches to the one-call planner ([ADR 0013](docs/adr/0013-claude-plans-the-trip.md)).

## Stack

Next.js 16 (App Router, TypeScript, PWA) · Tailwind CSS 4 · Zod · Supabase (Postgres, Auth, RLS) · Claude API (Haiku 5.5) · Vitest · Inngest (durable jobs) · Vercel (hosting, Web Analytics) · Sentry

## Docs

- [Architecture](docs/architecture.md)
- [Decision records](docs/adr/README.md)
- [Devlog](docs/devlog/)
- [User acceptance testing](docs/uat/README.md)
