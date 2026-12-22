-- Split bill, part 2 (ADR 0029): split by percentage, and "ready to settle".
-- Each member says when they've added everything they paid. Final amounts and
-- payments open once every member is ready; changing the bill takes your ready back.

alter table public.expenses drop constraint expenses_split_check;
alter table public.expenses add constraint expenses_split_check check (split in ('equal', 'percent', 'exact'));
-- Hundredths of a percent (3333 = 33.33%), kept so an edit shows what was typed. Amounts still decide the sums.
alter table public.expense_shares add column percent integer check (percent between 0 and 10000);

-- Members only: guests without Jom have nothing to tap, so nobody waits for them.
alter table public.bill_people add column ready_at timestamptz;

-- Joining (again) starts as not ready.
create or replace function public.sync_bill_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.bill_people (trip_id, user_id, name)
      values (new.trip_id, new.user_id, coalesce((select p.display_name from public.profiles p where p.id = new.user_id), 'Traveller'))
      on conflict (trip_id, user_id) do update set removed_at = null, ready_at = null, name = excluded.name;
    return new;
  end if;
  update public.bill_people set removed_at = now() where trip_id = old.trip_id and user_id = old.user_id;
  return old;
end;
$$;

-- Same as 20261226, plus percentages and the ready rules.
create or replace function public.save_expense(
  p_trip uuid, p_id uuid, p_kind text, p_title text, p_category text, p_amount bigint, p_currency text,
  p_base text, p_rate numeric, p_paid_by uuid, p_split text, p_spent_on date, p_shares jsonb
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old public.expenses;
  v_base text;
  v_count integer;
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  if not public.is_trip_member(p_trip) then raise exception 'not_a_member'; end if;

  -- One writer at a time per bill, so the currency can't change under us.
  insert into public.trip_bills (trip_id, currency) values (p_trip, p_base) on conflict (trip_id) do nothing;
  select currency into v_base from public.trip_bills where trip_id = p_trip for update;
  if v_base <> p_base then raise exception 'bill_currency_changed'; end if;
  if p_currency = v_base and p_rate <> 1 then raise exception 'expense_invalid'; end if;

  select * into v_old from public.expenses where id = p_id;
  if v_old.id is not null then
    if v_old.trip_id <> p_trip or v_old.deleted_at is not null or v_old.kind <> p_kind then raise exception 'expense_not_found'; end if;
    if v_old.created_by is distinct from v_user
       and not exists (select 1 from public.trips t where t.id = p_trip and t.owner_id = v_user) then
      raise exception 'expense_not_yours';
    end if;
  elsif (select count(*) from public.expenses where trip_id = p_trip and deleted_at is null) >= 500 then
    raise exception 'bill_full';
  end if;

  if p_kind = 'payment' then
    -- Payments follow the final amounts, so an out-of-date screen can't record an old one.
    if exists (select 1 from public.bill_people where trip_id = p_trip and user_id is not null and removed_at is null and ready_at is null) then
      raise exception 'not_everyone_ready';
    end if;
    -- The same money can be marked twice: by both people, or by one tapping again before the screen updates.
    if v_old.id is null and exists (
      select 1 from public.expenses e join public.expense_shares s on s.expense_id = e.id
      where e.trip_id = p_trip and e.kind = 'payment' and e.deleted_at is null and e.paid_by = p_paid_by and e.amount = p_amount
        and s.person_id::text = p_shares -> 0 ->> 'person' and e.created_at > now() - interval '10 minutes'
    ) then raise exception 'already_settled'; end if;
  end if;

  if jsonb_typeof(p_shares) is distinct from 'array' then raise exception 'expense_invalid'; end if;
  v_count := jsonb_array_length(p_shares);
  if v_count = 0
     or (select count(distinct s ->> 'person') from jsonb_array_elements(p_shares) s) <> v_count
     or (select sum((s ->> 'amount')::bigint) from jsonb_array_elements(p_shares) s) is distinct from p_amount
     or (select count(*) from public.bill_people b where b.trip_id = p_trip
           and b.id in (select (s ->> 'person')::uuid from jsonb_array_elements(p_shares) s)) <> v_count
     or not exists (select 1 from public.bill_people b where b.trip_id = p_trip and b.id = p_paid_by)
     or (p_split = 'percent' and (select sum((s ->> 'percent')::integer) from jsonb_array_elements(p_shares) s) is distinct from 10000)
     or (p_kind = 'payment' and (v_count <> 1 or (p_shares -> 0 ->> 'person')::uuid = p_paid_by))
  then raise exception 'expense_invalid'; end if;

  insert into public.expenses (id, trip_id, kind, title, category, amount, currency, rate, paid_by, split, spent_on, created_by)
    values (p_id, p_trip, p_kind, btrim(p_title), p_category, p_amount, p_currency, p_rate, p_paid_by, p_split, p_spent_on, v_user)
    on conflict (id) do update set title = excluded.title, category = excluded.category, amount = excluded.amount,
      currency = excluded.currency, rate = excluded.rate, paid_by = excluded.paid_by, split = excluded.split,
      spent_on = excluded.spent_on, updated_at = now();
  delete from public.expense_shares where expense_id = p_id;
  insert into public.expense_shares (expense_id, person_id, amount, percent)
    select p_id, (s ->> 'person')::uuid, (s ->> 'amount')::bigint,
           case when p_split = 'percent' then (s ->> 'percent')::integer end
    from jsonb_array_elements(p_shares) s;
  -- Changing the bill means you weren't done adding after all.
  if p_kind = 'expense' then
    update public.bill_people set ready_at = null where trip_id = p_trip and user_id = v_user and ready_at is not null;
  end if;
end;
$$;

create or replace function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old public.expenses;
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  select * into v_old from public.expenses where id = p_id;
  if v_old.id is null or not public.is_trip_member(v_old.trip_id) then raise exception 'expense_not_found'; end if;
  if v_old.created_by is distinct from v_user
     and not exists (select 1 from public.trips t where t.id = v_old.trip_id and t.owner_id = v_user) then
    raise exception 'expense_not_yours';
  end if;
  update public.expenses set deleted_at = now(), updated_at = now() where id = p_id and deleted_at is null;
  if v_old.kind = 'expense' then
    update public.bill_people set ready_at = null where trip_id = v_old.trip_id and user_id = v_user and ready_at is not null;
  end if;
end;
$$;

-- Yourself, or anyone when you own the trip (for the friend who never taps it).
create or replace function public.set_bill_ready(p_person uuid, p_ready boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_person public.bill_people;
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  select * into v_person from public.bill_people where id = p_person and user_id is not null and removed_at is null;
  if v_person.id is null or not public.is_trip_member(v_person.trip_id) then raise exception 'not_a_member'; end if;
  if v_person.user_id <> v_user and not exists (select 1 from public.trips t where t.id = v_person.trip_id and t.owner_id = v_user) then
    raise exception 'ready_not_yours';
  end if;
  update public.bill_people set ready_at = case when p_ready then coalesce(ready_at, now()) end where id = p_person;
end;
$$;

revoke execute on function public.set_bill_ready(uuid, boolean) from public, anon;
grant execute on function public.set_bill_ready(uuid, boolean) to authenticated, service_role;
