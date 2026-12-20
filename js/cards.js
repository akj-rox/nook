/* Nook — flashcards with spaced repetition (a simplified SM-2, the method Anki is built on). */
(function () {
  'use strict';

  const { Store, el, mount } = window.Nook;
  const DAY = 86400000;
  const MIN_EASE = 1.3;
  const IMPORT_SEPARATOR = '::';

  const setCards = (fn) => Store.update((s) => ({ ...s, cards: fn(s.cards) }));

  function newCard(front, back, subjectId) {
    return { id: Store.uid(), front, back, subjectId, ease: 2.5, interval: 0, reps: 0, due: Date.now(), createdAt: Date.now() };
  }

  /** Returns a new card scheduled after a grade: again | hard | good | easy. */
  function schedule(card, grade) {
    const now = Date.now();
    if (grade === 'again') {
      return { ...card, reps: 0, interval: 0, ease: Math.max(MIN_EASE, card.ease - 0.2), due: now + 10 * 60000 };
    }
    const base = card.reps === 0 ? 1 : card.reps === 1 ? 3 : card.interval * card.ease;
    const interval = grade === 'hard' ? Math.max(1, card.interval * 1.2) : grade === 'easy' ? base * 1.3 : base;
    const ease = grade === 'hard' ? Math.max(MIN_EASE, card.ease - 0.15) : grade === 'easy' ? card.ease + 0.15 : card.ease;
    return { ...card, reps: card.reps + 1, interval, ease, due: now + interval * DAY };
  }

  const dueCards = (subjectId) => Store.get().cards
    .filter((c) => c.due <= Date.now() && (!subjectId || c.subjectId === subjectId))
    .sort((a, b) => a.due - b.due);

  let container = null;
  let filter = '';
  let reviewing = null; // { queue: [ids], revealed: bool, done: n }

  function subjectSelect(value, onchange, withAll) {
    const st = Store.get();
    return el('select', { onchange: (e) => onchange(e.target.value) },
      withAll ? el('option', { value: '', selected: !value }, 'All subjects') : null,
      st.subjects.map((s) => el('option', { value: s.id, selected: s.id === value }, s.name)));
  }

  function addForm() {
    const st = Store.get();
    let subj = filter || st.activeSubjectId;
    const front = el('textarea', { placeholder: 'Front (question)', rows: 2, maxLength: 1000 });
    const back = el('textarea', { placeholder: 'Back (answer)', rows: 2, maxLength: 2000 });
    const add = () => {
      const f = front.value.trim();
      const b = back.value.trim();
      if (!f || !b) return window.Nook.toast('A card needs a front and a back.');
      setCards((cs) => [...cs, newCard(f, b, subj)]);
      window.Nook.toast('Card added.');
    };
    const bulk = el('textarea', { placeholder: `Paste many at once, one per line:\nfront ${IMPORT_SEPARATOR} back`, rows: 3 });
    const importBulk = () => {
      const rows = bulk.value.split('\n').map((l) => l.split(IMPORT_SEPARATOR)).filter((p) => p.length >= 2 && p[0].trim() && p[1].trim());
      if (!rows.length) return window.Nook.toast(`No lines with "${IMPORT_SEPARATOR}" found.`);
      setCards((cs) => [...cs, ...rows.map((p) => newCard(p[0].trim().slice(0, 1000), p.slice(1).join(IMPORT_SEPARATOR).trim().slice(0, 2000), subj))]);
      window.Nook.toast(`Imported ${rows.length} cards.`);
    };
    return el('details.card-add', null,
      el('summary', null, '+ Add cards'),
      el('div.row.small', null, 'Subject', subjectSelect(subj, (v) => { subj = v; })),
      front, back, el('button.btn.primary', { onclick: add }, 'Add card'),
      el('hr'), bulk, el('button.btn', { onclick: importBulk }, 'Import lines'));
  }

  function reviewView() {
    const card = Store.get().cards.find((c) => c.id === reviewing.queue[0]);
    if (!card) {
      const n = reviewing.done;
      reviewing = null;
      return el('div.review-done', null, el('p', null, `Done — ${n} card${n === 1 ? '' : 's'} reviewed. 🌿`),
        el('button.btn', { onclick: () => render() }, 'Back'));
    }
    const grade = (g) => {
      const next = schedule(card, g);
      setCards((cs) => cs.map((c) => (c.id === card.id ? next : c)));
      const rest = reviewing.queue.slice(1);
      reviewing = { queue: g === 'again' ? [...rest, card.id] : rest, revealed: false, done: reviewing.done + (g === 'again' ? 0 : 1) };
      render();
    };
    const subj = Store.subjectById(card.subjectId);
    return el('div.review', null,
      el('p.muted', null, `${reviewing.queue.length} left${subj ? ` · ${subj.name}` : ''}`),
      el('div.flashcard', { onclick: () => { reviewing = { ...reviewing, revealed: true }; render(); } },
        el('div.fc-front', null, card.front),
        reviewing.revealed ? el('div.fc-back', null, card.back) : el('small.muted', null, 'Click or press Enter to show the answer')),
      reviewing.revealed
        ? el('div.grades', null,
          [['again', 'Again', '1'], ['hard', 'Hard', '2'], ['good', 'Good', '3'], ['easy', 'Easy', '4']].map(([g, label, key]) =>
            el(`button.btn.grade-${g}`, { onclick: () => grade(g), title: `Key ${key}` }, label)))
        : null,
      el('button.btn.ghost', { onclick: () => { reviewing = null; render(); } }, 'Stop'));
  }

  function listView() {
    const st = Store.get();
    const due = dueCards(filter);
    const all = st.cards.filter((c) => !filter || c.subjectId === filter);
    return [
      el('div.row', null, subjectSelect(filter, (v) => { filter = v; render(); }, true),
        el('button.btn.primary', {
          disabled: !due.length,
          onclick: () => { reviewing = { queue: due.map((c) => c.id), revealed: false, done: 0 }; render(); },
        }, due.length ? `Review ${due.length} due` : 'Nothing due 🎉')),
      el('p.muted', null, `${all.length} card${all.length === 1 ? '' : 's'} here. Cards you know well come back less often.`),
      addForm(),
      all.length ? el('details', null, el('summary', null, 'Browse cards'),
        el('ul.card-list', null, all.map((c) => el('li', null,
          el('span', null, c.front),
          el('small.muted', null, c.due <= Date.now() ? 'due' : `in ${Math.ceil((c.due - Date.now()) / DAY)}d`),
          el('button.icon-btn.tiny', { title: 'Delete card', onclick: () => setCards((cs) => cs.filter((x) => x.id !== c.id)) }, '×'))))) : null,
    ];
  }

  function render(target) {
    if (target) container = target;
    if (!container) return;
    mount(container, reviewing ? reviewView() : listView());
  }

  /** Keyboard support while reviewing: Enter reveals, 1–4 grade. */
  function handleKey(e) {
    if (!reviewing || !container || !container.isConnected) return false;
    if (e.key === 'Enter' && !reviewing.revealed) {
      reviewing = { ...reviewing, revealed: true };
      render();
      return true;
    }
    const map = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
    if (reviewing.revealed && map[e.key]) {
      const btn = container.querySelector(`.grade-${map[e.key]}`);
      if (btn) btn.click();
      return true;
    }
    return false;
  }

  window.Nook.Cards = { render, handleKey, dueCount: () => dueCards('').length, isReviewing: () => Boolean(reviewing) };
})();
