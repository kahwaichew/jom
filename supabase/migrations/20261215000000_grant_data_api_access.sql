-- Supabase projects created after May 30, 2026 no longer grant new public tables to the
-- Data API roles (anon, authenticated, service_role) automatically, and the rule
-- reaches every project on Oct 30, 2026:
-- https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically
-- Without these grants every query fails with "permission denied for table".
-- Grants say which role may touch a table at all; row-level security still decides which rows.
-- Least privilege: each role gets only what the RLS policies in earlier migrations use.

-- Server jobs (secret key). The service role bypasses RLS, so scope stays in code.
grant select, insert, update, delete on
  public.country_providers, public.trips, public.places, public.sources,
  public.saved_items, public.usage_ledger, public.booking_clicks
  to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Signed-in users (publishable key plus their session).
grant select on public.country_providers to anon, authenticated;
grant select, insert, update, delete on public.trips to authenticated;
grant select on public.places, public.sources to authenticated;
grant select, insert, update, delete on public.saved_items to authenticated;
grant select on public.usage_ledger to authenticated;
grant insert on public.booking_clicks to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Functions: only signed-in users and the server may reserve quota.
revoke execute on function public.reserve_usage(text, text, integer) from public, anon;
grant execute on function public.reserve_usage(text, text, integer) to authenticated, service_role;
grant execute on function public.is_full_account() to anon, authenticated, service_role;
