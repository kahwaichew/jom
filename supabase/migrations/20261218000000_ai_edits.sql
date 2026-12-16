-- AI edits (ADR 0014).
-- 1. Each trip keeps its earlier plans for Undo (newest first, at most 10) and
--    the edit in progress or waiting for review. Both are jsonb validated by the
--    app's Zod schemas; existing grants and policies on trips cover the columns.
-- 2. The free tier gets 10 AI edits a month instead of 20 (Chew's call, Dec 16).
alter table public.trips
  add column versions jsonb not null default '[]'::jsonb,
  add column edit jsonb;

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
  v_limit integer;
begin
  if v_user is null or not public.is_full_account() then
    raise exception 'not_authenticated';
  end if;
  -- Free tier: 3 plans and 10 AI edits a month, unless an override says otherwise.
  select case p_meter when 'plans' then o.plans when 'ai_edits' then o.ai_edits end into v_limit
    from public.quota_overrides o where o.user_id = v_user;
  v_limit := coalesce(v_limit, case p_meter when 'plans' then 3 when 'ai_edits' then 10 else 0 end);
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || p_meter, 0));
  if exists (
    select 1 from public.usage_ledger
    where user_id = v_user and ref = p_ref and meter = p_meter and not refunded
  ) then
    return; -- already reserved for this ref
  end if;
  select count(*) into v_used from public.usage_ledger
    where user_id = v_user and month = v_month and meter = p_meter and not refunded;
  if v_used >= v_limit then
    raise exception 'quota_exceeded';
  end if;
  insert into public.usage_ledger (user_id, month, meter, ref)
    values (v_user, v_month, p_meter, p_ref)
    on conflict (user_id, ref, meter) do update set refunded = false, created_at = now();
end;
$$;
