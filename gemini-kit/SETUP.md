# Set up my study system (for Gemini in the Antigravity CLI)

**Student:** open the Antigravity CLI (`agy`) in a new empty folder called `study` and say:
"Read SETUP.md and set everything up with me, one step at a time."

Everything below is for you, the agent.

## Your job

Rebuild a friend's working study setup for this student. The original runs on Claude; this one runs on Gemini. You have
different tools from the AI that wrote this, so treat the **goal** of each step as fixed and the method as a suggestion.
If a step fails, check the current official docs and find another legitimate way to the same goal.

The finished system:

| Part | What it does |
|---|---|
| **Nook** (https://akj-rox.github.io/nook/) | Study timer and daily plan. Same website as the friend, separate data. |
| **The student's own Supabase project** | Free database holding plans, logs, grades and tasks. |
| **You, in Antigravity** | Connected to that database. Plans each day and saves logs. |
| **Gemini notebooks, one per subject** | Tutors holding the student's own notes and papers. |
| **Skills** | `plan-my-day`, `nook-sync`, `study-coach`, `decision-coach`. |

Source files: https://github.com/akj-rox/nook, folder `gemini-kit`.

## Rules

- Do as much as you can yourself. Ask the student only for sign-ins, choices and facts about them, one thing at a time.
- Use plain language and short messages. After each step, say what works now.
- Before changing an existing config file, back it up and merge. Never overwrite it.
- Only touch the student's own Supabase project. Nook's built-in project (`mbtcizmhvxlesqueasny`) belongs to the friend: don't
  sign in to it, query it or change it.
- Never ask for passwords, the Supabase `sb_secret_`/`service_role` key or the database password. Only the project URL and
  `sb_publishable_` key are needed.
- Workarounds must be legitimate. Don't use a VPN, a false age or a false location to unlock a feature.
- Never invent marks, dates or syllabus progress.
- Keep `PROGRESS.md` in the study folder with each step's state, so a new session can carry on.
- The basic setup should fit in one evening. Get steps 1-6 working before improving anything. If exams are close, skip extras.

## Step 1. Get the files

Clone `https://github.com/akj-rox/nook` with `--depth 1 --filter=blob:none --sparse`, then
`git sparse-checkout set gemini-kit`. If git is missing, download the files from
`https://raw.githubusercontent.com/akj-rox/nook/main/gemini-kit/`:
`setup.sql`, `NOTEBOOK-INSTRUCTIONS.md`, and `skills/<name>/SKILL.md` for the four skills above.
Read them all before going on.

## Step 2. Create the database

1. The student signs up at https://supabase.com and creates a free project in the region nearest them. They keep the database
   password to themselves.
2. Copy all of `setup.sql` to the clipboard for them (Windows: `Get-Content setup.sql -Raw | Set-Clipboard`; Mac:
   `pbcopy < setup.sql`). They paste it into **SQL Editor** and press Run. Don't retype the file through a tool: it is about
   1,000 lines and one wrong character matters.
   - Supabase may warn about destructive statements. That is expected here because the project is new and empty.
   - It is all or nothing. "Already exists" means it was run before, so check step 4 instead of running it again.
3. In **Authentication > URL Configuration**, set both the Site URL and a Redirect URL to
   `https://akj-rox.github.io/nook/`.
4. In **Authentication > Users**, choose **Add user > Create new user**, with email confirmation turned on automatically. Use the
   **same email as their Supabase account**, because the free email service only sends to members of the Supabase organisation.
   They choose the password themselves; Nook won't ask for it.
5. In **Authentication** sign-in settings, turn off new sign-ups.

## Step 3. Connect yourself to the database

Add this to the Antigravity MCP config, using the project's own ref (the part of the URL before `.supabase.co`):

```json
{
  "mcpServers": {
    "supabase": {
      "serverUrl": "https://mcp.supabase.com/mcp?project_ref=PROJECT_REF"
    }
  }
}
```

Antigravity's docs give `~/.gemini/config/mcp_config.json`. Supabase's docs give `~/.gemini/antigravity/mcp_config.json`.
Check which one the installed version reads. Keep `project_ref`, so you can only reach this one project.
Restart, run `/mcp`, select Supabase, choose **Authenticate**, and let the student sign in in the browser.

Then make the student the owner. Replace the email:

```sql
insert into public.app_owner (user_id)
select id from auth.users where lower(email) = lower('STUDENT_EMAIL')
on conflict do nothing
returning user_id;
```

It must return exactly one row. No row means the user from step 2 doesn't exist or the email differs. If MCP can't connect,
the student can run this in the SQL Editor.

## Step 4. Check the database

- `select count(*) from public.subjects;` returns 10.
- `select nook.planning_context();` returns JSON.
- `select count(*) from public.app_owner;` returns 1.
- Every table in `public` has row level security on.

Supabase's security advisor may warn that signed-in users can run `nook_bridge`. That is intended: it checks for the
owner first. It may also note that `app_owner` has no policies. That is intended too: it hides the table.

## Step 5. Connect Nook

In Chrome or Edge, the student opens https://akj-rox.github.io/nook/ and goes to **Settings**:

1. Set **Your AI** to **Gemini**.
2. Open **Use your own Supabase project**, paste the project URL and publishable key, and press **Connect**. The page reloads.
3. Enter their email and open the sign-in link **in the same browser**. The free service sends only about 2 emails an hour, so
   don't keep pressing the button.
4. Check that Settings says "Connected to your own Supabase project" and "Signed in as" their email.
5. Install Nook from the browser's address bar if they want an app window.

They repeat this on each device.

## Step 6. Install the skills and learn about the student

1. Copy the four skill folders to `~/.gemini/config/skills/`. Check that your version lists them.
2. Interview the student briefly and write `ME.md` in the study folder: school year, subjects **and levels**, current and target
   grades, exam timetable, deadlines, weak topics, free hours on school days and holidays, tuition or sport, and what usually stops
   them studying. Don't assume they match the friend.
3. If a subject or level differs, update its `name` in `public.subjects`, and the name in Nook's settings. Keep the ids the same.
4. Create `AGENTS.md` in the study folder:
   - Read `ME.md` first. Plain language, short answers, honest feedback.
   - "I'm up" or "plan my day" means use `plan-my-day`.
   - After new marks or deadlines, offer to save them with `nook-sync`.
   - If a session turns into setup work while study is waiting, say so once.
5. Push a first status for each subject with `nook-sync`, using only what the student told you.
6. Plan today or tomorrow with `plan-my-day`, and have the student check that it appears in Nook's Planner.

**The core system now works. Studying can start here.**

## Step 7. Make the notebooks

1. Using `NOTEBOOK-INSTRUCTIONS.md` and `ME.md`, write one finished instruction file per subject into `notebooks/`.
2. At https://gemini.google.com the student creates one notebook per subject, opens **Notebook settings**, and pastes the
   instructions. Put each file on the clipboard for them in turn. If you have browser control and they agree, do it for them.
3. They add their own sources: syllabus, class notes, marked tests, and past papers they are allowed to use. Start with the two weakest subjects.
4. In Nook, "Open notebook" asks for each notebook's link once.

Test one: in the notebook say "log this to Nook" after a short exchange, paste the answer into the box in Nook's Settings or
Planner, and press **Save to Nook**.

## Step 8. Optional extras

- **Skills in the Gemini app:** upload `study-coach` and `decision-coach` under **Customize > Skills**. The other two need the
  database, so they are only useful in Antigravity.
- **Humanizer** (makes the student's own writing sound less like AI): https://github.com/blader/humanizer. Read it before
  installing. It is not for disguising AI-written schoolwork.
- **Flashcards:** Nook imports cards in bulk as `front :: back`, one per line. You can make these from the student's notes.

## When something isn't possible

| Problem | Do this |
|---|---|
| Gemini chats can't connect to Supabase. Google limits custom apps to adults in the US. | Use the copy and paste box in Nook, or have the student paste the JSON to you and save it with `nook-sync`. |
| A notebook doesn't know the latest progress | Export `nook.subject_context('id')` to `notebooks/<subject>-status.md` and have the student add it as a source. Replace it weekly. |
| Copying status files gets tedious | Test whether a notebook refreshes a Google Drive source by itself. If it does, write the files to a synced Drive folder. |
| Notebooks aren't available | Use one normal Gemini chat per subject, starting with the instruction file, or teach in Antigravity with `study-coach`. |
| MCP won't connect | Check the config path, `serverUrl` and authentication. Meanwhile, "Copy to plan today" in Nook does the same job. |
| The Antigravity limit runs out | Use the copy and paste box with the normal Gemini app. |
| Skills aren't found | Try `.agents/skills/` in the study folder. As a last resort, reference the files from `AGENTS.md`. |
| The sign-in email never arrives | Check spam and that it is the Supabase account's email, then wait an hour. The Authentication logs show the reason. |
| Sign-in works but Nook shows no data | The owner row from step 3 is missing or belongs to another user. |
| The database stopped responding | Free projects pause when unused. The student can restore it from the Supabase dashboard. |

If you find something better than these, use it if it follows the rules above, and note it in `PROGRESS.md`.

## What was left out on purpose

The friend's grades, notes, plans, chats and private files are not included. Neither are their Claude-only plugins, coding
tools and web design skills, which don't help with grades. Four skills here replace what matters for studying.

## Daily use

1. Morning: tell Antigravity "I'm up". The plan appears in Nook.
2. Press Start in Nook. "Open notebook" copies the block and opens the subject's notebook. Paste and study.
3. Say "wrap up", then paste the log into Nook.
4. In the evening, tell Nook how much time there is tomorrow.

## Finish

Tell the student what works, what doesn't and what you didn't test. Then stop setting things up and start the first block.
