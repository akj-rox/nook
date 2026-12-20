-- A reworded copy of an open task (title similarity >= 0.6) updates that task instead of adding a duplicate.
-- Measured on real data: duplicates scored 0.69-0.92, different tasks 0.45 or less.
create extension if not exists pg_trgm with schema extensions;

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
  v_similar bigint;
begin
  for x in select * from jsonb_array_elements(nook.require_array(p_items, 'tasks')) loop
    i := i + 1;
    v_title := nullif(trim(x->>'title'), '');
    if v_title is null then
      raise exception 'Task #% has no "title".', i;
    end if;
    v_status := nullif(lower(trim(x->>'status')), '');

    if not exists (select 1 from public.tasks where subject = p_subject and title = v_title) then
      select id into v_similar from public.tasks
      where subject = p_subject and status in ('open', 'planned')
        and extensions.similarity(title, v_title) >= 0.6
      order by extensions.similarity(title, v_title) desc
      limit 1;
      if v_similar is not null then
        update public.tasks set
          topic = coalesce(nullif(trim(x->>'topic'), ''), topic),
          est_min = coalesce((x->>'est_min')::smallint, est_min),
          priority = coalesce((x->>'priority')::smallint, priority),
          status = coalesce(v_status, status)
        where id = v_similar;
        continue;
      end if;
    end if;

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
revoke all on function nook.upsert_tasks(text, jsonb, text) from public, anon, authenticated;
