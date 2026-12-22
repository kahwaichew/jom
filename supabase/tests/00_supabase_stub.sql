-- Minimal stand-in for what a Supabase project provides, so the migrations and
-- row-level security can be tested on plain Postgres (locally and in CI).
-- Not used in production: Supabase already has all of this.

-- Roles are cluster-wide, so create them only once.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema auth;
create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, raw_user_meta_data jsonb not null default '{}'::jsonb);

-- Same contract as Supabase's auth.uid(): the JWT subject of the current request.
create function auth.uid() returns uuid language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
-- Like Supabase projects created after May 30, 2026: no automatic grants on new
-- public tables. The migrations must grant access explicitly, so the tests catch a
-- missing grant the same way production would ("permission denied for table").

-- Same contract as Supabase's auth.jwt(): all claims of the current request.
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
