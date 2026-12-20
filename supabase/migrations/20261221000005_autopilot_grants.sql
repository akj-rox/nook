-- Signed-in clients (still limited to the owner by RLS) get only what Nook needs.
grant usage on schema public to authenticated;
grant select on public.subjects, public.subject_status, public.topics, public.assessments,
  public.tasks, public.study_log, public.plan_blocks, public.sessions, public.day_context to authenticated;
grant update (status, actual_min, rating) on public.plan_blocks to authenticated;
grant insert, update on public.sessions to authenticated;
grant insert, update on public.day_context to authenticated;

-- Finishing or skipping a block updates its task; run that as the table owner so clients
-- don't need write access to tasks.
alter function public.sync_task_from_block() security definer;
revoke all on function public.sync_task_from_block() from public, anon, authenticated;
