# 0008. Confirm before any AI spend; reserve, then refund on failure

Date: 2026-12-12 · Status: Accepted

## Context
Chew's rule: every action that costs AI tokens shows what it uses and waits for a tap. The free tier allows 3 plans and 20 AI edits a month (10 AI edits since Dec 16, ADR 0014).

## Decision
- `src/lib/quota/quota.ts` lists every AI action and its meter, and writes the confirm-sheet text ("Uses 1 of your 3 free plans this month (2 left after this)").
- The server reserves a unit before queueing the job (`reserve_usage` in Postgres, with a per-user advisory lock), and the job refunds it if planning fails. The UI never decides whether something is free.
- Manual edits are free and unlimited.

## Consequences
The number on the sheet, the meter on the Me page and the ledger always agree. A failed plan costs the user nothing.
