/* Nook — Autopilot: runs the day plan Claude writes, block after block.
   Start a block and its subject, task and timer load together. When the round finishes the
   block is marked done; when the break ends the next block is already loaded (and can start
   by itself). Skipped blocks are marked, never quietly reshuffled. */
(function () {
  'use strict';

  const { Store, Timer, Cloud, el, mount, toast, fmtMinutes, dayKey, icon, aiName } = window.Nook;
  const CHECKIN_KEY = 'nook.checkin';
  const CHECKIN_HOURS = [1, 2, 3, 4, 5, 6];
  const MORE_MIN = 10; // the +10m button
  const MAX_BLOCK_MIN = 180; // the database refuses more
  const EVENING_HOUR = 18; // after this the check-in asks about tomorrow

  const blocks = () => [...Cloud.todaysBlocks()].sort((a, b) => a.position - b.position);
  const findBlock = (id) => (id ? blocks().find((b) => b.id === id) || null : null);
  const isOpen = (b) => b.status === 'planned' || b.status === 'active';
  const subjectName = (id) => (Store.subjectById(id) || { name: id }).name;
  const subjectColor = (id) => (Store.subjectById(id) || { color: '#9aa' }).color;

  /** The block the timer is set up for, if it is still open. */
  function current() {
    const b = findBlock(Store.get().activeBlockId);
    return b && isOpen(b) ? b : null;
  }

  /** What to do next: the loaded block, else a started one, else the first planned one. */
  function nextBlock() {
    if (!Cloud.status().signedIn) return null;
    const open = blocks().filter(isOpen);
    return current() || open.find((b) => b.status === 'active') || open[0] || null;
  }

  /** The open block for a subject: the loaded one if it matches, else the first in today's plan. */
  function blockFor(subjectId) {
    if (!Cloud.status().signedIn) return null;
    const now = current();
    return now && now.subject === subjectId ? now : blocks().find((b) => isOpen(b) && b.subject === subjectId) || null;
  }

  const breakFor = (block) => Math.max(1, block.break_min || Store.get().settings.shortMin);

  function progress() {
    const all = blocks();
    const core = all.filter((b) => !b.bonus);
    return {
      total: all.length,
      coreTotal: core.length,
      coreDone: core.filter((b) => b.status === 'done').length,
      plannedMin: core.reduce((sum, b) => sum + b.minutes, 0),
      doneMin: all.reduce((sum, b) => sum + (b.actual_min || 0), 0),
      index: (b) => all.findIndex((x) => x.id === b.id) + 1,
    };
  }

  const timerBusy = () => {
    const snap = Timer.snapshot();
    return snap.mode === 'focus' && (snap.inSession || snap.running);
  };
  /** A break that is running or paused part-way. */
  const breakUnderway = () => {
    const snap = Timer.snapshot();
    return snap.mode !== 'focus' && (snap.running || (snap.elapsedMs > 0 && snap.remainingMs > 0));
  };

  const TIMER_KEYS = ['timerStyle', 'focusMin', 'shortMin'];
  const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));

  /** Point the timer at a block: its subject, its minutes, its break. */
  function loadBlock(block) {
    if (timerBusy()) {
      toast('Finish or stop the current round first.');
      return false;
    }
    Store.update((s) => ({
      ...s,
      activeBlockId: block.id,
      activeTaskId: null,
      activeSubjectId: s.subjects.some((x) => x.id === block.subject) ? block.subject : s.activeSubjectId,
      // Remember the user's own timer once, so it comes back when the plan is over.
      timerBeforePlan: s.timerBeforePlan || pick(s.settings, TIMER_KEYS),
      settings: { ...s.settings, timerStyle: 'pomodoro', focusMin: block.minutes, shortMin: breakFor(block) },
    }));
    Timer.setMode('focus');
    return true;
  }

  /** Leave the plan: forget the block and put the user's own timer back. */
  function stepOff() {
    const saved = Store.get().timerBeforePlan;
    Store.update((s) => ({
      ...s,
      activeBlockId: null,
      timerBeforePlan: null,
      settings: saved ? { ...s.settings, ...saved } : s.settings,
    }));
    if (saved && !timerBusy() && !breakUnderway()) Timer.setMode('focus');
  }

  function startBlock(block) {
    const resuming = current() && current().id === block.id && Timer.snapshot().inSession;
    if (!resuming && !loadBlock(block)) return;
    window.Nook.App.setViewMode('focus');
    Timer.start();
    window.Nook.FocusView.restoreSoundsOnce();
  }

  /** Load whatever is next, or hand the timer back when the plan is finished. */
  function loadNext(prefix) {
    const next = nextBlock();
    if (!next) { stepOff(); return null; }
    if (!loadBlock(next)) return null;
    toast(`${prefix}${subjectName(next.subject)} · ${next.title} (${next.minutes}m)`);
    return next;
  }

  /** The loaded block is gone from the plan (a new day, or a replan): load what's next instead,
      so the subject on screen isn't yesterday's. Never touches a round or break under way. */
  function followPlan() {
    if (!Timer.owns() || !Cloud.status().signedIn || !blocks().length) return;
    Timer.closeOld();
    const { activeBlockId } = Store.get();
    if (!activeBlockId || findBlock(activeBlockId) || timerBusy() || breakUnderway()) return;
    loadNext('Up next: ');
  }
  Cloud.on(followPlan);

  function skipBlock(block) {
    const isCurrent = current() && current().id === block.id;
    // Stop the round first so the minutes already done are added to this block.
    if (isCurrent && timerBusy()) Timer.skip();
    Cloud.updateBlock(block.id, { status: 'skipped' });
    if (!isCurrent) return;
    Store.update((s) => ({ ...s, activeBlockId: null }));
    loadNext('Skipped. Up next: ');
  }

  /** The task is done, whatever the clock says. */
  function finishBlock(block) {
    const isCurrent = current() && current().id === block.id;
    const midRound = isCurrent && timerBusy();
    if (midRound) Timer.complete(); // logs the round, marks the block done, starts the break
    const b = findBlock(block.id);
    if (b && isOpen(b)) Cloud.updateBlock(b.id, { status: 'done' });
    if (!isCurrent || midRound) return;
    Store.update((s) => ({ ...s, activeBlockId: null }));
    loadNext('Done. Up next: ');
  }

  /** Ticked by mistake: the block is open again. Minutes already logged stay on it. */
  function undoDone(block) {
    // 'active' if work was done on it, so a new plan for today doesn't replace it.
    Cloud.updateBlock(block.id, { status: block.actual_min ? 'active' : 'planned', unfinished: false });
  }

  /** The round is over but the task isn't: the time counts and the task goes back on Claude's list. */
  function setUnfinished(id, unfinished) {
    if (!findBlock(id)) return;
    Cloud.updateBlock(id, { unfinished });
    if (unfinished) toast(`Noted. ${aiName()} will plan the rest of it.`);
  }

  /** A block the clock just closed goes back on the timer. False if it can't (replanned, or a round is running). */
  function reopen(id) {
    const block = findBlock(id);
    if (!block || !loadBlock(block)) return false;
    Cloud.updateBlock(id, { status: 'active' });
    return true;
  }

  /** Change how long a finished block took, in its logged round too, so the stats agree. */
  function changeLogged(id, minutes) {
    const block = findBlock(id);
    if (!block) return;
    const last = Store.get().sessions.filter((s) => s.blockId === id).pop();
    const now = Date.now();
    const record = last || { // finished by hand, or timed on another device
      id: Store.uid(), startedAt: now - minutes * 60000, endedAt: now, minutes: 0, subjectId: block.subject, taskId: null, blockId: id,
      style: 'pomodoro', completed: true, slips: 0, awayMin: 0, wilted: false, rating: null,
    };
    const changed = { ...record, minutes: Math.max(0, record.minutes + minutes) };
    Cloud.updateBlock(id, { actual_min: Math.max(0, (block.actual_min || 0) + minutes) });
    Store.update((s) => ({ ...s, sessions: last ? s.sessions.map((x) => (x.id === last.id ? changed : x)) : [...s.sessions, changed] }));
  }

  /** +10m: longer round if it is running, longer block if it hasn't started, more logged time if it is done. */
  function addMinutes(block) {
    if (block.status === 'done') {
      changeLogged(block.id, MORE_MIN);
      toast(`${MORE_MIN} more minutes logged for ${subjectName(block.subject)}.`, [{ label: 'Undo', run: () => changeLogged(block.id, -MORE_MIN) }]);
      return;
    }
    const isCurrent = current() && current().id === block.id;
    if (isCurrent && Timer.addTime(MORE_MIN)) { toast(`${MORE_MIN} minutes added to this round.`); return; }
    const minutes = Math.min(MAX_BLOCK_MIN, block.minutes + MORE_MIN);
    Cloud.updateBlock(block.id, { minutes });
    if (isCurrent && !timerBusy() && !breakUnderway()) loadBlock({ ...block, minutes });
  }

  /* ---------- following the timer ---------- */
  let markedActive = '';
  Timer.on('tick', (snap) => {
    if (!snap.running || snap.mode !== 'focus') return;
    const b = current();
    if (b && b.status === 'planned' && markedActive !== b.id) {
      markedActive = b.id;
      Cloud.updateBlock(b.id, { status: 'active' });
    }
  });

  Timer.on('end', ({ mode, completed, record }) => {
    if (mode === 'focus') {
      const block = findBlock(record ? record.blockId : Store.get().activeBlockId);
      if (!block || block.status === 'skipped' || block.status === 'done') return;
      // A round spent on another subject doesn't count toward the block.
      if (record && record.subjectId !== block.subject) return;
      const actual = (block.actual_min || 0) + (record ? record.minutes : 0);
      if (completed) {
        Cloud.updateBlock(block.id, { status: 'done', actual_min: actual });
        Store.update((s) => ({ ...s, activeBlockId: null }));
      } else if (record) {
        Cloud.updateBlock(block.id, { actual_min: actual });
      }
      return;
    }
    // A break ended (or was skipped): have the next block ready.
    // Only after a round that belonged to the plan: someone studying on their own is left alone.
    if (current() || timerBusy() || !Store.get().timerBeforePlan) return;
    const next = loadNext('Up next: ');
    if (next && Store.get().settings.autopilotAutoStart) setTimeout(() => Timer.start(), 0);
  });

  /* A rating given after a round also goes on its block (the latest rated round per block). */
  Store.subscribe((st) => {
    const latest = new Map();
    st.sessions.slice(-10).forEach((s) => { if (s.blockId && s.rating) latest.set(s.blockId, s.rating); });
    latest.forEach((rating, id) => {
      const b = findBlock(id);
      if (b && b.rating !== rating) Cloud.updateBlock(b.id, { rating });
    });
  });

  /* ---------- check-in: how much time is there? ---------- */
  function checkinDay() {
    const d = new Date();
    if (d.getHours() >= EVENING_HOUR) d.setDate(d.getDate() + 1);
    return dayKey(d);
  }

  function checkinCard() {
    const day = checkinDay();
    const isToday = day === dayKey(new Date());
    const saved = (() => {
      try { return JSON.parse(localStorage.getItem(CHECKIN_KEY) || 'null'); } catch { return null; }
    })();
    const done = saved && saved.day === day;
    const save = (hours) => {
      Cloud.saveDayContext(day, hours * 60, null);
      localStorage.setItem(CHECKIN_KEY, JSON.stringify({ day, hours }));
      toast(`Saved: about ${hours}h ${isToday ? 'today' : 'tomorrow'}. Ask ${aiName()} to plan your day.`);
      window.Nook.App.refresh();
    };
    return el('div.ap-card.ap-checkin', null,
      el('strong', null, isToday ? 'No plan for today yet' : 'Plan for tomorrow'),
      el('p.muted', null, done
        ? `You said about ${saved.hours}h. ${Cloud.status().custom ? `Now copy your info for ${aiName()} below.` : `Message ${aiName()} "plan my day" and it shows up here.`}`
        : `How much time can you study ${isToday ? 'today' : 'tomorrow'}?`),
      el('div.row', null, CHECKIN_HOURS.map((h) => el('button.chip', {
        className: `chip${done && saved.hours === h ? ' on' : ''}`,
        onclick: () => save(h),
      }, h === CHECKIN_HOURS[CHECKIN_HOURS.length - 1] ? `${h}h+` : `${h}h`))));
  }

  /* ---------- the plan, as a list ---------- */
  /** The circle in front of a block: tap to mark it done, tap again to undo. */
  function doneMark(b, cls) {
    if (b.status === 'skipped') return el(`span.${cls}.skipped`, { title: 'Skipped' }, '–');
    const done = b.status === 'done';
    return el('button', {
      className: `${cls} ap-tick${done ? ' done' : ''}`,
      title: done ? 'Done. Click to undo' : 'Mark as done',
      'aria-label': done ? `Mark ${b.title} as not done` : `Mark ${b.title} as done`,
      onclick: () => (done ? undoDone(b) : finishBlock(b)),
    }, icon('check'));
  }

  function blockRow(b, next) {
    const isNext = next && next.id === b.id;
    const isCurrent = current() && current().id === b.id;
    const running = isCurrent && Timer.snapshot().running;
    return el('li', {
      className: `ap-block ${b.status}${b.unfinished ? ' unfinished' : ''}${isNext ? ' next' : ''}${b.bonus ? ' bonus' : ''}`,
      style: { '--c': subjectColor(b.subject) },
    },
    doneMark(b, 'ap-mark'),
    el('div.ap-body', null,
      el('div.ap-title', null, b.title),
      el('div.ap-meta', null,
        `${subjectName(b.subject)} · ${b.minutes}m${b.break_min ? ` + ${b.break_min}m break` : ''}`,
        b.bonus ? el('span.badge', null, 'bonus') : null,
        b.status === 'done' && b.actual_min ? el('span.badge', null, `${b.actual_min}m done`) : null,
        b.status === 'done' ? el('button.linkish.ap-unfinished', {
          title: b.unfinished ? 'It is finished after all' : `Put the task back on ${aiName()}'s list`,
          onclick: () => setUnfinished(b.id, !b.unfinished),
        }, b.unfinished ? 'not finished (undo)' : 'not finished?') : null,
        b.status !== 'skipped' ? el('button.linkish.ap-more', {
          title: b.status === 'done' ? `It took longer: log ${MORE_MIN} more minutes` : `Make this block ${MORE_MIN} minutes longer`,
          onclick: () => addMinutes(b),
        }, `+${MORE_MIN}m`) : null),
      b.reason ? el('div.ap-reason', null, b.reason) : null,
      isNext ? window.Nook.ClaudeLink.tools(b) : null),
    isOpen(b) ? el('div.ap-actions', null,
      running ? el('span.badge.live', null, 'running')
        : el('button.btn.small', { className: `btn small${isNext ? ' primary' : ''}`, onclick: () => startBlock(b) },
          isCurrent && Timer.snapshot().inSession ? 'Resume' : 'Start'),
      el('button.icon-btn.tiny', { title: 'Skip this block', 'aria-label': `Skip ${b.title}`, onclick: () => skipBlock(b) }, icon('skip'))) : null);
  }

  /* ---------- exams and deadlines ---------- */
  const daysTo = (date) => Math.round((new Date(`${date}T00:00:00`) - new Date(new Date().toDateString())) / 86400000);
  const UPCOMING_SHOWN = 6;

  function upcomingList() {
    const list = Cloud.upcoming().slice(0, UPCOMING_SHOWN);
    if (!list.length) return null;
    return el('div.ap-upcoming', null,
      el('h4', null, 'Coming up'),
      el('ul', null, list.map((a) => {
        const days = daysTo(a.due_date);
        return el('li', { style: { '--c': subjectColor(a.subject) } },
          el('strong', null, days === 0 ? 'today' : `${days}d`),
          el('span', null, a.title),
          el('small.muted', null, new Date(`${a.due_date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })));
      })));
  }

  /** The nearest exam or test, for the Home screen: { name, days } or null. */
  function nextExam() {
    if (!Cloud.status().signedIn) return null;
    const a = Cloud.upcoming().find((x) => ['exam', 'test', 'mock'].includes(x.kind));
    return a ? { name: `${subjectName(a.subject)} ${a.kind}`, title: a.title, days: daysTo(a.due_date) } : null;
  }

  /** The "Today's plan" section at the top of the Planner panel. */
  function renderPlan() {
    const status = Cloud.status();
    if (!status.available) return null;
    if (!status.signedIn) {
      return el('div.ap-card', null,
        el('strong', null, `${aiName()}'s daily plan`),
        el('p.muted', null, `Sign in once and the plan ${aiName()} writes for your day shows up here, ready to run block by block.`),
        el('button.btn.small', { onclick: () => window.Nook.App.openPanel('settings') }, 'Sign in in Settings'));
    }
    const all = blocks();
    const p = progress();
    const next = nextBlock();
    const head = el('div.ap-head', null,
      el('h4', null, 'Today\'s plan'),
      all.length ? el('span.muted', null, `${p.coreDone}/${p.coreTotal} done · ${fmtMinutes(p.doneMin)} of ${fmtMinutes(p.plannedMin)}`) : null,
      el('button.icon-btn.tiny', { title: 'Check for a new plan', 'aria-label': 'Refresh plan', onclick: () => Cloud.refreshPlan() }, icon('reset')));
    const allDone = all.length && !all.some((b) => isOpen(b) && !b.bonus);
    return el('section.ap', null,
      head,
      all.length ? el('ol.ap-list', null, all.map((b) => blockRow(b, next))) : null,
      allDone ? el('p.ap-done', null, all.some(isOpen) ? 'Core plan done. Anything left is bonus.' : 'Today\'s plan is done.') : null,
      !all.length || allDone || new Date().getHours() >= EVENING_HOUR ? checkinCard() : null,
      window.Nook.AiBridge.card(),
      upcomingList(),
      status.error ? el('p.muted.small', null, `Sync: ${status.error}`) : null);
  }

  /** The pinned card's version of the plan: compact, one line per block. Null when there's no plan. */
  function miniPlan() {
    if (!Cloud.status().signedIn) return null;
    const all = blocks();
    if (!all.length) return null;
    const p = progress();
    const next = nextBlock();
    const now = current();
    return el('div.ap-mini', null,
      el('div.mini-head', null, el('strong', null, 'Today\'s plan'), el('span.muted', null, `${p.coreDone}/${p.coreTotal} done`)),
      el('ol.ap-mini-list', null, all.map((b) => {
        const isNow = (now && now.id === b.id) || (!now && next && next.id === b.id);
        return el('li', {
          className: `ap-mini-item ${b.status}${isNow ? ' now' : ''}${b.bonus ? ' bonus' : ''}`,
          style: { '--c': subjectColor(b.subject) },
          title: `${subjectName(b.subject)} · ${b.title}${b.reason ? `\n${b.reason}` : ''}`,
        },
        doneMark(b, 'ap-mini-mark'),
        isOpen(b) && !isNow
          ? el('button.linkish.ap-mini-title', { onclick: () => startBlock(b), title: `Start: ${b.title}` }, b.title)
          : el('span.ap-mini-title', null, b.title),
        el('span.ap-mini-min', null, b.bonus ? `+${b.minutes}m` : `${b.minutes}m`));
      })));
  }

  /** One line for the Home screen: what's next, or null when there's no plan. */
  function homeLine() {
    const status = Cloud.status();
    if (!status.signedIn) return null;
    const all = blocks();
    if (!all.length) {
      return el('button.linkish', { onclick: () => window.Nook.App.openPanel('planner') }, 'No plan yet for today. Set your time.');
    }
    const next = nextBlock();
    if (!next) return el('span.muted', null, 'Today\'s plan is done.');
    const p = progress();
    return [
      el('span.muted', null, next.bonus ? 'Bonus: ' : `Block ${p.index(next)} of ${p.total}: `),
      el('strong', null, next.title),
      el('span.muted', null, ` · ${subjectName(next.subject)} · ${next.minutes}m`),
    ];
  }

  /** The line above the timer on the Focus screen. */
  function focusLine() {
    const b = current();
    if (b) {
      const p = progress();
      return [
        el('span.muted', null, b.bonus ? 'Bonus: ' : `Block ${p.index(b)} of ${p.total}: `),
        el('strong', null, b.title),
        el('button.linkish.small', { onclick: () => finishBlock(b), title: 'Finished before the timer? Log it and take the break' }, ' done'),
        el('button.linkish.small', { onclick: () => skipBlock(b), title: 'Skip this block' }, ' skip'),
        window.Nook.ClaudeLink.tools(b, { compact: true }),
      ];
    }
    const next = Cloud.status().signedIn ? nextBlock() : null;
    if (!next) return null;
    return [
      el('span.muted', null, 'Next: '),
      el('strong', null, `${subjectName(next.subject)} · ${next.title}`),
      el('button.linkish.small', { onclick: () => startBlock(next) }, ' start it'),
      // Also there during a break, so Claude can prepare the block while you rest.
      window.Nook.ClaudeLink.tools(next, { compact: true }),
    ];
  }

  /** Whether Home's Start button should run the plan (not resume a break or a round of your own). */
  const homeStartsBlock = () => Boolean(nextBlock()) && !breakUnderway()
    && !(timerBusy() && !current());

  window.Nook.Autopilot = { current, nextBlock, blockFor, breakFor, loadBlock, startBlock, skipBlock, finishBlock, setUnfinished, reopen, addMinutes, followPlan, nextExam, stepOff, homeStartsBlock, renderPlan, miniPlan, homeLine, focusLine };
})();
