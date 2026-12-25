-- Google profile pictures for trip mates (ADR 0034).
-- Only the picture's link is kept, never the picture. The existing policy on
-- profiles already limits reading to yourself and people you share a trip with,
-- and there is no update grant on this column, so only the triggers fill it.

-- The link comes from sign-in metadata, which a user can edit through the Auth
-- API. Accept Google's picture host only: any other address could log the IP
-- address of everyone in the trip.
create or replace function public.google_picture(p_meta jsonb) returns text
language sql immutable set search_path = '' as $$
  select u from (select coalesce(nullif(p_meta ->> 'avatar_url', ''), p_meta ->> 'picture') as u) m
  where u ~ '^https://lh[0-9]+\.googleusercontent\.com/[!-~]+$' and char_length(u) <= 1000
$$;

alter table public.profiles add column avatar_url text
  check (avatar_url ~ '^https://lh[0-9]+\.googleusercontent\.com/[!-~]+$' and char_length(avatar_url) <= 1000);

create or replace function public.create_profile_for_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name, avatar_url)
    values (new.id, public.default_display_name(new.raw_user_meta_data, new.email), public.google_picture(new.raw_user_meta_data))
    on conflict (id) do nothing;
  return new;
end;
$$;

-- Supabase refreshes the metadata at each Google sign-in, so a changed or removed picture follows.
create or replace function public.sync_profile_picture() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set avatar_url = public.google_picture(new.raw_user_meta_data)
    where id = new.id and avatar_url is distinct from public.google_picture(new.raw_user_meta_data);
  return new;
end;
$$;

create trigger on_auth_user_picture_changed
  after update of raw_user_meta_data on auth.users
  for each row when (old.raw_user_meta_data is distinct from new.raw_user_meta_data)
  execute function public.sync_profile_picture();

-- People who already signed in with Google.
update public.profiles p set avatar_url = public.google_picture(u.raw_user_meta_data)
  from auth.users u where u.id = p.id and public.google_picture(u.raw_user_meta_data) is not null;

revoke execute on function public.google_picture(jsonb), public.sync_profile_picture() from public, anon;
