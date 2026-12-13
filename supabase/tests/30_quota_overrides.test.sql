-- Limits come from the database, never from the caller; test accounts get overrides.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'c@example.com'),
  ('00000000-0000-0000-0000-0000000000d1', 'tester@example.com')
  on conflict do nothing;
insert into public.quota_overrides (user_id, plans, ai_edits, note)
  values ('00000000-0000-0000-0000-0000000000d1', 1000, 1000, 'test account');

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- 1. A normal user cannot raise their own limit by passing a bigger p_limit.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.reserve_usage('plans', 'c-1', 999);
select public.reserve_usage('plans', 'c-2', 999);
select public.reserve_usage('plans', 'c-3', 999);
do $$ begin
  begin
    perform public.reserve_usage('plans', 'c-4', 999);
    raise exception 'caller-supplied limit was trusted';
  exception when others then
    if sqlerrm <> 'quota_exceeded' then raise; end if;
  end;
  if (select count(*) from public.quota_overrides) <> 0 then raise exception 'user can see another user''s limits'; end if;
  begin
    insert into public.quota_overrides (user_id, plans, ai_edits) values ('00000000-0000-0000-0000-0000000000c1', 1000, 1000);
    raise exception 'user gave themselves a quota override';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 2. A test account with an override plans past the free limit and can read its limits.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
do $$ begin
  for i in 1..5 loop perform public.reserve_usage('plans', 'd-' || i, 3); end loop;
  if (select plans from public.quota_overrides) <> 1000 then raise exception 'tester cannot read own limits'; end if;
end $$;
reset role;

-- 3. Deleting a trip keeps its plan counted (no refund by deleting), and only the owner can delete.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.trips (id, owner_id, status, preferences)
  values ('33333333-3333-3333-3333-333333333333', '00000000-0000-0000-0000-0000000000c1', 'ready', '{}');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
delete from public.trips where id = '33333333-3333-3333-3333-333333333333';
reset role;
do $$ begin
  if not exists (select 1 from public.trips where id = '33333333-3333-3333-3333-333333333333') then raise exception 'another user deleted the trip'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
delete from public.trips where id = '33333333-3333-3333-3333-333333333333';
do $$ begin
  if exists (select 1 from public.trips where id = '33333333-3333-3333-3333-333333333333') then raise exception 'owner could not delete the trip'; end if;
  if (select count(*) from public.usage_ledger where not refunded and meter = 'plans') <> 3 then raise exception 'deleting changed the plan count'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

\echo 'All quota override tests passed'
