-- Phase 5: public plan sharing (ADR 0032).
-- A public plan is a separate, cleaned copy of a trip's plan. The trips table stays
-- private: nothing here lets anyone read a trip, its bookings, notes, chat or bill.
-- Anyone can read a public plan, signed in or not. Likes, copies and comments need an account.

create table public.public_plans (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{8,32}$'),
  trip_id uuid not null unique references public.trips (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  -- The name the owner chose to show, not necessarily their profile name.
  author_name text not null check (char_length(author_name) between 1 and 40),
  intro text not null default '' check (char_length(intro) <= 300),
  city text not null check (char_length(city) between 1 and 80),
  country char(2) not null,
  days integer not null check (days between 1 and 21),
  places integer not null check (places between 1 and 500),
  focus text[] not null default '{}',
  -- Lower case title and cities, for the Explore search.
  search text not null check (char_length(search) <= 800),
  -- PublicPlan Zod schema. The app removes bookings before saving; these checks refuse a plan that still has one.
  plan jsonb not null check (
    jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 500000
    and not jsonb_path_exists(plan, '$.stays[*] ? (@.booked == true)')
    and not jsonb_path_exists(plan, '$.days[*].stops[*] ? (@.kind == "stay")')
  ),
  -- Counted by triggers and the server. Owners have no permission to write them.
  likes integer not null default 0,
  copies integer not null default 0,
  comments integer not null default 0,
  views integer not null default 0,
  -- Set by Jom's team in the SQL Editor: "Jom pick", and taken down after a report.
  featured boolean not null default false,
  hidden boolean not null default false,
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index public_plans_popular_idx on public.public_plans (featured desc, likes desc, published_at desc) where not hidden;
create index public_plans_new_idx on public.public_plans (published_at desc) where not hidden;
create index public_plans_owner_idx on public.public_plans (owner_id);

-- One like, and one counted copy, per account and plan.
create table public.plan_likes (
  plan_id uuid not null references public.public_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create index plan_likes_user_idx on public.plan_likes (user_id);

create table public.plan_copies (
  plan_id uuid not null references public.public_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create index plan_copies_user_idx on public.plan_copies (user_id);

create table public.plan_comments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.public_plans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 40),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index plan_comments_plan_idx on public.plan_comments (plan_id, created_at desc);
create index plan_comments_user_idx on public.plan_comments (user_id, created_at desc);

-- Write-only for users, read by Jom's team in the Table Editor.
create table public.plan_reports (
  id bigint generated always as identity primary key,
  plan_id uuid not null references public.public_plans (id) on delete cascade,
  comment_id uuid references public.plan_comments (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in ('private', 'spam', 'offensive', 'unsafe')),
  created_at timestamptz not null default now()
);

-- Counters ----------------------------------------------------------------------

create or replace function public.count_plan_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_plan uuid := case when tg_op = 'INSERT' then new.plan_id else old.plan_id end;
  v_step integer := case when tg_op = 'INSERT' then 1 else -1 end;
begin
  if tg_table_name = 'plan_likes' then
    update public.public_plans set likes = greatest(0, likes + v_step) where id = v_plan;
  elsif tg_table_name = 'plan_copies' then
    update public.public_plans set copies = greatest(0, copies + v_step) where id = v_plan;
  else
    update public.public_plans set comments = greatest(0, comments + v_step) where id = v_plan;
  end if;
  return null;
end;
$$;
create trigger plan_likes_count after insert or delete on public.plan_likes for each row execute function public.count_plan_activity();
create trigger plan_copies_count after insert or delete on public.plan_copies for each row execute function public.count_plan_activity();
create trigger plan_comments_count after insert or delete on public.plan_comments for each row execute function public.count_plan_activity();

-- Called by the server only. Views are a rough count, so no badge depends on them.
create or replace function public.count_plan_view(p_slug text) returns void
language sql security definer set search_path = '' as $$
  update public.public_plans set views = views + 1 where slug = p_slug and not hidden
$$;

-- What an author's public plans have earned together, for the badges beside their name.
create or replace function public.plan_author_stats(p_owner uuid)
returns table (plans integer, likes integer, copies integer)
language sql stable security definer set search_path = '' as $$
  select count(*)::integer, coalesce(sum(p.likes), 0)::integer, coalesce(sum(p.copies), 0)::integer
  from public.public_plans p where p.owner_id = p_owner and not p.hidden
$$;

-- Comments go through this function, so the name is always the commenter's own profile name.
-- Raises not_authenticated, plan_not_found or too_many_comments.
create or replace function public.add_plan_comment(p_plan uuid, p_body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null or not public.is_full_account() then
    raise exception 'not_authenticated';
  end if;
  if not exists (select 1 from public.public_plans where id = p_plan and not hidden) then
    raise exception 'plan_not_found';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('plan_comments:' || v_user::text, 0));
  if (select count(*) from public.plan_comments where user_id = v_user and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_comments';
  end if;
  insert into public.plan_comments (plan_id, user_id, author_name, body)
    values (p_plan, v_user, coalesce((select display_name from public.profiles where id = v_user), 'Traveller'), btrim(p_body))
    returning id into v_id;
  return v_id;
end;
$$;

-- Row-level security ----------------------------------------------------------------

alter table public.public_plans enable row level security;
alter table public.plan_likes enable row level security;
alter table public.plan_copies enable row level security;
alter table public.plan_comments enable row level security;
alter table public.plan_reports enable row level security;

create policy "anyone reads public plans" on public.public_plans for select to anon, authenticated
  using (not hidden or owner_id = (select auth.uid()));
-- Only the trip's owner publishes it, never a member of the group.
create policy "owners publish their trips" on public.public_plans for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid()) and t.status = 'ready')
  );
create policy "owners update their public plans" on public.public_plans for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
-- A plan taken down by Jom can't be deleted and published again.
create policy "owners take down their public plans" on public.public_plans for delete to authenticated
  using (owner_id = (select auth.uid()) and not hidden);

create policy "people see their own likes" on public.plan_likes for select to authenticated using (user_id = (select auth.uid()));
create policy "people like other people's plans" on public.plan_likes for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.public_plans p where p.id = plan_id and not p.hidden and p.owner_id <> (select auth.uid()))
  );
create policy "people take back their likes" on public.plan_likes for delete to authenticated using (user_id = (select auth.uid()));

create policy "people see their own copies" on public.plan_copies for select to authenticated using (user_id = (select auth.uid()));
create policy "people copy other people's plans" on public.plan_copies for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.public_plans p where p.id = plan_id and not p.hidden and p.owner_id <> (select auth.uid()))
  );

-- The inner select follows public_plans' own policy, so comments on a hidden plan disappear with it.
create policy "anyone reads comments on public plans" on public.plan_comments for select to anon, authenticated
  using (exists (select 1 from public.public_plans p where p.id = plan_id));
create policy "authors and plan owners delete comments" on public.plan_comments for delete to authenticated
  using (
    user_id = (select auth.uid())
    or exists (select 1 from public.public_plans p where p.id = plan_id and p.owner_id = (select auth.uid()))
  );

create policy "people report plans and comments" on public.plan_reports for insert to authenticated
  with check (user_id = (select auth.uid()) and exists (select 1 from public.public_plans p where p.id = plan_id));

do $$
declare t text;
begin
  foreach t in array array['public_plans', 'plan_likes', 'plan_copies', 'plan_comments', 'plan_reports'] loop
    execute format(
      'create policy "no anonymous accounts" on public.%I as restrictive for all to authenticated
         using ((select public.is_full_account())) with check ((select public.is_full_account()))', t);
  end loop;
end $$;

-- Grants (new Supabase projects don't auto-grant, see 20261215) ----------------------
-- Signed-out visitors never see which trip a public plan came from.
grant select (id, slug, owner_id, title, author_name, intro, city, country, days, places, focus, search, plan,
              likes, copies, comments, views, featured, hidden, published_at, updated_at) on public.public_plans to anon;
grant select, delete on public.public_plans to authenticated;
-- No write permission on likes, copies, comments, views, featured or hidden.
grant insert (slug, trip_id, owner_id, title, author_name, intro, city, country, days, places, focus, search, plan) on public.public_plans to authenticated;
grant update (title, author_name, intro, city, country, days, places, focus, search, plan, updated_at) on public.public_plans to authenticated;
grant select, insert, delete on public.plan_likes to authenticated;
grant select, insert on public.plan_copies to authenticated;
grant select on public.plan_comments to anon;
grant select, delete on public.plan_comments to authenticated;
grant insert (plan_id, comment_id, user_id, reason) on public.plan_reports to authenticated;
grant select, insert, update, delete on
  public.public_plans, public.plan_likes, public.plan_copies, public.plan_comments, public.plan_reports to service_role;

revoke execute on function
  public.count_plan_activity(), public.count_plan_view(text), public.plan_author_stats(uuid), public.add_plan_comment(uuid, text)
  from public, anon, authenticated;
grant execute on function public.count_plan_view(text) to service_role;
grant execute on function public.plan_author_stats(uuid) to anon, authenticated, service_role;
grant execute on function public.add_plan_comment(uuid, text) to authenticated;
