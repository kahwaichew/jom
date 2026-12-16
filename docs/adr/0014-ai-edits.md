# 0014. AI edits: Claude rewrites only the affected days, the traveller previews before saving

Date: 2026-12-16 · Status: Accepted · Builds on [0013](0013-claude-plans-the-trip.md), [0011](0011-ai-suggests-map-verifies.md), [0008](0008-confirm-before-ai-spend.md)

## Context
Plans are made by Claude (ADR 0013), so travellers need a way to change them. Manual drag-and-drop editing is out for now (Chew's call): every change goes through Claude, costs one AI edit, and shows its cost first. Proposal doc: https://claude.ai/artifact/HjwDGsUenqyQeGR86ceQq3.

## Decision
- **Requests.** An Ask Jom box (this day or the whole trip) and a menu on each stop: Replace (with an optional hint), Remove, Move to another day, More time here. Each is an `EditRequest`. Keep (pin a stop) is free and done in code.
- **Scope.** Code decides which days an edit may change: the stop's day, both days for a move, the chosen day, or every day for a whole-trip ask. Claude (`src/lib/llm/trip-editor.ts`, Sonnet 5.5 at low effort, `JOM_EDIT_MODEL`, `JOM_EDIT_EFFORT`) gets the whole current plan, the request in plain words, the editable days and real candidate places (the cities' spot pools and places to eat nearby), and returns those days in full plus a list of changes with reasons.
- **Checks in code** (`src/lib/planner/ai-edit.ts`): only editable days are taken; places not in the plan or the candidates are looked up on the map and dropped with a note if not found; a place used on another day can't be added twice; a kept stop Claude dropped is put back at its time; stays and other days are untouched.
- **Preview, then Apply or Discard.** The job (`edit-plan`) stores the proposal on `trips.edit`; the plan screen shows it with new stops outlined, new times marked and removed stops listed. Apply moves the old plan to `trips.versions` (newest first, at most 10) for Undo, which is free.
- **Billing.** 1 AI edit is reserved when the traveller confirms. It is refunded if Claude fails or changes nothing. Discarding a preview still counts (Chew's call, Dec 16). The free tier is 10 AI edits a month (was 20).
- One edit at a time per trip; a running edit older than 5 minutes is treated as stuck.

## Consequences
- Migration `20261218000000_ai_edits.sql` adds `trips.versions` and `trips.edit` and lowers the free AI edit limit in `reserve_usage`. It must be run in the SQL Editor.
- Estimated cost per edit: about US$0.02 to 0.04 (whole plan in, one or two days out, low effort).
- Undo restores the whole earlier plan, including which stops were kept at that time.
- Later: Add a place (search or saved places), realtime updates instead of polling.
