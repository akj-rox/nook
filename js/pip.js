/* Nook — floating timer window that stays on top of other apps (Chrome's Document Picture-in-Picture). */
(function () {
  'use strict';

  const { Timer, Store, fmtClock, toast } = window.Nook;
  let pipWin = null;
  let refs = null;

  const PIP_CSS = `
    html,body{margin:0;height:100%;background:#151726;color:#fbf7f2;font-family:'Outfit','Segoe UI',system-ui,sans-serif;overflow:hidden}
    body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;user-select:none}
    .bar{position:fixed;left:0;top:0;height:4px;background:#ffc58a;transition:width .3s linear}
    body.brk .bar{background:#9be7b0}
    .t{font-family:'Fraunces',Georgia,serif;font-weight:300;font-size:min(22vw,64px);font-variant-numeric:tabular-nums;letter-spacing:-.02em;line-height:1}
    .l{font-size:11px;letter-spacing:.18em;text-transform:uppercase;opacity:.55}
    .task{font-size:12px;opacity:.75;max-width:90%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .row{display:flex;gap:8px}
    button{border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:inherit;border-radius:999px;padding:5px 14px;font:inherit;font-size:13px;cursor:pointer}
    button.p{background:#ffc58a;color:#2a1a0c;border-color:transparent;font-weight:600}`;

  function render(snap) {
    if (!pipWin || !refs) return;
    refs.t.textContent = snap.stopwatch ? fmtClock(snap.elapsedMs + 999) : fmtClock(snap.remainingMs);
    const s = Store.get().settings;
    refs.t.style.visibility = snap.running && s.hideTime ? 'hidden' : '';
    refs.bar.style.visibility = snap.running && s.hideRing ? 'hidden' : '';
    refs.l.textContent = snap.mode === 'focus' ? (snap.running ? 'focusing' : 'paused') : 'break';
    refs.btn.textContent = snap.running ? 'Pause' : 'Start';
    refs.more.hidden = !(snap.inSession && snap.mode === 'focus' && !snap.stopwatch);
    refs.bar.style.width = `${Math.min(1, snap.progress) * 100}%`;
    pipWin.document.body.classList.toggle('brk', snap.mode !== 'focus');
    const task = window.Nook.Tasks.active();
    const block = window.Nook.Autopilot && window.Nook.Autopilot.current();
    refs.task.textContent = block ? block.title : task ? task.title : (Store.subjectById(Store.get().activeSubjectId) || {}).name || '';
  }

  async function open() {
    if (pipWin) { pipWin.focus(); return; }
    if (!('documentPictureInPicture' in window)) {
      toast('The floating timer needs Chrome or Edge (version 116 or newer).');
      return;
    }
    try {
      pipWin = await window.documentPictureInPicture.requestWindow({ width: 260, height: 170 });
    } catch (err) {
      toast('Could not open the floating timer.');
      console.warn('Nook: PiP failed', err);
      return;
    }
    const d = pipWin.document;
    const style = d.createElement('style');
    style.textContent = PIP_CSS;
    d.head.appendChild(style);
    d.title = 'Nook timer';
    const mk = (tag, cls, text) => { const n = d.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    refs = { bar: mk('div', 'bar'), task: mk('div', 'task'), t: mk('div', 't'), l: mk('div', 'l'), btn: mk('button', 'p', 'Start'), more: mk('button', '', '+10') };
    refs.more.title = 'Add 10 minutes to this round';
    refs.more.addEventListener('click', () => Timer.addTime(10));
    const skip = mk('button', '', 'Skip');
    refs.btn.addEventListener('click', () => Timer.toggle());
    skip.addEventListener('click', () => Timer.skip());
    const row = mk('div', 'row');
    row.append(refs.btn, refs.more, skip);
    d.body.append(refs.bar, refs.task, refs.t, refs.l, row);
    pipWin.addEventListener('pagehide', () => { pipWin = null; refs = null; });
    render(Timer.snapshot());
  }

  Timer.on('tick', render);
  window.Nook.Pip = { open, isOpen: () => Boolean(pipWin) };
})();
