-- Row-level security and quota tests. Each block raises on failure.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');

create function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- 1. An owner can create and read their trip.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.trips (id, owner_id, status, preferences)
  values ('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000a', 'generating', '{"city":"Tokyo"}');
do $$ begin
  if (select count(*) from public.trips) <> 1 then raise exception 'owner cannot see own trip'; end if;
end $$;
reset role;

-- 2. Another user sees nothing, cannot update it, and cannot create a trip for someone else.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  if (select count(*) from public.trips) <> 0 then raise exception 'user B can see user A''s trip'; end if;
  update public.trips set status = 'failed' where id = '11111111-1111-1111-1111-111111111111';
  if found then raise exception 'user B updated user A''s trip'; end if;
  begin
    insert into public.trips (owner_id, preferences) values ('00000000-0000-0000-0000-00000000000a', '{}');
    raise exception 'user B created a trip owned by user A';
  exception when insufficient_privilege then null; -- expected: RLS check failed
  end;
end $$;
reset role;

-- 3. Signed-out visitors (anon) cannot query trips at all (no grant), and cannot reserve quota.
set role anon;
do $$ begin
  begin
    perform count(*) from public.trips;
    raise exception 'anon can query trips';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.reserve_usage('plans', 'anon-ref', 3);
    raise exception 'anon can call reserve_usage';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from public.country_providers) < 0 then raise exception 'unreachable'; end if; -- anon may read providers
end $$;
reset role;

-- 4. Quota: three free plans, the fourth is refused, a refund frees one.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.reserve_usage('plans', 'trip-1', 3);
select public.reserve_usage('plans', 'trip-2', 3);
select public.reserve_usage('plans', 'trip-3', 3);
select public.reserve_usage('plans', 'trip-3', 3); -- same ref again is a no-op, not a second charge
do $$ begin
  begin
    perform public.reserve_usage('plans', 'trip-4', 3);
    raise exception 'fourth plan was allowed';
  exception when others then
    if sqlerrm <> 'quota_exceeded' then raise; end if;
  end;
end $$;

-- 5. Users cannot write the ledger directly (no refunds by hand).
do $$ begin
  begin
    update public.usage_ledger set refunded = true where ref = 'trip-3';
    if found then raise exception 'user refunded their own usage'; end if;
  exception when insufficient_privilege then null; -- no update grant at all
  end;
  begin
    insert into public.usage_ledger (user_id, month, meter, ref) values ('00000000-0000-0000-0000-00000000000a', '2026-12', 'plans', 'x');
    raise exception 'user inserted a ledger row';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 6. The server (service role) refunds a failed plan; then the user can plan again.
set role service_role;
update public.usage_ledger set refunded = true where ref = 'trip-3';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.reserve_usage('plans', 'trip-4', 3);
do $$ begin
  if (select count(*) from public.usage_ledger where not refunded) <> 3 then raise exception 'refund did not free a plan'; end if;
end $$;
reset role;

-- 7. User B's ledger is separate and invisible to A.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select public.reserve_usage('plans', 'b-trip-1', 3);
do $$ begin
  if (select count(*) from public.usage_ledger) <> 1 then raise exception 'user B sees other users'' usage'; end if;
end $$;
reset role;

-- 8. Signed-in users can read the shared place cache but not write it.
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  perform * from public.places;
  begin
    insert into public.places (provider, provider_place_id, name, category, lat, lng) values ('google', 'x', 'X', 'sight', 0, 0);
    raise exception 'user wrote to the place cache';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

set role service_role;
insert into public.places (provider, provider_place_id, name, category, lat, lng) values ('google', 'cached', 'Cached', 'sight', 0, 0);
reset role;

-- 9. An anonymous Supabase token (if anonymous sign-ins were ever switched on) gets nothing.
insert into auth.users (id, email, is_anonymous) values ('00000000-0000-0000-0000-00000000000c', null, true);
select set_config('request.jwt.claim.sub', '', false);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated","is_anonymous":true}', false);
set role authenticated;
do $$ begin
  if auth.uid() <> '00000000-0000-0000-0000-00000000000c' then raise exception 'test setup: wrong uid'; end if;
  begin
    insert into public.trips (owner_id, preferences) values ('00000000-0000-0000-0000-00000000000c', '{}');
    raise exception 'anonymous account created a trip';
  exception when insufficient_privilege then null;
  end;
  if exists (select 1 from public.places) then raise exception 'anonymous account read the place cache'; end if;
  begin
    perform public.reserve_usage('plans', 'anon-trip', 3);
    raise exception 'anonymous account reserved a plan';
  exception when others then
    if sqlerrm <> 'not_authenticated' then raise; end if;
  end;
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

-- 10. A normal account with is_anonymous=false in its token still works.
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","is_anonymous":false}', false);
set role authenticated;
do $$ begin
  if (select count(*) from public.trips) <> 1 then raise exception 'full account lost access to its trip'; end if;
end $$;
reset role;
select set_config('request.jwt.claims', '', false);

\echo 'All RLS tests passed'
