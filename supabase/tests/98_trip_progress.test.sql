-- Plan progress: the owner sees it, other people don't.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f8', 'progress@example.com'),
  ('00000000-0000-0000-0000-0000000000f9', 'other@example.com') on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000f8');
insert into public.trips (id, owner_id, status, preferences, progress)
  values ('98989898-9898-4989-8989-989898989898', '00000000-0000-0000-0000-0000000000f8', 'generating', '{}', '{"stage":"queued"}');
do $$ begin
  if (select progress->>'stage' from public.trips where id = '98989898-9898-4989-8989-989898989898') <> 'queued' then raise exception 'progress not saved'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f9');
do $$ begin
  if exists (select 1 from public.trips where id = '98989898-9898-4989-8989-989898989898') then raise exception 'a stranger can see plan progress'; end if;
end $$;
reset role;
do $$ begin raise notice 'All trip progress tests passed'; end $$;
