-- Phase 2, PR 3: polls in the group chat (ADR 0026).
-- Any member asks a question with 2 to 6 options (text or real places); members
-- vote until it closes. A poll can be about a plan stop ("Ask the group"), with
-- keep / swap / drop options. Polls never change the plan: the owner applies a
-- result as a normal AI edit, behind the cost sheet.
-- Writes go through functions only; members can read everything in their trips.

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  question text not null check (char_length(btrim(question)) between 1 and 140),
  multi boolean not null default false,
  closes_at timestamptz not null,
  closed_at timestamptz,
  -- "Ask the group" polls point at the plan stop they are about.
  stop_id text,
  created_at timestamptz not null default now(),
  check (closes_at > created_at and closes_at <= created_at + interval '7 days')
);
create index polls_trip_idx on public.polls (trip_id, created_at desc);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  position smallint not null,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  place jsonb,                          -- a real place (Place Zod schema), or null for a text option
  action text check (action in ('keep', 'replace', 'remove')),
  unique (poll_id, position)
);

-- One row per voter per poll; an empty array means they took their vote back.
-- (Updates rather than deletes, so Realtime can deliver every change with its trip_id.)
create table public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  trip_id uuid not null references public.trips (id) on delete cascade,
  option_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
create index poll_votes_trip_idx on public.poll_votes (trip_id);

-- Polls appear in the chat as a message.
alter table public.trip_messages add column poll_id uuid references public.polls (id) on delete cascade;
alter table public.trip_messages drop constraint trip_messages_kind_check;
alter table public.trip_messages add constraint trip_messages_kind_check check (kind in ('text', 'place', 'system', 'poll'));
alter table public.trip_messages add constraint trip_messages_poll_check check (kind <> 'poll' or poll_id is not null);

-- Creates a poll and its chat message. p_options: [{"label": "...", "place": {...} | null, "action": "keep" | null}, ...]
create or replace function public.create_poll(
  p_trip uuid, p_question text, p_options jsonb, p_multi boolean, p_closes_at timestamptz, p_stop_id text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_poll uuid;
  v_count integer := jsonb_array_length(coalesce(p_options, '[]'::jsonb));
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  if not public.is_trip_member(p_trip) then raise exception 'not_a_member'; end if;
  if v_count < 2 or v_count > 6 then raise exception 'poll_options'; end if;
  insert into public.polls (trip_id, created_by, question, multi, closes_at, stop_id)
    values (p_trip, v_user, btrim(p_question), coalesce(p_multi, false), p_closes_at, p_stop_id)
    returning id into v_poll;
  insert into public.poll_options (poll_id, position, label, place, action)
    select v_poll, (o.ordinality - 1)::smallint, btrim(o.value ->> 'label'),
           nullif(o.value -> 'place', 'null'::jsonb), o.value ->> 'action'
    from jsonb_array_elements(p_options) with ordinality o;
  insert into public.trip_messages (trip_id, author_id, kind, poll_id) values (p_trip, v_user, 'poll', v_poll);
  return v_poll;
end;
$$;

-- Sets the caller's vote (replacing any earlier one). An empty array takes it back.
create or replace function public.cast_vote(p_poll uuid, p_option_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_poll public.polls;
  v_ids uuid[] := array(select distinct unnest(coalesce(p_option_ids, '{}')));
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  select * into v_poll from public.polls where id = p_poll;
  if v_poll.id is null or not public.is_trip_member(v_poll.trip_id) then raise exception 'poll_not_found'; end if;
  if v_poll.closed_at is not null or v_poll.closes_at <= now() then raise exception 'poll_closed'; end if;
  if not v_poll.multi and cardinality(v_ids) > 1 then raise exception 'one_choice'; end if;
  if exists (select 1 from unnest(v_ids) id where id not in (select o.id from public.poll_options o where o.poll_id = p_poll)) then
    raise exception 'poll_options';
  end if;
  insert into public.poll_votes (poll_id, user_id, trip_id, option_ids)
    values (p_poll, v_user, v_poll.trip_id, v_ids)
    on conflict (poll_id, user_id) do update set option_ids = excluded.option_ids, updated_at = now();
end;
$$;

-- Ends a poll early. The person who asked, or the trip's owner.
create or replace function public.close_poll(p_poll uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  update public.polls p set closed_at = now()
    where p.id = p_poll and p.closed_at is null
      and (p.created_by = v_user or exists (select 1 from public.trips t where t.id = p.trip_id and t.owner_id = v_user));
  if not found and not exists (select 1 from public.polls where id = p_poll and closed_at is not null and public.is_trip_member(trip_id)) then
    raise exception 'poll_not_found';
  end if;
end;
$$;

-- Row-level security: members read; all writes go through the functions above. ------

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

create policy "members read polls" on public.polls for select to authenticated
  using ((select public.is_trip_member(trip_id)));
create policy "members read poll options" on public.poll_options for select to authenticated
  using (exists (select 1 from public.polls p where p.id = poll_id and public.is_trip_member(p.trip_id)));
create policy "members read votes" on public.poll_votes for select to authenticated
  using ((select public.is_trip_member(trip_id)));

do $$
declare t text;
begin
  foreach t in array array['polls', 'poll_options', 'poll_votes'] loop
    execute format(
      'create policy "no anonymous accounts" on public.%I as restrictive for all to authenticated
         using ((select public.is_full_account())) with check ((select public.is_full_account()))', t);
  end loop;
end $$;

grant select on public.polls, public.poll_options, public.poll_votes to authenticated;
grant select, insert, update, delete on public.polls, public.poll_options, public.poll_votes to service_role;

revoke execute on function
  public.create_poll(uuid, text, jsonb, boolean, timestamptz, text), public.cast_vote(uuid, uuid[]), public.close_poll(uuid)
  from public, anon;
grant execute on function
  public.create_poll(uuid, text, jsonb, boolean, timestamptz, text), public.cast_vote(uuid, uuid[]), public.close_poll(uuid)
  to authenticated, service_role;

-- Realtime: live vote counts and closing.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.polls, public.poll_votes;
  end if;
end $$;
