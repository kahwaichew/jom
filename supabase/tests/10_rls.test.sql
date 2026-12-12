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

-- 3. Signed-out visitors (anon) see no trips.
set role anon;
do $$ begin
  if (select count(*) from public.trips) <> 0 then raise exception 'anon can see trips'; end if;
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
  update public.usage_ledger set refunded = true where ref = 'trip-3';
  if found then raise exception 'user refunded their own usage'; end if;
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

\echo 'All RLS tests passed'
