/* Nook — the desk: a notepad for stray thoughts, exam countdowns, and quotes. */
(function () {
  'use strict';

  const { Store, el, mount, dayKey } = window.Nook;
  const DAY = 86400000;
  const SAVE_DELAY_MS = 400;

  /* Short lines written for Nook. Three kinds, matching the quote settings. */
  const QUOTES = {
    motivation: [
      'Start with the smallest version of the task. Then do the next smallest.',
      'You do not need to feel ready. You need twenty-five minutes.',
      'One honest round beats three distracted hours.',
      'The hard problem is just the next problem you have not done yet.',
      'Progress you can see is the best motivation there is. Make some.',
      'Future you is counting on what present you does in the next hour.',
      'Close the extra tabs. Open the one that matters.',
      'Consistency compounds quietly, then all at once.',
      'Practice the questions you are scared of first.',
      'Small rounds, many days. That is the whole trick.',
    ],
    selfcare: [
      'Drink some water. Your brain is mostly water and very opinionated about it.',
      'A real break means eyes off screens. Look out a window for a minute.',
      'Rest is part of the work, not a reward for finishing it.',
      'Stretch your neck and shoulders before the next round.',
      'Sleep is when the studying sticks. Protect it.',
      'If you are stuck for ten minutes, change the approach, not your mood.',
      'Be as patient with yourself as you would be with a friend learning this.',
    ],
    gratitude: [
      'Think of one person who made today easier. Tell them sometime.',
      'Being able to learn hard things is a privilege worth noticing.',
      'Name one thing you understand now that you did not last month.',
      'Someone taught you to read once. Look how far that went.',
      'A quiet place to study is worth appreciating.',
    ],
  };

  /** Same quote all day, changes tomorrow. */
  function quoteOfDay() {
    const kinds = Store.get().settings.quoteKinds;
    const pool = (kinds.length ? kinds : Object.keys(QUOTES)).flatMap((k) => QUOTES[k] || []);
    if (!pool.length) return '';
    const seed = dayKey(new Date()).split('-').reduce((a, n) => a * 31 + Number(n), 7);
    return pool[seed % pool.length];
  }

  function daysUntil(dateStr) {
    const target = new Date(`${dateStr}T00:00:00`);
    const today = new Date(new Date().toDateString());
    return Math.round((target - today) / DAY);
  }

  function upcomingCountdowns() {
    return Store.get().countdowns
      .map((c) => ({ ...c, days: daysUntil(c.date) }))
      .filter((c) => c.days >= 0)
      .sort((a, b) => a.days - b.days);
  }

  let saveTimer = 0;
  function notesBox() {
    const box = el('textarea.notes', {
      placeholder: 'Distracting thought? Park it here and get back to work. It will still be here after the round.',
      value: Store.get().notes,
      maxLength: 20000,
    });
    box.addEventListener('input', () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => Store.update((s) => ({ ...s, notes: box.value })), SAVE_DELAY_MS);
    });
    return box;
  }

  function countdownSection() {
    const name = el('input.grow', { placeholder: 'e.g. Maths SA3, AMC 12, IOQM', maxLength: 80 });
    const date = el('input', { type: 'date' });
    const add = () => {
      const n = name.value.trim();
      if (!n || !date.value) return window.Nook.toast('Give the countdown a name and a date.');
      Store.update((s) => ({ ...s, countdowns: [...s.countdowns, { id: Store.uid(), name: n, date: date.value }] }));
    };
    const all = Store.get().countdowns.map((c) => ({ ...c, days: daysUntil(c.date) })).sort((a, b) => a.days - b.days);
    return [
      el('ul.countdowns', null, all.map((c) => el('li', { className: c.days < 0 ? 'past' : '' },
        el('strong', null, c.days < 0 ? 'done' : c.days === 0 ? 'today' : `${c.days}d`),
        el('span', null, c.name),
        el('small.muted', null, new Date(`${c.date}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })),
        el('button.icon-btn.tiny', { title: 'Remove', onclick: () => Store.update((s) => ({ ...s, countdowns: s.countdowns.filter((x) => x.id !== c.id) })) }, '×')))),
      el('div.row', null, name, date, el('button.btn', { onclick: add }, 'Add')),
    ];
  }

  function render(container) {
    mount(container,
      el('h4', null, 'Brain dump'), notesBox(),
      el('h4', null, 'Exam countdowns'), countdownSection());
  }

  window.Nook.Desk = { render, quoteOfDay, upcomingCountdowns };
})();
