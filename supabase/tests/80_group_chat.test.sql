-- Group chat: members talk, outsiders see nothing, authors only delete, unread counts.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000c1', 'owner@example.com', '{"full_name":"Chew"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'mei@example.com', '{"full_name":"Mei"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'outsider@example.com', '{}')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
insert into public.trips (id, owner_id, status, preferences) values
  ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c1', 'ready', '{"city":"Seoul","startDate":"2027-05-02","days":3}');
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('88888888-8888-8888-8888-888888888888', 'tok_cccccccccccccccccccccccc', '00000000-0000-0000-0000-0000000000c1', now() + interval '1 day');
insert into public.trip_messages (trip_id, author_id, kind, body)
  values ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c1', 'text', 'hi all');
reset role;

-- 1. Joining posts a system line; the new member reads the chat and posts.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2');
select public.join_trip('tok_cccccccccccccccccccccccc');
do $$ begin
  if not exists (select 1 from public.trip_messages where kind = 'system' and body = 'Mei joined the trip') then raise exception 'no join line'; end if;
  if (select count(*) from public.trip_messages) <> 2 then raise exception 'member cannot read chat'; end if;
end $$;
insert into public.trip_messages (trip_id, author_id, kind, place)
  values ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c2', 'place', '{"name":"Gwangjang Market"}');
-- Can't post as someone else, or post system lines.
do $$ begin
  begin
    insert into public.trip_messages (trip_id, author_id, kind, body) values ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c1', 'text', 'fake');
    raise exception 'posted as someone else';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.trip_messages (trip_id, author_id, kind, body) values ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c2', 'system', 'Chew left');
    raise exception 'posted a system line';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Can't edit others' messages, can't edit own text, only delete.
update public.trip_messages set deleted_at = now() where body = 'hi all';
do $$ begin
  begin
    update public.trip_messages set body = 'edited' where kind = 'place';
    raise exception 'edited a message';
  exception when insufficient_privilege then null;
  end;
end $$;
update public.trip_messages set deleted_at = now() where kind = 'place';
reset role;
do $$ begin
  if (select deleted_at from public.trip_messages where body = 'hi all') is not null then raise exception 'deleted someone else''s message'; end if;
  if (select place from public.trip_messages where kind = 'place') is not null then raise exception 'deleted place not wiped'; end if;
end $$;

-- 2. Outsiders see nothing and can't post.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c3');
do $$ begin
  if exists (select 1 from public.trip_messages) then raise exception 'outsider reads chat'; end if;
  begin
    insert into public.trip_messages (trip_id, author_id, kind, body) values ('88888888-8888-8888-8888-888888888888', '00000000-0000-0000-0000-0000000000c3', 'text', 'hello?');
    raise exception 'outsider posted';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- 3. Unread counts: others' messages after my last visit; marking read clears them.
update public.trip_members set last_read_at = now() - interval '1 hour' where user_id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
do $$ begin
  -- Mei's join line counts; her deleted place card doesn't; Chew's own message doesn't.
  if (select unread from public.unread_chat_counts() where trip_id = '88888888-8888-8888-8888-888888888888') <> 1 then raise exception 'wrong unread count: %', (select unread from public.unread_chat_counts()); end if;
end $$;
update public.trip_members set last_read_at = now() where trip_id = '88888888-8888-8888-8888-888888888888' and user_id = '00000000-0000-0000-0000-0000000000c1';
do $$ begin
  if exists (select 1 from public.unread_chat_counts()) then raise exception 'unread not cleared'; end if;
end $$;
-- Only your own read marker, only that column.
update public.trip_members set last_read_at = now() - interval '9 hours' where user_id = '00000000-0000-0000-0000-0000000000c2';
do $$ begin
  begin
    update public.trip_members set role = 'owner' where user_id = '00000000-0000-0000-0000-0000000000c1';
    raise exception 'changed a role';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
do $$ begin
  if (select last_read_at from public.trip_members where user_id = '00000000-0000-0000-0000-0000000000c2') < now() - interval '5 hours' then raise exception 'moved someone else''s read marker'; end if;
end $$;

-- 4. Removing a member posts a line; deleting the trip removes the chat without errors.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
delete from public.trip_members where user_id = '00000000-0000-0000-0000-0000000000c2';
reset role;
do $$ begin
  if not exists (select 1 from public.trip_messages where body = 'Mei is no longer in the trip') then raise exception 'no leave line'; end if;
end $$;
select public.join_trip('tok_cccccccccccccccccccccccc') from (select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2')) s;
reset role;
delete from public.trips where id = '88888888-8888-8888-8888-888888888888';
do $$ begin
  if exists (select 1 from public.trip_messages where trip_id = '88888888-8888-8888-8888-888888888888') then raise exception 'chat left behind'; end if;
end $$;
do $$ begin raise notice 'All group chat tests passed'; end $$;
