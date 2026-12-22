# Nook

Your own study space, running only on this computer.

## Start it

Double-click **`Start Nook.cmd`**. It starts a small local server and opens http://localhost:5170.
To get a proper app window, click the install icon in Chrome's address bar ("Install Nook").

(Opening `index.html` directly mostly works too, but YouTube videos and notifications need the server.)

## What's in it

| From | Feature in Nook |
|---|---|
| Flocus | Home / Focus / Ambient modes, big clock + greeting by name, daily quote (motivation, self-care, gratitude) |
| Flocus | Timer: Pomodoro, Animedoro, Countdown, Stopwatch |
| Flocus, Pomofocus, Todoist | Tasks with priority (P1–P3), subject, time estimate, due date, sub-steps, "done around HH:MM" |
| Flocus | Animated scenes, your own picture, or any YouTube video as the background; dim and blur |
| Flocus, Noisli | Ambient sound mixer (rain, waves, fire, wind, crickets, brown/pink noise, warm pad) + presets |
| Flocus | Music: YouTube or Spotify link in a corner player |
| Flocus | Stats: daily goal ring, streak, 7-day chart, time per subject, 12-week heatmap |
| Forest | A plant grows during each round; strict mode wilts it if you leave the tab; your garden |
| Session | "How was that round?" check-in after each round |
| Anki / Quizlet | Flashcards per subject with spaced repetition; bulk import with `front :: back` |
| — | Brain-dump notepad and exam countdowns |
| Flocus (from its app code, via REA) | Clear mode (only the timer while a round runs), a scene per mode, random scene, floating picture-in-picture timer, clock fonts, 25/5 · 50/10 · 90/20 presets, stopwatch laps, Today/Later task lists, 18 sounds with Focus/Relax/Sleep filters, saved mixes, gradient + solid backgrounds, longest session, 30-day view, welcome prompt |
| LifeAt (from its site, via REA) | Day planner timeline: tasks by start time next to the focus you actually logged, planned vs done per subject; scene categories; pinned task widget |

Not possible in a local page: shared rooms / studying with others, Google Calendar sync (needs sign-in), blocking other apps.

## Keys

Space start/pause · S skip/stop · R reset · 1/2/3 Home/Focus/Ambient · T tasks · L planner · M sounds · K flashcards · C clear mode · P floating timer · F fullscreen · Esc close

## Your data

Stored in the browser (localStorage + IndexedDB for your picture). Settings → Download backup now and then.

## Scenes
12 filmed scenes in `scenes/` (free Pexels stock clips, Pexels licence), re-encoded as silent seamless 2560×1440 loops (~82 MB total). Video pauses when the tab is hidden. The drawn canvas scenes remain as a light-on-battery option.

## Subjects
Each subject has its own focus/break minutes (Settings → Subjects). Picking a subject, or one of its tasks, loads its timer; tapping a 25/5 · 50/10 · 90/20 chip saves it for the current subject. Defaults: Maths/CS 50/10, Physics 45/10, French 25/5, TOK 30/5, EE 60/10, SAT 35/5, AMC/IOQM 90/20.

## Laptop / another PC
A synced copy lives in `OneDrive\Nook`. On any Windows PC: double-click `Start Nook.cmd`. It uses Node if installed, otherwise the built-in PowerShell server (`nook-server.ps1`), and opens Nook in its own app window. Your data stays in the browser of the device you use; move it with Settings → Download backup / Restore.

## Sounds
44 sounds, grouped like Flocus's list: Rain (5), Nature (11), Places (12, incl. exam hall, library, cafés, airport, train), Things (7, incl. record player static, cat purr, clock), and Noise & tones (white/pink/brown noise, a warm pad, five binaural beats; binaural needs headphones).
The 35 recordings in `sounds/` are Pixabay field recordings (Pixabay licence, free to use), cut to 60-second seamless loops at matched loudness (~25 MB). "Exam hall" is a Nook mix of a quiet room tone and pen-on-paper writing. They play through Web Audio so loops are gapless.

## For a friend, with their own database
`gemini-kit/SETUP.md` walks an AI agent (Gemini in the Antigravity CLI) through it: own Supabase project, Settings → "Use your own Supabase project", skills and notebook instructions. After adding a migration, run `node gemini-kit/build-setup.js` to refresh `gemini-kit/setup.sql`.
