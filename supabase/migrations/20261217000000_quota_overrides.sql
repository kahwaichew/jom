-- Per-user monthly limits, for test and staff accounts (and later, paid tiers).
-- Also closes a gap: reserve_usage used to trust the limit the caller passed in,
-- so a signed-in user could call it with a huge limit. Limits now come from the
-- database only; the p_limit argument is kept for compatibility and ignored.
create table public.quota_overrides (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plans integer not null check (plans >= 0),
  ai_edits integer not null check (ai_edits >= 0),
  note text,
  created_at timestamptz not null default now()
);
alter table public.quota_overrides enable row level security;
-- People may see their own limits (the app shows them); only the server or the
-- SQL Editor may set them.
create policy "read own limits" on public.quota_overrides for select to authenticated
  using (user_id = (select auth.uid()));
create policy "no anonymous accounts" on public.quota_overrides as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));
grant select on public.quota_overrides to authenticated;
grant select, insert, update, delete on public.quota_overrides to service_role;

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
  -- Free tier: 3 plans and 20 AI edits a month, unless an override says otherwise.
  select case p_meter when 'plans' then o.plans when 'ai_edits' then o.ai_edits end into v_limit
    from public.quota_overrides o where o.user_id = v_user;
  v_limit := coalesce(v_limit, case p_meter when 'plans' then 3 when 'ai_edits' then 20 else 0 end);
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
