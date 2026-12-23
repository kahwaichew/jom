-- Travel guide text: the owner writes, members read, strangers see nothing.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000f51', 'gowner@example.com', '{}'),
  ('00000000-0000-0000-0000-000000000f52', 'gmember@example.com', '{}'),
  ('00000000-0000-0000-0000-000000000f53', 'goutsider@example.com', '{}')
  on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-000000000f51');
insert into public.trips (id, owner_id, status, preferences) values
  ('aaaaaaaa-0000-0000-0000-00000000000f', '00000000-0000-0000-0000-000000000f51', 'ready', '{"city":"Da Nang","startDate":"2027-11-02","days":2}');
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('aaaaaaaa-0000-0000-0000-00000000000f', 'tok_ffffffffffffffffffffffff', '00000000-0000-0000-0000-000000000f51', now() + interval '1 day');
insert into public.trip_guides (trip_id, lang, content) values
  ('aaaaaaaa-0000-0000-0000-00000000000f', 'en', '{"title":"Da Nang"}'), ('aaaaaaaa-0000-0000-0000-00000000000f', 'zh-Hans', '{"title":"岘港"}');
-- Writing it again replaces it, the way the app's upsert does.
insert into public.trip_guides (trip_id, lang, content) values ('aaaaaaaa-0000-0000-0000-00000000000f', 'en', '{"title":"Again"}')
  on conflict (trip_id, lang) do update set trip_id = excluded.trip_id, lang = excluded.lang, content = excluded.content, updated_at = now();
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-000000000f52');
select public.join_trip('tok_ffffffffffffffffffffffff');
do $$ declare n integer; begin
  if (select count(*) from public.trip_guides) <> 2 then raise exception 'member cannot read the guide'; end if;
  update public.trip_guides set content = '{}';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'member changed the guide'; end if;
  begin
    insert into public.trip_guides (trip_id, lang, content) values ('aaaaaaaa-0000-0000-0000-00000000000f', 'ms', '{}');
    raise exception 'member added a guide';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-000000000f53');
do $$ begin
  if exists (select 1 from public.trip_guides) then raise exception 'outsider reads the guide'; end if;
  begin
    insert into public.trip_guides (trip_id, lang, content) values ('aaaaaaaa-0000-0000-0000-00000000000f', 'ms', '{}');
    raise exception 'outsider added a guide';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

delete from public.trips where id = 'aaaaaaaa-0000-0000-0000-00000000000f';
do $$ begin
  if exists (select 1 from public.trip_guides) then raise exception 'guide left behind'; end if;
  raise notice 'All trip guide tests passed';
end $$;
