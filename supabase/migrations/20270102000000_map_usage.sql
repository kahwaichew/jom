-- How many requests Jom made to a paid map service each day, for the whole app
-- (ADR 0040). Google's console does not let this project lower its own daily
-- limit, so Jom keeps the limit itself. Holds no trip or user details.
create table public.map_usage (
  service text not null,
  day date not null,                      -- Pacific time, like Google's billing
  used integer not null default 0 check (used >= 0),
  primary key (service, day)
);

-- Only the server counts: no policies, and no grants to anon or authenticated.
alter table public.map_usage enable row level security;
grant select, insert, update on public.map_usage to service_role;

-- Takes up to p_wanted requests from today's limit and returns how many were
-- given. The row is locked while counting, so servers asking at the same moment
-- can never take more than the limit together.
create function public.take_map_requests(p_service text, p_wanted integer, p_limit integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  today date := (now() at time zone 'America/Los_Angeles')::date;
  before_now integer;
  given integer;
begin
  if p_wanted is null or p_wanted <= 0 or p_limit is null then return 0; end if;
  insert into public.map_usage (service, day) values (p_service, today) on conflict do nothing;
  select used into before_now from public.map_usage where service = p_service and day = today for update;
  given := greatest(0, least(p_wanted, p_limit - before_now));
  update public.map_usage set used = used + given where service = p_service and day = today;
  return given;
end $$;

revoke execute on function public.take_map_requests(text, integer, integer) from public, anon, authenticated;
grant execute on function public.take_map_requests(text, integer, integer) to service_role;
