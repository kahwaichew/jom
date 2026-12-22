-- Phase 2, PR 1: trip groups (ADR 0024).
-- Friends join a trip from an invite link. Members can read the trip (plan, map,
-- stays); only the owner changes it (Chew's call, Dec 22). Chat and polls arrive
-- in later migrations and hang off trip_members.
--
-- Limits live in one place each so they are easy to change:
--   people per trip   -> public.trip_member_cap() below (owner included)
--   invite link life  -> INVITE_DAYS in src/lib/groups/limits.ts, capped at 30 days here

-- Display names ---------------------------------------------------------------
-- Co-members see each other's name, never each other's email. Filled from the
-- Google name (or the part of the email before @) and editable on the Me page.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  updated_at timestamptz not null default now()
);

create or replace function public.default_display_name(p_meta jsonb, p_email text) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(
    nullif(btrim(p_meta ->> 'full_name'), ''),
    nullif(btrim(p_meta ->> 'name'), ''),
    nullif(split_part(coalesce(p_email, ''), '@', 1), ''),
    'Traveller'
  ), 40)
$$;

create or replace function public.create_profile_for_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
    values (new.id, public.default_display_name(new.raw_user_meta_data, new.email))
    on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created_profile
  after insert on auth.users for each row execute function public.create_profile_for_new_user();

insert into public.profiles (id, display_name)
  select u.id, public.default_display_name(u.raw_user_meta_data, u.email) from auth.users u
  on conflict (id) do nothing;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- Members -----------------------------------------------------------------------

create table public.trip_members (
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index trip_members_user_idx on public.trip_members (user_id, joined_at desc);
-- One owner per trip.
create unique index trip_members_one_owner on public.trip_members (trip_id) where role = 'owner';

-- Every trip's owner is its first member.
create or replace function public.add_trip_owner_member() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.trip_members (trip_id, user_id, role)
    values (new.id, new.owner_id, 'owner')
    on conflict (trip_id, user_id) do nothing;
  return new;
end;
$$;
create trigger trips_add_owner_member after insert on public.trips
  for each row execute function public.add_trip_owner_member();

insert into public.trip_members (trip_id, user_id, role, joined_at)
  select id, owner_id, 'owner', created_at from public.trips
  on conflict (trip_id, user_id) do nothing;

-- Security definer, so policies that call it don't recurse through trip_members' own RLS.
create or replace function public.is_trip_member(p_trip uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trip_members where trip_id = p_trip and user_id = (select auth.uid())
  )
$$;

create or replace function public.shares_trip_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trip_members mine
    join public.trip_members theirs on theirs.trip_id = mine.trip_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = p_user
  )
$$;

create or replace function public.trip_member_cap() returns integer
language sql immutable set search_path = '' as $$ select 8 $$;

-- Invite links ----------------------------------------------------------------------
-- One live link per trip. Resetting it replaces the token, so old links stop working.

create table public.trip_invites (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  token text not null unique check (char_length(token) between 20 and 64),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at and expires_at <= created_at + interval '30 days')
);

-- What someone holding a link may see before joining: the trip's name and dates,
-- who planned it and who's going. Zero rows when the token is unknown.
create or replace function public.invite_preview(p_token text)
returns table (
  trip_id uuid, title text, city text, start_date text, days integer,
  owner_name text, member_names text[], member_count integer, status text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not public.is_full_account() then
    raise exception 'not_authenticated';
  end if;
  return query
    select t.id,
      coalesce(t.plan ->> 'title', t.preferences ->> 'city'),
      t.preferences ->> 'city',
      t.preferences ->> 'startDate',
      (t.preferences ->> 'days')::integer,
      (select p.display_name from public.profiles p where p.id = t.owner_id),
      array(select p.display_name from public.trip_members m join public.profiles p on p.id = m.user_id
            where m.trip_id = t.id order by m.role = 'owner' desc, m.joined_at),
      (select count(*)::integer from public.trip_members m where m.trip_id = t.id),
      case
        when exists (select 1 from public.trip_members m where m.trip_id = t.id and m.user_id = v_user) then 'member'
        when i.expires_at < now() then 'expired'
        when (select count(*) from public.trip_members m where m.trip_id = t.id) >= public.trip_member_cap() then 'full'
        else 'ok'
      end
    from public.trip_invites i join public.trips t on t.id = i.trip_id
    where i.token = p_token;
end;
$$;

-- Joins the trip behind a link. Idempotent for people already in it.
-- Raises invite_invalid, invite_expired or trip_full.
create or replace function public.join_trip(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_trip uuid;
  v_expires timestamptz;
begin
  if v_user is null or not public.is_full_account() then
    raise exception 'not_authenticated';
  end if;
  select i.trip_id, i.expires_at into v_trip, v_expires from public.trip_invites i where i.token = p_token;
  if v_trip is null then
    raise exception 'invite_invalid';
  end if;
  if exists (select 1 from public.trip_members where trip_id = v_trip and user_id = v_user) then
    return v_trip;
  end if;
  if v_expires < now() then
    raise exception 'invite_expired';
  end if;
  -- Two people joining at once can't both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('trip_members:' || v_trip::text, 0));
  if (select count(*) from public.trip_members where trip_id = v_trip) >= public.trip_member_cap() then
    raise exception 'trip_full';
  end if;
  insert into public.profiles (id, display_name)
    select u.id, public.default_display_name(u.raw_user_meta_data, u.email) from auth.users u where u.id = v_user
    on conflict (id) do nothing;
  insert into public.trip_members (trip_id, user_id, role) values (v_trip, v_user, 'member');
  return v_trip;
end;
$$;

-- Row-level security ---------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invites enable row level security;

-- Members read the trip; update and delete stay owner-only (policies in 20261212).
create policy "members read trips" on public.trips for select to authenticated
  using ((select public.is_trip_member(id)));

create policy "people read names of their trip mates" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.shares_trip_with(id)));
create policy "people rename themselves" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "members see who is in the trip" on public.trip_members for select to authenticated
  using ((select public.is_trip_member(trip_id)));
-- A member leaves; the owner removes members. Nobody removes the owner (delete the trip instead).
-- Joining happens only through join_trip(), so there is no insert policy.
create policy "members leave, owners remove" on public.trip_members for delete to authenticated
  using (
    role = 'member' and (
      user_id = (select auth.uid())
      or exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid()))
    )
  );

create policy "owners manage invite links" on public.trip_invites for all to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())))
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid()))
  );

do $$
declare t text;
begin
  foreach t in array array['profiles', 'trip_members', 'trip_invites'] loop
    execute format(
      'create policy "no anonymous accounts" on public.%I as restrictive for all to authenticated
         using ((select public.is_full_account())) with check ((select public.is_full_account()))', t);
  end loop;
end $$;

-- Grants (new Supabase projects don't auto-grant, see 20261215) ----------------------

grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
grant select, delete on public.trip_members to authenticated;
grant select, insert, update, delete on public.trip_invites to authenticated;
grant select, insert, update, delete on public.profiles, public.trip_members, public.trip_invites to service_role;

revoke execute on function
  public.is_trip_member(uuid), public.shares_trip_with(uuid), public.invite_preview(text), public.join_trip(text),
  public.create_profile_for_new_user(), public.add_trip_owner_member()
  from public, anon;
grant execute on function
  public.is_trip_member(uuid), public.shares_trip_with(uuid), public.invite_preview(text), public.join_trip(text),
  public.trip_member_cap(), public.default_display_name(jsonb, text)
  to authenticated, service_role;
