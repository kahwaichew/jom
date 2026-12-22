# 0025. Group chat per trip on Supabase Realtime

Date: 2026-12-22 · Status: Accepted

## Context
Phase 2 replaces the Vote tab with a per-trip Chat tab (approved hi-fi screens, Dec 12): members talk, share places, and later vote in polls (PR 3). Trip groups exist since ADR 0024. Chew's rules: no new paid platforms, and every AI-costing action shows its cost first.

## Decision
- **One table**, `trip_messages`: `text`, `place` (a shared place card, the Place JSON) or `system` ("Mei joined the trip"). Max 2,000 characters. Members read and post as themselves (RLS through `is_trip_member`); only Jom's triggers post system lines.
- **Delete, never edit.** Authors can only set `deleted_at` (column grant); a trigger wipes the text and place and blocks any other change. Everyone sees "Message deleted".
- **Live updates with Supabase Realtime "Postgres changes"**, filtered by `trip_id`. Realtime applies the table's select policy per subscriber, so only members receive rows. The browser client is used only for this. On subscribe, reconnect and when the tab comes back, the client fetches anything newer than its last message (`loadMessages({ after })`), so a dropped socket loses nothing. Demo mode (no Supabase) polls every 4 seconds instead.
- **Unread**: `trip_members.last_read_at` (members may update only that column, only on their own row) and `unread_chat_counts()`. Opening the chat marks it read; the Chat tab gets a coral dot and the trips list "N new in chat".
- **Sharing places**: the + button lists the plan's stops and the viewer's own saved places in the trip's cities. The owner sees "Add to plan" on shared places the plan doesn't have yet: it is the existing `add_place` AI edit, behind the same cost sheet, and the preview opens on the Plan tab.
- Account deletion keeps messages with the author cleared ("Former member").

## Consequences
- Free plan Realtime is enough for the beta. If chat outgrows Postgres changes, the same table can feed Realtime Broadcast from a database trigger without a client rewrite of the data model.
- Chat isn't cached for offline use; the offline page shows instead.
- Polls (PR 3) add their own tables and a `poll` message kind.
