-- Each planned block carries its own prompt for the subject's Project, written by whoever plans the day.
alter table public.plan_blocks add column if not exists prompt text
  check (prompt is null or char_length(prompt) between 1 and 8000);

do $mig$
declare
  src text;
  new_src text;
begin
  -- save_plan: store the prompt, and refuse a plan that is missing one.
  src := pg_get_functiondef('nook.save_plan(date, jsonb, boolean)'::regprocedure);
  new_src := replace(src, 'v_title text;', E'v_title text;\n  v_prompt text;');
  new_src := replace(new_src, 'insert into public.plan_blocks (plan_date, position, subject, task_id, title, minutes, break_min, reason, bonus)',
    E'v_prompt := nullif(trim(x->>''prompt''), '''');\n    if v_prompt is null or char_length(v_prompt) < 200 then\n      raise exception ''Block #% (%) needs a "prompt": the full message the student pastes into that subject''''s Project, written for this block from their logs, marks and mistakes. See rules in planning_context.'', i, v_title;\n    end if;\n\n    insert into public.plan_blocks (plan_date, position, subject, task_id, title, minutes, break_min, reason, prompt, bonus)');
  new_src := replace(new_src, 'nullif(trim(x->>''reason''), ''''),', 'nullif(trim(x->>''reason''), ''''), v_prompt,');
  if new_src not like '%v_prompt text;%' or new_src not like '%reason, prompt, bonus)%' or new_src not like '%''''), v_prompt,%' then
    raise exception 'save_plan did not have the expected shape';
  end if;
  execute new_src;

  -- planning_context: tell the planner how to write them.
  src := pg_get_functiondef('nook.planning_context(date)'::regprocedure);
  new_src := replace(src, '''Every block gets a one-line reason the student will see.'',',
    '''Every block gets a one-line reason the student will see.'',
      ''Every block needs a "prompt" that you write yourself: the full message, in the student''''s voice, that they paste into that subject''''s Project. The Project must not have to decide anything. Name the exact work (question numbers, topic, text type) and split the minutes into steps. Use the latest logs, marks and repeated mistakes, and say which ones to watch for. Say how to run it: timed work and mocks are given whole in one message, with no help until handed in, then marked together; learning and practice go one question at a time, attempt first. Say how to mark it and what to cut if time runs short. Never contradict the title, never write a generic prompt, never give away answers. Nook adds the header and the wrap-up line.'',
      ''The title names the real work. Not "part 2" or "ask the coordinator": decide it here.'',');
  if new_src = src then
    raise exception 'planning_context did not have the expected shape';
  end if;
  execute new_src;
end
$mig$;
