/* Nook — day planner: today's tasks laid out on a timeline by start time, with the focus you
   actually logged beside them, and planned vs. done per subject. */
(function () {
  'use strict';

  const { Store, el, mount, fmtMinutes, dayKey, pad } = window.Nook;
  const DAY_START_H = 6;
  const DAY_END_H = 24;
  const PX_PER_MIN = 1.1;
  const DEFAULT_BLOCK_MIN = 30;

  const toMin = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const top = (minOfDay) => (minOfDay - DAY_START_H * 60) * PX_PER_MIN;
  const minOfDay = (ts) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes(); };
  const fmtHM = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;

  function todaysData() {
    const st = Store.get();
    const today = dayKey(new Date());
    const tasks = st.tasks.filter((t) => (t.list || 'today') === 'today');
    const sessions = st.sessions.filter((s) => dayKey(s.startedAt) === today);
    return { st, tasks, sessions };
  }

  function timeline(tasks, sessions) {
    const hours = Array.from({ length: DAY_END_H - DAY_START_H + 1 }, (_, i) => DAY_START_H + i);
    const nowMin = minOfDay(Date.now());
    const height = (DAY_END_H - DAY_START_H) * 60 * PX_PER_MIN;
    const planned = tasks.filter((t) => t.at).map((t) => {
      const subj = Store.subjectById(t.subjectId);
      const start = toMin(t.at);
      const len = t.estMin || DEFAULT_BLOCK_MIN;
      return el('button', {
        className: `tl-block${t.done ? ' done' : ''}${t.id === Store.get().activeTaskId ? ' active' : ''}`,
        style: { top: `${top(start)}px`, height: `${Math.max(18, len * PX_PER_MIN)}px`, borderColor: subj ? subj.color : '#999', background: subj ? `${subj.color}33` : '' },
        title: `${t.title} · ${fmtHM(start)}–${fmtHM(start + len)} · click to make it your now task`,
        onclick: () => window.Nook.pickTask(t),
      }, el('span', null, `${t.at} ${t.title}`));
    });
    const logged = sessions.map((s) => {
      const subj = Store.subjectById(s.subjectId);
      const start = minOfDay(s.startedAt);
      return el('div.tl-log', {
        style: { top: `${top(start)}px`, height: `${Math.max(4, s.minutes * PX_PER_MIN)}px`, background: subj ? subj.color : '#999' },
        title: `${subj ? subj.name : ''} · ${s.minutes}m at ${fmtHM(start)}`,
      });
    });
    const scroller = el('div.timeline', null,
      el('div.tl-inner', { style: { height: `${height}px` } },
        hours.map((h) => el('div.tl-hour', { style: { top: `${top(h * 60)}px` } }, el('span', null, `${pad(h % 24)}:00`))),
        el('div.tl-col', null, planned),
        el('div.tl-logcol', { title: 'Focus you actually logged' }, logged),
        nowMin >= DAY_START_H * 60 ? el('div.tl-now', { style: { top: `${top(nowMin)}px` } }) : null));
    requestAnimationFrame(() => { scroller.scrollTop = Math.max(0, top(nowMin) - 120); });
    return scroller;
  }

  function unscheduled(tasks) {
    const open = tasks.filter((t) => !t.done && !t.at);
    if (!open.length) return null;
    return [el('h4', null, 'Not scheduled yet'), el('ul.unscheduled', null, open.map((t) => el('li', null,
      el('span', null, t.title),
      el('input', {
        type: 'time', 'aria-label': `Start time for ${t.title}`,
        onchange: (e) => Store.update((s) => ({ ...s, tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, at: e.target.value } : x)) })),
      }))))];
  }

  function plannedVsDone(tasks, sessions) {
    const planned = tasks.reduce((a, t) => ({ ...a, [t.subjectId]: (a[t.subjectId] || 0) + (t.estMin || 0) }), {});
    const done = sessions.reduce((a, s) => ({ ...a, [s.subjectId]: (a[s.subjectId] || 0) + s.minutes }), {});
    const ids = [...new Set([...Object.keys(planned), ...Object.keys(done)])].filter((id) => planned[id] || done[id]);
    if (!ids.length) return null;
    return [el('h4', null, 'Planned vs done today'), el('div.pvd', null, ids.map((id) => {
      const subj = Store.subjectById(id) || { name: 'Other', color: '#999' };
      const p = planned[id] || 0;
      const d = done[id] || 0;
      return el('div.pvd-row', null,
        el('span.dot', { style: { background: subj.color } }),
        el('span.sbar-name', null, subj.name),
        el('span.muted', null, `${fmtMinutes(d)} / ${p ? fmtMinutes(p) : '—'}`));
    }))];
  }

  function render(container) {
    const { tasks, sessions } = todaysData();
    mount(container,
      el('p.muted', null, 'Give tasks a start time and they land on the timeline. Coloured bars on the right are focus you really logged.'),
      timeline(tasks, sessions),
      unscheduled(tasks),
      plannedVsDone(tasks, sessions));
  }

  window.Nook.Planner = { render };
})();
