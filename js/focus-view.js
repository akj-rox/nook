/* Nook — the Focus screen: subject + now task, the timer ring with the scene's plant, controls,
   and the quick "how was that round?" check-in afterwards. */
(function () {
  'use strict';

  const { Store, Timer, Sounds, Plants, el, svg, mount, fmtClock, toast, icon } = window.Nook;
  const RING_R = 118;
  const RING_C = 2 * Math.PI * RING_R;

  const MODE_LABEL = {
    pomodoro: { focus: 'Focus', short: 'Short break', long: 'Long break' },
    animedoro: { focus: 'Focus', short: 'Episode break', long: 'Episode break' },
    countdown: { focus: 'Countdown', short: 'Break', long: 'Break' },
    stopwatch: { focus: 'Stopwatch', short: 'Break', long: 'Break' },
  };

  const PRESETS = [[25, 5, 'Classic'], [50, 10, 'Deep work'], [90, 20, 'Long haul']];
  const MORE_MIN = 10;
  let refs = null;
  let laps = [];

  /** Pick a subject: its own focus/break lengths load into the timer (not mid-round). */
  function chooseSubject(id) {
    const snap = Timer.snapshot();
    const busy = snap.inSession || snap.running;
    // Picking another subject by hand steps off the planned block (it stays open in the plan).
    const block = window.Nook.Autopilot && window.Nook.Autopilot.current();
    if (block && block.subject !== id && !busy) window.Nook.Autopilot.stepOff();
    Store.selectSubject(id, { inSession: busy });
    if (!busy) Timer.refreshDuration();
    const sub = Store.subjectById(id);
    if (sub && sub.focusMin) {
      toast(busy
        ? `${sub.name} timer (${sub.focusMin}/${sub.breakMin}) loads after this round.`
        : `${sub.name}: ${sub.focusMin} min focus, ${sub.breakMin} min break.`);
    }
  }

  /** A preset tapped while a subject is picked becomes that subject's timer from now on. */
  function applyPreset(focus, brk) {
    Store.update((s) => ({ ...s, settings: { ...s.settings, timerStyle: 'pomodoro', focusMin: focus, shortMin: brk } }));
    const st = Store.get();
    Store.setSubjectTimer(st.activeSubjectId, focus, brk);
    Timer.refreshDuration();
    const sub = Store.subjectById(st.activeSubjectId);
    if (sub) toast(`${sub.name} will use ${focus}/${brk} from now on.`);
  }

  function presetRow(snap) {
    if (snap.inSession || snap.running) return null;
    const st = Store.get();
    const s = st.settings;
    const sub = Store.subjectById(st.activeSubjectId);
    const options = sub && sub.focusMin && !PRESETS.some(([f, b]) => f === sub.focusMin && b === sub.breakMin)
      ? [[sub.focusMin, sub.breakMin, sub.name], ...PRESETS]
      : PRESETS;
    const isSet = (f, b) => s.timerStyle === 'pomodoro' && s.focusMin === f && s.shortMin === b;
    const chips = (list) => list.map(([f, b, name]) => el('button.chip', {
      className: `chip${isSet(f, b) ? ' on' : ''}`,
      title: `${name}: ${f} min focus, ${b} min break${sub ? ` (remembered for ${sub.name})` : ''}`,
      onclick: () => applyPreset(f, b),
    }, `${f}/${b}`));

    // Today's plan has a block for this subject: offer its length first. It isn't saved as the subject's timer.
    const { Autopilot } = window.Nook;
    const block = plannedBlock();
    if (!block) return chips(options);
    const brk = Autopilot.breakFor(block);
    const loaded = Autopilot.current();
    return [el('button.chip', {
      className: `chip${loaded && loaded.id === block.id && isSet(block.minutes, brk) ? ' on' : ''}`,
      title: `From today's plan: ${block.title}, ${block.minutes} min focus, ${brk} min break`,
      onclick: () => Autopilot.loadBlock(block),
    }, `${block.minutes}/${brk} plan`), ...chips(options.filter(([f, b]) => f !== block.minutes || b !== brk))];
  }

  const plannedBlock = () => (window.Nook.Autopilot ? window.Nook.Autopilot.blockFor(Store.get().activeSubjectId) : null);

  function renderPresets(snap) {
    const { activeSubjectId, activeBlockId, settings: s } = Store.get();
    const b = plannedBlock();
    const plan = b ? `${b.id}|${b.minutes}|${b.break_min}|${b.title}|${b.id === activeBlockId}` : '';
    mountIf(refs.presets, `${snap.inSession || snap.running}|${activeSubjectId}|${s.timerStyle}|${s.focusMin}|${s.shortMin}|${plan}`, () => presetRow(snap));
  }

  function toggleLaptop() {
    const on = !Timer.onLaptop();
    Timer.setOnLaptop(on);
    toast(on ? 'Studying on laptop: leaving this tab won\'t count as a slip today.' : 'Leaving this tab counts as a slip again.');
  }

  function build(container) {
    const ringFill = svg('circle', { cx: 130, cy: 130, r: RING_R, class: 'tring-fill', transform: 'rotate(-90 130 130)', 'stroke-dasharray': `0 ${RING_C}` });
    const ring = svg('svg', { viewBox: '0 0 260 260', class: 'tring' }, svg('circle', { cx: 130, cy: 130, r: RING_R, class: 'tring-track' }), ringFill);
    refs = {
      ring,
      modeTabs: el('div.segmented.mode-tabs'),
      subject: el('div.subject-pick'),
      task: el('div.now-task'),
      plantBox: el('div.plant-box'),
      time: el('div.time', { role: 'timer', 'aria-live': 'off' }),
      label: el('div.time-label'),
      ringFill,
      toggle: el('button.btn.primary.big', { onclick: () => { Timer.toggle(); restoreSoundsOnce(); } }, 'Start'),
      skip: el('button.icon-btn', { title: 'Skip / stop (S)', 'aria-label': 'Skip', onclick: () => Timer.skip() }, icon('skip')),
      reset: el('button.icon-btn', { title: 'Reset (R)', 'aria-label': 'Reset', onclick: () => Timer.reset() }, icon('reset')),
      more: el('button.icon-btn.more', { title: `Add ${MORE_MIN} minutes to this round`, 'aria-label': `Add ${MORE_MIN} minutes`, hidden: true, onclick: () => Timer.addTime(MORE_MIN) }, `+${MORE_MIN}`),
      dots: el('div.round-dots'),
      slips: el('div.slips'),
      presets: el('div.presets'),
      lap: el('button.icon-btn', { title: 'Lap', hidden: true, onclick: () => { laps = [...laps, Timer.snapshot().elapsedMs]; renderTick(Timer.snapshot()); } }, icon('lap')),
      laps: el('ol.laps'),
    };
    refs.laptop = el('button.chip', {
      title: 'Your work is on this laptop: leaving this tab won\'t count as a slip, for the rest of today',
      onclick: toggleLaptop,
    }, icon('laptop'), 'On laptop');
    const tools = el('div.focus-tools', null,
      refs.laptop,
      el('button.chip', { title: 'Floating timer that stays on top of other windows (P)', onclick: () => window.Nook.Pip.open() }, icon('float'), 'Float'),
      el('button.chip', { title: 'Pin today\'s tasks to the screen', onclick: () => Store.setSetting('pinTasks', !Store.get().settings.pinTasks) }, icon('pin'), 'Tasks'),
      el('button.chip', { title: 'Clear mode: hide everything but the timer while it runs (C)', onclick: () => Store.setSetting('clearMode', !Store.get().settings.clearMode) }, icon('clear'), 'Clear'));
    mount(container,
      refs.subject,
      refs.task,
      refs.modeTabs,
      refs.presets,
      el('div.timer-ring', null,
        ring,
        refs.plantBox,
        el('div.time-wrap', null, refs.time, refs.label)),
      el('div.controls', null, refs.reset, refs.toggle, refs.more, refs.skip, refs.lap),
      refs.dots,
      refs.laps,
      refs.slips,
      tools);
    renderContext();
    renderTick(Timer.snapshot());
  }

  function renderContext() {
    if (!refs) return;
    renderPlant(Timer.snapshot()); // the scene can change while the timer is idle
    renderPresets(Timer.snapshot()); // the plan can arrive or change while the timer is idle
    // Don't redraw under someone typing (e.g. pasting a Project link into the plan line).
    if (refs.task.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    const st = Store.get();
    const subj = Store.subjectById(st.activeSubjectId);
    mount(refs.subject,
      el('span.dot', { style: { background: subj ? subj.color : '#999' } }),
      el('select', {
        'aria-label': 'Subject',
        onchange: (e) => chooseSubject(e.target.value),
      }, st.subjects.map((s) => el('option', { value: s.id, selected: s.id === st.activeSubjectId }, s.name))));
    const planLine = window.Nook.Autopilot ? window.Nook.Autopilot.focusLine() : null;
    if (planLine) {
      mount(refs.task, planLine);
      return;
    }
    const task = window.Nook.Tasks.active();
    mount(refs.task, task
      ? [el('span.muted', null, 'Now: '), el('strong', null, task.title)]
      : el('button.linkish', { onclick: () => window.Nook.App.openPanel('tasks') }, '+ pick what you are working on'));
  }

  /** Rebuild a part only when its content changes, so buttons stay put between ticks (clicks don't get lost). */
  const lastKeys = new WeakMap();
  function mountIf(node, key, build) {
    if (lastKeys.get(node) === key) return;
    lastKeys.set(node, key);
    mount(node, build());
  }

  /** The plant that suits the scene behind the timer; on a break, an icon. */
  function renderPlant(snap) {
    const scene = Store.sceneFor('focus');
    const focus = snap.mode === 'focus';
    mountIf(refs.plantBox, focus ? `p|${scene}|${Math.round(snap.progress * 100)}|${snap.wilted}|${snap.running}` : `b|${snap.style}`,
      () => (focus ? Plants.draw(scene, snap) : el('div.break-icon', null, icon(snap.style === 'animedoro' ? 'tv' : 'coffee'))));
  }

  function renderTick(snap) {
    if (!refs) return;
    const s = Store.get().settings;
    const labels = MODE_LABEL[snap.style] || MODE_LABEL.pomodoro;
    const loops = snap.style === 'pomodoro' || snap.style === 'animedoro';
    mountIf(refs.modeTabs, `${snap.style}|${snap.mode}`, () => (loops
      ? (snap.style === 'pomodoro' ? ['focus', 'short', 'long'] : ['focus', 'short']).map((m) =>
        el('button', { className: snap.mode === m ? 'on' : '', onclick: () => Timer.setMode(m) }, labels[m]))
      : el('span.mode-name', null, labels[snap.mode])));
    refs.time.textContent = snap.stopwatch ? fmtClock(snap.elapsedMs + 999) : fmtClock(snap.remainingMs);
    const hideTime = snap.running && s.hideTime;
    refs.time.style.visibility = hideTime ? 'hidden' : ''; // keeps its space, so nothing jumps
    refs.label.textContent = snap.mode === 'focus' ? (snap.running ? 'focusing' : snap.inSession ? 'paused' : 'ready') : labels[snap.mode].toLowerCase();
    refs.toggle.textContent = snap.running ? 'Pause' : snap.inSession || snap.progress > 0 ? 'Resume' : 'Start';
    refs.skip.title = snap.stopwatch ? 'Stop and log (S)' : 'Skip (S)';
    refs.more.hidden = !(snap.inSession && snap.mode === 'focus' && !snap.stopwatch);
    refs.ringFill.setAttribute('stroke-dasharray', `${RING_C * Math.min(1, snap.progress)} ${RING_C}`);
    refs.ring.style.visibility = snap.running && s.hideRing ? 'hidden' : '';
    refs.plantBox.style.visibility = snap.running && snap.mode === 'focus' && s.hidePlant ? 'hidden' : '';
    document.body.dataset.timerMode = snap.mode;
    renderPlant(snap);
    const cycle = s.cyclesBeforeLong;
    mountIf(refs.dots, `${snap.style}|${cycle}|${snap.focusDone}`, () => (snap.style === 'pomodoro'
      ? Array.from({ length: cycle }, (_, i) => el('span', { className: i < snap.focusDone % cycle ? 'on' : '' }))
      : null));
    if (!snap.inSession && laps.length) laps = [];
    refs.lap.hidden = !(snap.stopwatch && snap.running);
    mountIf(refs.laps, laps.join(','), () => laps.map((ms, i) => el('li', null, `Lap ${i + 1} · ${fmtClock(ms - (laps[i - 1] || 0) + 999)}`)));
    renderPresets(snap);
    document.body.classList.toggle('clearing', Boolean(s.clearMode && snap.running && snap.mode === 'focus'));
    const laptop = Timer.onLaptop();
    refs.laptop.classList.toggle('on', laptop);
    refs.laptop.setAttribute('aria-pressed', String(laptop));
    refs.slips.textContent = snap.slips ? `${snap.slips} slip${snap.slips > 1 ? 's' : ''} this round${snap.wilted ? ' · plant wilted' : ''}` : '';
    document.title = snap.running || snap.inSession
      ? `${hideTime ? '' : `${refs.time.textContent} · `}${labels[snap.mode]} — Nook`
      : 'Nook';
  }

  /* ---------- after a round ---------- */
  function notify(title, body) {
    try {
      if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, silent: true });
    } catch (err) {
      console.warn('Nook: notification failed', err);
    }
  }

  const RATING = 'rating';

  /** The "slips" were the work itself, in another tab or app: take them off the logged round. */
  function clearSlips(record) {
    const clean = { slips: 0, awayMin: 0, wilted: false };
    Store.update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === record.id ? { ...x, ...clean } : x)) }));
    return { ...record, ...clean };
  }

  /** Waits through the break (you may be in another window). The next round takes it away. */
  function askRating(record, { askUnfinished = false, canGoOn = false } = {}) {
    const rate = (rating) => Store.update((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === record.id ? { ...x, rating } : x)) }));
    toast(`${record.minutes} min logged${record.slips ? ` · ${record.slips} slip${record.slips > 1 ? 's' : ''}` : ''}. How was that round?`, [
      ...(canGoOn ? [{ label: `${MORE_MIN} more min`, run: () => goOn(record) }] : []),
      ...(record.slips ? [{ label: 'I was studying', run: () => askRating(clearSlips(record), { askUnfinished, canGoOn }) }] : []),
      { label: 'Locked in', run: () => rate(3) },
      { label: 'Okay', run: () => rate(2) },
      { label: 'Scattered', run: () => rate(1) },
      ...(askUnfinished ? [{
        label: 'Task not finished',
        run: () => { window.Nook.Autopilot.setUnfinished(record.blockId, true); askRating(record, { canGoOn }); },
      }] : []),
      { label: 'Skip', run: () => {} },
    ], { ms: Infinity, tag: RATING });
  }

  /** Not done yet: go straight back to the same work instead of the break. */
  function goOn(record) {
    if (record.blockId && window.Nook.Autopilot.reopen(record.blockId)) { Timer.keepGoing(MORE_MIN); return; }
    if (!Timer.snapshot().inSession) Store.update((s) => ({ ...s, activeSubjectId: record.subjectId, activeTaskId: record.taskId }));
    Timer.keepGoing(MORE_MIN);
  }

  Timer.on('tick', renderTick);
  Timer.on('tick', (snap) => { if (snap.running && snap.mode === 'focus') window.Nook.dropQuestion(RATING); });
  Timer.on('end', ({ mode, completed, record, next }) => {
    if (record) Store.update((s) => ({ ...s, sessions: [...s.sessions, record] }));
    if (completed) {
      Sounds.chime(Store.get().settings.chimeVolume);
      notify(mode === 'focus' ? 'Round done' : 'Break over', mode === 'focus' ? `Time for a ${next === 'long' ? 'long ' : ''}break.` : 'Back to it.');
    }
    if (record) askRating(record, { askUnfinished: completed && Boolean(record.blockId), canGoOn: completed && record.style !== 'stopwatch' });
  });
  Timer.on('wilt', ({ awaySec }) => toast(`You were away ${awaySec}s — this round's plant wilted. Keep going; the time still counts.`));

  let soundsRestored = false;
  function restoreSoundsOnce() {
    if (soundsRestored || Sounds.isPlaying()) return;
    soundsRestored = true;
    Object.entries(Store.get().soundMix).forEach(([k, v]) => Sounds.setVolume(k, v));
  }

  window.Nook.FocusView = { build, renderContext, restoreSoundsOnce, chooseSubject };
})();

/* Making a task your "now" task also switches to its subject (and that subject's timer). */
window.Nook.pickTask = (task) => {
  window.Nook.Store.update((s) => ({ ...s, activeTaskId: task.id }));
  if (task.subjectId && task.subjectId !== window.Nook.Store.get().activeSubjectId) window.Nook.FocusView.chooseSubject(task.subjectId);
};
