/* Nook — focus timer: Pomodoro, Animedoro, countdown or stopwatch,
   plus the focus guard that notices when you leave the tab. */
(function () {
  'use strict';

  const { Store } = window.Nook;
  const MIN_LOGGED_MS = 5 * 60 * 1000; // stopping early still counts if you did 5+ minutes
  const QUICK_SWITCH_MS = 2000; // a fast alt-tab is not a slip

  const t = {
    mode: 'focus', // focus | short | long
    running: false,
    endsAt: 0,
    remainingMs: 0,
    runStartedAt: 0, // stopwatch only
    elapsedBefore: 0, // stopwatch only
    focusDone: 0,
    session: null, // { startedAt, slips, awayMs, wilted }
    hiddenAt: 0,
  };
  const listeners = { tick: new Set(), end: new Set(), wilt: new Set() };
  let intervalId = 0;

  const style = () => Store.get().settings.timerStyle;
  const isStopwatch = () => style() === 'stopwatch';

  function durationMs(mode) {
    const s = Store.get().settings;
    const minutes = {
      pomodoro: { focus: s.focusMin, short: s.shortMin, long: s.longMin },
      animedoro: { focus: s.animeFocusMin, short: s.animeBreakMin, long: s.animeBreakMin },
      countdown: { focus: s.countdownMin, short: s.shortMin, long: s.longMin },
      stopwatch: { focus: 0, short: s.shortMin, long: s.longMin },
    }[s.timerStyle] || { focus: s.focusMin, short: s.shortMin, long: s.longMin };
    return Math.max(1, Number(minutes[mode]) || 1) * 60 * 1000;
  }

  const emit = (kind, payload) => listeners[kind].forEach((fn) => fn(payload));

  function elapsedMs() {
    if (isStopwatch() && t.mode === 'focus') {
      return t.elapsedBefore + (t.running ? Date.now() - t.runStartedAt : 0);
    }
    const remaining = t.running ? Math.max(0, t.endsAt - Date.now()) : t.remainingMs;
    return durationMs(t.mode) - remaining;
  }

  function snapshot() {
    const stopwatch = isStopwatch() && t.mode === 'focus';
    const total = stopwatch ? 0 : durationMs(t.mode);
    const elapsed = elapsedMs();
    return {
      style: style(),
      mode: t.mode,
      running: t.running,
      stopwatch,
      elapsedMs: elapsed,
      remainingMs: stopwatch ? 0 : Math.max(0, total - elapsed),
      totalMs: total,
      progress: stopwatch ? (elapsed % 3600000) / 3600000 : elapsed / total,
      focusDone: t.focusDone,
      slips: t.session ? t.session.slips : 0,
      wilted: t.session ? t.session.wilted : false,
      inSession: Boolean(t.session),
    };
  }

  function tick() {
    const snap = snapshot();
    emit('tick', snap);
    if (t.running && !snap.stopwatch && snap.remainingMs <= 0) finish(true);
  }

  function stopInterval() {
    clearInterval(intervalId);
    intervalId = 0;
  }

  function clearRun(mode) {
    stopInterval();
    t.mode = mode;
    t.running = false;
    t.remainingMs = durationMs(mode);
    t.elapsedBefore = 0;
    t.session = null;
  }

  function setMode(mode) {
    clearRun(mode);
    tick();
  }

  function start() {
    if (t.running) return;
    if (t.mode === 'focus' && !t.session) {
      t.session = { startedAt: Date.now(), slips: 0, awayMs: 0, wilted: false };
    }
    t.running = true;
    if (isStopwatch() && t.mode === 'focus') t.runStartedAt = Date.now();
    else {
      if (t.remainingMs <= 0) t.remainingMs = durationMs(t.mode);
      t.endsAt = Date.now() + t.remainingMs;
    }
    intervalId = setInterval(tick, 250);
    tick();
  }

  function pause() {
    if (!t.running) return;
    if (isStopwatch() && t.mode === 'focus') t.elapsedBefore += Date.now() - t.runStartedAt;
    else t.remainingMs = Math.max(0, t.endsAt - Date.now());
    t.running = false;
    stopInterval();
    tick();
  }

  const toggle = () => (t.running ? pause() : start());

  function buildRecord(elapsed, completed) {
    const st = Store.get();
    return {
      id: Store.uid(),
      startedAt: t.session.startedAt,
      endedAt: Date.now(),
      minutes: Math.round(elapsed / 60000),
      subjectId: st.activeSubjectId,
      taskId: st.activeTaskId,
      blockId: st.activeBlockId || null, // a block from today's plan, if one is running
      style: st.settings.timerStyle,
      completed,
      slips: t.session.slips,
      awayMin: Math.round(t.session.awayMs / 60000),
      wilted: t.session.wilted,
      rating: null,
    };
  }

  function nextMode(wasMode, completed) {
    if (wasMode !== 'focus') return 'focus';
    const s = Store.get().settings;
    if (s.timerStyle === 'countdown' || s.timerStyle === 'stopwatch') return 'focus';
    if (!completed) return 'focus';
    if (s.timerStyle === 'animedoro') return 'short';
    return t.focusDone % s.cyclesBeforeLong === 0 ? 'long' : 'short';
  }

  /** completed: the clock ran out (or the stopwatch was stopped on purpose). */
  function finish(completed) {
    const wasMode = t.mode;
    const elapsed = elapsedMs();
    const stopwatch = isStopwatch() && wasMode === 'focus';
    const counts = completed || stopwatch || elapsed >= MIN_LOGGED_MS;
    const record = wasMode === 'focus' && t.session && counts && elapsed >= 60000
      ? buildRecord(elapsed, completed || stopwatch)
      : null;

    if (wasMode === 'focus' && completed) t.focusDone += 1;
    const next = nextMode(wasMode, completed);
    clearRun(next);
    emit('end', { mode: wasMode, completed, record, next });

    const s = Store.get().settings;
    const auto = next === 'focus' ? s.autoStartFocus : s.autoStartBreaks;
    const loops = s.timerStyle === 'pomodoro' || s.timerStyle === 'animedoro';
    if (completed && auto && loops) start();
    else tick();
  }

  /* Focus guard: leaving the tab during a focus round counts as a slip. */
  document.addEventListener('visibilitychange', () => {
    if (!t.running || t.mode !== 'focus' || !t.session) return;
    // With the floating timer open you are working in another window on purpose; don't count it.
    if (window.Nook.Pip && window.Nook.Pip.isOpen()) { t.hiddenAt = 0; return; }
    if (document.hidden) {
      t.hiddenAt = Date.now();
      return;
    }
    if (!t.hiddenAt) return;
    const away = Date.now() - t.hiddenAt;
    t.hiddenAt = 0;
    if (away < QUICK_SWITCH_MS) return;
    t.session.slips += 1;
    t.session.awayMs += away;
    const s = Store.get().settings;
    if (s.strictMode && away > s.strictGraceSec * 1000 && !t.session.wilted) {
      t.session.wilted = true;
      emit('wilt', { awaySec: Math.round(away / 1000) });
    }
    tick();
  });

  t.remainingMs = durationMs('focus');

  window.Nook.Timer = {
    start,
    pause,
    toggle,
    skip: () => finish(isStopwatch() && t.mode === 'focus'),
    reset: () => setMode(t.mode),
    setMode,
    snapshot,
    on(kind, fn) { listeners[kind].add(fn); return () => listeners[kind].delete(fn); },
    /** Call after settings change; only applies when nothing is in progress. */
    refreshDuration() { if (!t.running && !t.session) setMode(t.mode); },
  };
})();
