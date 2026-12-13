-- City pools are server-only: browsers (anon or signed in) cannot read or write them.
\set ON_ERROR_STOP on

set role service_role;
insert into public.city_pools (city_key, city, country, status) values ('JP:tokyo', 'Tokyo', 'JP', 'ready');
do $$ begin
  if (select count(*) from public.city_pools) <> 1 then raise exception 'service role cannot read city pools'; end if;
end $$;
reset role;

do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    execute format('set role %I', r);
    begin
      perform 1 from public.city_pools;
      raise exception '% can read city pools', r;
    exception when insufficient_privilege then null; -- expected: no grant
    end;
    begin
      insert into public.city_pools (city_key, city, country) values ('XX:x', 'X', 'XX');
      raise exception '% can write city pools', r;
    exception when insufficient_privilege then null;
    end;
    reset role;
  end loop;
end $$;

\echo 'All city pool tests passed'
