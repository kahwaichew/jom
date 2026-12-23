-- PDF travel guide (ADR 0030): the words Claude wrote for a trip, one row per language.
-- The PDF itself is never stored; it is drawn from the plan and this text on each download.
create table public.trip_guides (
  trip_id uuid not null references public.trips (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2}(-[A-Za-z]{2,4})?$'),
  content jsonb not null check (jsonb_typeof(content) = 'object' and pg_column_size(content) < 500000),
  updated_at timestamptz not null default now(),
  primary key (trip_id, lang)
);
alter table public.trip_guides enable row level security;

create policy "members read the guide" on public.trip_guides for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "owner adds the guide" on public.trip_guides for insert to authenticated
  with check (public.is_full_account() and exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())));
create policy "owner rewrites the guide" on public.trip_guides for update to authenticated
  using (exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())))
  with check (public.is_full_account() and exists (select 1 from public.trips t where t.id = trip_id and t.owner_id = (select auth.uid())));

grant select, insert, update on public.trip_guides to authenticated;
grant select, insert, update, delete on public.trip_guides to service_role;
