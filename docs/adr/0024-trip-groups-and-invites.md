# 0024. Trip groups: invite links, members read, the owner changes the plan

Date: 2026-12-22 · Status: Accepted

## Context
Phase 2 brings friends into a trip: invite them, talk in a per-trip Chat tab, and vote on choices (design page approved for build, Dec 21). Until now every trip was readable only by its owner, enforced by row-level security. Chew decided (Dec 22) that only the owner changes a group trip's plan: members chat, vote and share places, and see Plan, Map and Where to stay. Groups stay free.

## Decision
- **Members table.** `trip_members (trip_id, user_id, role owner|member, joined_at)`. A trigger adds the owner when a trip is created, and the migration backfills existing trips. One owner per trip (partial unique index).
- **Reading through membership.** A new select policy on `trips` uses `is_trip_member(id)`, a `security definer` helper so policies on `trip_members` don't recurse. Update and delete on `trips` stay owner-only, so the plan, AI edits, versions and quota are untouched by members even if the app had a bug.
- **Invite links, not email invites.** `trip_invites` holds one live link per trip: a 144-bit random token (`base64url`), valid 14 days (`INVITE_DAYS`, the database caps it at 30). The owner can make a new link, which replaces the old token. Links go out on WhatsApp, WeChat or anywhere; Jom sends no email.
- **Joining goes through functions.** `invite_preview(token)` shows a signed-in link holder the trip title, dates, owner and members' names (status ok, expired, full or member); `join_trip(token)` checks expiry and the cap under an advisory lock and inserts the membership. There is no insert policy on `trip_members`, so nobody can add themselves another way.
- **8 people per trip**, owner included, in `trip_member_cap()` (one `create or replace` to change) and mirrored as `MAX_MEMBERS` for the UI.
- **Names, never emails.** `profiles (id, display_name)` filled from the Google name or the part of the email before @ by a trigger on `auth.users`, backfilled, editable on Me. Readable only by yourself and people you share a trip with (`shares_trip_with`).
- **Leaving and removing.** A member deletes their own row; the owner deletes members' rows; nobody deletes the owner's row (delete the trip instead). Deleting a trip or an account cascades.
- **Sign-in first.** `/join/<token>` is not public: the proxy sends signed-out visitors to sign in with `next` set, and the landing page says they were invited.
- All new tables have RLS, the "no anonymous accounts" restrictive policy and explicit grants (ADR 0010, 20261215).

## Consequences
- Trips list shows owned and joined trips together, with faces and "With Mei" / "Chew's trip". Members get Leave trip in the card menu instead of Delete.
- Members see no Ask Jom box, stop menu, pending edit preview or Undo; edit actions already checked the owner.
- Saved places stay private: planning and Add a place read only the owner's.
- Until migration `20261222000000_groups.sql` runs, trips behave as before and Get invite link explains the setup step.
- Chat (PR 2) and polls (PR 3) add tables keyed by `trip_members`; realtime delivery respects the same RLS.
