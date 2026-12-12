# 0010. Sign-in required: Google and email link, no guests

Date: 2026-12-12 · Status: Accepted · Supersedes [0009](0009-supabase-auth-guests-first.md)

## Context
ADR 0009 let people plan as anonymous guests and add an email later. Chew decided before the Supabase project went live that Jom should not have guest accounts: every trip belongs to a real, recoverable account from the start.

## Decision
- **Sign in first.** `src/proxy.ts` sends anyone who is not signed in to the landing page (`/?next=…`), which is also the sign-in page. Only `/` and `/auth/*` are public; old `/sign-in` links redirect to `/`. Non-GET requests (server actions) from signed-out users get a 401.
- **Methods:** Continue with Google (Supabase OAuth, PKCE, started from a server action) and a passwordless email link (`signInWithOtp`), for people without Google. Google is blocked in mainland China, so the email link keeps Jom usable there. Apple waits for the iOS app (phase 6), because it needs a paid Apple Developer account. The list lives in `src/lib/auth/methods.ts`.
- **One callback:** `/auth/callback` exchanges the code (OAuth and email) or verifies a `token_hash`, and only redirects to same-site paths (`safeNext`). A cancelled consent screen returns to the landing page with a friendly message.
- **No anonymous accounts, twice over.** Anonymous sign-ins stay off in the Supabase dashboard. Migration `20261214000000_no_anonymous_accounts.sql` adds a restrictive policy on every table and a check in `reserve_usage`, so an anonymous token gets nothing even if that switch is ever turned on. The RLS tests cover it, and fail without the migration.
- **Demo mode** stays for running without keys: when Supabase is not configured, the sign-in page offers "Try the demo", which sets a local demo cookie. It does not exist once Supabase env vars are set.

## Update (same day)
Chew asked for sign-in on the first page itself: the separate `/sign-in` page and the "Get started" / "I already have an account" buttons were removed, and the landing page shows Google and email sign-in directly.

## Options rejected
- Keep guests (ADR 0009): less friction, but anonymous users pile up, can farm free plans, and need CAPTCHA and cleanup jobs.
- Client-side `signInWithOAuth` from a browser Supabase client: works, but a server action keeps all auth calls on the server and needs no browser client.
- Auth.js or Clerk: another vendor when Supabase Auth already issues the JWTs that RLS reads.

## Consequences
- A sign-up wall before the first plan. The splash and sign-in page have to sell the app; a public sample trip (phase 5 sharing) can help later.
- Google sign-in needs a Google Cloud OAuth client and a consent screen (setup in the README). Unverified apps show Google's warning to users outside the test list until the brand is verified.
- Email links depend on Supabase's built-in mailer, which is rate limited. Add custom SMTP (for example Resend) before launch.
