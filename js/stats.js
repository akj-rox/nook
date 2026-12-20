/* Nook — numbers about your focus: today, streak, week, subjects, 12-week map and your garden. */
(function () {
  'use strict';

  const { Store, el, svg, mount, fmtMinutes, dayKey } = window.Nook;
  const STREAK_MIN = 25; // a day counts toward the streak with at least one full round
  const DAY_MS = 86400000;

  function minutesByDay(sessions) {
    return sessions.reduce((acc, s) => {
      const k = dayKey(s.startedAt);
      return { ...acc, [k]: (acc[k] || 0) + (s.minutes || 0) };
    }, {});
  }

  function lastNDays(n) {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    return Array.from({ length: n }, (_, i) => new Date(today.getTime() - (n - 1 - i) * DAY_MS));
  }

  function streak(byDay) {
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    let cursor = today;
    if ((byDay[dayKey(cursor)] || 0) < STREAK_MIN) cursor = new Date(cursor.getTime() - DAY_MS);
    let count = 0;
    while ((byDay[dayKey(cursor)] || 0) >= STREAK_MIN) {
      count += 1;
      cursor = new Date(cursor.getTime() - DAY_MS);
    }
    return count;
  }

  function summary() {
    const { sessions, settings } = Store.get();
    const byDay = minutesByDay(sessions);
    const today = byDay[dayKey(new Date())] || 0;
    return { byDay, today, goal: settings.dailyGoalMin, streak: streak(byDay) };
  }

  function ring(fraction) {
    const r = 34;
    const c = 2 * Math.PI * r;
    const f = Math.max(0, Math.min(1, fraction));
    return svg('svg', { viewBox: '0 0 80 80', class: 'ring' },
      svg('circle', { cx: 40, cy: 40, r, class: 'ring-track' }),
      svg('circle', { cx: 40, cy: 40, r, class: 'ring-fill', 'stroke-dasharray': `${c * f} ${c}`, transform: 'rotate(-90 40 40)' }));
  }

  // Bars are scaled to the daily goal (dashed line), so a bar's height means
  // "how much of the goal", not "compared with the biggest day this week".
  function weekChart(byDay, goal) {
    const days = lastNDays(7);
    const values = days.map((d) => byDay[dayKey(d)] || 0);
    const max = Math.max(goal, ...values);
    const bw = 28;
    const gap = 14;
    const H = 110;
    const TOP = 16; // room for the minute labels above the bars
    const W = 7 * (bw + gap) - gap;
    const goalY = TOP + H - (goal / max) * H;
    return svg('svg', { viewBox: `0 0 ${W} ${TOP + H + 22}`, class: 'chart' },
      svg('line', { x1: 0, x2: W, y1: goalY, y2: goalY, class: 'goal-line' },
        svg('title', null, `Daily goal: ${fmtMinutes(goal)}`)),
      days.map((d, i) => {
        const v = values[i];
        const bh = Math.max(2, (v / max) * H);
        const x = i * (bw + gap);
        return svg('g', null,
          svg('rect', { x, y: TOP + H - bh, width: bw, height: bh, rx: 6, class: i === 6 ? 'bar today' : 'bar' },
            svg('title', null, `${d.toDateString()}: ${fmtMinutes(v)}`)),
          v > 0 ? svg('text', { x: x + bw / 2, y: TOP + H - bh - 4, class: 'bar-val' }, fmtMinutes(v)) : null,
          svg('text', { x: x + bw / 2, y: TOP + H + 16, class: 'axis' }, d.toLocaleDateString(undefined, { weekday: 'narrow' })));
      }));
  }

  let rangeDays = 7;

  function longestThisWeek(sessions) {
    const since = Date.now() - 7 * DAY_MS;
    return sessions.filter((s) => s.startedAt >= since).reduce((m, s) => Math.max(m, s.minutes), 0);
  }

  function subjectBreakdown(sessions) {
    const since = Date.now() - rangeDays * DAY_MS;
    const totals = sessions
      .filter((s) => s.startedAt >= since)
      .reduce((acc, s) => ({ ...acc, [s.subjectId]: (acc[s.subjectId] || 0) + s.minutes }), {});
    const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return el('p.muted', null, `No focus rounds in the last ${rangeDays} days yet.`);
    const max = rows[0][1] || 1;
    return el('div.subject-bars', null, rows.map(([id, min]) => {
      const subj = Store.subjectById(id) || { name: 'Deleted subject', color: '#888' };
      return el('div.sbar', null,
        el('span.sbar-name', null, subj.name),
        el('span.sbar-track', null, el('span.sbar-fill', { style: { width: `${(min / max) * 100}%`, background: subj.color } })),
        el('span.sbar-val', null, fmtMinutes(min)));
    }));
  }

  // One row per week, newest week on top; columns run Monday → Sunday.
  function heatmap(byDay) {
    const CELL = 14;
    const HEAD = 14; // row of day letters
    const days = lastNDays(84);
    const offset = (days[0].getDay() + 6) % 7; // weeks start on Monday
    const weeks = Math.ceil((days.length + offset) / 7);
    const header = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((letter, col) =>
      svg('text', { x: col * CELL + 5.5, y: 10, class: 'axis' }, letter));
    const cells = days.map((d, i) => {
      const v = byDay[dayKey(d)] || 0;
      const level = v === 0 ? 0 : v < 30 ? 1 : v < 90 ? 2 : v < 180 ? 3 : 4;
      const idx = i + offset;
      const row = weeks - 1 - Math.floor(idx / 7);
      return svg('rect', { x: (idx % 7) * CELL, y: HEAD + row * CELL, width: 11, height: 11, rx: 3, class: `heat l${level}` },
        svg('title', null, `${d.toDateString()}: ${fmtMinutes(v)}`));
    });
    return svg('svg', { viewBox: `0 0 ${7 * CELL} ${HEAD + weeks * CELL}`, class: 'heatmap' }, header, cells);
  }

  function garden(sessions) {
    const recent = sessions.slice(-60);
    if (!recent.length) return el('p.muted', null, 'Each finished focus round plants something here. Leave the tab in strict mode and it wilts.');
    return el('div.garden', null, recent.map((s) => {
      const plant = s.wilted ? '🥀' : !s.completed ? '🌱' : s.minutes >= 45 ? '🌳' : s.minutes >= 25 ? '🌿' : '🌱';
      const subj = Store.subjectById(s.subjectId);
      return el('span.plant', { title: `${new Date(s.startedAt).toLocaleString()} · ${subj ? subj.name : ''} · ${s.minutes}m · ${s.slips} slip(s)` }, plant);
    }));
  }

  function focusQuality(sessions) {
    const recent = sessions.slice(-20);
    if (!recent.length) return '—';
    const clean = recent.filter((s) => s.slips === 0).length;
    return `${Math.round((clean / recent.length) * 100)}%`;
  }

  function render(container) {
    const { sessions } = Store.get();
    const s = summary();
    const weekTotal = lastNDays(7).reduce((sum, d) => sum + (s.byDay[dayKey(d)] || 0), 0);
    const monthTotal = lastNDays(30).reduce((sum, d) => sum + (s.byDay[dayKey(d)] || 0), 0);
    const longest = longestThisWeek(sessions);
    mount(container,
      el('div.stat-top', null,
        el('div.ring-wrap', null, ring(s.today / s.goal),
          el('div.ring-label', null, el('strong', null, fmtMinutes(s.today)), el('small', null, `of ${fmtMinutes(s.goal)}`))),
        el('div.stat-cards', null,
          el('div.stat', null, el('strong', null, `${s.streak}🔥`), el('small', null, 'day streak')),
          el('div.stat', null, el('strong', null, fmtMinutes(weekTotal)), el('small', null, 'this week')),
          el('div.stat', null, el('strong', null, focusQuality(sessions)), el('small', null, 'rounds with no tab-switching (last 20)')))),
      el('div.stat-strip', null,
        el('div.stat', null, el('strong', null, fmtMinutes(monthTotal)), el('small', null, 'last 30 days')),
        el('div.stat', null, el('strong', null, longest ? fmtMinutes(longest) : '—'), el('small', null, 'longest session this week'))),
      el('h4', null, 'Last 7 days'), weekChart(s.byDay, s.goal),
      el('div.row', null, el('h4', null, 'By subject'),
        el('div.segmented.small-seg', null, [7, 30].map((d) => el('button', {
          className: rangeDays === d ? 'on' : '', onclick: () => { rangeDays = d; render(container); },
        }, `${d} days`)))),
      subjectBreakdown(sessions),
      el('h4', null, '12 weeks'), heatmap(s.byDay),
      el('h4', null, 'Your garden'), garden(sessions));
  }

  window.Nook.Stats = { render, summary };
})();
