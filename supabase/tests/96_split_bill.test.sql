-- Split bill: shares add up, only the adder or owner edits, people who leave stay on the bill.
\set ON_ERROR_STOP on

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000e51', 'owner@example.com', '{"full_name":"Chew"}'),
  ('00000000-0000-0000-0000-000000000e52', 'mei@example.com', '{"full_name":"Mei"}'),
  ('00000000-0000-0000-0000-000000000e53', 'outsider@example.com', '{}'),
  ('00000000-0000-0000-0000-000000000e54', 'alex@example.com', '{"full_name":"Alex"}')
  on conflict do nothing;

create or replace function pg_temp.as_user(uid text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.expect_error(sql text, code text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    if sqlerrm not like code then raise exception 'expected %, got %', code, sqlerrm; end if;
    return;
  end;
  raise exception 'expected %, but it worked: %', code, sql;
end $$;
create or replace function pg_temp.person(n text) returns uuid language sql as $$
  select id from public.bill_people where trip_id = 'aaaaaaaa-0000-0000-0000-00000000000e' and name = n
$$;
-- Saves an expense paid by one person and split between others: 'Mei:120,Chew:120'.
create or replace function pg_temp.save(p_id text, payer text, cur text, base text, rate numeric, total bigint, shares text, kind text default 'expense') returns void
language sql as $$
  select public.save_expense('aaaaaaaa-0000-0000-0000-00000000000e', p_id::uuid, kind, 'Dinner', 'food', total, cur, base, rate, pg_temp.person(payer), 'exact', '2027-03-14',
    (select jsonb_agg(jsonb_build_object('person', pg_temp.person(split_part(s, ':', 1)), 'amount', split_part(s, ':', 2)::bigint)) from unnest(string_to_array(shares, ',')) s))
$$;

select pg_temp.as_user('00000000-0000-0000-0000-000000000e51');
insert into public.trips (id, owner_id, status, preferences) values
  ('aaaaaaaa-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-000000000e51', 'ready', '{"city":"Shanghai","startDate":"2027-03-14","days":4}');
insert into public.trip_invites (trip_id, token, created_by, expires_at)
  values ('aaaaaaaa-0000-0000-0000-00000000000e', 'tok_eeeeeeeeeeeeeeeeeeeeeeee', '00000000-0000-0000-0000-000000000e51', now() + interval '1 day');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e52');
select public.join_trip('tok_eeeeeeeeeeeeeeeeeeeeeeee');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e54');
select public.join_trip('tok_eeeeeeeeeeeeeeeeeeeeeeee');
reset role;

-- 1. Joining puts people on the bill, by name; a rename follows.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e54');
update public.profiles set display_name = 'Lex' where id = '00000000-0000-0000-0000-000000000e54';
do $$ begin
  if (select string_agg(name, ',' order by name) from public.bill_people where trip_id = 'aaaaaaaa-0000-0000-0000-00000000000e') <> 'Chew,Lex,Mei' then raise exception 'people wrong'; end if;
end $$;
reset role;

-- 2. A member adds an expense; bad sums, strangers and odd rates are refused.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e52');
select pg_temp.save('e0000000-0000-0000-0000-000000000001', 'Mei', 'CNY', 'CNY', 1, 36000, 'Mei:12000,Chew:12000,Lex:12000');
select pg_temp.save('e0000000-0000-0000-0000-000000000001', 'Mei', 'CNY', 'CNY', 1, 36000, 'Mei:12000,Chew:12000,Lex:12000');
do $$ begin
  if (select count(*) from public.expenses) <> 1 or (select count(*) from public.expense_shares) <> 3 then raise exception 'a retry added it twice'; end if;
end $$;
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 1, 36000, 'Mei:12000,Chew:12000')$q$, 'expense_invalid');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 1, 200, 'Mei:100,Mei:100')$q$, 'expense_invalid');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 1, 200, 'Mei:100,Nobody:100')$q$, 'expense_invalid');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Nobody', 'CNY', 'CNY', 1, 200, 'Mei:200')$q$, 'expense_invalid');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 1, 200, 'Mei:-100,Chew:300')$q$, '%expense_shares_amount_check%');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 2, 200, 'Mei:200')$q$, 'expense_invalid');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'SGD', 0.19, 200, 'Mei:200')$q$, 'bill_currency_changed');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000002', 'Mei', 'CNY', 'CNY', 1, 200, 'Mei:200', 'payment')$q$, 'not_everyone_ready');
do $$ begin
  begin
    update public.expenses set amount = 1;
    raise exception 'wrote an expense directly';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.expect_error($q$select public.set_bill_currency('aaaaaaaa-0000-0000-0000-00000000000e', 'CNY', 'SGD', 0.19)$q$, 'owner_only');
reset role;

-- 3. Only the adder or the owner edits or deletes.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e54');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000001', 'Mei', 'CNY', 'CNY', 1, 100, 'Mei:100')$q$, 'expense_not_yours');
select pg_temp.expect_error($q$select public.delete_expense('e0000000-0000-0000-0000-000000000001')$q$, 'expense_not_yours');
select pg_temp.save('e0000000-0000-0000-0000-000000000003', 'Lex', 'SGD', 'CNY', 5.25, 1000, 'Lex:500,Mei:500');
reset role;

-- 4. The owner edits anyone's, and changes the currency until someone pays.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e51');
select pg_temp.save('e0000000-0000-0000-0000-000000000001', 'Mei', 'CNY', 'CNY', 1, 30000, 'Mei:10000,Chew:10000,Lex:10000');
select public.set_bill_currency('aaaaaaaa-0000-0000-0000-00000000000e', 'CNY', 'SGD', 0.19);
do $$ begin
  if (select rate from public.expenses where currency = 'SGD') <> 1 or (select rate from public.expenses where currency = 'CNY') <> 0.19 then raise exception 'rates not converted'; end if;
  if (select created_by from public.expenses where currency = 'CNY') <> '00000000-0000-0000-0000-000000000e52' then raise exception 'an edit changed who added it'; end if;
end $$;
-- Ready: payments wait for everyone; the owner can answer for someone, a member can't.
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000004', 'Chew', 'SGD', 'SGD', 1, 1900, 'Mei:1900', 'payment')$q$, 'not_everyone_ready');
select public.set_bill_ready(id, true) from public.bill_people where trip_id = 'aaaaaaaa-0000-0000-0000-00000000000e';
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000004', 'Mei', 'SGD', 'SGD', 1, 200, 'Mei:200', 'payment')$q$, 'expense_invalid');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e52');
select pg_temp.expect_error($q$select public.set_bill_ready(pg_temp.person('Chew'), false)$q$, 'ready_not_yours');
-- A new expense takes back only the adder's ready.
select pg_temp.save('e0000000-0000-0000-0000-000000000007', 'Mei', 'SGD', 'SGD', 1, 100, 'Mei:100');
do $$ begin
  if (select string_agg(name, ',' order by name) from public.bill_people where ready_at is not null) <> 'Chew,Lex' then raise exception 'ready reset wrong after adding'; end if;
end $$;
select public.set_bill_ready(pg_temp.person('Mei'), true);
select public.delete_expense('e0000000-0000-0000-0000-000000000007');
do $$ begin
  if (select ready_at from public.bill_people where name = 'Mei') is not null then raise exception 'still ready after deleting'; end if;
end $$;
select public.set_bill_ready(pg_temp.person('Mei'), true);
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e51');
select pg_temp.save('e0000000-0000-0000-0000-000000000004', 'Chew', 'SGD', 'SGD', 1, 1900, 'Mei:1900', 'payment');
do $$ begin
  if exists (select 1 from public.bill_people where ready_at is null) then raise exception 'a payment took ready back'; end if;
end $$;
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000008', 'Chew', 'SGD', 'SGD', 1, 1900, 'Mei:1900', 'payment')$q$, 'already_settled');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e52');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000008', 'Chew', 'SGD', 'SGD', 1, 1900, 'Mei:1900', 'payment')$q$, 'already_settled');
-- Percentages must make 100%, and are kept.
select public.save_expense('aaaaaaaa-0000-0000-0000-00000000000e', 'e0000000-0000-0000-0000-000000000009', 'expense', 'Taxi', 'transport', 100, 'SGD', 'SGD', 1, pg_temp.person('Mei'), 'percent', '2027-03-14',
  jsonb_build_array(jsonb_build_object('person', pg_temp.person('Mei'), 'amount', 67, 'percent', 6667), jsonb_build_object('person', pg_temp.person('Chew'), 'amount', 33, 'percent', 3333)));
do $$ begin
  if (select sum(percent) from public.expense_shares where expense_id = 'e0000000-0000-0000-0000-000000000009') <> 10000 then raise exception 'percent lost'; end if;
end $$;
select pg_temp.expect_error($q$select public.save_expense('aaaaaaaa-0000-0000-0000-00000000000e', 'e0000000-0000-0000-0000-000000000009', 'expense', 'Taxi', 'transport', 100, 'SGD', 'SGD', 1, pg_temp.person('Mei'), 'percent', '2027-03-14',
  jsonb_build_array(jsonb_build_object('person', pg_temp.person('Mei'), 'amount', 100, 'percent', 9000)))$q$, 'expense_invalid');
select public.delete_expense('e0000000-0000-0000-0000-000000000009');
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e51');
select pg_temp.expect_error($q$select public.set_bill_currency('aaaaaaaa-0000-0000-0000-00000000000e', 'SGD', 'CNY', 5.25)$q$, 'bill_settling');
select public.delete_expense('e0000000-0000-0000-0000-000000000004');
select public.set_bill_currency('aaaaaaaa-0000-0000-0000-00000000000e', 'SGD', 'CNY', 5.25);
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000004', 'Chew', 'CNY', 'CNY', 1, 1900, 'Mei:1900', 'payment')$q$, 'expense_not_found');
reset role;

-- 5. Guests: added by any member, unique names, removable until they're on an expense.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e52');
select public.add_bill_guest('aaaaaaaa-0000-0000-0000-00000000000e', ' Grandma ');
select pg_temp.expect_error($q$select public.add_bill_guest('aaaaaaaa-0000-0000-0000-00000000000e', 'grandma')$q$, 'guest_name_taken');
select pg_temp.save('e0000000-0000-0000-0000-000000000005', 'Grandma', 'CNY', 'CNY', 1, 100, 'Mei:100');
select pg_temp.expect_error($q$select public.remove_bill_guest(pg_temp.person('Grandma'))$q$, 'guest_in_use');
select public.delete_expense('e0000000-0000-0000-0000-000000000005');
select public.remove_bill_guest(pg_temp.person('Grandma'));
select pg_temp.expect_error($q$select public.remove_bill_guest(pg_temp.person('Chew'))$q$, 'not_a_member');
reset role;

-- 6. Outsiders see nothing and can't write.
select pg_temp.as_user('00000000-0000-0000-0000-000000000e53');
do $$ begin
  if exists (select 1 from public.expenses) or exists (select 1 from public.expense_shares) or exists (select 1 from public.bill_people) or exists (select 1 from public.trip_bills)
  then raise exception 'outsider reads the bill'; end if;
end $$;
select pg_temp.expect_error($q$select public.add_bill_guest('aaaaaaaa-0000-0000-0000-00000000000e', 'Me')$q$, 'not_a_member');
select pg_temp.expect_error($q$select public.delete_expense('e0000000-0000-0000-0000-000000000001')$q$, 'expense_not_found');
select pg_temp.expect_error($q$select public.set_bill_ready(gen_random_uuid(), true)$q$, 'not_a_member');
select pg_temp.expect_error($q$select pg_temp.save('e0000000-0000-0000-0000-000000000006', 'Mei', 'CNY', 'CNY', 1, 100, 'Mei:100')$q$, 'not_a_member');
reset role;

-- 7. Leaving keeps you on the bill; rejoining puts you back; deleting your account drops your name.
delete from public.trip_members where trip_id = 'aaaaaaaa-0000-0000-0000-00000000000e' and user_id = '00000000-0000-0000-0000-000000000e54';
do $$ begin
  if (select removed_at from public.bill_people where name = 'Lex') is null then raise exception 'leaving not recorded'; end if;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000e54');
select public.join_trip('tok_eeeeeeeeeeeeeeeeeeeeeeee');
reset role;
do $$ begin
  if (select count(*) from public.bill_people where name = 'Lex' and removed_at is null and ready_at is null) <> 1 then raise exception 'rejoining made a second person, or kept them ready'; end if;
end $$;
delete from auth.users where id = '00000000-0000-0000-0000-000000000e54';
do $$ begin
  if not exists (select 1 from public.bill_people where name = 'Former traveller' and user_id is null and removed_at is not null) then raise exception 'name kept after deletion'; end if;
  if (select sum(amount) from public.expense_shares where expense_id = 'e0000000-0000-0000-0000-000000000001') <> 30000 then raise exception 'shares lost'; end if;
end $$;

-- 8. Deleting the trip removes the whole bill.
delete from public.trips where id = 'aaaaaaaa-0000-0000-0000-00000000000e';
do $$ begin
  if exists (select 1 from public.expenses) or exists (select 1 from public.expense_shares) or exists (select 1 from public.bill_people where trip_id = 'aaaaaaaa-0000-0000-0000-00000000000e') then raise exception 'bill left behind'; end if;
end $$;
do $$ begin raise notice 'All split bill tests passed'; end $$;
