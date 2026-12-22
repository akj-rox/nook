---
name: nook-sync
description: Saves study logs, grades, topics, deadlines and tasks to Nook, and reads a subject's status. Use for "log this to Nook", "wrap up", "push status to Nook", "what's my Nook plan", or when the student shares a new mark or deadline.
---

# Nook sync

Subject ids: `math`, `cs`, `phys`, `fr`, `econ`, `eng`, `tok`, `ee`, `sat`, `olymp`.
Use the Supabase MCP SQL tool on the student's own project. Run only these three functions.

**Log a study session**

```sql
select nook.log_study('SUBJECT', $json${"covered": "...", "struggled": "...", "next_steps": "...", "minutes": 45, "topics": [{"name": "Binomial theorem", "status": "shaky"}], "tasks": [{"title": "...", "est_min": 30, "priority": 2}]}$json$::jsonb);
```

**Push status** (grades, deadlines, the whole picture)

```sql
select nook.push_status('SUBJECT', $json${"summary": "...", "confidence": 3, "current_grade": 5, "target_grade": 7, "topics": [], "assessments": [], "tasks": []}$json$::jsonb);
```

**Read a subject**: `select nook.subject_context('SUBJECT');`

Fields:
- `summary`: honest, up to about 600 words. What is solid, shaky, weak or not started, repeated mistakes, what to do next.
- `confidence` 1-5. Grades are IB 1-7.
- `topics[]`: `code`, `name`, `status` (`solid`, `shaky`, `learning`, `not_started`), `note`. Reuse the same names every time.
- `assessments[]`: `title`, `kind` (`test`, `exam`, `ia`, `homework`, `quiz`, `mock`, `other`), `due_date` (YYYY-MM-DD), `mark`, `max_mark`, `ib_grade`, `comment`.
- `tasks[]`: `title`, `topic`, `est_min` (15-90), `priority` (1 is most important), `status` (`open`, `done`).

Rules:
- Only write what the student told you or showed you. Never invent marks, dates or topics.
- If work stopped part-way, add a task with status `open` whose title says what is left.
- Show the one-line result. On an error, fix the JSON and retry once, then say what happened.
- If the student pastes a JSON block from a Gemini notebook with `"nook": "log"` or `"nook": "status"`,
  save it with the matching function. Remove the `nook` and `subject` keys from the body.
