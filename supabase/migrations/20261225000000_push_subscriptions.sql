-- Phase 2, PR 4: phone notifications (web push) for new polls and @mentions (ADR 0027).
-- One row per device that turned notifications on. People manage only their own;
-- the server reads trip mates' rows with the secret key to send a notification.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "people manage their own devices" on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "no anonymous accounts" on public.push_subscriptions as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));

grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
