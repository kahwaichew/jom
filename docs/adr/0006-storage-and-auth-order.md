# 0006. In-memory storage first, Supabase with row-level security next

Date: 2026-12-12 · Status: Superseded by [0009](0009-supabase-auth-guests-first.md) for deployments with Supabase; the in-memory adapters remain for keyless dev

## Context
Supabase keys were not available when coding started, and the planning logic is the riskiest part. Sign-in, storage and row-level security are well understood and can follow.

## Decision
- Trips and the usage ledger sit behind `TripRepository` and `QuotaStore` ports. Phase 1 ships in-memory adapters and an anonymous `jom_uid` cookie as the owner id.
- The Supabase schema is written now (`supabase/migrations/`), with RLS on every table and an atomic `reserve_usage` function, so the next PR only adds adapters and sign-in.

## Options rejected
- Waiting for keys before writing any code.
- Storing trips in localStorage: hides the server-side quota and job design that matter most.

## Consequences
In-memory data disappears on restart and is per server instance, so previews are demos only until the Supabase adapter lands. Ownership checks are done in `loadOwnTrip` today and move into Postgres policies.
