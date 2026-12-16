-- Saved places: owners see and change only their own; imports are logged per owner.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'f1@example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'f2@example.com')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
insert into public.saved_places (owner_id, city, country, place, provider, provider_place_id, source_kind)
  values ('00000000-0000-0000-0000-0000000000f1', 'Seoul', 'KR', '{"name":"Gyeongbokgung"}', 'google', 'g1', 'rednote');
-- Same map place twice is ignored by the app (upsert); a plain insert must fail.
do $$ begin
  begin
    insert into public.saved_places (owner_id, city, country, place, provider, provider_place_id, source_kind)
      values ('00000000-0000-0000-0000-0000000000f1', 'Seoul', 'KR', '{}', 'google', 'g1', 'text');
    raise exception 'duplicate saved place allowed';
  exception when unique_violation then null;
  end;
end $$;
insert into public.saved_imports (id, owner_id, link_hash, found) values (gen_random_uuid(), '00000000-0000-0000-0000-0000000000f1', 'h', 1);
-- Cannot save for someone else.
do $$ begin
  begin
    insert into public.saved_places (owner_id, city, country, place, provider, provider_place_id, source_kind)
      values ('00000000-0000-0000-0000-0000000000f2', 'Seoul', 'KR', '{}', 'google', 'g2', 'text');
    raise exception 'saved a place for another user';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
do $$ begin
  if (select count(*) from public.saved_places) <> 0 then raise exception 'saw another user''s saved places'; end if;
  if (select count(*) from public.saved_imports) <> 0 then raise exception 'saw another user''s imports'; end if;
  delete from public.saved_places;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.saved_places) <> 1 then raise exception 'another user deleted a saved place'; end if;
  raise notice 'All saved places tests passed';
end $$;
