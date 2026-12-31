/* Nook — focus timer: Pomodoro, Animedoro, countdown or stopwatch,
   plus the focus guard that notices when you leave the tab. */
(function () {
  'use strict';

  const { Store } = window.Nook;
  const MIN_LOGGED_MS = 5 * 60 * 1000; // stopping early still counts if you did 5+ minutes
  const QUICK_SWITCH_MS = 2000; // a fast alt-tab is not a slip
  const SAVE_KEY = 'nook.timer';
  const SAVE_EVERY_MS = 5000;
  const MAX_GAP_MS = 10 * 60 * 1000; // Nook closed for longer than this: the round waits, paused, instead of running on
  const OLD_PAUSE_MS = 3 * 60 * 60 * 1000; // a round from an earlier day, paused for this long, is over

  const t = {
    mode: 'focus', // focus | short | long
    running: false,
    endsAt: 0,
    remainingMs: 0,
    adjustMs: 0, // this round only: time added to (or, for an extra round, taken off) the set length
    runStartedAt: 0, // stopwatch only
    elapsedBefore: 0, // stopwatch only
    focusDone: 0,
    session: null, // { startedAt, slips, awayMs, wilted }
    hiddenAt: 0,
    pausedAt: 0,
  };
  const listeners = { tick: new Set(), end: new Set(), wilt: new Set() };
  let intervalId = 0;
  let ticker = null; // worker clock, see startTicking
  let owner = false; // only one open Nook window saves and restores the round
  let savedAt = 0;
  let savedKey = '';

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

  /** The current round's real length, including any minutes added along the way. */
  const totalMs = () => durationMs(t.mode) + t.adjustMs;

  const emit = (kind, payload) => listeners[kind].forEach((fn) => fn(payload));

  function elapsedMs() {
    if (isStopwatch() && t.mode === 'focus') {
      return t.elapsedBefore + (t.running ? Date.now() - t.runStartedAt : 0);
    }
    const remaining = t.running ? Math.max(0, t.endsAt - Date.now()) : t.remainingMs;
    return totalMs() - remaining;
  }

  function snapshot() {
    const stopwatch = isStopwatch() && t.mode === 'focus';
    const total = stopwatch ? 0 : totalMs();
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
    save();
    emit('tick', snap);
    if (t.running && !snap.stopwatch && snap.remainingMs <= 0) finish(true);
  }

  /** Browsers slow a hidden tab's timers to one tick a minute, so the chime could come late.
      A worker's clock isn't slowed, so it does the ticking while the tab is hidden. */
  function startTicking() {
    stopInterval();
    intervalId = setInterval(tick, 250);
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)'], { type: 'text/javascript' }));
      ticker = new Worker(url);
      URL.revokeObjectURL(url);
      ticker.onmessage = () => { if (t.running && document.hidden) tick(); };
    } catch (err) {
      console.warn('Nook: background clock unavailable', err);
    }
  }

  function stopInterval() {
    clearInterval(intervalId);
    intervalId = 0;
    if (ticker) ticker.terminate();
    ticker = null;
  }

  /* ---------- the round survives a refresh, a crash or a closed window ---------- */
  const underway = () => t.running || Boolean(t.session) || (t.mode !== 'focus' && t.remainingMs < totalMs());

  function save(force) {
    if (!owner) return;
    const key = `${t.mode}|${t.running}|${Boolean(t.session)}|${underway()}`;
    if (!force && key === savedKey && Date.now() - savedAt < SAVE_EVERY_MS) return;
    savedKey = key;
    savedAt = Date.now();
    try {
      if (underway()) localStorage.setItem(SAVE_KEY, JSON.stringify({ ...t, lastSeen: Date.now() }));
      else localStorage.removeItem(SAVE_KEY);
    } catch (err) {
      console.warn('Nook: could not save the round', err);
    }
  }

  function readSaved() {
    try {
      const saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      return saved && ['focus', 'short', 'long'].includes(saved.mode) && Number.isFinite(saved.lastSeen) ? saved : null;
    } catch {
      return null;
    }
  }

  /** True in the first open Nook window; the browser frees the claim when that window closes. */
  function claim() {
    if (!navigator.locks) return Promise.resolve(true);
    const attempt = () => new Promise((resolve) => {
      navigator.locks.request('nook-timer', { ifAvailable: true }, (lock) => {
        resolve(Boolean(lock));
        return lock ? new Promise(() => {}) : undefined; // keep it for as long as this page lives
      }).catch(() => resolve(false));
    });
    // On a refresh the old page can take a moment to let go.
    return attempt().then((ok) => ok || new Promise((r) => setTimeout(r, 600)).then(attempt));
  }

  /** Pick the last round or break back up. Resolves to 'running', 'paused', 'logged' or null. */
  async function restore() {
    owner = await claim();
    const saved = owner ? readSaved() : null;
    if (!saved || underway()) return null;
    const gap = Date.now() - saved.lastSeen;
    const focus = saved.mode === 'focus';
    if (focus ? !saved.session : gap > MAX_GAP_MS) { save(true); return null; }

    const goesOn = saved.running && gap <= MAX_GAP_MS;
    Object.assign(t, {
      mode: saved.mode,
      running: goesOn,
      endsAt: saved.endsAt,
      runStartedAt: saved.runStartedAt,
      adjustMs: saved.adjustMs || 0,
      focusDone: saved.focusDone || 0,
      session: saved.session,
      hiddenAt: 0,
      pausedAt: saved.running ? saved.lastSeen : saved.pausedAt || 0,
      // Time with Nook closed for long doesn't count: stop the clock when it was last seen.
      remainingMs: saved.running && !goesOn ? Math.max(0, saved.endsAt - saved.lastSeen) : saved.remainingMs,
      elapsedBefore: saved.elapsedBefore + (saved.running && !goesOn && isStopwatch() ? saved.lastSeen - saved.runStartedAt : 0),
    });
    if (focus && !goesOn && new Date(saved.lastSeen).toDateString() !== new Date().toDateString()) {
      t.session = { ...t.session, endedAt: saved.lastSeen };
      finish(false); // yesterday's round: log what was done
      return 'logged';
    }
    if (goesOn) startTicking();
    tick();
    return goesOn ? 'running' : 'paused';
  }
  window.addEventListener('pagehide', () => save(true));

  function clearRun(mode) {
    stopInterval();
    t.mode = mode;
    t.running = false;
    t.adjustMs = 0;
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
      t.session = { id: Store.uid(), startedAt: Date.now(), slips: 0, awayMs: 0, wilted: false };
    }
    t.running = true;
    if (isStopwatch() && t.mode === 'focus') t.runStartedAt = Date.now();
    else {
      if (t.remainingMs <= 0) t.remainingMs = totalMs();
      t.endsAt = Date.now() + t.remainingMs;
    }
    startTicking();
    tick();
  }

  function pause() {
    if (!t.running) return;
    if (isStopwatch() && t.mode === 'focus') t.elapsedBefore += Date.now() - t.runStartedAt;
    else t.remainingMs = Math.max(0, t.endsAt - Date.now());
    t.running = false;
    t.pausedAt = Date.now();
    stopInterval();
    tick();
  }

  const toggle = () => (t.running ? pause() : start());

  /** Make the focus round in progress longer. A stopwatch has no end to move. */
  function addTime(minutes) {
    if (t.mode !== 'focus' || !t.session || isStopwatch()) return false;
    const ms = minutes * 60000;
    t.adjustMs += ms;
    if (t.running) t.endsAt += ms;
    else t.remainingMs += ms;
    save(true);
    tick();
    return true;
  }

  /** The clock ran out but the work goes on: a short extra round, straight away. */
  function keepGoing(minutes) {
    if (isStopwatch() || (t.mode === 'focus' && t.session)) return false;
    clearRun('focus');
    t.remainingMs = minutes * 60000;
    t.adjustMs = t.remainingMs - durationMs('focus');
    t.focusDone = Math.max(0, t.focusDone - 1); // it belongs to the round before, so it isn't a new one
    start();
    t.session.extra = true;
    save(true);
    return true;
  }

  /** When the round really ended: the laptop may have slept past the end of it. */
  function endedAt() {
    if (t.session.endedAt) return t.session.endedAt;
    return t.running && !isStopwatch() ? Math.min(Date.now(), t.endsAt) : Date.now();
  }

  function buildRecord(elapsed, completed) {
    const st = Store.get();
    return {
      id: t.session.id || Store.uid(),
      startedAt: t.session.startedAt,
      endedAt: endedAt(),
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
    const counts = completed || stopwatch || Boolean(t.session && t.session.extra) || elapsed >= MIN_LOGGED_MS;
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

  /** A round left paused overnight: log what was done, so it doesn't hold up today's plan. */
  function closeOld() {
    if (t.mode !== 'focus' || !t.session || t.running) return false;
    const stoppedAt = t.pausedAt || t.session.startedAt + elapsedMs();
    const startedToday = new Date(t.session.startedAt).toDateString() === new Date().toDateString();
    if (startedToday || Date.now() - stoppedAt < OLD_PAUSE_MS) return false;
    t.session = { ...t.session, endedAt: stoppedAt };
    finish(false);
    return true;
  }

  /** Studying on this laptop today: the work is in other tabs and apps, so leaving Nook is not a slip. */
  const onLaptop = () => Store.get().settings.laptopDay === window.Nook.dayKey(new Date());

  /** Turning it on mid-round also clears this round's slips: they were the work. */
  function setOnLaptop(on) {
    Store.setSetting('laptopDay', on ? window.Nook.dayKey(new Date()) : '');
    t.hiddenAt = 0;
    if (on && t.session) t.session = { ...t.session, slips: 0, awayMs: 0, wilted: false };
    save(true);
    tick();
  }

  /* Focus guard: leaving the tab during a focus round counts as a slip. */
  document.addEventListener('visibilitychange', () => {
    if (!t.running || t.mode !== 'focus' || !t.session) return;
    // Studying on the laptop, or with the floating timer open, you are in another window on purpose; don't count it.
    if (onLaptop() || (window.Nook.Pip && window.Nook.Pip.isOpen())) { t.hiddenAt = 0; return; }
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
    /** The work is done before the clock is: log the round as finished and go on to the break. */
    complete: () => { if (t.mode === 'focus' && t.session) finish(true); },
    addTime,
    keepGoing,
    restore,
    closeOld,
    /** True once this window has the timer (false while starting up, or if another window has it). */
    owns: () => owner,
    onLaptop,
    setOnLaptop,
    reset: () => setMode(t.mode),
    setMode,
    snapshot,
    on(kind, fn) { listeners[kind].add(fn); return () => listeners[kind].delete(fn); },
    /** Call after settings change; only applies when nothing is in progress. */
    refreshDuration() { if (!t.running && !t.session) setMode(t.mode); },
  };
})();
