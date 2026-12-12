-- Jom phase 1 schema.
-- Every table has row-level security on. A user reads and writes only their own
-- trips; shared caches (places, sources) are readable by signed-in users and
-- written only by the server (service role). Group membership arrives in phase 2.

create extension if not exists pgcrypto;

-- Map provider per destination country. Google is the fallback for unlisted countries.
create table public.country_providers (
  country_code char(2) primary key,
  provider text not null check (provider in ('google', 'amap', 'naver', 'yandex')),
  updated_at timestamptz not null default now()
);
insert into public.country_providers (country_code, provider) values ('CN', 'amap'), ('KR', 'naver');

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'draft' check (status in ('draft', 'generating', 'ready', 'failed')),
  preferences jsonb not null,           -- validated by the TripPreferences Zod schema
  plan jsonb,                           -- validated by the Plan Zod schema
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index trips_owner_idx on public.trips (owner_id, created_at desc);

-- Real places, cached per provider within each provider's caching terms. Coordinates are WGS-84.
create table public.places (
  provider text not null,
  provider_place_id text not null,
  name text not null,
  local_name text,
  category text not null,
  lat double precision not null,
  lng double precision not null,
  details jsonb not null default '{}'::jsonb,
  refreshed_at timestamptz not null default now(),
  primary key (provider, provider_place_id)
);

-- Saved links and screenshots. Extraction is cached by link hash and shared across users,
-- so a popular post is read by the LLM once.
create table public.sources (
  link_hash text primary key,           -- sha256 of the normalised URL or image
  kind text not null check (kind in ('rednote', 'instagram', 'web', 'screenshot', 'text')),
  url text,
  extracted jsonb,                      -- candidate places, tips and price hints
  created_at timestamptz not null default now()
);

create table public.saved_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  link_hash text references public.sources (link_hash),
  provider text,
  provider_place_id text,
  trip_id uuid references public.trips (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (provider, provider_place_id) references public.places (provider, provider_place_id)
);
create index saved_items_owner_idx on public.saved_items (owner_id, created_at desc);

-- Usage ledger: one row per AI action. Reserved before the job is queued,
-- marked refunded when the job fails, so the counter the user saw always matches.
create table public.usage_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  month char(7) not null,               -- 'YYYY-MM', UTC
  meter text not null check (meter in ('plans', 'ai_edits')),
  ref text not null,                    -- trip id or edit id, for idempotency and refunds
  refunded boolean not null default false,
  model text,
  input_tokens integer,
  output_tokens integer,
  cost_usd numeric(10, 6),
  created_at timestamptz not null default now(),
  unique (user_id, ref, meter)
);
create index usage_ledger_month_idx on public.usage_ledger (user_id, month, meter) where not refunded;

-- Affiliate click log, for conversion stats.
create table public.booking_clicks (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  trip_id uuid references public.trips (id) on delete set null,
  partner text not null,
  stop_id text,
  created_at timestamptz not null default now()
);

-- Row-level security -------------------------------------------------------

alter table public.country_providers enable row level security;
alter table public.trips enable row level security;
alter table public.places enable row level security;
alter table public.sources enable row level security;
alter table public.saved_items enable row level security;
alter table public.usage_ledger enable row level security;
alter table public.booking_clicks enable row level security;

create policy "anyone reads country providers" on public.country_providers for select using (true);

create policy "owners read trips" on public.trips for select using (owner_id = (select auth.uid()));
create policy "owners create trips" on public.trips for insert with check (owner_id = (select auth.uid()));
create policy "owners update trips" on public.trips for update using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners delete trips" on public.trips for delete using (owner_id = (select auth.uid()));

create policy "signed-in users read places" on public.places for select to authenticated using (true);
create policy "signed-in users read sources" on public.sources for select to authenticated using (true);

create policy "owners manage saved items" on public.saved_items for all
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "users read own usage" on public.usage_ledger for select using (user_id = (select auth.uid()));
create policy "users log own clicks" on public.booking_clicks for insert with check (user_id = (select auth.uid()));
-- No insert/update policies on places, sources or usage_ledger: only the server (service role) writes them.

-- Quota --------------------------------------------------------------------

-- Atomically reserve one unit of a meter. Raises 'quota_exceeded' when nothing is left.
-- An advisory lock per user stops two parallel requests both taking the last unit.
create or replace function public.reserve_usage(p_meter text, p_ref text, p_limit integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_month char(7) := to_char(now() at time zone 'utc', 'YYYY-MM');
  v_used integer;
begin
  if v_user is null then
    raise exception 'not_authenticated';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text || p_meter, 0));
  select count(*) into v_used from public.usage_ledger
    where user_id = v_user and month = v_month and meter = p_meter and not refunded;
  if v_used >= p_limit then
    raise exception 'quota_exceeded';
  end if;
  insert into public.usage_ledger (user_id, month, meter, ref)
    values (v_user, v_month, p_meter, p_ref)
    on conflict (user_id, ref, meter) do nothing;
end;
$$;

revoke all on function public.reserve_usage(text, text, integer) from public;
grant execute on function public.reserve_usage(text, text, integer) to authenticated;

-- Keep updated_at fresh.
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger trips_touch before update on public.trips for each row execute function public.touch_updated_at();
