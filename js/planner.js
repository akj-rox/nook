/* Nook — day planner. Today as one vertical agenda: scheduled tasks in time order on a
   subject-coloured rail, the free gaps between them, the focus you actually logged, and a
   "now" marker. Below: tasks without a time, and planned vs done per subject. */
(function () {
  'use strict';

  const { Store, el, mount, fmtMinutes, dayKey, pad } = window.Nook;
  const DEFAULT_BLOCK_MIN = 30;
  const MIN_GAP_SHOWN = 15; // free gaps shorter than this aren't worth a row
  const FALLBACK = { name: 'Other', color: '#999' };

  const toMin = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const minOfDay = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const fmtHM = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
  const subjectOf = (id) => Store.subjectById(id) || FALLBACK;

  function todaysData() {
    const st = Store.get();
    const today = dayKey(new Date());
    const tasks = st.tasks.filter((t) => (t.list || 'today') === 'today');
    const sessions = st.sessions.filter((s) => dayKey(s.startedAt) === today);
    return { st, tasks, sessions };
  }

  const setTask = (id, patch) => Store.update((s) => ({ ...s, tasks: s.tasks.map((x) => (x.id === id ? { ...x, ...patch } : x)) }));

  // Everything that happens at a time today, as plain entries sorted by start.
  function entries(tasks, sessions) {
    const planned = tasks.filter((t) => t.at).map((t) => {
      const start = toMin(t.at);
      return { kind: 'task', start, end: start + (t.estMin || DEFAULT_BLOCK_MIN), task: t };
    });
    const logged = sessions.map((s) => {
      const start = minOfDay(s.startedAt);
      return { kind: 'log', start, end: start + (s.minutes || 0), session: s };
    });
    return [...planned, ...logged].sort((a, b) => a.start - b.start || (a.kind === 'task' ? -1 : 1));
  }

  // Adds "free" gaps between planned tasks and the "now" marker in its place.
  function withGapsAndNow(list, nowMin) {
    const out = [];
    let busyUntil = null;
    let nowPlaced = false;
    list.forEach((e) => {
      if (!nowPlaced && e.start > nowMin) { out.push({ kind: 'now', start: nowMin }); nowPlaced = true; }
      if (e.kind === 'task' && busyUntil !== null && e.start - busyUntil >= MIN_GAP_SHOWN) {
        out.push({ kind: 'gap', start: busyUntil, minutes: e.start - busyUntil });
      }
      out.push(e);
      if (e.kind === 'task') busyUntil = Math.max(busyUntil ?? e.end, e.end);
    });
    if (!nowPlaced) out.push({ kind: 'now', start: nowMin });
    return out;
  }

  function taskRow(e, nowMin, activeId) {
    const t = e.task;
    const subj = subjectOf(t.subjectId);
    const live = !t.done && nowMin >= e.start && nowMin < e.end;
    const missed = !t.done && nowMin >= e.end;
    const cls = ['pl-row', 'pl-task', t.done && 'done', live && 'live', missed && 'missed', t.id === activeId && 'active'].filter(Boolean).join(' ');
    return el('li', { className: cls, style: { '--c': subj.color } },
      el('div.pl-time', null, el('strong', null, fmtHM(e.start)), el('small', null, fmtHM(e.end))),
      el('button.pl-node', {
        'aria-label': t.done ? `Mark "${t.title}" not done` : `Mark "${t.title}" done`,
        title: t.done ? 'Done. Click to undo' : 'Mark done',
        onclick: () => setTask(t.id, { done: !t.done }),
      }, t.done ? window.Nook.icon('check') : null),
      el('button.pl-card', { title: 'Make this your now task', onclick: () => window.Nook.pickTask(t) },
        el('span.pl-title', null, t.title),
        el('span.pl-meta', null,
          el('span', null, subj.name),
          el('span', null, fmtMinutes(e.end - e.start)),
          live ? el('span.pl-badge', null, 'on now') : null,
          missed ? el('span.pl-badge.soft', null, 'missed') : null,
          t.id === activeId ? el('span.pl-badge', null, 'now task') : null),
        live ? el('span.pl-progress', null, el('span', { style: { width: `${((nowMin - e.start) / (e.end - e.start)) * 100}%` } })) : null));
  }

  function logRow(e) {
    const subj = subjectOf(e.session.subjectId);
    return el('li.pl-row.pl-log', { style: { '--c': subj.color } },
      el('div.pl-time', null, el('small', null, fmtHM(e.start))),
      el('span.pl-dot'),
      el('span.pl-logtext', null, `Focused ${fmtMinutes(e.session.minutes)} · ${subj.name}`));
  }

  function row(e, nowMin, activeId) {
    if (e.kind === 'task') return taskRow(e, nowMin, activeId);
    if (e.kind === 'log') return logRow(e);
    if (e.kind === 'gap') return el('li.pl-row.pl-gap', null, el('div.pl-time'), el('span.pl-gapline'), el('span', null, `${fmtMinutes(e.minutes)} free`));
    return el('li.pl-row.pl-now', null, el('div.pl-time', null, el('strong', null, fmtHM(e.start))), el('span.pl-nowdot'), el('span.pl-nowline', null, 'Now'));
  }

  function agenda(tasks, sessions, activeId) {
    const nowMin = minOfDay(Date.now());
    const list = entries(tasks, sessions);
    if (!list.some((e) => e.kind === 'task')) {
      return el('div.pl-empty', null,
        el('strong', null, 'Nothing scheduled yet'),
        el('p.muted', null, 'Give a task a start time below and it joins today\'s agenda.'));
    }
    return el('ol.pl-agenda', null, withGapsAndNow(list, nowMin).map((e) => row(e, nowMin, activeId)));
  }

  function summary(tasks, sessions) {
    const scheduled = tasks.filter((t) => t.at);
    const done = scheduled.filter((t) => t.done).length;
    const planned = tasks.reduce((sum, t) => sum + (t.estMin || 0), 0);
    const focused = sessions.reduce((sum, s) => sum + (s.minutes || 0), 0);
    return el('div.pl-summary', null,
      el('div', null, el('strong', null, `${done}/${scheduled.length}`), el('small', null, 'timed tasks done')),
      el('div', null, el('strong', null, fmtMinutes(focused)), el('small', null, 'focused')),
      el('div', null, el('strong', null, planned ? fmtMinutes(planned) : '—'), el('small', null, 'planned')));
  }

  function unscheduled(tasks) {
    const open = tasks.filter((t) => !t.done && !t.at);
    if (!open.length) return null;
    return [el('h4', null, 'Not scheduled yet'), el('ul.pl-inbox', null, open.map((t) => el('li', { style: { '--c': subjectOf(t.subjectId).color } },
      el('span.pl-dot'),
      el('span.pl-title', null, t.title),
      el('input', {
        type: 'time', 'aria-label': `Start time for ${t.title}`,
        onchange: (e) => e.target.value && setTask(t.id, { at: e.target.value }),
      }))))];
  }

  function plannedVsDone(tasks, sessions) {
    const planned = tasks.reduce((a, t) => ({ ...a, [t.subjectId]: (a[t.subjectId] || 0) + (t.estMin || 0) }), {});
    const done = sessions.reduce((a, s) => ({ ...a, [s.subjectId]: (a[s.subjectId] || 0) + s.minutes }), {});
    const ids = [...new Set([...Object.keys(planned), ...Object.keys(done)])].filter((id) => planned[id] || done[id]);
    if (!ids.length) return null;
    return [el('h4', null, 'Planned vs done today'), el('div.subject-bars.pvd-bars', null, ids.map((id) => {
      const subj = subjectOf(id);
      const p = planned[id] || 0;
      const d = done[id] || 0;
      const fill = p ? Math.min(1, d / p) : 1;
      return el('div.sbar', null,
        el('span.sbar-name', null, subj.name),
        el('span.sbar-track', null, el('span.sbar-fill', { style: { width: `${fill * 100}%`, background: subj.color } })),
        el('span.sbar-val', null, `${fmtMinutes(d)} / ${p ? fmtMinutes(p) : '—'}`));
    }))];
  }

  function render(container) {
    const { st, tasks, sessions } = todaysData();
    mount(container,
      window.Nook.Autopilot ? window.Nook.Autopilot.renderPlan() : null,
      summary(tasks, sessions),
      agenda(tasks, sessions, st.activeTaskId),
      unscheduled(tasks),
      plannedVsDone(tasks, sessions));
  }

  window.Nook.Planner = { render };
})();
