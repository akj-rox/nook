/* Nook — app shell: Home / Focus / Ambient modes, clock and greeting, the dock and its panels,
   and keyboard shortcuts. */
(function () {
  'use strict';

  const N = window.Nook;
  const { Store, Timer, el, mount, pad, fmtMinutes } = N;
  const $ = (sel) => document.querySelector(sel);

  const PANELS = {
    tasks: { title: 'Tasks', icon: 'tasks', key: 't', render: (c) => N.Tasks.render(c) },
    planner: { title: 'Planner', icon: 'planner', key: 'l', render: (c) => N.Planner.render(c) },
    sounds: { title: 'Sounds', icon: 'sounds', key: 'm', render: (c) => N.Panels.renderSounds(c) },
    music: { title: 'Music', icon: 'music', render: (c) => N.Media.renderMusic(c) },
    scenes: { title: 'Scenes', icon: 'scenes', render: (c) => N.Panels.renderScenes(c) },
    cards: { title: 'Flashcards', icon: 'cards', key: 'k', render: (c) => N.Cards.render(c) },
    desk: { title: 'Desk', icon: 'desk', render: (c) => N.Desk.render(c) },
    stats: { title: 'Stats', icon: 'stats', render: (c) => N.Stats.render(c) },
    settings: { title: 'Settings', icon: 'settings', render: (c) => N.Settings.render(c) },
  };

  let openPanelId = null;

  /* ---------- modes ---------- */
  function setViewMode(mode) {
    Store.update((s) => (s.viewMode === mode ? s : { ...s, viewMode: mode }));
    applyViewMode();
  }

  function applyViewMode() {
    const mode = Store.get().viewMode;
    document.body.dataset.view = mode;
    document.querySelectorAll('.view-switch button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'ambient') closePanel();
    const scene = Store.sceneFor(mode);
    if (N.Scenes.current() !== scene) N.Scenes.set(scene);
    renderPinned();
  }

  /* LifeAt-style widget: today's tasks pinned to the side of the screen. */
  function renderPinned() {
    const box = $('#pinned');
    const show = Store.get().settings.pinTasks && Store.get().viewMode !== 'ambient';
    box.hidden = !show;
    if (!show) return;
    // With a plan from Claude, the plan comes first; your own tasks follow only if there are any.
    const plan = N.Autopilot.miniPlan();
    if (!plan) { N.Tasks.renderMini(box); return; }
    const own = el('div.pin-own');
    mount(box, plan, N.Tasks.renderMini(own) ? own : null);
  }

  /* First visit: ask for a name so the greeting is yours. */
  function onboard() {
    if (Store.get().onboarded) return;
    const input = el('input', { placeholder: 'Your first name', maxLength: 40, value: Store.get().settings.name });
    const done = () => {
      Store.update((s) => ({ ...s, onboarded: true, settings: { ...s.settings, name: input.value.trim() } }));
      overlay.remove();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); });
    const overlay = el('div.onboard', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome' },
      el('div.onboard-card', null,
        el('h2', null, 'Welcome to your nook.'),
        el('p.muted', null, 'What should it call you?'),
        input,
        el('button.btn.primary', { onclick: done }, 'Let\'s go'),
        el('p.muted.small', null, 'Tip: press 2 for Focus, Space to start, P for a floating timer.')));
    document.body.appendChild(overlay);
    input.focus();
  }

  /* ---------- clock, greeting, home ---------- */
  function greeting(name) {
    const h = new Date().getHours();
    const who = name ? `, ${name}` : '';
    if (h >= 23 || h < 4) return `It's late${who}. Sleep is studying too.`;
    if (h < 12) return `Good morning${who}.`;
    if (h < 17) return `Good afternoon${who}.`;
    return `Good evening${who}.`;
  }

  function clockText() {
    const d = new Date();
    if (Store.get().settings.clock24) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    return `${d.getHours() % 12 || 12}:${pad(d.getMinutes())}`;
  }

  function renderClock() {
    const text = clockText();
    document.querySelectorAll('.clock').forEach((c) => { if (c.textContent !== text) c.textContent = text; });
  }

  function renderHome() {
    const st = Store.get();
    const stats = N.Stats.summary();
    const due = N.Cards.dueCount();
    // Your own countdown or the nearest exam Claude knows about, whichever comes first.
    const own = N.Desk.upcomingCountdowns()[0];
    const exam = N.Autopilot.nextExam();
    const examFirst = Boolean(exam && (!own || exam.days < own.days));
    const next = examFirst ? exam : own;
    const task = N.Tasks.active();
    $('#greeting').textContent = greeting(st.settings.name);
    $('#quote').textContent = st.settings.showQuote ? N.Desk.quoteOfDay() : '';
    mount($('#home-glance'),
      el('button.glance', { onclick: () => openPanel('stats') }, el('strong', null, fmtMinutes(stats.today)), ` of ${fmtMinutes(stats.goal)} today`),
      stats.streak ? el('button.glance', { onclick: () => openPanel('stats') }, N.icon('flame', 'streak-flame'), el('strong', null, stats.streak), ` day streak`) : null,
      due ? el('button.glance', { onclick: () => openPanel('cards') }, el('strong', null, due), ` card${due > 1 ? 's' : ''} due`) : null,
      next ? el('button.glance', { title: next.title || '', onclick: () => openPanel(examFirst ? 'planner' : 'desk') }, el('strong', null, next.days === 0 ? 'Today' : `${next.days}d`), ` to ${next.name}`) : null);
    const planLine = N.Autopilot.homeLine();
    const nextBlock = N.Autopilot.homeStartsBlock() ? N.Autopilot.nextBlock() : null;
    mount($('#home-task'), planLine || (task
      ? [el('span.muted', null, 'Up next: '), el('strong', null, task.title)]
      : el('button.linkish', { onclick: () => openPanel('tasks') }, 'What is the one thing you want done today?')));
    $('#start-focus').textContent = nextBlock ? `Start: ${(Store.subjectById(nextBlock.subject) || { name: nextBlock.subject }).name}, ${nextBlock.minutes}m` : 'Start focusing';
  }

  /** Home's big button runs the next planned block when there is one. */
  function startFromHome() {
    if (N.Autopilot.homeStartsBlock()) { N.Autopilot.startBlock(N.Autopilot.nextBlock()); return; }
    setViewMode('focus');
    Timer.start();
    N.FocusView.restoreSoundsOnce();
  }

  /** Re-draw everything that shows the plan (it changes outside the Store when it syncs). */
  function refresh() {
    renderHome();
    renderPinned();
    N.FocusView.renderContext();
    refreshPanel();
  }

  function applyLook() {
    const s = Store.get().settings;
    document.documentElement.style.setProperty('--dim', s.dim);
    document.documentElement.style.setProperty('--blur', s.blur);
    document.body.dataset.clockFont = s.clockFont;
  }

  /* ---------- dock & panels ---------- */
  function buildDock() {
    mount($('#dock'), Object.entries(PANELS).map(([id, p]) => el('button.dock-btn', {
      dataset: { panel: id },
      title: p.key ? `${p.title} (${p.key.toUpperCase()})` : p.title,
      'aria-label': p.title,
      onclick: () => (openPanelId === id ? closePanel() : openPanel(id)),
    }, el('span.dock-icon', { 'aria-hidden': 'true' }, N.icon(p.icon)), el('span.dock-label', null, p.title))));
  }

  function openPanel(id) {
    const p = PANELS[id];
    if (!p) return;
    if (Store.get().viewMode === 'ambient') setViewMode('home');
    openPanelId = id;
    $('#panel-title').textContent = p.title;
    $('#panel').classList.add('open');
    $('#panel').setAttribute('aria-hidden', 'false');
    document.querySelectorAll('.dock-btn').forEach((b) => b.classList.toggle('on', b.dataset.panel === id));
    p.render($('#panel-body'));
  }

  function closePanel() {
    openPanelId = null;
    $('#panel').classList.remove('open');
    $('#panel').setAttribute('aria-hidden', 'true');
    document.querySelectorAll('.dock-btn').forEach((b) => b.classList.remove('on'));
  }

  /** Re-draw the open panel when data changes, unless you are typing in it. */
  function refreshPanel() {
    if (!openPanelId) return;
    const active = document.activeElement;
    const typing = active && $('#panel-body').contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)
      && !['checkbox', 'range', 'color', 'file'].includes(active.type);
    if (typing) return;
    PANELS[openPanelId].render($('#panel-body'));
  }

  /* ---------- keyboard ---------- */
  function onKey(e) {
    const tag = (e.target.tagName || '').toUpperCase();
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (N.Cards.handleKey(e)) { e.preventDefault(); return; }
    const k = e.key.toLowerCase();
    const actions = {
      ' ': () => { Timer.toggle(); N.FocusView.restoreSoundsOnce(); },
      s: () => Timer.skip(),
      r: () => Timer.reset(),
      1: () => setViewMode('home'),
      2: () => setViewMode('focus'),
      3: () => setViewMode('ambient'),
      f: toggleFullscreen,
      p: () => N.Pip.open(),
      c: () => {
        const on = !Store.get().settings.clearMode;
        Store.setSetting('clearMode', on);
        N.toast(on ? 'Clear mode on: only the timer shows while a round runs. Press C to turn it off.' : 'Clear mode off.');
      },
      escape: () => (openPanelId ? closePanel() : Store.get().viewMode === 'ambient' && setViewMode('home')),
    };
    Object.entries(PANELS).forEach(([id, p]) => { if (p.key) actions[p.key] = () => (openPanelId === id ? closePanel() : openPanel(id)); });
    if (actions[k]) {
      e.preventDefault();
      actions[k]();
    }
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => N.toast('Fullscreen was blocked by the browser.'));
  }

  /* Ambient mode: UI fades away; moving the mouse brings the dock back briefly. */
  let idleTimer = 0;
  function wake() {
    document.body.classList.add('awake');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => document.body.classList.remove('awake'), 2500); // also reveals UI in clear mode
  }

  /* ---------- start ---------- */
  function init() {
    buildDock();
    document.querySelectorAll('.view-switch button').forEach((b) => b.addEventListener('click', () => setViewMode(b.dataset.mode)));
    $('#start-focus').addEventListener('click', startFromHome);
    $('#panel-close').addEventListener('click', closePanel);
    $('#fullscreen').append(N.icon('fullscreen'));
    $('#fullscreen').addEventListener('click', toggleFullscreen);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousemove', wake);
    document.addEventListener('pointerdown', () => N.FocusView.restoreSoundsOnce(), { once: true });

    N.FocusView.build($('#focus-view'));
    N.Scenes.set(Store.sceneFor(Store.get().viewMode));
    N.Scenes.restoreCustomImage();
    N.Media.init();

    Store.subscribe(() => {
      applyLook();
      renderHome();
      N.FocusView.renderContext();
      renderPinned();
      refreshPanel();
      document.body.classList.toggle('has-video', N.Media.hasVideoBg());
    });

    N.Cloud.on(refresh);
    Timer.restore().then((how) => {
      if (how === 'running') N.toast('Your round kept going.');
      if (how === 'paused') N.toast('Your round is paused where you left it. Press Resume to go on.');
      N.Autopilot.followPlan();
    });

    applyLook();
    applyViewMode();
    renderHome();
    renderClock();
    document.body.classList.toggle('has-video', N.Media.hasVideoBg());
    setInterval(renderClock, 1000);
    setInterval(renderHome, 60000); // greeting, countdowns and due cards roll over on their own
    onboard();

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Nook: offline cache unavailable', err));
    }
  }

  N.App = { openPanel, closePanel, setViewMode, refresh };
  init();
})();
