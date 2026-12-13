-- City pools: per city, the famous spots and day trips Jom can plan with
-- (AI-suggested, each verified on the map) and a cover photo. Shared by every
-- user and refreshed after 30 days, as Google's terms allow. See ADR 0011.
create table public.city_pools (
  city_key text primary key,              -- 'MY:kuala lumpur'
  city text not null,
  country char(2) not null,
  status text not null default 'building' check (status in ('building', 'ready', 'failed')),
  spots jsonb not null default '[]'::jsonb,
  photo jsonb,                            -- { uri, author, authorUri, fetchedAt }
  updated_at timestamptz not null default now()
);

-- Only the server reads and writes pools (it checks the trip belongs to the
-- viewer first). RLS on with no policies, and no grants to anon or
-- authenticated, so the Data API returns nothing to browsers.
alter table public.city_pools enable row level security;
grant select, insert, update, delete on public.city_pools to service_role;
