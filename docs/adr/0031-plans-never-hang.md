# 0031. A plan never loads forever: progress, time limits and a safety net

Date: 2026-12-24 · Status: Accepted (extends 0019 and 0021)

## Context
On 24 December a tester started a Shanghai plan at 00:58, waited half an hour, closed Jom, and found it still loading the next day. Nothing reached Sentry: whatever stopped the job stopped it without running another line.

The code had several ways to end like that:
- In-process jobs (no Inngest) are stopped by Vercel at 300 s. The code that marks a trip failed is in the same process, so it dies too.
- An event Inngest accepts but can't run (app not synced, or its calls to Jom blocked) leaves the trip waiting. `onFailure` is called the same way, so it is lost too. On 24 December the live site answered as it does with an Inngest signing key set, so this is the likelier cause; the Inngest dashboard has the proof.
- The planning agent (ADR 0021) had limits on turns, checks and cost, but none on time. Map requests had no time limit either, and one stalled request could use up the whole 300 s.

The trip row said only "generating", so nobody could tell a working job from a dead one.

## Decision
- **The job reports what it is doing.** `trips.progress` holds the stage, the time, and how the job runs. Each durable step reports as it starts, so a retry reports again and a replayed step does not.
- **Reading a trip settles a dead one** (`src/lib/trips/stalled.ts`). If the last report is too old (6 min in-process, 10 min on Inngest; 20 min by age when there is no report; 40 min whatever is reported), the trip is failed, the plan is given back, and Sentry gets the runner and last stage. No cron: a stuck trip matters when somebody looks at it, and Vercel's free cron runs once a day.
- **A plan Inngest never starts is made in-process.** After sending the event, the same request waits 30 s. If the job has not reported by then, it plans the trip itself and tells Sentry. If Inngest starts late, its first step sees the plan is taken and stops.
- **Time limits, all under the 300 s wall:**
  - A Claude turn gets 200 s. If it is cut off, Claude is asked once more at low effort.
  - With a draft in hand, a fix gets 75 s, and no new fix starts after 150 s of Claude time. The draft is used, with a note on days whose hours or times are still in doubt.
  - A turn's time is stored with its step, so a replay makes the same choices.
  - Map requests get 12 s. A city's spot list gets 100 s; past that, Claude plans without it. The notes of the fallback code planner get 20 s.
  - The in-process job stops itself at 280 s, and fails and refunds properly.
- **The wait explains itself.** The loader shows the real stage, the time so far, and that Jom can be closed. Without a report it lists the steps unmarked: it never invents progress.
- **Try again keeps the trip's details.** It shows the cost sheet, then plans a new trip with a new id, so a late answer from the old job can't touch it. The failed trip is removed unless friends joined it. Failed trips stay in the owner's list for a week.

## Options rejected
- **Restart a dead job automatically:** spends on Claude again without a tap (ADR 0008), and could loop.
- **Low effort for every plan:** probably faster, but plan quality is what testers judge and there is no eval yet to show what it costs. `JOM_TRIP_EFFORT=low` tries it without a code change.
- **Building our own resumable runner in Postgres:** that is what Inngest is for.

## Consequences
- Migration 20261229 adds the column. Until it is run, plans still work; the loader has no ticks and a dead trip is settled after 20 min instead of 6 to 10.
- Some plans will be saved with a time or opening hour still in doubt, where before Claude had more turns to fix it. The `agent-done` log shows how often (`stop: "time_limit"`).
- In-process, a long trip may still run out of time. Inngest is what lets a plan outlive 300 s.
- AI edits run as one job and can still be lost in the same way in-process.
