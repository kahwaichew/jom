# 0009. Supabase Auth with guests first, email to keep trips

Date: 2026-12-12 · Status: Superseded by [0010](0010-sign-in-required-google-and-email.md) · Supersedes the storage part of [0006](0006-storage-and-auth-order.md)

## Context
Jom should let someone plan a trip before asking for an account; a sign-up wall before the first plan loses most visitors. Data still has to belong to someone so row-level security and the free-tier quota work.

## Decision
- **Guests are real users.** The first time someone generates a plan, Jom calls `signInAnonymously()`. They get a Supabase user id, so RLS and `reserve_usage` work exactly as for signed-in users.
- **Email keeps the account.** On the Me page a guest adds an email; `updateUser({ email })` turns the anonymous user into a permanent one, keeping their trips. Returning users get a magic link (`signInWithOtp`). Both land on `/auth/callback`, which handles the PKCE `code` and `token_hash` link styles. No passwords. Google sign-in can follow without changing data.
- **Keys:** Supabase's new API keys: `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (browser-safe, RLS applies) and `SUPABASE_SECRET_KEY` (server only, bypasses RLS). The secret key is used only by background jobs, which run without a user session and scope every query by trip id.
- **Session refresh** happens in `src/proxy.ts` (Next.js 16's name for middleware) with `getClaims()`. The proxy never blocks pages; access is enforced in Postgres.
- **Adapters, not rewrites:** `SupabaseTripRepository` and `SupabaseQuotaStore` implement the existing ports. With no Supabase env vars, the in-memory adapters and dev cookie are used, so the app still runs with no keys.
- **RLS is tested** on plain Postgres in CI (`supabase/tests/`, `scripts/test-db.sh`) with a small stub of Supabase's `auth` schema and roles. The tests found a real bug: retrying a reservation at the limit raised `quota_exceeded` instead of being a no-op (fixed in the second migration).

## Options rejected
- Sign-up before the first plan: more friction at the moment of highest intent.
- A custom `jom_uid` cookie with the secret key for all queries: would bypass RLS and make the database tests meaningless.
- Clerk or Auth.js: another vendor when Supabase Auth already issues the JWTs that RLS reads.

## Consequences
- Anonymous sign-ins must be turned on in the Supabase dashboard. They can be abused to farm free plans; add Supabase's CAPTCHA for anonymous sign-ins and a rate limit before public launch.
- A guest who signs in with an email that already has an account cannot merge the guest trips yet; the UI tells them to sign out and sign in. Merging can come later.
- Old anonymous users pile up; schedule a cleanup of anonymous users with no trips after 30 days.
