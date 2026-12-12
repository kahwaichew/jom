-- Token usage and cost of the plan generation, shown on the trip and used by the cost dashboard.
alter table public.trips add column if not exists usage jsonb;

-- Fix: retrying a reservation for the same ref (for example a double-submitted form)
-- must be a no-op, even when the user is at the limit. Found by supabase/tests/10_rls.test.sql.
create or replace function public.reserve_usage(p_meter text, p_ref text, p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_month char(7) := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_used integer;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || p_meter, 0));
  if exists (
    select 1 from public.usage_ledger
    where user_id = v_user and ref = p_ref and meter = p_meter and not refunded
  ) then
    return; -- already reserved for this ref
  end if;
  select count(*) into v_used from public.usage_ledger
    where user_id = v_user and month = v_month and meter = p_meter and not refunded;
  if v_used >= p_limit then
    raise exception 'quota_exceeded';
  end if;
  insert into public.usage_ledger (user_id, month, meter, ref)
    values (v_user, v_month, p_meter, p_ref)
    on conflict (user_id, ref, meter) do update set refunded = false, created_at = now();
end;
$$;
