<p align="center"><img src="public/jom-wordmark.svg" alt="Jom" width="160"></p>

<p align="center"><b>Plan to go, go as planned.</b></p>

Jom is a travel planner for self travellers. Tell it where, when and how you like to travel, optionally drop in the places you saved on RedNote or Instagram, and it builds a day-by-day plan from real places: grouped by area, timed around opening hours, with meals, an area to stay and booking links.

## Status

Phase 1 (core plan) in progress. Works today with no API keys, on curated sample data for Shanghai, Tokyo and Seoul:

- Trip setup form with smart defaults (dates, party with elders and infants, pace, focus, budget, allergies, diet)
- Confirm sheet before any AI spend, with a free-tier quota that refunds on failure
- Day-by-day plan, map view, and "where to stay" with Trip.com, Booking.com, Agoda and Klook links
- Map provider picked by destination country: Google by default, Amap for mainland China, NAVER for South Korea

- Guests can plan straight away; adding an email keeps their trips (Supabase Auth, row-level security tested in CI)

Next: import from links and screenshots, real map tiles, an evaluation suite.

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

Without Supabase keys, trips are kept in memory with a dev cookie. Without `ANTHROPIC_API_KEY`, a free mock writes the plan text. Without map keys, places come from the curated starter lists and the app says so on the plan.

## Set up Supabase

1. Create a project, then copy the Project URL, publishable key and secret key from **Settings > API Keys** into `.env.local` (names in `.env.example`).
2. Run the files in `supabase/migrations/` in order in the **SQL Editor** (or `supabase db push` with the Supabase CLI).
3. **Authentication > Sign In / Providers**: turn on **Allow anonymous sign-ins**; keep Email on.
4. **Authentication > URL Configuration**: set Site URL to the deployed URL and add `http://localhost:3000/**` and `https://*.vercel.app/**` to Redirect URLs.

## How planning works

Code does everything a map API or database can do; the LLM is called once, at the end, to write day themes, stop notes and allergy warnings. Details in [ADR 0003](docs/adr/0003-code-first-planning-pipeline.md).

```
form -> needs -> real places (map provider + curated) -> filter and rank -> pick
     -> group days by area -> time each day + meals -> where to stay -> Claude Haiku 5.5 writes the words
```

## Stack

Next.js 16 (App Router, TypeScript, PWA) · Tailwind CSS 4 · Zod · Supabase (Postgres, Auth, RLS) · Claude API (Haiku 5.5) · Vitest · Vercel

## Docs

- [Architecture](docs/architecture.md)
- [Decision records](docs/adr/README.md)
- [Devlog](docs/devlog/)
