# 0019. Durable background jobs on Inngest

Date: 2026-12-20 · Status: Accepted (completes 0004)

## Context
Plans, AI edits and city spot pools run in the background (ADR 0004). Until now they ran in-process with Next.js `after()`, after the response was sent. That work is lost if the Vercel instance stops mid-job: a deploy, a crash, or the function hitting its time limit. Claude now writes the whole plan (ADR 0013), so one plan can take a minute or more, and a long multi-city trip can approach the 300 s Hobby limit. A lost job leaves the trip stuck on "Planning…" with the free plan still reserved, and nothing retries it.

## Decision
- **Inngest** runs the jobs. The server action sends an event (`jom/plan.requested`, `jom/edit.requested`, `jom/city-pool.requested`); Inngest stores it and calls `/api/inngest` to run the function, retrying failed steps with backoff.
- **Plan generation is split into steps** (`src/lib/jobs/inngest.ts`):
  1. `gather-places`: city spot pools and the traveller's saved places. Its result is stored by Inngest, so a retry of step 2 does not rebuild pools.
  2. `write-plan`: Claude plans, the plan is saved. Idempotent: it does nothing unless the trip is still `generating`, so a retry never plans or bills twice.
  - `onFailure` (after 2 retries): mark the trip failed and refund the plan (no charge on failure, ADR 0008).
  - Explained failures (`PlanningError`, `EditError`, e.g. "city not found") fail at once, without retries.
- **AI edits** get the same shape (`apply-edit` step, `onFailure` refunds the edit). City pool builds retry once.
- **Idempotency keys**: one run per trip id and per edit id, even if an event is sent twice.
- **The queue port stays** (`enqueue()` in `src/lib/jobs/queue.ts`). It uses Inngest when `INNGEST_EVENT_KEY` is set (or `INNGEST_DEV=1` locally), and falls back to `after()` when Inngest isn't set up or can't be reached, so a job is never dropped because the runner is down.
- **Vercel previews run in-process.** Deployment Protection hides preview URLs from Inngest, so an event sent from a preview would never run. `JOM_INNGEST_PREVIEWS=1` opts previews in once a bypass secret is set up (Vercel Pro).
- `/api/inngest` skips the sign-in gate (`src/proxy.ts` matcher); the SDK verifies every request with `INNGEST_SIGNING_KEY`. `maxDuration = 300` so one step may use the full Hobby limit.

## Options rejected
- **Vercel Workflow SDK**: durable and native to Vercel, but newer, and ties the jobs to one host. Inngest works on any host and its dashboard shows each run, step and retry, which also helps debugging and the case study.
- **Trigger.dev**: runs tasks on its own machines (no 300 s limit), but means a second deploy target and runtime. Not needed while one Claude call fits in 300 s.
- **Supabase queue (pgmq) + cron**: no new vendor, but retries, backoff, step state and a dashboard would all be hand-built.
- **A stale-job sweep only**: would refund stuck trips, but never finish them.

## Consequences
- Free Inngest plan: 50k executions a month (each run and step counts), 5 concurrent steps, 24 h of logs. A plan is about 3 executions, so this covers well over 10k plans a month. At most 5 plans run at once; more wait in the queue.
- A single step still has to finish within 300 s. If very long trips start timing out, split the Claude call per city or per day range into separate steps.
- Retried `write-plan` steps re-call Claude, so a retry after a timeout costs Jom another call (never the traveller: the plan is counted once).
- Local development without the Inngest dev server behaves exactly as before.
