-- Public plans: anyone reads them, only the trip's owner publishes, counters can't be faked,
-- and the trip behind them stays private.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000a51', 'powner@example.com', '{"name":"Real Name"}'),
  ('00000000-0000-0000-0000-000000000a52', 'pfan@example.com', '{"name":"Fan"}'),
  ('00000000-0000-0000-0000-000000000a53', 'pmember@example.com', '{"name":"Member"}')
  on conflict do nothing;
create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.refused(statement text, why text) returns void language plpgsql as $$
declare n integer;
begin
  begin
    execute statement;
    get diagnostics n = row_count;
  exception when insufficient_privilege or check_violation or raise_exception then return;
  end;
  if n > 0 then raise exception 'allowed: %', why; end if;
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-000000000a51');
insert into public.trips (id, owner_id, status, preferences, plan) values
  ('aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a51', 'ready', '{"city":"Da Nang","startDate":"2027-11-02","days":2}', '{}'),
  ('aaaaaaaa-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000a51', 'generating', '{"city":"Hue","startDate":"2027-11-02","days":2}', null);
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('aaaaaaaa-0000-0000-0000-0000000000a1', 'tok_pppppppppppppppppppppppp', '00000000-0000-0000-0000-000000000a51', now() + interval '1 day');
insert into public.public_plans (slug, trip_id, owner_id, title, author_name, city, country, days, places, focus, search, plan) values
  ('slug_abc123', 'aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a51', 'Da Nang', 'Mei', 'Da Nang', 'VN', 2, 5, '{food}', 'da nang', '{"days":[],"stays":[]}');
select pg_temp.refused($q$ insert into public.public_plans (slug, trip_id, owner_id, title, author_name, city, country, days, places, search, plan) values
  ('slug_notready', 'aaaaaaaa-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000a51', 'x', 'x', 'x', 'VN', 1, 1, 'x', '{}') $q$, 'publishing a trip that is not ready');
select pg_temp.refused($q$ update public.public_plans set plan = '{"stays":[{"areaName":"My hotel","booked":true}]}' $q$, 'a booked hotel');
select pg_temp.refused($q$ update public.public_plans set plan = '{"days":[{"stops":[{"kind":"visit"},{"kind":"stay"}]}]}' $q$, 'a hotel check-in');
select pg_temp.refused($q$ update public.public_plans set likes = 999 $q$, 'owner setting likes');
select pg_temp.refused($q$ update public.public_plans set views = 999 $q$, 'owner setting views');
select pg_temp.refused($q$ update public.public_plans set featured = true $q$, 'owner making it a Jom pick');
select pg_temp.refused($q$ update public.public_plans set hidden = false $q$, 'owner changing hidden');
select pg_temp.refused($q$ insert into public.plan_likes select id, owner_id from public.public_plans $q$, 'liking your own plan');
select pg_temp.refused($q$ insert into public.plan_copies select id, owner_id from public.public_plans $q$, 'counting your own copy');
select pg_temp.refused($q$ select public.count_plan_view('slug_abc123') $q$, 'calling the view counter');
update public.public_plans set title = 'Da Nang food', updated_at = now();
reset role;

-- A group member can read the trip but not publish it.
select pg_temp.as_user('00000000-0000-0000-0000-000000000a53');
select public.join_trip('tok_pppppppppppppppppppppppp');
select pg_temp.refused($q$ insert into public.public_plans (slug, trip_id, owner_id, title, author_name, city, country, days, places, search, plan) values
  ('slug_member1', 'aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a53', 'x', 'x', 'x', 'VN', 1, 1, 'x', '{}') $q$, 'a member publishing');
select pg_temp.refused($q$ update public.public_plans set title = 'Mine' $q$, 'a member changing it');
select pg_temp.refused($q$ delete from public.public_plans $q$, 'a member taking it down');
reset role;

-- Signed out: the public plan, and nothing else.
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  if (select title from public.public_plans where slug = 'slug_abc123') is distinct from 'Da Nang food' then raise exception 'signed-out visitor cannot read a public plan'; end if;
  if (select plans from public.plan_author_stats((select owner_id from public.public_plans where slug = 'slug_abc123'))) <> 1 then raise exception 'author stats'; end if;
end $$;
select pg_temp.refused($q$ select trip_id from public.public_plans $q$, 'signed-out visitor reading trip ids');
select pg_temp.refused($q$ select 1 from public.trips $q$, 'signed-out visitor reading trips');
select pg_temp.refused($q$ select 1 from public.profiles $q$, 'signed-out visitor reading profiles');
select pg_temp.refused($q$ select 1 from public.plan_likes $q$, 'signed-out visitor reading likes');
select pg_temp.refused($q$ select public.add_plan_comment((select id from public.public_plans limit 1), 'hi') $q$, 'signed-out comment');
reset role;

-- A fan likes, copies and comments once each.
select pg_temp.as_user('00000000-0000-0000-0000-000000000a52');
do $$ begin
  if exists (select 1 from public.trips) then raise exception 'publishing exposed the trip'; end if;
end $$;
insert into public.plan_likes select id, '00000000-0000-0000-0000-000000000a52' from public.public_plans;
insert into public.plan_copies select id, '00000000-0000-0000-0000-000000000a52' from public.public_plans;
select public.add_plan_comment((select id from public.public_plans), '  Lovely  ');
insert into public.plan_reports (plan_id, user_id, reason) select id, '00000000-0000-0000-0000-000000000a52', 'spam' from public.public_plans;
select pg_temp.refused($q$ select 1 from public.plan_reports $q$, 'reading reports');
select pg_temp.refused($q$ insert into public.plan_likes select id, '00000000-0000-0000-0000-000000000a53' from public.public_plans $q$, 'liking as someone else');
select pg_temp.refused($q$ insert into public.plan_comments (plan_id, user_id, author_name, body) select id, '00000000-0000-0000-0000-000000000a52', 'Jom team', 'x' from public.public_plans $q$, 'commenting under another name');
do $$ declare p record; c record; begin
  select * into p from public.public_plans;
  if (p.likes, p.copies, p.comments) <> (1, 1, 1) then raise exception 'counters are % % %', p.likes, p.copies, p.comments; end if;
  select * into c from public.plan_comments;
  if c.author_name <> 'Fan' or c.body <> 'Lovely' then raise exception 'comment is % %', c.author_name, c.body; end if;
  for i in 1..19 loop perform public.add_plan_comment(p.id, 'again'); end loop;
  begin
    perform public.add_plan_comment(p.id, 'too many');
    raise exception 'no comment limit';
  exception when raise_exception then
    if sqlerrm <> 'too_many_comments' then raise; end if;
  end;
end $$;
delete from public.plan_likes;
reset role;

-- Someone else can't delete the fan's comments; the plan's owner can.
select pg_temp.as_user('00000000-0000-0000-0000-000000000a53');
select pg_temp.refused($q$ delete from public.plan_comments $q$, 'deleting someone else''s comment');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000a51');
delete from public.plan_comments where body = 'again';
do $$ begin
  if (select (likes, comments) from public.public_plans) <> (0, 1) then raise exception 'counters did not go down'; end if;
end $$;
reset role;

-- Taken down by Jom: gone for everyone else, comments included, and the owner can't start again.
update public.public_plans set hidden = true;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  if exists (select 1 from public.public_plans) or exists (select 1 from public.plan_comments) then raise exception 'hidden plan still shows'; end if;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000a52');
select pg_temp.refused($q$ insert into public.plan_likes select 'aaaaaaaa-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000a52' $q$, 'liking a plan that is not there');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000a51');
select pg_temp.refused($q$ delete from public.public_plans $q$, 'deleting a plan Jom took down');
reset role;

set role service_role;
update public.public_plans set hidden = false;
select public.count_plan_view('slug_abc123');
do $$ begin
  if (select views from public.public_plans) <> 1 then raise exception 'view not counted'; end if;
end $$;
reset role;

-- Deleting the trip takes everything public with it.
delete from public.trips where id = 'aaaaaaaa-0000-0000-0000-0000000000a1';
do $$ begin
  if exists (select 1 from public.public_plans) or exists (select 1 from public.plan_comments) or exists (select 1 from public.plan_copies) then raise exception 'public plan left behind'; end if;
  raise notice 'All public plan tests passed';
end $$;
