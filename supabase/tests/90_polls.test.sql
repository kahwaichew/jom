-- Polls: members ask and vote, one choice unless multi, closed means closed, outsiders see nothing.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner@example.com', '{"full_name":"Chew"}'),
  ('00000000-0000-0000-0000-0000000000d2', 'mei@example.com', '{"full_name":"Mei"}'),
  ('00000000-0000-0000-0000-0000000000d3', 'outsider@example.com', '{}')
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

select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into public.trips (id, owner_id, status, preferences) values
  ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-0000000000d1', 'ready', '{"city":"Tokyo","startDate":"2027-04-01","days":4}');
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('99999999-9999-9999-9999-999999999999', 'tok_dddddddddddddddddddddddd', '00000000-0000-0000-0000-0000000000d1', now() + interval '1 day');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select public.join_trip('tok_dddddddddddddddddddddddd');

-- 1. A member asks; the poll shows in the chat.
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
insert into ids select 'dinner', public.create_poll('99999999-9999-9999-9999-999999999999', 'Dinner on Day 2?',
  '[{"label":"Ichiran","place":{"name":"Ichiran"}},{"label":"Sushi Dai","place":{"name":"Sushi Dai"}}]', false, now() + interval '6 hours');
do $$ begin
  if not exists (select 1 from public.trip_messages where kind = 'poll' and poll_id = (select id from ids where name = 'dinner')) then raise exception 'no poll message'; end if;
  if (select count(*) from public.poll_options where poll_id = (select id from ids where name = 'dinner')) <> 2 then raise exception 'options missing'; end if;
end $$;
select pg_temp.expect_error($q$select public.create_poll('99999999-9999-9999-9999-999999999999', 'One?', '[{"label":"only"}]', false, now() + interval '1 hour')$q$, 'poll_options');
select pg_temp.expect_error($q$select public.create_poll('99999999-9999-9999-9999-999999999999', 'Forever?', '[{"label":"a"},{"label":"b"}]', false, now() + interval '30 days')$q$,
  'new row for relation "polls" violates check constraint "polls_check"');

-- 2. One choice: voting again replaces it; two at once is refused; an empty vote takes it back.
select public.cast_vote((select id from ids where name = 'dinner'), array[(select o.id from public.poll_options o where o.label = 'Ichiran')]);
select public.cast_vote((select id from ids where name = 'dinner'), array[(select o.id from public.poll_options o where o.label = 'Sushi Dai')]);
do $$ begin
  if (select cardinality(option_ids) from public.poll_votes where user_id = '00000000-0000-0000-0000-0000000000d2') <> 1 then raise exception 'vote not replaced'; end if;
end $$;
select pg_temp.expect_error($q$select public.cast_vote((select id from ids where name = 'dinner'), array(select id from public.poll_options))$q$, 'one_choice');
select pg_temp.expect_error($q$select public.cast_vote((select id from ids where name = 'dinner'), array[gen_random_uuid()])$q$, 'poll_options');
select public.cast_vote((select id from ids where name = 'dinner'), '{}');
-- Members can't write the tables directly.
do $$ begin
  begin
    insert into public.poll_votes (poll_id, user_id, trip_id, option_ids) values ((select id from ids where name = 'dinner'), '00000000-0000-0000-0000-0000000000d1', '99999999-9999-9999-9999-999999999999', '{}');
    raise exception 'wrote a vote directly';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Only the asker or the owner closes; Mei asked, so she can.
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d1');
insert into ids select 'stop', public.create_poll('99999999-9999-9999-9999-999999999999', 'Keep Tsukiji on Day 1?',
  '[{"label":"Keep it","action":"keep"},{"label":"Swap it","action":"replace"},{"label":"Drop it","action":"remove"}]', false, now() + interval '1 day', 's-1-2');
select public.cast_vote((select id from ids where name = 'dinner'), array[(select o.id from public.poll_options o where o.label = 'Ichiran')]);
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d2');
select pg_temp.expect_error($q$select public.close_poll((select id from ids where name = 'stop'))$q$, 'poll_not_found');
select public.close_poll((select id from ids where name = 'dinner'));
select pg_temp.expect_error($q$select public.cast_vote((select id from ids where name = 'dinner'), '{}')$q$, 'poll_closed');
do $$ begin
  if (select stop_id from public.polls where id = (select id from ids where name = 'stop')) <> 's-1-2' then raise exception 'stop id lost'; end if;
  if (select action from public.poll_options where label = 'Drop it') <> 'remove' then raise exception 'action lost'; end if;
end $$;
reset role;

-- 3. Outsiders see nothing and can't vote or ask.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000d3');
do $$ begin
  if exists (select 1 from public.polls) or exists (select 1 from public.poll_options) or exists (select 1 from public.poll_votes) then raise exception 'outsider reads polls'; end if;
end $$;
select pg_temp.expect_error($q$select public.cast_vote((select id from ids where name = 'stop'), '{}')$q$, 'poll_not_found');
select pg_temp.expect_error($q$select public.create_poll('99999999-9999-9999-9999-999999999999', 'Hi?', '[{"label":"a"},{"label":"b"}]', false, now() + interval '1 hour')$q$, 'not_a_member');
reset role;

-- Migration 20270101: more time and move are allowed actions; anything else still isn't.
do $$
begin
  insert into public.poll_options (poll_id, position, label, action)
    select id, 10, 'More time', 'more_time' from public.polls limit 1;
  if not found then raise exception 'no poll to test with'; end if;
  insert into public.poll_options (poll_id, position, label, action)
    select id, 11, 'Move', 'move' from public.polls limit 1;
  if not found then raise exception 'no poll to test with'; end if;
  begin
    insert into public.poll_options (poll_id, position, label, action)
      select id, 12, 'Bad', 'teleport' from public.polls limit 1;
    raise exception 'bad action accepted';
  exception when check_violation then null;
  end;
  raise notice 'Poll stop action tests passed';
end $$;

-- 4. Deleting the trip removes polls, options and votes.
delete from public.trips where id = '99999999-9999-9999-9999-999999999999';
do $$ begin
  if exists (select 1 from public.polls) or exists (select 1 from public.poll_votes) then raise exception 'polls left behind'; end if;
end $$;
do $$ begin raise notice 'All poll tests passed'; end $$;

