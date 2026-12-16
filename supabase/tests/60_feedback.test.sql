-- Feedback: users can send their own, cannot read any, and rows outlive the account.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a1@example.com')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into public.feedback (user_id, page, message) values ('00000000-0000-0000-0000-0000000000a1', '/me', 'Love it');
do $$ begin
  begin
    perform count(*) from public.feedback;
    raise exception 'users can read feedback';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.feedback (user_id, message) values ('00000000-0000-0000-0000-0000000000b2', 'spoof');
    raise exception 'sent feedback as someone else';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

delete from auth.users where id = '00000000-0000-0000-0000-0000000000a1';
do $$ begin
  if (select count(*) from public.feedback where message = 'Love it' and user_id is null) <> 1 then
    raise exception 'feedback lost or still linked after account deletion';
  end if;
  raise notice 'All feedback tests passed';
end $$;
