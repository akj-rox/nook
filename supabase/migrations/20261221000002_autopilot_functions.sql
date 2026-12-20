-- Nook Autopilot: the fixed entry points.
-- Projects:  nook.push_status(subject, json), nook.log_study(subject, json), nook.subject_context(subject)
-- Planner:   nook.planning_context(date), nook.save_plan(date, json, force)
-- The `nook` schema is not exposed to the browser API; only admin connections can call it.

create schema if not exists nook;
revoke all on schema nook from public, anon, authenticated;

-- ---------- helpers ----------
create or replace function nook.today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date;
$$;

create or replace function nook.check_subject(p_subject text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  s text := lower(trim(coalesce(p_subject, '')));
begin
  if not exists (select 1 from public.subjects where id = s) then
    raise exception 'Unknown subject "%". Use one of: %', p_subject,
      (select string_agg(id || ' (' || name || ')', ', ' order by id) from public.subjects);
  end if;
  return s;
end;
$$;

create or replace function nook.topic_status(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := replace(lower(trim(p)), ' ', '_');
begin
  if p is null then return null; end if;
  v := case v
    when 'weak' then 'shaky'
    when 'strong' then 'solid'
    when 'mastered' then 'solid'
    when 'in_progress' then 'learning'
    when 'started' then 'learning'
    when 'not_yet' then 'not_started'
    when 'todo' then 'not_started'
    else v end;
  if v not in ('not_started', 'learning', 'shaky', 'solid') then
    raise exception 'Topic status "%" is not valid. Use not_started, learning, shaky or solid.', p;
  end if;
  return v;
end;
$$;

create or replace function nook.require_array(p jsonb, p_label text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or jsonb_typeof(p) = 'null' then return '[]'::jsonb; end if;
  if jsonb_typeof(p) <> 'array' then
    raise exception '"%" must be a JSON array.', p_label;
  end if;
  return p;
end;
$$;

-- ---------- upserts shared by push_status and log_study ----------
create or replace function nook.upsert_topics(p_subject text, p_items jsonb, p_practised date)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  x jsonb;
  i integer := 0;
  v_name text;
begin
  for x in select * from jsonb_array_elements(nook.require_array(p_items, 'topics')) loop
    i := i + 1;
    v_name := nullif(trim(x->>'name'), '');
    if v_name is null then
      raise exception 'Topic #% has no "name".', i;
    end if;
    insert into public.topics as t (subject, code, name, status, last_practised, note)
    values (p_subject, nullif(trim(x->>'code'), ''), v_name,
            coalesce(nook.topic_status(x->>'status'), 'not_started'),
            coalesce((x->>'last_practised')::date, p_practised),
            nullif(trim(x->>'note'), ''))
    on conflict (subject, name) do update set
      code = coalesce(nullif(trim(x->>'code'), ''), t.code),
      status = coalesce(nook.topic_status(x->>'status'), t.status),
      last_practised = greatest(t.last_practised, coalesce((x->>'last_practised')::date, p_practised)),
      note = coalesce(nullif(trim(x->>'note'), ''), t.note);
  end loop;
  return i;
end;
$$;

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
begin
  for x in select * from jsonb_array_elements(nook.require_array(p_items, 'assessments')) loop
    i := i + 1;
    v_title := nullif(trim(x->>'title'), '');
    if v_title is null then
      raise exception 'Assessment #% has no "title".', i;
    end if;
    v_kind := nullif(lower(trim(x->>'kind')), '');
    insert into public.assessments as a
      (subject, title, kind, due_date, done, mark, max_mark, ib_grade, comment)
    values (p_subject, v_title, coalesce(v_kind, 'test'), (x->>'due_date')::date,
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

create or replace function nook.upsert_tasks(p_subject text, p_items jsonb, p_source text)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  x jsonb;
  i integer := 0;
  v_title text;
  v_status text;
begin
  for x in select * from jsonb_array_elements(nook.require_array(p_items, 'tasks')) loop
    i := i + 1;
    v_title := nullif(trim(x->>'title'), '');
    if v_title is null then
      raise exception 'Task #% has no "title".', i;
    end if;
    v_status := nullif(lower(trim(x->>'status')), '');
    insert into public.tasks as t (subject, title, topic, est_min, priority, status, source)
    values (p_subject, v_title, nullif(trim(x->>'topic'), ''),
            coalesce((x->>'est_min')::smallint, 30), coalesce((x->>'priority')::smallint, 3),
            coalesce(v_status, 'open'), p_source)
    on conflict (subject, title) do update set
      topic = coalesce(nullif(trim(x->>'topic'), ''), t.topic),
      est_min = coalesce((x->>'est_min')::smallint, t.est_min),
      priority = coalesce((x->>'priority')::smallint, t.priority),
      status = coalesce(v_status, t.status);
  end loop;
  return i;
end;
$$;

create or replace function nook.unknown_keys(p jsonb, p_allowed text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(k, ', ' order by k)
  from jsonb_object_keys(p) as k
  where k <> all (p_allowed);
$$;

-- ---------- Projects ----------
create or replace function nook.push_status(p_subject text, p jsonb)
returns text
language plpgsql
set search_path = ''
as $$
declare
  s text := nook.check_subject(p_subject);
  src text := 'project:' || nook.check_subject(p_subject);
  n_topics integer;
  n_assess integer;
  n_tasks integer;
  ignored text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'The second argument must be a JSON object.';
  end if;

  if nullif(trim(p->>'summary'), '') is not null then
    insert into public.subject_status as ss (subject, summary, confidence, source)
    values (s, trim(p->>'summary'), (p->>'confidence')::smallint, src)
    on conflict (subject) do update set
      summary = excluded.summary,
      confidence = coalesce(excluded.confidence, ss.confidence),
      source = excluded.source;
  end if;

  update public.subjects set
    current_grade = coalesce((p->>'current_grade')::smallint, current_grade),
    target_grade = coalesce((p->>'target_grade')::smallint, target_grade),
    project_url = coalesce(nullif(trim(p->>'project_url'), ''), project_url)
  where id = s;

  n_topics := nook.upsert_topics(s, p->'topics', null);
  n_assess := nook.upsert_assessments(s, p->'assessments');
  n_tasks := nook.upsert_tasks(s, p->'tasks', src);

  ignored := nook.unknown_keys(p, array['summary', 'confidence', 'current_grade', 'target_grade',
                                        'project_url', 'topics', 'assessments', 'tasks']);
  return format('Saved to Nook for %s: summary %s, %s topics, %s assessments, %s tasks.%s',
                s, case when p ? 'summary' then 'updated' else 'unchanged' end,
                n_topics, n_assess, n_tasks,
                coalesce(' Ignored unknown fields: ' || ignored || '.', ''));
end;
$$;

create or replace function nook.log_study(p_subject text, p jsonb)
returns text
language plpgsql
set search_path = ''
as $$
declare
  s text := nook.check_subject(p_subject);
  src text := 'project:' || nook.check_subject(p_subject);
  n_topics integer;
  n_tasks integer;
  n_assess integer;
  ignored text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'The second argument must be a JSON object.';
  end if;
  if nullif(trim(p->>'covered'), '') is null then
    raise exception '"covered" is required: what was studied in this chat.';
  end if;

  insert into public.study_log (subject, covered, struggled, next_steps, minutes, source)
  values (s, trim(p->>'covered'), nullif(trim(p->>'struggled'), ''),
          nullif(trim(coalesce(p->>'next_steps', p->>'next')), ''),
          (p->>'minutes')::smallint, src);

  n_topics := nook.upsert_topics(s, p->'topics', nook.today());
  n_tasks := nook.upsert_tasks(s, p->'tasks', src);
  n_assess := nook.upsert_assessments(s, p->'assessments');

  ignored := nook.unknown_keys(p, array['covered', 'struggled', 'next_steps', 'next', 'minutes',
                                        'topics', 'tasks', 'assessments']);
  return format('Logged to Nook for %s: study note saved, %s topics, %s tasks, %s assessments updated.%s',
                s, n_topics, n_tasks, n_assess,
                coalesce(' Ignored unknown fields: ' || ignored || '.', ''));
end;
$$;

create or replace function nook.subject_context(p_subject text)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  s text := nook.check_subject(p_subject);
  d date := nook.today();
begin
  return jsonb_build_object(
    'today', d,
    'subject', (select to_jsonb(x) from public.subjects x where x.id = s),
    'todays_blocks', (select coalesce(jsonb_agg(jsonb_build_object(
        'position', b.position, 'title', b.title, 'minutes', b.minutes,
        'reason', b.reason, 'status', b.status) order by b.position), '[]'::jsonb)
      from public.plan_blocks b where b.plan_date = d and b.subject = s),
    'minutes_last_7_days', (select coalesce(sum(minutes), 0) from public.sessions
      where subject = s and started_at >= now() - interval '7 days'),
    'upcoming', (select coalesce(jsonb_agg(jsonb_build_object(
        'title', a.title, 'kind', a.kind, 'due_date', a.due_date) order by a.due_date), '[]'::jsonb)
      from public.assessments a where a.subject = s and not a.done and a.due_date >= d),
    'open_tasks', (select coalesce(jsonb_agg(jsonb_build_object(
        'title', t.title, 'topic', t.topic, 'est_min', t.est_min, 'priority', t.priority, 'status', t.status)
        order by t.priority, t.created_at), '[]'::jsonb)
      from public.tasks t where t.subject = s and t.status in ('open', 'planned')),
    'recent_logs', (select coalesce(jsonb_agg(to_jsonb(l) - 'id' - 'subject' order by l.logged_at desc), '[]'::jsonb)
      from (select * from public.study_log where subject = s order by logged_at desc limit 3) l)
  );
end;
$$;

-- ---------- Planner ----------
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
      'Do not overload the day: if recent days show many skipped blocks, plan less, not more.'
    ),
    'day_context', (select to_jsonb(c) from public.day_context c where c.day = d),
    'existing_plan', (select coalesce(jsonb_agg(to_jsonb(b) order by b.position), '[]'::jsonb)
      from public.plan_blocks b where b.plan_date = d),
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
                       from (select * from public.tasks where subject = s.id and status = 'open'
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

create or replace function nook.save_plan(p_date date, p_blocks jsonb, p_force boolean default false)
returns text
language plpgsql
set search_path = ''
as $$
declare
  x jsonb;
  i integer := 0;
  v_offset integer;
  v_subject text;
  v_task public.tasks;
  v_title text;
  v_minutes integer;
  core_min integer := 0;
  bonus_min integer := 0;
begin
  if p_date is null or p_date < nook.today() then
    raise exception 'Plan date must be today or later (today is %).', nook.today();
  end if;
  p_blocks := nook.require_array(p_blocks, 'blocks');
  if jsonb_array_length(p_blocks) not between 1 and 20 then
    raise exception 'A plan needs between 1 and 20 blocks.';
  end if;
  if not p_force and exists (select 1 from public.plan_blocks
                             where plan_date = p_date and status <> 'planned') then
    raise exception 'The plan for % is locked because the day has started. Only replace it if the student explicitly asked (force => true); finished blocks are kept.', p_date;
  end if;

  -- Release tasks held by the blocks being replaced, then remove those blocks.
  update public.tasks set status = 'open'
  where status = 'planned'
    and id in (select task_id from public.plan_blocks where plan_date = p_date and status = 'planned');
  delete from public.plan_blocks where plan_date = p_date and status = 'planned';

  select coalesce(max(position), 0) into v_offset from public.plan_blocks where plan_date = p_date;

  for x in select * from jsonb_array_elements(p_blocks) loop
    i := i + 1;
    v_subject := nook.check_subject(x->>'subject');
    v_task := null;
    if (x->>'task_id') is not null then
      select * into v_task from public.tasks where id = (x->>'task_id')::bigint;
      if v_task.id is null or v_task.subject <> v_subject then
        raise exception 'Block #%: task_id % does not exist for subject %.', i, x->>'task_id', v_subject;
      end if;
    end if;
    v_title := coalesce(nullif(trim(x->>'title'), ''), v_task.title);
    if v_title is null then
      raise exception 'Block #% needs a "title" (or a task_id).', i;
    end if;
    v_minutes := coalesce((x->>'minutes')::integer, v_task.est_min);
    if v_minutes is null then
      raise exception 'Block #% needs "minutes".', i;
    end if;

    insert into public.plan_blocks (plan_date, position, subject, task_id, title, minutes, break_min, reason, bonus)
    values (p_date, v_offset + i, v_subject, v_task.id, v_title, v_minutes,
            coalesce((x->>'break_min')::smallint, 10), nullif(trim(x->>'reason'), ''),
            coalesce((x->>'bonus')::boolean, false));

    if v_task.id is not null then
      update public.tasks set status = 'planned' where id = v_task.id and status = 'open';
    end if;
    if coalesce((x->>'bonus')::boolean, false) then
      bonus_min := bonus_min + v_minutes;
    else
      core_min := core_min + v_minutes;
    end if;
  end loop;

  return format('Saved %s blocks for %s: %s min core focus%s.', i, p_date, core_min,
                case when bonus_min > 0 then format(' + %s min bonus', bonus_min) else '' end);
end;
$$;

revoke all on all functions in schema nook from public, anon, authenticated;
