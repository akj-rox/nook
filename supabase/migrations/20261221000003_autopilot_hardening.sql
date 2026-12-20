-- Keep is_owner() out of the public REST API; RLS policies keep working (they reference the function, not its schema).
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter function public.is_owner() set schema private;
revoke all on function private.is_owner() from public, anon;
grant execute on function private.is_owner() to authenticated;

-- Indexes for foreign keys used by the planner.
create index study_log_subject_idx on public.study_log (subject, logged_at desc);
create index plan_blocks_subject_idx on public.plan_blocks (subject);

-- Seed subjects (ids match Nook's built-in subjects).
insert into public.subjects (id, name) values
  ('math', 'Maths AA HL'), ('cs', 'Computer Science HL'), ('phys', 'Physics'),
  ('fr', 'French ab initio'), ('tok', 'TOK'), ('ee', 'Extended Essay'),
  ('sat', 'SAT'), ('olymp', 'AMC / IOQM')
on conflict (id) do nothing;
