-- "Ask the group" can also offer "Give it more time" and "Move to another day" (ADR 0026 update).
-- The owner picks the day when applying a winning "move", so the option stores only the action.
do $$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
    where con.conrelid = 'public.poll_options'::regclass and con.contype = 'c' and pg_get_constraintdef(con.oid) like '%action%'
  loop
    execute format('alter table public.poll_options drop constraint %I', c);
  end loop;
end $$;

alter table public.poll_options
  add constraint poll_options_action_check check (action in ('keep', 'replace', 'remove', 'more_time', 'move'));
