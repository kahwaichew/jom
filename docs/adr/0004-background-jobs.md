# 0004. Background jobs behind a queue port

Date: 2026-12-12 · Status: Accepted (runner chosen in [0019](0019-durable-jobs-inngest.md): Inngest)

## Context
Plan generation calls map APIs and an LLM, which can take longer than a serverless request should block. The page should return at once and update when the plan is ready. Failures must refund the user's quota.

## Decision
Callers use `enqueue(name, payload)` in `src/lib/jobs/queue.ts`. Phase 1's adapter runs the job in-process with Next.js `after()`, which runs after the response is sent. Jobs are idempotent (a ready trip is skipped) and refund on failure. The trip page refreshes while the status is `generating`; Supabase Realtime replaces polling later.

## Options rejected (for now)
- Inngest or Trigger.dev from day one: another account and dashboard before there is load.
- A durable runner is still needed before launch: `after()` work is lost if the instance is recycled mid-job and has no retries. Candidates are Vercel's Workflow SDK (named in the Next.js 16 docs) and Inngest; choose when sign-in and Supabase storage land, and record it in a new ADR.

## Consequences
Swapping the runner changes one file. Until then, a crash mid-plan leaves a trip in `generating`; a stale-job sweep or the durable runner fixes that.
