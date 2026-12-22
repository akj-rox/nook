-- Unfinished work no longer disappears.
-- 1. A block can be done (the time counts) but its task not finished: the task goes back on the list.
-- 2. The planner sees blocks left over from the last 7 days, and tasks stuck on old blocks.
-- 3. A rescheduled assessment moves to its new date instead of being listed twice.

alter table public.plan_blocks add column if not exists unfinished boolean not null default false;
grant update (unfinished) on public.plan_blocks to authenticated;

create or replace function public.sync_task_from_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.task_id is null then return new; end if;
  if new.status = 'done' and (old.status is distinct from 'done' or new.unfinished is distinct from old.unfinished) then
    update public.tasks set status = case when new.unfinished then 'open' else 'done' end
    where id = new.task_id and status <> 'dropped';
  elsif new.status = 'skipped' and old.status is distinct from 'skipped' then
    update public.tasks set status = 'open' where id = new.task_id and status = 'planned';
  end if;
  return new;
end;
$$;
revoke all on function public.sync_task_from_block() from public, anon, authenticated;
drop trigger if exists plan_blocks_task_sync on public.plan_blocks;
create trigger plan_blocks_task_sync after update of status, unfinished on public.plan_blocks
  for each row execute function public.sync_task_from_block();

create or replace function nook.upsert_assessments(p_subject text, p_items jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  x jsonb;
  i integer := 0;
  v_title text;
  v_kind text;
  v_due date;
begin
  for x in select * from jsonb_array_elements(nook.require_array(p_items, 'assessments')) loop
    i := i + 1;
    v_title := nullif(trim(x->>'title'), '');
    if v_title is null then
      raise exception 'Assessment #% has no "title".', i;
    end if;
    v_kind := nullif(lower(trim(x->>'kind')), '');
    v_due := (x->>'due_date')::date;
    if not exists (select 1 from public.assessments
                   where subject = p_subject and title = v_title and due_date is not distinct from v_due) then
      if v_due is null then
        -- No date given: it means the one already listed under this title.
        select due_date into v_due from public.assessments
        where subject = p_subject and title = v_title
        order by done, due_date desc nulls last limit 1;
      else
        -- A new date for something still to come: move it instead of listing it twice.
        update public.assessments set due_date = v_due
        where id = (select a.id from public.assessments a
                    where a.subject = p_subject and a.title = v_title and not a.done
                      and (a.due_date is null or a.due_date >= nook.today())
                      and not exists (select 1 from jsonb_array_elements(p_items) o
                                      where trim(o->>'title') = v_title and (o->>'due_date')::date = a.due_date)
                    order by a.due_date nulls first limit 1);
      end if;
    end if;
    insert into public.assessments as a
      (subject, title, kind, due_date, done, mark, max_mark, ib_grade, comment)
    values (p_subject, v_title, coalesce(v_kind, 'test'), v_due,
            coalesce((x->>'done')::boolean, (x->>'mark') is not null or (x->>'ib_grade') is not null),
            (x->>'mark')::numeric, (x->>'max_mark')::numeric, (x->>'ib_grade')::smallint,
            nullif(trim(x->>'comment'), ''))
    on conflict on constraint assessments_unique do update set
      kind = coalesce(v_kind, a.kind),
      done = coalesce((x->>'done')::boolean, a.done or (x->>'mark') is not null or (x->>'ib_grade') is not null),
      mark = coalesce((x->>'mark')::numeric, a.mark),
      max_mark = coalesce((x->>'max_mark')::numeric, a.max_mark),
      ib_grade = coalesce((x->>'ib_grade')::smallint, a.ib_grade),
      comment = coalesce(nullif(trim(x->>'comment'), ''), a.comment);
  end loop;
  return i;
end;
$$;

create or replace function nook.planning_context(p_date date default null)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  d date := coalesce(p_date, nook.today() + 1);
  t date := nook.today();
begin
  return jsonb_build_object(
    'plan_date', d,
    'weekday', trim(to_char(d, 'Day')),
    'today', t,
    'rules', jsonb_build_array(
      'Nearest deadline first; then weak or shaky topics in subjects furthest below target grade; then subjects not studied recently; occasionally a short review of a solid topic not practised for 3+ weeks.',
      'At most 3 different subjects in the core plan. Hardest block first.',
      'Each block is one exact task (prefer open_tasks; otherwise a concrete task from the summary or latest study log). Never a vague "study X".',
      'Core focus time = recent average of done minutes + 10%, between 90 and 240 minutes, capped by day_context.available_min. If no history, about 150 minutes.',
      'Block length follows the subject''s usual rhythm (e.g. 50/10, 25/5, 90/20). Breaks go in break_min.',
      'Optional bonus blocks (bonus = true) may follow the core plan, at most 2.',
      'Every block gets a one-line reason the student will see.',
      'Do not overload the day: if recent days show many skipped blocks, plan less, not more.',
      'carried_over lists blocks from the last 7 days that were never done or were marked not finished. Fit the ones that still matter in early; leave out the rest.'
    ),
    'day_context', (select to_jsonb(c) from public.day_context c where c.day = d),
    'existing_plan', (select coalesce(jsonb_agg(to_jsonb(b) order by b.position), '[]'::jsonb)
      from public.plan_blocks b where b.plan_date = d),
    'carried_over', (select coalesce(jsonb_agg(jsonb_build_object('plan_date', b.plan_date, 'subject', b.subject,
        'task_id', b.task_id, 'title', b.title, 'minutes', b.minutes, 'bonus', b.bonus,
        'done_min', coalesce(b.actual_min, 0), 'why', case when b.unfinished then 'not finished' else 'not done' end)
        order by b.plan_date desc, b.position), '[]'::jsonb)
      from public.plan_blocks b
      where b.plan_date < d and b.plan_date >= t - 7
        and (b.status in ('planned', 'active') or (b.status = 'done' and b.unfinished))
        and not exists (select 1 from public.tasks k where k.id = b.task_id and k.status in ('done', 'dropped'))
        -- already planned again later: that newer block is the one that counts
        and not exists (select 1 from public.plan_blocks n where n.plan_date > b.plan_date
                        and (n.task_id = b.task_id or (n.subject = b.subject and n.title = b.title)))),
    'last_7_days', (select coalesce(jsonb_agg(day_row order by day_row->>'day'), '[]'::jsonb) from (
      select jsonb_build_object(
        'day', g.day,
        'planned_min', (select coalesce(sum(minutes), 0) from public.plan_blocks where plan_date = g.day and not bonus),
        'blocks_done', (select count(*) from public.plan_blocks where plan_date = g.day and status = 'done'),
        'blocks_skipped', (select count(*) from public.plan_blocks where plan_date = g.day and status = 'skipped'),
        'studied_min', (select coalesce(sum(minutes), 0) from public.sessions
                        where (started_at at time zone 'Asia/Kolkata')::date = g.day),
        'avg_rating', (select round(avg(rating), 1) from public.sessions
                       where (started_at at time zone 'Asia/Kolkata')::date = g.day)
      ) as day_row
      from (select t - n as day from generate_series(1, 7) as n) g) days),
    'subjects', (select coalesce(jsonb_agg(subj order by subj->>'id'), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', s.id, 'name', s.name, 'target_grade', s.target_grade, 'current_grade', s.current_grade,
        'confidence', st.confidence, 'summary', st.summary, 'summary_updated', st.updated_at,
        'minutes_last_7_days', (select coalesce(sum(minutes), 0) from public.sessions
                                where subject = s.id and started_at >= now() - interval '7 days'),
        'last_studied', greatest(
          (select max((started_at at time zone 'Asia/Kolkata')::date) from public.sessions where subject = s.id),
          (select max((logged_at at time zone 'Asia/Kolkata')::date) from public.study_log where subject = s.id)),
        'topic_counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb)
                         from (select status, count(*) n from public.topics where subject = s.id group by status) tc),
        'weak_topics', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'status', status, 'note', note)), '[]'::jsonb)
                        from (select * from public.topics where subject = s.id and status in ('shaky', 'learning')
                              order by status desc, last_practised nulls first limit 25) w),
        'review_due', (select coalesce(jsonb_agg(name), '[]'::jsonb)
                       from (select name from public.topics where subject = s.id and status = 'solid'
                             and (last_practised is null or last_practised < d - 21)
                             order by last_practised nulls first limit 10) r),
        'upcoming', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'kind', kind, 'due_date', due_date,
                                                                  'days_left', due_date - d) order by due_date), '[]'::jsonb)
                     from public.assessments where subject = s.id and not done
                     and due_date between t and d + 60),
        'recent_grades', (select coalesce(jsonb_agg(jsonb_build_object('title', title, 'due_date', due_date, 'mark', mark,
                                                                       'max_mark', max_mark, 'ib_grade', ib_grade, 'comment', comment)), '[]'::jsonb)
                          from (select * from public.assessments where subject = s.id
                                and (mark is not null or ib_grade is not null)
                                order by due_date desc nulls last limit 5) g),
        'open_tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'topic', topic,
                                                                    'est_min', est_min, 'priority', priority)), '[]'::jsonb)
                       from (select * from public.tasks tk where tk.subject = s.id
                             -- 'planned' only hides a task while a block from today on still holds it
                             and (tk.status = 'open' or (tk.status = 'planned' and not exists (
                               select 1 from public.plan_blocks h where h.task_id = tk.id
                               and h.plan_date >= t and h.status in ('planned', 'active'))))
                             order by priority, created_at limit 20) k),
        'recent_logs', (select coalesce(jsonb_agg(jsonb_build_object('when', logged_at, 'covered', covered,
                                                                     'struggled', struggled, 'next_steps', next_steps)), '[]'::jsonb)
                        from (select * from public.study_log where subject = s.id
                              order by logged_at desc limit 3) l)
      ) as subj
      from public.subjects s
      left join public.subject_status st on st.subject = s.id) all_subjects)
  );
end;
$$;

revoke all on all functions in schema nook from public, anon, authenticated;
