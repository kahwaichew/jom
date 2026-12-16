-- Feedback from travellers (launch polish B3). Write-only for users; read in the
-- Supabase dashboard or with the secret key. Kept if the account is deleted,
-- with the user id cleared.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  page text not null default '' check (char_length(page) <= 200),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index feedback_created_at on public.feedback (created_at desc);

alter table public.feedback enable row level security;

create policy "users send their own feedback" on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "no anonymous accounts" on public.feedback as restrictive for all to authenticated
  using ((select public.is_full_account())) with check ((select public.is_full_account()));

-- New Supabase projects don't auto-grant (see 20261215). Users may insert only, never read.
grant insert on public.feedback to authenticated;
grant select, insert, delete on public.feedback to service_role;
