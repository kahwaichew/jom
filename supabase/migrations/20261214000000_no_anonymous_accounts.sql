-- Jom has no guest accounts (ADR 0010): people sign in with Google or an email link.
-- "Allow anonymous sign-ins" stays off in the Supabase dashboard. These restrictive
-- policies are a second lock: even if that switch were turned on by mistake, an
-- anonymous token could not read or write any Jom data or use the free quota.

create or replace function public.is_full_account() returns boolean
language sql stable set search_path = '' as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

do $$
declare t text;
begin
  foreach t in array array['trips', 'places', 'sources', 'saved_items', 'usage_ledger', 'booking_clicks'] loop
    execute format(
      'create policy "no anonymous accounts" on public.%I as restrictive for all to authenticated
         using ((select public.is_full_account())) with check ((select public.is_full_account()))', t);
  end loop;
end $$;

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
  if v_user is null or not public.is_full_account() then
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
