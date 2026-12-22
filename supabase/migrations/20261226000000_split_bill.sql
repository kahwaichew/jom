-- Phase 3: split bill (ADR 0028).
-- Anyone in a trip records what was paid, by whom and for whom; Jom works out
-- who owes whom. Money is stored as whole minor units (cents) in the currency it
-- was paid in, with the exchange rate used, so past balances never drift.
-- Writes go through functions only; members can read everything in their trips.

-- People on the bill --------------------------------------------------------------
-- Everyone in the trip, plus guests without a Jom account (a parent, a friend who
-- won't install anything). Rows are never deleted while the trip exists: someone
-- who leaves still owes, or is owed, what they were part of.

create table public.bill_people (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,   -- null for guests and deleted accounts
  is_guest boolean not null default false,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (trip_id, user_id)
);

create or replace function public.bill_guest_cap() returns integer
language sql immutable set search_path = '' as $$ select 8 $$;

create or replace function public.sync_bill_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.bill_people (trip_id, user_id, name)
      values (new.trip_id, new.user_id, coalesce((select p.display_name from public.profiles p where p.id = new.user_id), 'Traveller'))
      on conflict (trip_id, user_id) do update set removed_at = null, name = excluded.name;
    return new;
  end if;
  update public.bill_people set removed_at = now() where trip_id = old.trip_id and user_id = old.user_id;
  return old;
end;
$$;
create trigger trip_members_sync_bill after insert or delete on public.trip_members
  for each row execute function public.sync_bill_person();

create or replace function public.rename_bill_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.bill_people set name = new.display_name where user_id = new.id and removed_at is null;
  return new;
end;
$$;
create trigger profiles_rename_bill after update of display_name on public.profiles
  for each row execute function public.rename_bill_person();

-- A deleted account keeps its share of the sums, but not its name.
create or replace function public.forget_bill_person() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.user_id is not null and new.user_id is null then
    new.name := 'Former traveller';
    new.removed_at := coalesce(new.removed_at, now());
  end if;
  return new;
end;
$$;
create trigger bill_people_forget before update on public.bill_people
  for each row execute function public.forget_bill_person();

insert into public.bill_people (trip_id, user_id, name, created_at)
  select m.trip_id, m.user_id, coalesce(p.display_name, 'Traveller'), m.joined_at
  from public.trip_members m left join public.profiles p on p.id = m.user_id
  on conflict (trip_id, user_id) do nothing;

-- The bill's settings, expenses and shares -------------------------------------------

-- The one currency everything is settled in. Created with the first expense.
create table public.trip_bills (
  trip_id uuid primary key references public.trips (id) on delete cascade,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  updated_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key,                  -- made by the client, so a retry can't add it twice
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind text not null default 'expense' check (kind in ('expense', 'payment')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  category text not null default 'other' check (category in ('stay', 'food', 'transport', 'tickets', 'shopping', 'other')),
  amount bigint not null check (amount between 1 and 1000000000000),   -- minor units of currency
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  rate numeric not null check (rate > 0 and rate < 1000000000),         -- 1 unit of currency in the bill's currency
  -- Checked at commit, so deleting a trip can remove people and expenses in any order.
  paid_by uuid not null references public.bill_people (id) deferrable initially deferred,
  split text not null default 'equal' check (split in ('equal', 'exact')),
  spent_on date not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Soft delete: Realtime can't filter delete events by trip.
  deleted_at timestamptz
);
create index expenses_trip_idx on public.expenses (trip_id, spent_on desc) where deleted_at is null;

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  person_id uuid not null references public.bill_people (id) deferrable initially deferred,
  amount bigint not null check (amount >= 0),    -- minor units of the expense's currency; shares add up to its amount
  primary key (expense_id, person_id)
);

-- Functions ---------------------------------------------------------------------------

-- Adds an expense or a payment, or changes one (same id). A payment is money handed
-- from paid_by to the one person in p_shares. p_base is the bill currency p_rate was
-- worked out for; it is refused if someone changed the bill's currency meanwhile.
-- p_shares: [{"person": "<bill_people id>", "amount": 1200}, ...]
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

  if jsonb_typeof(p_shares) is distinct from 'array' then raise exception 'expense_invalid'; end if;
  v_count := jsonb_array_length(p_shares);
  if v_count = 0
     or (select count(distinct s ->> 'person') from jsonb_array_elements(p_shares) s) <> v_count
     or (select sum((s ->> 'amount')::bigint) from jsonb_array_elements(p_shares) s) is distinct from p_amount
     or (select count(*) from public.bill_people b where b.trip_id = p_trip
           and b.id in (select (s ->> 'person')::uuid from jsonb_array_elements(p_shares) s)) <> v_count
     or not exists (select 1 from public.bill_people b where b.trip_id = p_trip and b.id = p_paid_by)
     or (p_kind = 'payment' and (v_count <> 1 or (p_shares -> 0 ->> 'person')::uuid = p_paid_by))
  then raise exception 'expense_invalid'; end if;

  insert into public.expenses (id, trip_id, kind, title, category, amount, currency, rate, paid_by, split, spent_on, created_by)
    values (p_id, p_trip, p_kind, btrim(p_title), p_category, p_amount, p_currency, p_rate, p_paid_by, p_split, p_spent_on, v_user)
    on conflict (id) do update set title = excluded.title, category = excluded.category, amount = excluded.amount,
      currency = excluded.currency, rate = excluded.rate, paid_by = excluded.paid_by, split = excluded.split,
      spent_on = excluded.spent_on, updated_at = now();
  delete from public.expense_shares where expense_id = p_id;
  insert into public.expense_shares (expense_id, person_id, amount)
    select p_id, (s ->> 'person')::uuid, (s ->> 'amount')::bigint from jsonb_array_elements(p_shares) s;
end;
$$;

-- Whoever added it, or the trip's owner.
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
end;
$$;

-- Owner only, and only until the first payment: after that, people have settled
-- real amounts. p_factor: 1 unit of p_from in p_to.
create or replace function public.set_bill_currency(p_trip uuid, p_from text, p_to text, p_factor numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_base text;
begin
  if v_user is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  if not exists (select 1 from public.trips t where t.id = p_trip and t.owner_id = v_user) then raise exception 'owner_only'; end if;
  insert into public.trip_bills (trip_id, currency) values (p_trip, p_from) on conflict (trip_id) do nothing;
  select currency into v_base from public.trip_bills where trip_id = p_trip for update;
  if v_base <> p_from then raise exception 'bill_currency_changed'; end if;
  if p_from = p_to then return; end if;
  if exists (select 1 from public.expenses where trip_id = p_trip and kind = 'payment' and deleted_at is null) then
    raise exception 'bill_settling';
  end if;
  update public.expenses set rate = case when currency = p_to then 1 else rate * p_factor end, updated_at = now()
    where trip_id = p_trip and deleted_at is null;
  update public.trip_bills set currency = p_to, updated_at = now() where trip_id = p_trip;
end;
$$;

-- Someone without Jom. Any member can add one.
create or replace function public.add_bill_guest(p_trip uuid, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  if not public.is_trip_member(p_trip) then raise exception 'not_a_member'; end if;
  perform pg_advisory_xact_lock(hashtextextended('bill_people:' || p_trip::text, 0));
  if exists (select 1 from public.bill_people where trip_id = p_trip and removed_at is null and lower(name) = lower(btrim(p_name))) then
    raise exception 'guest_name_taken';
  end if;
  if (select count(*) from public.bill_people where trip_id = p_trip and is_guest and removed_at is null) >= public.bill_guest_cap() then
    raise exception 'too_many_guests';
  end if;
  insert into public.bill_people (trip_id, is_guest, name) values (p_trip, true, btrim(p_name)) returning id into v_id;
  return v_id;
end;
$$;

-- Takes a guest off the bill, if nothing on it involves them.
create or replace function public.remove_bill_guest(p_person uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_person public.bill_people;
begin
  if auth.uid() is null or not public.is_full_account() then raise exception 'not_authenticated'; end if;
  select * into v_person from public.bill_people where id = p_person and is_guest;
  if v_person.id is null or not public.is_trip_member(v_person.trip_id) then raise exception 'not_a_member'; end if;
  if exists (
    select 1 from public.expenses e where e.trip_id = v_person.trip_id and e.deleted_at is null
      and (e.paid_by = p_person or exists (select 1 from public.expense_shares s where s.expense_id = e.id and s.person_id = p_person))
  ) then raise exception 'guest_in_use'; end if;
  update public.bill_people set removed_at = now() where id = p_person;
end;
$$;

-- Row-level security: members read; all writes go through the functions above. ---------

alter table public.bill_people enable row level security;
alter table public.trip_bills enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;

create policy "members read bill people" on public.bill_people for select to authenticated
  using ((select public.is_trip_member(trip_id)));
create policy "members read bill settings" on public.trip_bills for select to authenticated
  using ((select public.is_trip_member(trip_id)));
create policy "members read expenses" on public.expenses for select to authenticated
  using ((select public.is_trip_member(trip_id)));
create policy "members read shares" on public.expense_shares for select to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_trip_member(e.trip_id)));

do $$
declare t text;
begin
  foreach t in array array['bill_people', 'trip_bills', 'expenses', 'expense_shares'] loop
    execute format(
      'create policy "no anonymous accounts" on public.%I as restrictive for all to authenticated
         using ((select public.is_full_account())) with check ((select public.is_full_account()))', t);
  end loop;
end $$;

grant select on public.bill_people, public.trip_bills, public.expenses, public.expense_shares to authenticated;
grant select, insert, update, delete on public.bill_people, public.trip_bills, public.expenses, public.expense_shares to service_role;

revoke execute on function
  public.sync_bill_person(), public.rename_bill_person(), public.forget_bill_person(),
  public.save_expense(uuid, uuid, text, text, text, bigint, text, text, numeric, uuid, text, date, jsonb),
  public.delete_expense(uuid), public.set_bill_currency(uuid, text, text, numeric),
  public.add_bill_guest(uuid, text), public.remove_bill_guest(uuid)
  from public, anon;
grant execute on function
  public.save_expense(uuid, uuid, text, text, text, bigint, text, text, numeric, uuid, text, date, jsonb),
  public.delete_expense(uuid), public.set_bill_currency(uuid, text, text, numeric),
  public.add_bill_guest(uuid, text), public.remove_bill_guest(uuid)
  to authenticated, service_role;

-- Realtime: the Budget tab reloads when someone else changes the bill.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.expenses, public.bill_people, public.trip_bills;
  end if;
end $$;
