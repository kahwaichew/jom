-- The daily map limit: never over the limit, a new day starts fresh, and only the server can count.
\set ON_ERROR_STOP on

set role service_role;
do $$ begin
  if public.take_map_requests('google-routes', 200, 300) <> 200 then raise exception 'first take should be given in full'; end if;
  if public.take_map_requests('google-routes', 200, 300) <> 100 then raise exception 'second take should get what is left'; end if;
  if public.take_map_requests('google-routes', 1, 300) <> 0 then raise exception 'nothing should be left'; end if;
  if public.take_map_requests('google-routes', -5, 300) <> 0 then raise exception 'a negative take must not give requests back'; end if;
  if (select used from public.map_usage where service = 'google-routes') <> 300 then raise exception 'count should be 300'; end if;
  if public.take_map_requests('other', 5, 300) <> 5 then raise exception 'services are counted apart'; end if;
  update public.map_usage set day = day - 1 where service = 'google-routes';
  if public.take_map_requests('google-routes', 10, 300) <> 10 then raise exception 'a new day should start fresh'; end if;
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set role %I', r);
    begin
      perform public.take_map_requests('google-routes', 1, 300);
      raise exception '% can use up the map limit', r;
    exception when insufficient_privilege then null;
    end;
    begin
      perform 1 from public.map_usage;
      raise exception '% can read map usage', r;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
end $$;

\echo 'All map usage tests passed'
