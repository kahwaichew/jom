# 0017. Error tracking with Sentry, page views with Vercel Web Analytics

Date: 2026-12-18 · Status: Accepted

## Context
Before the soft launch Chew needs to see when Jom breaks for someone and which pages people use. Most failures in Jom are caught on purpose: a plan job that fails is marked failed and the plan is refunded, Claude errors fall back to the code planner or the mock writer, and imports return a friendly message. Those never reach Next's error hooks, so the logs on Vercel were the only trace. The privacy policy (B1) already names Sentry and Vercel Analytics and promises error reports carry a trip id, not who you are or your plan text.

## Decision
- **Sentry (`@sentry/nextjs`), errors only.** Off unless `NEXT_PUBLIC_SENTRY_DSN` is set, so local runs, tests and forks send nothing. One public variable serves browser, server and edge (a DSN is not a secret). No performance tracing and no session replay: they cost quota and replay records the screen.
  - Wiring: `src/instrumentation.ts` (server and edge `register`, `onRequestError = captureRequestError` for page, server-action and route errors), `src/instrumentation-client.ts` (browser, router transitions), `src/app/global-error.tsx` and the app `error.tsx` boundary.
  - Caught failures report through `reportError(error, { area, ids })` in `src/lib/observability/report.ts`: plan, edit and city-pool jobs, the job runner, Claude trip-planner and plan-writer fallbacks, the spot suggester, imports, starting an edit, feedback and delete account. Expected, explained failures (`PlanningError`, `EditError`) are not reported. Tags are an `area` plus ids only.
  - Privacy (`scrubEvent` in `src/lib/observability/sentry-options.ts`): `sendDefaultPii: false`; cookies, request bodies and query strings removed (sign-in codes live there); only user-agent, referer and accept-language headers kept; user reduced to an id; console breadcrumbs dropped (they can hold plan text).
  - Source maps upload only when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set at build time, and are deleted from the deploy afterwards.
- **Vercel Web Analytics (`@vercel/analytics`).** Cookie-free, no consent banner needed, free on Hobby, nothing to host. Page views are reported by route pattern (`/trips/[id]`), and query strings are dropped before sending. It does nothing until Web Analytics is enabled for the project in Vercel. Custom events need a paid Vercel plan, so Jom counts page views only for now; plan, edit and import counts already live in the usage table.
- **Not chosen:** PostHog or Plausible (another vendor and a cookie or script to explain; more than page counts isn't needed before launch); a Sentry tunnel route (would stop ad blockers dropping browser reports, but it is another public endpoint past the sign-in gate; revisit if browser errors look thin).

## Consequences
- The browser bundle now carries the Sentry SDK even when no DSN is set (it just never starts); it loads with the app code, not as an extra request.
- Sentry's free plan has a monthly error quota; a crash loop could use it up. Sentry's spike protection is on by default.
- New `catch` blocks that swallow an unexpected error should call `reportError`.
