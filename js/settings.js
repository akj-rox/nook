/* Nook — settings: you, the timer, focus guard, subjects, quotes and your data. */
(function () {
  'use strict';

  const { Store, el, mount, toast, aiName } = window.Nook;

  const clampInt = (v, lo, hi, fallback) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };

  function numberField(label, key, lo, hi) {
    const s = Store.get().settings;
    return el('label.setting', null, el('span', null, label),
      el('input', {
        type: 'number', min: lo, max: hi, value: s[key],
        onchange: (e) => {
          const v = clampInt(e.target.value, lo, hi, s[key]);
          e.target.value = v;
          Store.setSetting(key, v);
          window.Nook.Timer.refreshDuration();
        },
      }));
  }

  function toggleField(label, key, hint) {
    return el('label.setting.toggle', { title: hint || '' }, el('span', null, label),
      el('input', { type: 'checkbox', checked: Store.get().settings[key], onchange: (e) => Store.setSetting(key, e.target.checked) }));
  }

  function timerSection() {
    const s = Store.get().settings;
    const styles = [
      ['pomodoro', 'Pomodoro', 'Focus, short break, repeat; long break every few rounds'],
      ['animedoro', 'Animedoro', 'Longer focus, then a break long enough for one episode'],
      ['countdown', 'Countdown', 'One timer of any length, no breaks'],
      ['stopwatch', 'Stopwatch', 'Counts up until you stop it'],
    ];
    const fields = {
      pomodoro: [numberField('Focus (min)', 'focusMin', 1, 180), numberField('Short break', 'shortMin', 1, 60),
        numberField('Long break', 'longMin', 1, 90), numberField('Rounds before long break', 'cyclesBeforeLong', 2, 10)],
      animedoro: [numberField('Focus (min)', 'animeFocusMin', 10, 180), numberField('Break (min)', 'animeBreakMin', 5, 60)],
      countdown: [numberField('Length (min)', 'countdownMin', 1, 600)],
      stopwatch: [el('p.muted', null, 'Stop it when you are done; the time is logged to your current subject and task.')],
    };
    return [
      el('div.segmented', null, styles.map(([id, label, hint]) => el('button', {
        className: s.timerStyle === id ? 'on' : '',
        title: hint,
        onclick: () => { Store.setSetting('timerStyle', id); window.Nook.Timer.setMode('focus'); render(); },
      }, label))),
      el('div.grid2', null, fields[s.timerStyle]),
      toggleField('Hide the time while the timer runs', 'hideTime', 'The circle still shows your progress. Pause to see the time.'),
      toggleField('Hide the circle while the timer runs', 'hideRing', 'Pause to bring it back.'),
      toggleField('Hide the plant while the timer runs', 'hidePlant', 'The plant grows with the round, so it hints at the time. Pause to see it.'),
      toggleField('Start breaks automatically', 'autoStartBreaks'),
      toggleField('Start the next focus round automatically', 'autoStartFocus'),
    ];
  }

  function guardSection() {
    return [
      el('p.muted', null, 'Leaving this tab during a focus round counts as a slip, unless "On laptop" is on (Focus screen, bottom right). In strict mode, staying away longer than the grace time wilts that round\'s plant.'),
      toggleField('Strict mode', 'strictMode'),
      numberField('Grace time (seconds)', 'strictGraceSec', 5, 300),
      el('button.btn', { onclick: askNotifications }, 'Allow desktop notifications'),
    ];
  }

  function askNotifications() {
    if (!('Notification' in window)) return toast('This browser has no notifications.');
    Notification.requestPermission().then((p) => toast(p === 'granted' ? 'Notifications on.' : 'Notifications are blocked in the browser settings for this page.'));
  }

  function subjectsSection() {
    const st = Store.get();
    const setSubjects = (fn) => Store.update((s) => ({ ...s, subjects: fn(s.subjects) }));
    return [
      el('p.muted', null, 'Each subject keeps its own focus / break minutes. Picking the subject (or one of its tasks) sets the timer.'),
      el('ul.subject-edit', null, st.subjects.map((sub) => el('li', null,
        el('input', { type: 'color', value: sub.color, onchange: (e) => setSubjects((xs) => xs.map((x) => (x.id === sub.id ? { ...x, color: e.target.value } : x))) }),
        el('input.grow', { value: sub.name, maxLength: 40, onchange: (e) => {
          const name = e.target.value.trim();
          if (name) setSubjects((xs) => xs.map((x) => (x.id === sub.id ? { ...x, name } : x)));
        } }),
        ['focusMin', 'breakMin'].map((key) => el('input.mins', {
          type: 'number', min: key === 'focusMin' ? 5 : 1, max: key === 'focusMin' ? 180 : 60, value: sub[key] || '',
          title: key === 'focusMin' ? 'Focus minutes for this subject' : 'Break minutes for this subject',
          'aria-label': `${sub.name} ${key === 'focusMin' ? 'focus' : 'break'} minutes`,
          onchange: (e) => {
            const v = Math.round(Number(e.target.value));
            const [lo, hi] = key === 'focusMin' ? [5, 180] : [1, 60];
            if (v >= lo && v <= hi) setSubjects((xs) => xs.map((x) => (x.id === sub.id ? { ...x, [key]: v } : x)));
            else e.target.value = sub[key] || '';
          },
        })),
        el('button.icon-btn.tiny', {
          title: 'Remove subject (its logged time stays in stats)',
          disabled: st.subjects.length <= 1,
          onclick: () => Store.update((s) => {
            const subjects = s.subjects.filter((x) => x.id !== sub.id);
            return { ...s, subjects, activeSubjectId: s.activeSubjectId === sub.id ? subjects[0].id : s.activeSubjectId };
          }),
        }, '×')))),
      el('button.btn', {
        onclick: () => setSubjects((xs) => [...xs, { id: Store.uid(), name: 'New subject', color: '#a5d6a7', focusMin: 25, breakMin: 5 }]),
      }, '+ Subject'),
    ];
  }

  function quotesSection() {
    const s = Store.get().settings;
    const kinds = [['motivation', 'Motivation'], ['selfcare', 'Self-care'], ['gratitude', 'Gratitude']];
    return [
      toggleField('Show a quote on the home screen', 'showQuote'),
      el('div.row', null, kinds.map(([id, label]) => el('label.check', null,
        el('input', {
          type: 'checkbox', checked: s.quoteKinds.includes(id),
          onchange: (e) => Store.setSetting('quoteKinds', e.target.checked ? [...s.quoteKinds, id] : s.quoteKinds.filter((k) => k !== id)),
        }), label))),
    ];
  }

  /** Which AI the plan screens talk about, and (for someone else using this site) their own database. */
  function connectionSection() {
    const Cloud = window.Nook.Cloud;
    const st = Cloud.status();
    const url = el('input', { placeholder: 'https://abcdefgh.supabase.co', 'aria-label': 'Supabase project URL', maxLength: 100 });
    const key = el('input', { placeholder: 'sb_publishable_…', 'aria-label': 'Supabase publishable key', maxLength: 400 });
    const save = () => {
      const { error } = Cloud.connect(url.value, key.value);
      if (error) { toast(error); return; }
      location.reload();
    };
    return [
      el('label.setting', null, el('span', null, 'Your AI'),
        el('select', { onchange: (e) => { Store.setSetting('assistant', e.target.value); render(); } },
          [['claude', 'Claude'], ['gemini', 'Gemini']].map(([v, label]) =>
            el('option', { value: v, selected: Store.get().settings.assistant === v }, label)))),
      st.custom
        ? el('div.row', null, el('span.muted', null, 'Connected to your own Supabase project.'),
          el('button.btn.small', { onclick: () => { Cloud.disconnect(); location.reload(); } }, 'Disconnect'))
        : el('details', null, el('summary.muted', null, 'Use your own Supabase project'),
          el('p.muted', null, 'For friends using this Nook: your plans and sessions then go to your own database.'),
          el('div.row', null, url, key, el('button.btn.primary', { onclick: save }, 'Connect'))),
    ];
  }

  /** Sign in so Claude's day plan comes down and your sessions go up. */
  function syncSection() {
    const Cloud = window.Nook.Cloud;
    const st = Cloud.status();
    if (!st.available) return [el('p.muted', null, 'Sync could not load in this browser. Everything still works offline.')];
    if (!st.signedIn) {
      const email = el('input', { type: 'email', placeholder: 'your email', autocomplete: 'email', maxLength: 120 });
      const send = async () => {
        const { error } = await Cloud.signIn(email.value);
        toast(error ? `Could not send the link: ${error}` : 'Check your email and open the sign-in link in this browser.');
      };
      email.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      return [
        el('p.muted', null, `Sign in once and ${aiName()}'s plan for your day appears in the Planner, ready to run block by block. Your sessions sync up so the plans learn from what you actually did.`),
        el('div.row', null, email, el('button.btn.primary', { onclick: send }, 'Email me a sign-in link')),
      ];
    }
    return [
      el('p.muted', null, `Signed in as ${st.email}. ${st.pending ? `${st.pending} change${st.pending > 1 ? 's' : ''} waiting to sync.` : 'Everything is synced.'}`),
      st.error ? el('p.muted.small', null, `Last sync problem: ${st.error}`) : null,
      toggleField('Start the next planned block by itself when a break ends', 'autopilotAutoStart'),
      window.Nook.ClaudeLink.savedLinks(),
      window.Nook.AiBridge.card(),
      el('div.row', null,
        el('button.btn', { onclick: () => { Cloud.refreshPlan(); Cloud.flush(); toast('Syncing…'); } }, 'Sync now'),
        el('button.btn', { onclick: () => Cloud.signOut() }, 'Sign out')),
    ];
  }

  function dataSection() {
    const exportData = () => {
      const blob = new Blob([JSON.stringify(Store.get(), null, 2)], { type: 'application/json' });
      const a = el('a', { href: URL.createObjectURL(blob), download: `nook-backup-${new Date().toISOString().slice(0, 10)}.json` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    const importInput = el('input', { type: 'file', accept: 'application/json', hidden: true, onchange: async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data || typeof data !== 'object' || !Array.isArray(data.sessions)) throw new Error('not a Nook backup');
        Store.replaceAll(data);
        toast('Backup restored.');
        render();
      } catch (err) {
        toast(`Could not restore: ${err.message}.`);
      }
    } });
    return [
      el('p.muted', null, 'Everything is stored in this browser on this computer (and synced when you are signed in). Back it up now and then.'),
      el('div.row', null,
        el('button.btn', { onclick: exportData }, 'Download backup'),
        el('button.btn', { onclick: () => importInput.click() }, 'Restore backup'), importInput,
        el('button.btn.danger', { onclick: () => toast('Erase all Nook data on this computer?', [{ label: 'Yes, erase', run: () => { Store.reset(); render(); } }]) }, 'Erase all')),
    ];
  }

  let container = null;
  function render(target) {
    if (target) container = target;
    if (!container) return;
    const s = Store.get().settings;
    mount(container,
      el('h4.first', null, `Sync & ${aiName()}'s plan`), connectionSection(), syncSection(),
      el('h4', null, 'You'),
      el('label.setting', null, el('span', null, 'Your name'),
        el('input', { value: s.name, maxLength: 40, placeholder: 'for the greeting', onchange: (e) => Store.setSetting('name', e.target.value.trim()) })),
      numberField('Daily focus goal (min)', 'dailyGoalMin', 10, 900),
      toggleField('24-hour clock', 'clock24'),
      el('label.setting', null, el('span', null, 'Clock font'),
        el('select', { onchange: (e) => Store.setSetting('clockFont', e.target.value) },
          [['serif', 'Serif (soft)'], ['sans', 'Sans (thin)'], ['mono', 'Mono (digital)']].map(([v, label]) =>
            el('option', { value: v, selected: s.clockFont === v }, label)))),
      toggleField('Clear mode: only the timer while a round runs', 'clearMode', 'Move the mouse to bring everything back'),
      toggleField('Pin today\'s tasks to the screen', 'pinTasks'),
      el('h4', null, 'Timer'), timerSection(),
      el('h4', null, 'Focus guard'), guardSection(),
      el('h4', null, 'Subjects'), subjectsSection(),
      el('h4', null, 'Quotes'), quotesSection(),
      el('h4', null, 'Your data'), dataSection(),
      el('h4', null, 'Keyboard'),
      el('p.muted.keys', null, 'Space start/pause · S skip/stop · R reset · 1 Home · 2 Focus · 3 Ambient · T tasks · M sounds · K flashcards · L planner · C clear mode · P floating timer · F fullscreen · Esc close'));
  }

  window.Nook.Settings = { render };
})();
