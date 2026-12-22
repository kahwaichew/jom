-- Trip groups: invite links, joining, who can read what, leaving and removing.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@example.com', '{"full_name":"Chew Tan"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'mei@example.com', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'outsider@example.com', '{}')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

create or replace function pg_temp.expect_error(sql text, code text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm <> code then raise exception 'expected %, got %', code, sqlerrm; end if;
    return;
  end;
  raise exception 'expected %, but it worked: %', code, sql;
end $$;

-- 1. Profiles are created from the sign-in name, or the part of the email before @.
do $$ begin
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') <> 'Chew Tan' then raise exception 'google name not used'; end if;
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a2') <> 'mei' then raise exception 'email name not used'; end if;
end $$;

-- 2. Creating a trip makes its owner the first member.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.trips (id, owner_id, status, preferences, plan)
  values ('77777777-7777-7777-7777-777777777777', '00000000-0000-0000-0000-0000000000a1', 'ready',
          '{"city":"Shanghai","startDate":"2027-03-14","days":5}', '{"title":"Shanghai, 5 days"}');
do $$ begin
  if (select role from public.trip_members where trip_id = '77777777-7777-7777-7777-777777777777') <> 'owner' then raise exception 'owner not added as member'; end if;
end $$;
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('77777777-7777-7777-7777-777777777777', 'tok_aaaaaaaaaaaaaaaaaaaaaaaa', '00000000-0000-0000-0000-0000000000a1', now() + interval '14 days');
-- Links can't live longer than 30 days.
select pg_temp.expect_error($q$update public.trip_invites set expires_at = now() + interval '60 days'$q$,
  'new row for relation "trip_invites" violates check constraint "trip_invites_check"');
reset role;

-- 3. An outsider can't see the trip, its members, the owner's name or the link.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  if exists (select 1 from public.trips where id = '77777777-7777-7777-7777-777777777777') then raise exception 'outsider reads trip'; end if;
  if exists (select 1 from public.trip_members) then raise exception 'outsider reads members'; end if;
  if exists (select 1 from public.trip_invites) then raise exception 'outsider reads invite'; end if;
  if exists (select 1 from public.profiles where id <> '00000000-0000-0000-0000-0000000000a3') then raise exception 'outsider reads names'; end if;
  -- Nor make an invite for someone else's trip.
  begin
    insert into public.trip_invites (trip_id, token, created_by, expires_at)
      values ('77777777-7777-7777-7777-777777777777', 'tok_bbbbbbbbbbbbbbbbbbbbbbbb', '00000000-0000-0000-0000-0000000000a3', now() + interval '1 day');
    raise exception 'outsider made an invite';
  exception when insufficient_privilege then null;
  end;
end $$;
-- A wrong token says so.
select pg_temp.expect_error($q$select public.join_trip('tok_nope_nope_nope_nope_nope')$q$, 'invite_invalid');
reset role;

-- 4. With the link, the preview shows names, not emails, and joining works once.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
do $$
declare r record;
begin
  select * into r from public.invite_preview('tok_aaaaaaaaaaaaaaaaaaaaaaaa');
  if r.status <> 'ok' or r.owner_name <> 'Chew Tan' or r.member_count <> 1 or r.title <> 'Shanghai, 5 days' then
    raise exception 'bad preview %', r;
  end if;
  if public.join_trip('tok_aaaaaaaaaaaaaaaaaaaaaaaa') <> '77777777-7777-7777-7777-777777777777' then raise exception 'join returned wrong trip'; end if;
  perform public.join_trip('tok_aaaaaaaaaaaaaaaaaaaaaaaa'); -- again: no error, no duplicate
  if (select status from public.invite_preview('tok_aaaaaaaaaaaaaaaaaaaaaaaa')) <> 'member' then raise exception 'preview should say member'; end if;
  -- Members read the trip and their mates' names...
  if not exists (select 1 from public.trips where id = '77777777-7777-7777-7777-777777777777') then raise exception 'member cannot read trip'; end if;
  if (select count(*) from public.trip_members) <> 2 then raise exception 'member cannot list members'; end if;
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') <> 'Chew Tan' then raise exception 'member cannot read owner name'; end if;
  -- ...but not the link, and they can't change the plan or delete the trip.
  if exists (select 1 from public.trip_invites) then raise exception 'member reads invite'; end if;
  update public.trips set plan = '{"title":"hacked"}' where id = '77777777-7777-7777-7777-777777777777';
  delete from public.trips where id = '77777777-7777-7777-7777-777777777777';
end $$;
-- Nor rename someone else.
update public.profiles set display_name = 'x' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set display_name = 'Mei Lin' where id = '00000000-0000-0000-0000-0000000000a2';
-- Nor remove the owner.
delete from public.trip_members where user_id = '00000000-0000-0000-0000-0000000000a1';
reset role;
do $$ begin
  if (select plan ->> 'title' from public.trips where id = '77777777-7777-7777-7777-777777777777') <> 'Shanghai, 5 days' then raise exception 'member changed the plan'; end if;
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a1') <> 'Chew Tan' then raise exception 'member renamed owner'; end if;
  if (select display_name from public.profiles where id = '00000000-0000-0000-0000-0000000000a2') <> 'Mei Lin' then raise exception 'rename failed'; end if;
  if (select count(*) from public.trip_members where trip_id = '77777777-7777-7777-7777-777777777777') <> 2 then raise exception 'owner removed'; end if;
end $$;

-- 5. The member leaves; the link still works for them to come back; the owner removes them.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
delete from public.trip_members where user_id = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if exists (select 1 from public.trips where id = '77777777-7777-7777-7777-777777777777') then raise exception 'left member still reads trip'; end if;
end $$;
select public.join_trip('tok_aaaaaaaaaaaaaaaaaaaaaaaa');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
delete from public.trip_members where user_id = '00000000-0000-0000-0000-0000000000a2';
do $$ begin
  if (select count(*) from public.trip_members where trip_id = '77777777-7777-7777-7777-777777777777') <> 1 then raise exception 'owner could not remove member'; end if;
end $$;
-- 6. Expired links stop new people joining.
update public.trip_invites set created_at = now() - interval '20 days', expires_at = now() - interval '1 day';
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error($q$select public.join_trip('tok_aaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'invite_expired');
reset role;

-- 7. A full trip says so (cap is 8 including the owner).
update public.trip_invites set created_at = now(), expires_at = now() + interval '1 day';
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'p' || i || '@example.com' from generate_series(1, 7) i;
insert into public.trip_members (trip_id, user_id) select '77777777-7777-7777-7777-777777777777', ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 7) i;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
do $$ begin
  if (select status from public.invite_preview('tok_aaaaaaaaaaaaaaaaaaaaaaaa')) <> 'full' then raise exception 'preview should say full'; end if;
end $$;
select pg_temp.expect_error($q$select public.join_trip('tok_aaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'trip_full');
reset role;

-- 8. Deleting the trip takes members and the link with it.
delete from public.trips where id = '77777777-7777-7777-7777-777777777777';
do $$ begin
  if exists (select 1 from public.trip_members where trip_id = '77777777-7777-7777-7777-777777777777') then raise exception 'members left behind'; end if;
  if exists (select 1 from public.trip_invites where trip_id = '77777777-7777-7777-7777-777777777777') then raise exception 'invite left behind'; end if;
end $$;
do $$ begin raise notice 'All group tests passed'; end $$;
