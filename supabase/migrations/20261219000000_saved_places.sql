-- Saved places: real places a traveller imported from a post, screenshot or note,
-- verified on the map. New trips to that city include them. Owners only.
-- The import log counts free imports a month and records what each one cost.
create table public.saved_places (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  city text not null,
  country char(2) not null,
  place jsonb not null,
  provider text not null,
  provider_place_id text not null,
  tip text,
  source_url text,
  source_kind text not null check (source_kind in ('rednote', 'instagram', 'web', 'screenshot', 'text')),
  created_at timestamptz not null default now(),
  unique (owner_id, provider, provider_place_id)
);
create index saved_places_owner_city_idx on public.saved_places (owner_id, country, lower(city));

create table public.saved_imports (
  id uuid primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  link_hash text not null,
  found integer not null default 0,
  usage jsonb,
  created_at timestamptz not null default now()
);
create index saved_imports_owner_month_idx on public.saved_imports (owner_id, created_at desc);

alter table public.saved_places enable row level security;
alter table public.saved_imports enable row level security;

create policy "owners manage saved places" on public.saved_places for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners read and log imports" on public.saved_imports for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owners log imports" on public.saved_imports for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "no anonymous accounts" on public.saved_places as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));
create policy "no anonymous accounts" on public.saved_imports as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));

-- New Supabase projects don't auto-grant (see 20261215).
grant select, insert, update, delete on public.saved_places to authenticated;
grant select, insert on public.saved_imports to authenticated;
grant select, insert, update, delete on public.saved_places, public.saved_imports to service_role;
