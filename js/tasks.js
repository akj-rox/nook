/* Nook — to-dos with priority, subject, time estimate, due date and subtasks.
   The top unfinished task is your "now" task; focus rounds are logged against it. */
(function () {
  'use strict';

  const { Store, el, mount, fmtMinutes, pad } = window.Nook;
  const PRIORITIES = [
    { id: 1, label: 'P1', name: 'Must do today' },
    { id: 2, label: 'P2', name: 'Should do' },
    { id: 3, label: 'P3', name: 'Could do' },
  ];

  const setTasks = (fn) => Store.update((s) => ({ ...s, tasks: fn(s.tasks) }));
  const patchTask = (id, patch) => setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  function sorted(tasks) {
    const due = (t) => (t.due ? new Date(t.due).getTime() : Infinity);
    return [...tasks].sort((a, b) =>
      Number(a.done) - Number(b.done) || a.priority - b.priority || due(a) - due(b) || a.createdAt - b.createdAt);
  }

  function addTask(fields) {
    const title = fields.title.trim().slice(0, 200);
    if (!title) return;
    const est = Math.max(0, Math.min(600, parseInt(fields.estMin, 10) || 0));
    const task = {
      id: Store.uid(),
      title,
      subjectId: fields.subjectId,
      priority: Number(fields.priority) || 2,
      estMin: est,
      due: fields.due || '',
      at: /^\d{2}:\d{2}$/.test(fields.at || '') ? fields.at : '',
      list: fields.list === 'later' ? 'later' : 'today',
      done: false,
      subtasks: [],
      createdAt: Date.now(),
    };
    Store.update((s) => ({ ...s, tasks: [...s.tasks, task], activeTaskId: s.activeTaskId || task.id }));
  }

  function toggleDone(task) {
    const done = !task.done;
    Store.update((s) => {
      const tasks = s.tasks.map((t) => (t.id === task.id ? { ...t, done, doneAt: done ? Date.now() : null } : t));
      const nextActive = done && s.activeTaskId === task.id
        ? (sorted(tasks).find((t) => !t.done) || { id: null }).id
        : s.activeTaskId;
      return { ...s, tasks, activeTaskId: nextActive };
    });
  }

  function removeTask(id) {
    Store.update((s) => ({
      ...s,
      tasks: s.tasks.filter((t) => t.id !== id),
      activeTaskId: s.activeTaskId === id ? null : s.activeTaskId,
    }));
  }

  function minutesLogged(taskId) {
    return Store.get().sessions.filter((x) => x.taskId === taskId).reduce((sum, x) => sum + x.minutes, 0);
  }

  /** "Your day shapes up at a glance": total estimate left and when you'd finish. */
  const inList = (t, list) => (t.list || 'today') === list;

  function dayShape(tasks) {
    const open = tasks.filter((t) => !t.done && inList(t, 'today'));
    const left = open.reduce((sum, t) => sum + Math.max(0, t.estMin - minutesLogged(t.id)), 0);
    if (!left) return null;
    const end = new Date(Date.now() + left * 60000);
    return `${open.length} open · ${fmtMinutes(left)} estimated · done around ${pad(end.getHours())}:${pad(end.getMinutes())}`;
  }

  function subtaskList(task) {
    return el('ul.subtasks', null,
      task.subtasks.map((st) => el('li', null,
        el('label', null,
          el('input', { type: 'checkbox', checked: st.done, onchange: () => patchTask(task.id, {
            subtasks: task.subtasks.map((x) => (x.id === st.id ? { ...x, done: !x.done } : x)),
          }) }),
          el('span', { className: st.done ? 'done' : '' }, st.text)),
        el('button.icon-btn.tiny', { title: 'Remove step', onclick: () => patchTask(task.id, {
          subtasks: task.subtasks.filter((x) => x.id !== st.id),
        }) }, '×'))),
      el('li', null, el('input.sub-add', {
        placeholder: '+ add a step',
        onkeydown: (e) => {
          const text = e.target.value.trim().slice(0, 200);
          if (e.key !== 'Enter' || !text) return;
          patchTask(task.id, { subtasks: [...task.subtasks, { id: Store.uid(), text, done: false }] });
        },
      })));
  }

  function taskRow(task, activeId, open) {
    const subj = Store.subjectById(task.subjectId);
    const logged = minutesLogged(task.id);
    const stepsDone = task.subtasks.filter((s) => s.done).length;
    const overdue = task.due && !task.done && new Date(task.due) < new Date(new Date().toDateString());
    return el('li', { className: `task p${task.priority}${task.done ? ' is-done' : ''}${task.id === activeId ? ' is-active' : ''}` },
      el('div.task-main', null,
        el('input', { type: 'checkbox', checked: task.done, title: 'Done', onchange: () => toggleDone(task) }),
        el('button.task-title', { title: 'Show steps', onclick: () => { open.has(task.id) ? open.delete(task.id) : open.add(task.id); render(); } }, task.title),
        el('div.task-meta', null,
          subj ? el('span.dot', { style: { background: subj.color }, title: subj.name }) : null,
          task.subtasks.length ? el('span.pill', null, `${stepsDone}/${task.subtasks.length}`) : null,
          task.estMin ? el('span.pill', { title: 'Focused / estimated' }, `${fmtMinutes(logged)}/${fmtMinutes(task.estMin)}`) : null,
          task.at ? el('span.pill', { title: 'Planned start' }, window.Nook.icon('clock'), task.at) : null,
          task.due ? el('span', { className: overdue ? 'pill warn' : 'pill' }, new Date(task.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })) : null,
          !task.done ? el('button.icon-btn.tiny', {
            title: inList(task, 'today') ? 'Move to Later' : 'Move to Today',
            onclick: () => patchTask(task.id, { list: inList(task, 'today') ? 'later' : 'today' }),
          }, window.Nook.icon(inList(task, 'today') ? 'later' : 'today')) : null,
          !task.done ? el('button.icon-btn.tiny', {
            title: task.id === activeId ? 'This is your now task' : 'Make this your now task',
            onclick: () => window.Nook.pickTask(task),
          }, window.Nook.icon('star', task.id === activeId ? 'filled' : '')) : null,
          el('button.icon-btn.tiny', { title: 'Delete', onclick: () => removeTask(task.id) }, '×'))),
      open.has(task.id) ? subtaskList(task) : null);
  }

  function addForm() {
    const st = Store.get();
    const title = el('input.grow', { placeholder: 'What needs doing?', maxLength: 200 });
    const subject = el('select', null, st.subjects.map((s) => el('option', { value: s.id, selected: s.id === st.activeSubjectId }, s.name)));
    const priority = el('select', null, PRIORITIES.map((p) => el('option', { value: p.id, selected: p.id === 2, title: p.name }, `${p.label} · ${p.name}`)));
    const est = el('input', { type: 'number', min: 0, max: 600, step: 5, placeholder: 'min', title: 'Estimated minutes', style: { width: '5.5em' } });
    const due = el('input', { type: 'date', title: 'Due date (optional)' });
    const at = el('input', { type: 'time', title: 'Planned start time today (optional, shows in the Planner)' });
    const submit = () => {
      addTask({ title: title.value, subjectId: subject.value, priority: priority.value, estMin: est.value, due: due.value, at: at.value, list: view });
    };
    title.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    return el('div.task-form', null,
      el('div.row', null, title, el('button.btn.primary', { onclick: submit }, 'Add')),
      el('div.row.small', null, subject, priority, est, at, due));
  }

  const openSteps = new Set();
  let container = null;
  let view = 'today'; // today | later

  function render(target) {
    if (target) container = target;
    if (!container) return;
    const st = Store.get();
    const list = sorted(st.tasks.filter((t) => inList(t, view)));
    const shape = view === 'today' ? dayShape(st.tasks) : null;
    const doneCount = st.tasks.filter((t) => t.done).length;
    const openIn = (l) => st.tasks.filter((t) => !t.done && inList(t, l)).length;
    mount(container,
      el('div.segmented.small-seg', null, [['today', 'Today'], ['later', 'Later']].map(([id, label]) =>
        el('button', { className: view === id ? 'on' : '', onclick: () => { view = id; render(); } }, `${label} · ${openIn(id)}`))),
      addForm(),
      shape ? el('p.day-shape', null, shape) : null,
      list.length
        ? el('ul.tasks', null, list.map((t) => taskRow(t, st.activeTaskId, openSteps)))
        : el('p.muted', null, view === 'today'
          ? 'Nothing here yet. Add the one thing that matters most today first.'
          : 'Park tasks here that are not for today. Move them over when it is time.'),
      doneCount ? el('button.btn.ghost', { onclick: () => setTasks((ts) => ts.filter((t) => !t.done)) }, `Clear ${doneCount} finished`) : null);
  }

  /** Small pinned widget: today's open tasks, tick to finish, click to make it the "now" task.
      Returns how many are open. */
  function renderMini(target) {
    const st = Store.get();
    const open = sorted(st.tasks.filter((t) => !t.done && inList(t, 'today')));
    mount(target,
      el('div.mini-head', null, el('strong', null, 'Today'), el('span.muted', null, `${open.length} left`)),
      open.length
        ? el('ul.mini-tasks', null, open.slice(0, 8).map((t) => el('li', { className: t.id === st.activeTaskId ? 'is-active' : '' },
          el('input', { type: 'checkbox', title: 'Done', onchange: () => toggleDone(t) }),
          el('button.linkish', { onclick: () => window.Nook.pickTask(t) }, t.title))))
        : el('p.muted', null, 'All clear for today.'));
    return open.length;
  }

  window.Nook.Tasks = {
    render,
    renderMini,
    sorted,
    active: () => Store.get().tasks.find((t) => t.id === Store.get().activeTaskId) || null,
  };
})();
