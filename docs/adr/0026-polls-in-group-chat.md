# 0026. Polls in the group chat; the owner applies results as AI edits

Date: 2026-12-22 · Status: Accepted

## Context
Groups need to decide together: where to eat, whether to keep a stop. The approved design puts polls inside the Chat tab (no separate Vote tab), lets anyone ask "Ask the group" from a stop, and drops the winner into the plan. Chew decided only the owner changes the plan (ADR 0024), and every AI-costing action shows its cost first (ADR 0008).

## Decision
- **Tables**: `polls` (question, single or multi choice, `closes_at` up to 7 days, optional `stop_id`), `poll_options` (2 to 6; text, a real place, or a stop action `keep` / `replace` / `remove`), `poll_votes` (one row per voter per poll with an `option_ids` array). A poll shows in the chat as a `poll` message.
- **Writes only through functions**: `create_poll()` (members; inserts the poll, options and chat message together), `cast_vote()` (members, open polls, one option unless multi, replaces your vote, empty array takes it back), `close_poll()` (asker or owner). Members get select only, so the rules can't be bypassed from the client.
- **Votes are upserts, not deletes**, so Realtime can deliver every change filtered by `trip_id` (Postgres changes can't filter delete events). The chat reloads a poll when its votes or closing change; demo mode polls open polls.
- **"Ask the group"** on a stop (owner menu, and a members-only menu with just this item) posts "Keep X on Day N?" with Keep it / Swap it / Drop it, open for 24 hours, then opens the chat. Free.
- **Applying a result is the owner's call and an explicit tap**: when a poll has closed with one winner, the owner sees one button: add the winning place (`add_place`), swap or remove the stop (`replace` / `remove`), each behind the 1-AI-edit cost sheet with the usual preview; or pin the stop for Keep (free). Ties and places already in the plan show no button. Nothing changes the plan on its own.

## Consequences
- Polls are free and unlimited for now; spam isn't a risk in groups of at most 8.
- A poll keeps its options even if the stop leaves the plan; the apply button then disappears.
- Deleting a poll's chat message hides the poll for everyone (the poll row stays until the trip is deleted).

## Update, 27 Dec 2026
- Tester feedback: Ask the group also offers "Give it more time" and "Move it to another day" (migration 20270101 widens `poll_options.action`). A winning move stores no day: the owner picks it in the cost sheet when applying.
- Votes don't post chat messages, so catching up on messages alone missed them. iPhone Home Screen apps drop the Realtime socket in the background without telling the client. The chat now reconnects when the page becomes visible again (visibilitychange, pageshow, focus, online), refreshes open polls whenever it catches up, and re-reads open polls every 20 seconds while visible as a safety net.
