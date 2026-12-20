-- Nook Autopilot: tables, ownership and row level security.
-- Projects and the planner write through functions in the `nook` schema (next migration).
-- The browser app (publishable key) can only touch these tables when signed in as the owner.

-- ---------- ownership ----------
create table public.app_owner (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.app_owner enable row level security; -- no policies: invisible to clients

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.app_owner where user_id = (select auth.uid()));
$$;
revoke all on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- subjects ----------
create table public.subjects (
  id text primary key check (id ~ '^[a-z]{2,10}$'),
  name text not null,
  target_grade smallint check (target_grade between 1 and 7),
  current_grade smallint check (current_grade between 1 and 7),
  project_url text check (project_url is null or project_url ~ '^https://claude\.ai/'),
  updated_at timestamptz not null default now()
);

-- One written summary per subject, overwritten on each push.
create table public.subject_status (
  subject text primary key references public.subjects (id),
  summary text not null check (char_length(summary) between 1 and 20000),
  confidence smallint check (confidence between 1 and 5),
  source text not null default 'unknown',
  updated_at timestamptz not null default now()
);

-- Syllabus topics and how well they are known.
create table public.topics (
  id bigint generated always as identity primary key,
  subject text not null references public.subjects (id),
  code text check (char_length(code) <= 40),
  name text not null check (char_length(name) between 1 and 200),
  status text not null default 'not_started'
    check (status in ('not_started', 'learning', 'shaky', 'solid')),
  last_practised date,
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now(),
  unique (subject, name)
);

-- Deadlines that later receive their marks: one row per assessment.
create table public.assessments (
  id bigint generated always as identity primary key,
  subject text not null references public.subjects (id),
  title text not null check (char_length(title) between 1 and 200),
  kind text not null default 'test'
    check (kind in ('test', 'exam', 'ia', 'homework', 'quiz', 'mock', 'other')),
  due_date date,
  done boolean not null default false,
  mark numeric check (mark >= 0),
  max_mark numeric check (max_mark > 0),
  ib_grade smallint check (ib_grade between 1 and 7),
  comment text check (char_length(comment) <= 2000),
  updated_at timestamptz not null default now(),
  constraint assessments_unique unique nulls not distinct (subject, title, due_date)
);

-- Concrete to-dos suggested by Projects; the planner picks from these.
create table public.tasks (
  id bigint generated always as identity primary key,
  subject text not null references public.subjects (id),
  title text not null check (char_length(title) between 1 and 300),
  topic text check (char_length(topic) <= 200),
  est_min smallint not null default 30 check (est_min between 5 and 240),
  priority smallint not null default 3 check (priority between 1 and 5), -- 1 = most important
  status text not null default 'open' check (status in ('open', 'planned', 'done', 'dropped')),
  source text not null default 'unknown',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject, title)
);

-- What happened in each study chat.
create table public.study_log (
  id bigint generated always as identity primary key,
  subject text not null references public.subjects (id),
  logged_at timestamptz not null default now(),
  covered text not null check (char_length(covered) between 1 and 4000),
  struggled text check (char_length(struggled) <= 4000),
  next_steps text check (char_length(next_steps) <= 4000),
  minutes smallint check (minutes between 0 and 600),
  source text not null default 'unknown'
);

-- Night check-in from Nook: what tomorrow looks like.
create table public.day_context (
  day date primary key,
  available_min smallint check (available_min between 0 and 960),
  energy smallint check (energy between 1 and 5),
  note text check (char_length(note) <= 1000),
  updated_at timestamptz not null default now()
);

-- The daily queue.
create table public.plan_blocks (
  id uuid primary key default gen_random_uuid(),
  plan_date date not null,
  position smallint not null check (position between 1 and 30),
  subject text not null references public.subjects (id),
  task_id bigint references public.tasks (id) on delete set null,
  title text not null check (char_length(title) between 1 and 300),
  minutes smallint not null check (minutes between 5 and 180),
  break_min smallint not null default 10 check (break_min between 0 and 60),
  reason text check (char_length(reason) <= 300),
  bonus boolean not null default false,
  status text not null default 'planned' check (status in ('planned', 'active', 'done', 'skipped')),
  actual_min smallint check (actual_min between 0 and 600),
  rating smallint check (rating between 1 and 3), -- Nook: 3 locked in, 2 okay, 1 scattered
  updated_at timestamptz not null default now(),
  unique (plan_date, position)
);
create index plan_blocks_task_idx on public.plan_blocks (task_id);

-- Every Nook focus session (id comes from Nook so re-syncing is harmless).
create table public.sessions (
  id text primary key check (char_length(id) between 1 and 64),
  subject text check (char_length(subject) <= 20),
  block_id uuid references public.plan_blocks (id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  minutes smallint not null check (minutes between 0 and 600),
  completed boolean not null default false,
  rating smallint check (rating between 1 and 3),
  slips smallint not null default 0 check (slips >= 0),
  wilted boolean not null default false
);
create index sessions_started_idx on public.sessions (started_at);
create index sessions_block_idx on public.sessions (block_id);

-- ---------- triggers ----------
create trigger subjects_touch before update on public.subjects
  for each row execute function public.touch_updated_at();
create trigger subject_status_touch before update on public.subject_status
  for each row execute function public.touch_updated_at();
create trigger topics_touch before update on public.topics
  for each row execute function public.touch_updated_at();
create trigger assessments_touch before update on public.assessments
  for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger day_context_touch before update on public.day_context
  for each row execute function public.touch_updated_at();
create trigger plan_blocks_touch before update on public.plan_blocks
  for each row execute function public.touch_updated_at();

-- A finished block finishes its task; a skipped block puts the task back on the list.
create or replace function public.sync_task_from_block()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.task_id is not null and new.status is distinct from old.status then
    if new.status = 'done' then
      update public.tasks set status = 'done' where id = new.task_id;
    elsif new.status = 'skipped' then
      update public.tasks set status = 'open' where id = new.task_id and status = 'planned';
    end if;
  end if;
  return new;
end;
$$;
create trigger plan_blocks_task_sync after update of status on public.plan_blocks
  for each row execute function public.sync_task_from_block();

-- ---------- row level security: only the signed-in owner ----------
do $$
declare
  t text;
begin
  foreach t in array array['subjects', 'subject_status', 'topics', 'assessments', 'tasks',
                           'study_log', 'day_context', 'plan_blocks', 'sessions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))',
      t || '_owner_all', t);
  end loop;
end;
$$;
