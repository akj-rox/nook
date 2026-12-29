/* Nook — state store. Everything lives in localStorage on this machine. */
(function () {
  'use strict';

  const STORAGE_KEY = 'nook.v1';

  /* Each subject has its own focus/break length; picking the subject sets the timer.
     Starting points: problem-solving subjects need long warm-up, recall-heavy ones work better in short bursts. */
  const DEFAULT_SUBJECTS = [
    { id: 'math', name: 'Maths AA HL', color: '#f4a261', focusMin: 50, breakMin: 10 },
    { id: 'cs', name: 'Computer Science HL', color: '#64b5f6', focusMin: 50, breakMin: 10 },
    { id: 'phys', name: 'Physics', color: '#9fa8ff', focusMin: 45, breakMin: 10 },
    { id: 'fr', name: 'French ab initio', color: '#f48fb1', focusMin: 25, breakMin: 5 },
    { id: 'econ', name: 'Economics SL', color: '#aed581', focusMin: 40, breakMin: 10 },
    { id: 'eng', name: 'English SL', color: '#e57373', focusMin: 45, breakMin: 10 },
    { id: 'tok', name: 'TOK', color: '#b39ddb', focusMin: 30, breakMin: 5 },
    { id: 'ee', name: 'Extended Essay', color: '#80cbc4', focusMin: 60, breakMin: 10 },
    { id: 'sat', name: 'SAT', color: '#ffd166', focusMin: 35, breakMin: 5 },
    { id: 'olymp', name: 'AMC / IOQM', color: '#ef8354', focusMin: 90, breakMin: 20 },
  ];

  /** Built-in subjects added after release, keyed by the subjectsVersion that introduced them.
      Added once to saved lists that predate them, so a later removal by the user sticks. */
  const SUBJECTS_VERSION = 2;
  const ADDED_IN = { 2: ['econ', 'eng'] };

  function upgradeSubjects(saved, fromVersion) {
    const added = Object.entries(ADDED_IN)
      .filter(([v]) => Number(v) > fromVersion)
      .flatMap(([, ids]) => ids)
      .filter((id) => !saved.some((s) => s.id === id))
      .map((id) => DEFAULT_SUBJECTS.find((d) => d.id === id));
    return [...saved, ...added];
  }

  /** Older saved subjects get the default lengths for their id (or 25/5 for ones you added). */
  const withTimer = (sub) => {
    const def = DEFAULT_SUBJECTS.find((d) => d.id === sub.id) || { focusMin: 25, breakMin: 5 };
    return { focusMin: def.focusMin, breakMin: def.breakMin, ...sub };
  };

  const DEFAULT_STATE = {
    version: 1,
    settings: {
      name: '',
      timerStyle: 'pomodoro', // pomodoro | animedoro | countdown | stopwatch
      animeFocusMin: 50,
      animeBreakMin: 20,
      countdownMin: 60,
      focusMin: 50,
      shortMin: 10,
      longMin: 15,
      cyclesBeforeLong: 4,
      autoStartBreaks: true,
      autoStartFocus: false,
      assistant: 'claude', // claude | gemini: whose name and links the plan screens use
      autopilotAutoStart: false, // start the next planned block by itself when a break ends
      strictMode: false,
      strictGraceSec: 15,
      laptopDay: '', // the day "On laptop" was switched on; it lapses by itself the next day
      dailyGoalMin: 120,
      chimeVolume: 0.5,
      clock24: false,
      clockFont: 'serif', // serif | sans | mono
      clearMode: true, // while a focus round runs, only the timer stays on screen
      hideTime: false, // no numbers while the timer runs; pausing shows them
      hideRing: false, // no circle at all while the timer runs
      hidePlant: false, // no growing plant while a focus round runs
      pinTasks: false, // show today's tasks as a small widget on screen
      scene: 'v-rain-window', // the default scene for every mode
      sceneByMode: {}, // optional per-mode override: { home, focus, ambient }
      solidColor: '#2b2d42',
      dim: 0.25,
      blur: 0,
      showQuote: true,
      quoteKinds: ['motivation', 'selfcare', 'gratitude'],
      youtubeBg: '',
      musicUrl: '',
    },
    viewMode: 'home', // home | focus | ambient
    cards: [],
    notes: '',
    subjects: DEFAULT_SUBJECTS,
    subjectsVersion: SUBJECTS_VERSION,
    activeSubjectId: 'math',
    activeTaskId: null,
    activeBlockId: null, // the block of today's plan the timer is set up for
    timerBeforePlan: null, // the user's own timer settings, put back when the plan is over
    projectLinks: {}, // subject id -> its Claude Project or Gemini notebook link
    tasks: [],
    sessions: [],
    countdowns: [],
    soundMix: {},
    savedMixes: [], // [{ id, name, mix }]
    onboarded: false,
  };

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return DEFAULT_STATE;
      const parsed = JSON.parse(raw);
      return mergeDefaults(parsed);
    } catch (err) {
      console.warn('Nook: saved data could not be read, starting fresh.', err);
      return DEFAULT_STATE;
    }
  }

  function mergeDefaults(saved) {
    const safe = saved && typeof saved === 'object' ? saved : {};
    return {
      ...DEFAULT_STATE,
      ...safe,
      settings: { ...DEFAULT_STATE.settings, ...(safe.settings || {}) },
      subjects: (Array.isArray(safe.subjects) && safe.subjects.length
        ? upgradeSubjects(safe.subjects, Number(safe.subjectsVersion) || 1)
        : DEFAULT_SUBJECTS).map(withTimer),
      subjectsVersion: SUBJECTS_VERSION,
      tasks: Array.isArray(safe.tasks) ? safe.tasks : [],
      sessions: Array.isArray(safe.sessions) ? safe.sessions : [],
      countdowns: Array.isArray(safe.countdowns) ? safe.countdowns : [],
      cards: Array.isArray(safe.cards) ? safe.cards : [],
      notes: typeof safe.notes === 'string' ? safe.notes : '',
      soundMix: safe.soundMix && typeof safe.soundMix === 'object' ? safe.soundMix : {},
      savedMixes: Array.isArray(safe.savedMixes) ? safe.savedMixes : [],
      onboarded: Boolean(safe.onboarded),
    };
  }

  let state = load();
  const listeners = new Set();

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.error('Nook: could not save.', err);
      window.Nook.toast && window.Nook.toast('Could not save — browser storage is full.');
    }
  }

  const Store = {
    get: () => state,
    /** update(fn): fn receives the current state and returns a NEW state. */
    update(fn) {
      const next = fn(state);
      if (next === state) return;
      state = next;
      persist();
      listeners.forEach((l) => l(state));
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    setSetting(key, value) {
      Store.update((s) => ({ ...s, settings: { ...s.settings, [key]: value } }));
    },
    replaceAll(data) {
      Store.update(() => mergeDefaults(data));
    },
    reset() {
      Store.update(() => DEFAULT_STATE);
    },
    uid: () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    /** The scene to show in a mode: its own pick if set, otherwise the shared default. */
    sceneFor(mode) {
      const s = state.settings;
      return (s.sceneByMode && s.sceneByMode[mode]) || s.scene;
    },
    subjectById(id) {
      return state.subjects.find((s) => s.id === id) || null;
    },
    /** Switch the active subject and, unless a round is under way, load its timer lengths. */
    selectSubject(id, { inSession = false } = {}) {
      Store.update((s) => {
        const sub = s.subjects.find((x) => x.id === id);
        if (!sub) return s;
        const settings = inSession || !sub.focusMin ? s.settings
          : { ...s.settings, timerStyle: 'pomodoro', focusMin: sub.focusMin, shortMin: sub.breakMin };
        return { ...s, activeSubjectId: id, settings };
      });
    },
    /** Remember new focus/break lengths for a subject. */
    setSubjectTimer(id, focusMin, breakMin) {
      Store.update((s) => ({
        ...s,
        subjects: s.subjects.map((x) => (x.id === id ? { ...x, focusMin, breakMin } : x)),
      }));
    },
  };

  window.Nook = window.Nook || {};
  window.Nook.Store = Store;
  window.Nook.aiName = () => (state.settings.assistant === 'gemini' ? 'Gemini' : 'Claude');
})();
