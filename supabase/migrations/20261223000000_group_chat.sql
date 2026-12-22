-- Phase 2, PR 2: group chat per trip (ADR 0025).
-- Members post text and shared place cards; Jom posts system lines (joined, left).
-- New messages reach open chats through Supabase Realtime, which applies the
-- same select policy, so only members receive them.

create table public.trip_messages (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  -- Null for system lines, and for authors who deleted their account ("Former member").
  author_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('text', 'place', 'system')),
  body text not null default '' check (char_length(body) <= 2000),
  place jsonb,                          -- validated by the Place Zod schema
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (kind <> 'place' or place is not null or deleted_at is not null),
  check (kind <> 'text' or char_length(btrim(body)) > 0 or deleted_at is not null)
);
create index trip_messages_trip_idx on public.trip_messages (trip_id, created_at desc);

-- Unread counts: each member's last visit to the chat.
alter table public.trip_members add column last_read_at timestamptz not null default now();

-- Authors can only delete (soft): the text and place are wiped, nothing else changes.
create or replace function public.trip_messages_only_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.deleted_at is null or old.deleted_at is not null then
    raise exception 'messages can only be deleted';
  end if;
  new.id := old.id; new.trip_id := old.trip_id; new.author_id := old.author_id;
  new.kind := old.kind; new.created_at := old.created_at;
  new.body := ''; new.place := null; new.deleted_at := now();
  return new;
end;
$$;
create trigger trip_messages_only_delete before update on public.trip_messages
  for each row execute function public.trip_messages_only_delete();

-- System lines when people join or leave.
create or replace function public.post_member_system_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  if tg_op = 'INSERT' and new.role = 'member' then
    select display_name into v_name from public.profiles where id = new.user_id;
    insert into public.trip_messages (trip_id, kind, body)
      values (new.trip_id, 'system', coalesce(v_name, 'Someone') || ' joined the trip');
  elsif tg_op = 'DELETE' and old.role = 'member'
        and exists (select 1 from public.trips where id = old.trip_id) then
    select display_name into v_name from public.profiles where id = old.user_id;
    insert into public.trip_messages (trip_id, kind, body)
      values (old.trip_id, 'system', coalesce(v_name, 'Someone') || ' is no longer in the trip');
  end if;
  return null;
end;
$$;
create trigger trip_members_system_messages after insert or delete on public.trip_members
  for each row execute function public.post_member_system_message();

-- Unread chat messages per trip for the signed-in user (others' messages since their last visit).
create or replace function public.unread_chat_counts()
returns table (trip_id uuid, unread integer)
language sql stable security definer set search_path = '' as $$
  select m.trip_id, count(msg.id)::integer
  from public.trip_members m
  join public.trip_messages msg
    on msg.trip_id = m.trip_id and msg.created_at > m.last_read_at
   and msg.deleted_at is null and msg.author_id is distinct from m.user_id
  where m.user_id = (select auth.uid())
  group by m.trip_id
$$;

-- Row-level security -----------------------------------------------------------

alter table public.trip_messages enable row level security;

create policy "members read the chat" on public.trip_messages for select to authenticated
  using ((select public.is_trip_member(trip_id)));
create policy "members post as themselves" on public.trip_messages for insert to authenticated
  with check (
    author_id = (select auth.uid()) and kind in ('text', 'place') and deleted_at is null
    and (select public.is_trip_member(trip_id))
  );
create policy "authors delete their messages" on public.trip_messages for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "no anonymous accounts" on public.trip_messages as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));

create policy "members mark the chat read" on public.trip_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Grants -----------------------------------------------------------------------------

grant select, insert on public.trip_messages to authenticated;
grant update (deleted_at) on public.trip_messages to authenticated;
grant update (last_read_at) on public.trip_members to authenticated;
grant select, insert, update, delete on public.trip_messages to service_role;

revoke execute on function public.unread_chat_counts(), public.post_member_system_message(), public.trip_messages_only_delete() from public, anon;
grant execute on function public.unread_chat_counts() to authenticated, service_role;

-- Realtime: stream new rows to members (skipped where the publication doesn't exist, as in the SQL tests).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.trip_messages;
  end if;
end $$;
