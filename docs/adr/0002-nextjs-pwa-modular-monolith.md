# 0002. Next.js PWA as a modular monolith

Date: 2026-12-12 · Status: Accepted

## Context
One developer, a US$20 a month ceiling, and users on phones and laptops. Public plans (phase 5) need search engines to find them. A native share sheet matters for importing posts, but only later.

## Decision
One Next.js (App Router, TypeScript) app, installable as a PWA, deployed to Vercel. Supabase provides Postgres, Auth, Storage and Realtime. Code is split into modules under `src/lib/` (domain, maps, planner, llm, booking, quota, jobs, store) with ports (interfaces) at the edges, so adapters can change without touching callers. An Expo app comes in phase 6 and reuses the TypeScript domain code.

Next.js 16 runs with Cache Components on: anything that reads cookies, the clock or in-memory stores renders inside `<Suspense>` after `await io()`.

## Options rejected
- Microservices or a separate .NET API: more moving parts than one person can run, and a second language for no user benefit.
- Flutter: strong for the app, but splits the stack from a server-rendered web app that needs SEO.
- Native apps first: store fees and reviews before there is a single user.

## Consequences
- One deploy, one language, free tiers everywhere until there is revenue.
- iOS PWAs cannot be share targets, so iPhone users paste links until the Expo app. Android gets a share target now (see `src/app/manifest.ts`).
- Vercel Hobby is for non-commercial use; move to Pro or another host before charging money.
