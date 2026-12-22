-- Push subscriptions: each person sees and changes only their own devices.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e7', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000e8', 'b@example.com')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e7');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000e7', 'https://push.example.com/a', 'k', 's');
do $$ begin
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000e8', 'https://push.example.com/b', 'k', 's');
    raise exception 'subscribed someone else';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('00000000-0000-0000-0000-0000000000e7', 'http://insecure.example.com', 'k', 's');
    raise exception 'accepted a non-https endpoint';
  exception when check_violation then null;
  end;
end $$;
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e8');
do $$ begin
  if exists (select 1 from public.push_subscriptions) then raise exception 'read someone else''s device'; end if;
end $$;
delete from public.push_subscriptions;
reset role;
do $$ begin
  if (select count(*) from public.push_subscriptions) <> 1 then raise exception 'deleted someone else''s device'; end if;
end $$;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e7';
do $$ begin
  if exists (select 1 from public.push_subscriptions) then raise exception 'device left behind after account deletion'; end if;
end $$;
do $$ begin raise notice 'All push subscription tests passed'; end $$;
