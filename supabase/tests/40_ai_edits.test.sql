-- AI edits: 10 a month on the free tier; owners keep plan versions and the edit in review.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'e@example.com') on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

-- 1. Ten edits, then quota_exceeded.
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
do $$ begin
  for i in 1..10 loop perform public.reserve_usage('ai_edits', 'edit-' || i, 999); end loop;
  begin
    perform public.reserve_usage('ai_edits', 'edit-11', 999);
    raise exception 'an 11th free edit was allowed';
  exception when others then
    if sqlerrm <> 'quota_exceeded' then raise; end if;
  end;
end $$;

-- 2. The owner can save versions and a pending edit on their trip.
insert into public.trips (id, owner_id, status, preferences, plan)
  values ('44444444-4444-4444-4444-444444444444', '00000000-0000-0000-0000-0000000000e1', 'ready', '{}', '{"title":"a"}');
update public.trips set versions = '[{"title":"old"}]', edit = '{"status":"running"}' where id = '44444444-4444-4444-4444-444444444444';
do $$ begin
  if (select jsonb_array_length(versions) from public.trips where id = '44444444-4444-4444-4444-444444444444') <> 1 then raise exception 'versions not saved'; end if;
  if (select edit->>'status' from public.trips where id = '44444444-4444-4444-4444-444444444444') <> 'running' then raise exception 'edit not saved'; end if;
end $$;
reset role;
do $$ begin raise notice 'All AI edit tests passed'; end $$;
