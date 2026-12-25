-- Profile pictures: Google links only, trip mates only, kept in step with sign-in.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000007a1', 'pic-owner@example.com', '{"full_name":"Pic Owner","avatar_url":"https://lh3.googleusercontent.com/a/owner=s96-c"}'),
  ('00000000-0000-0000-0000-0000000007a2', 'pic-mate@example.com', '{"picture":"https://lh3.googleusercontent.com/a/mate=s96-c"}'),
  ('00000000-0000-0000-0000-0000000007a3', 'pic-email@example.com', '{}'),
  ('00000000-0000-0000-0000-0000000007a4', 'pic-tracker@example.com', '{"avatar_url":"https://tracker.example.com/lh3.googleusercontent.com/a.png"}');

-- 1. Google's link is kept; no picture and other hosts give none.
do $$ begin
  if (select avatar_url from public.profiles where id = '00000000-0000-0000-0000-0000000007a1') is distinct from 'https://lh3.googleusercontent.com/a/owner=s96-c' then raise exception 'google picture not kept'; end if;
  if (select avatar_url from public.profiles where id = '00000000-0000-0000-0000-0000000007a2') is null then raise exception 'picture claim not used'; end if;
  if (select count(*) from public.profiles where id in ('00000000-0000-0000-0000-0000000007a3', '00000000-0000-0000-0000-0000000007a4') and avatar_url is null) <> 2 then raise exception 'unexpected picture kept'; end if;
end $$;

-- 2. Trip mates see it, outsiders don't, and nobody sets it by hand.
insert into public.trips (id, owner_id, status, preferences)
  values ('75757575-7575-7575-7575-757575757575', '00000000-0000-0000-0000-0000000007a1', 'ready', '{"city":"Tokyo","startDate":"2027-12-04","days":10}');
insert into public.trip_members (trip_id, user_id) values ('75757575-7575-7575-7575-757575757575', '00000000-0000-0000-0000-0000000007a2');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a2', false);
set role authenticated;
do $$ begin
  if (select avatar_url from public.profiles where id = '00000000-0000-0000-0000-0000000007a1') is null then raise exception 'trip mate cannot see picture'; end if;
  begin
    update public.profiles set avatar_url = null where id = '00000000-0000-0000-0000-0000000007a2';
    raise exception 'picture set by hand';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000007a3', false);
do $$ begin
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000007a1') then raise exception 'outsider sees picture'; end if;
end $$;
reset role;

-- 3. A later sign-in changes, blocks or removes it, and leaves a chosen name alone.
update public.profiles set display_name = 'Chosen' where id = '00000000-0000-0000-0000-0000000007a1';
update auth.users set raw_user_meta_data = '{"full_name":"Pic Owner","avatar_url":"https://lh3.googleusercontent.com/a/new=s96-c"}' where id = '00000000-0000-0000-0000-0000000007a1';
do $$ begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000007a1' and avatar_url like '%/new=%' and display_name = 'Chosen') then raise exception 'picture not refreshed'; end if;
end $$;
update auth.users set raw_user_meta_data = '{"avatar_url":"https://tracker.example.com/x.png"}' where id = '00000000-0000-0000-0000-0000000007a1';
do $$ begin
  if (select avatar_url from public.profiles where id = '00000000-0000-0000-0000-0000000007a1') is not null then raise exception 'other host kept'; end if;
end $$;

delete from auth.users where id::text like '00000000-0000-0000-0000-0000000007a%';
do $$ begin raise notice 'All profile picture tests passed'; end $$;
