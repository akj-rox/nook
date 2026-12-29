/* Nook — the bridge from a planned block to the subject's Claude Project.
   "Copy for Claude" puts a ready message for the block on the clipboard; "Open Project" copies it
   too and opens that subject's Project. Project links are pasted once per subject and kept here. */
(function () {
  'use strict';

  const { Store, Timer, el, toast, aiName } = window.Nook;
  const HOMES = {
    claude: { home: 'https://claude.ai/projects', re: /^https:\/\/claude\.ai\/project\/[A-Za-z0-9-]+/, word: 'Project', example: 'https://claude.ai/project/…' },
    gemini: { home: 'https://gemini.google.com/', re: /^https:\/\/(gemini|notebooklm)\.google\.com\/[^\s]+/, word: 'notebook', example: 'https://gemini.google.com/…' },
  };
  const ai = () => HOMES[Store.get().settings.assistant] || HOMES.claude;

  let askingFor = ''; // subject id whose Project link is being asked for
  let draft = '';

  const links = () => Store.get().projectLinks || {};
  /** A subject's saved link, if it belongs to the AI in use now. */
  const linkFor = (id) => (ai().re.test(links()[id] || '') ? links()[id] : '');
  const subjectName = (id) => (Store.subjectById(id) || { name: id }).name;

  const onBreak = () => Timer.snapshot().mode !== 'focus';

  /* A timed task or a mock is sat like the exam: all of it at once, no help until it's handed in.
     Words like "redo" or "mark" mean the mock is already done and this block works on it afterwards. */
  const TIMED = /\b(timed|mini-?mock|(practice|past) paper|exam conditions)\b/i;
  const SAT = /\bmock\b|: test\b/i;
  const AFTERWARDS = /\b(mark the|review|redo|fix|correct|mistakes|go over|lost)\b/i;
  const isTimed = (title) => TIMED.test(title) || (SAT.test(title) && !AFTERWARDS.test(title));

  const HOW_TIMED = [
    'Run the timed part like the real exam. This beats any "one question at a time" rule in your instructions:',
    '- Give me everything for it in one message: the full text or questions, the marks and the time limit. Then leave me to it.',
    '- No hints, no checking and no splitting it up while I work. Wait until I send my finished answer or say time is up.',
    '- Then mark all of it together like an examiner: marks earned, marks lost and why, and what to fix first.',
    '- If the task has other steps before or after the timed part, do them in the order written.',
  ];
  const HOW_NORMAL = [
    'Run this block with me. The task decides how, so follow it as written:',
    '- Learning something or practising questions: one step or question at a time. Check each answer and point out my mistakes.',
    '- Writing or finishing something in one go: give me all I need at once, let me finish, then go through it.',
    '- Marking or reviewing old work: ask me for that work first.',
  ];

  /** The message pasted into the Project at the start of a block. Whoever planned the day wrote it (block.prompt);
      the general instructions below are only for a block that came without one. */
  function promptFor(block) {
    const timed = isTimed(block.title);
    const ready = timed ? 'Get it ready now, but don\'t show it until I say "start".' : 'Get the start ready now so I can begin as soon as I\'m back.';
    const wrapUp = `When I say "wrap up", ${ai() === HOMES.gemini ? 'give me the Nook log as a JSON code block I can paste into Nook.' : 'log it to Nook.'}`;
    const breakLine = onBreak() ? `I'm on a break and this block is next. ${ready}` : null;
    if (block.prompt) {
      return [
        `Nook block · ${block.minutes} min · ${subjectName(block.subject)}`,
        ...(breakLine ? [breakLine] : []),
        '', block.prompt, '', wrapUp,
      ].join('\n');
    }
    return [
      `Nook block · ${block.minutes} min · ${subjectName(block.subject)}`,
      `Task: ${block.title}`,
      block.reason ? `Why: ${block.reason}` : null,
      '',
      breakLine,
      ...(timed ? HOW_TIMED : HOW_NORMAL),
      `Keep it to what fits in the time. ${wrapUp}`,
    ].filter((line) => line !== null).join('\n');
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(() => true, () => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const area = el('textarea', { value: text, readOnly: true, style: { position: 'fixed', opacity: '0' } });
    document.body.append(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (err) { console.warn('Nook: copy failed', err); }
    area.remove();
    return ok;
  }

  function copyBlock(block, then) {
    copyText(promptFor(block)).then((ok) => {
      toast(ok ? then : 'Could not copy. Select the task text and copy it yourself.');
    });
  }

  function rerender() {
    // Let go of the link field first: views don't redraw under a focused input.
    if (document.activeElement && document.activeElement.closest('.cl-ask')) document.activeElement.blur();
    window.Nook.App.refresh();
  }

  function openProject(block) {
    const url = linkFor(block.subject);
    // Open first, while the tap still counts as a user action (or the pop-up gets blocked).
    window.open(url || ai().home, '_blank', 'noopener');
    if (url) {
      copyBlock(block, `Copied. Paste it into the ${ai().word} to start.`);
      return;
    }
    copyBlock(block, `Copied. Open your ${subjectName(block.subject)} ${ai().word} and paste it.`);
    askingFor = block.subject;
    draft = '';
    rerender();
  }

  function saveLink(subjectId) {
    const match = draft.trim().match(ai().re);
    if (!match) {
      toast(`That isn't a ${ai().word} link. It looks like ${ai().example}`);
      return;
    }
    Store.update((s) => ({ ...s, projectLinks: { ...(s.projectLinks || {}), [subjectId]: match[0] } }));
    askingFor = '';
    draft = '';
    toast(`Saved. "Open ${ai().word}" now goes straight to ${subjectName(subjectId)}.`);
    rerender();
  }

  function forgetLink(subjectId) {
    const rest = Object.fromEntries(Object.entries(links()).filter(([id]) => id !== subjectId));
    Store.update((s) => ({ ...s, projectLinks: rest }));
  }

  function linkField(subjectId) {
    return el('div.cl-ask', null,
      el('input', {
        type: 'url',
        value: draft,
        placeholder: `Paste your ${subjectName(subjectId)} ${ai().word} link`,
        'aria-label': `${subjectName(subjectId)} ${ai().word} link`,
        oninput: (e) => { draft = e.target.value; },
        onkeydown: (e) => { if (e.key === 'Enter') saveLink(subjectId); if (e.key === 'Escape') { askingFor = ''; rerender(); } },
      }),
      el('button.btn.small.primary', { onclick: () => saveLink(subjectId) }, 'Save'),
      el('button.linkish.small', { onclick: () => { askingFor = ''; rerender(); } }, 'later'));
  }

  /** The two buttons for a block, or the paste-the-link field when it is being asked for.
      compact: small links that sit on the same line (the Focus screen has no room for a row). */
  function tools(block, { compact = false } = {}) {
    if (askingFor === block.subject) return linkField(block.subject);
    const copy = () => copyBlock(block, `Copied. Paste it into your ${ai().word}.`);
    const openTitle = linkFor(block.subject) ? '' : `The first time, Nook asks for this ${ai().word}'s link`;
    if (compact) {
      return [
        el('button.linkish.small', { onclick: copy, title: `Copy this block as a message for ${aiName()}` }, `copy for ${aiName()}`),
        el('button.linkish.small', { onclick: () => openProject(block), title: openTitle || `Open the ${subjectName(block.subject)} ${ai().word}` }, `open ${ai().word} ↗`),
      ];
    }
    return el('div.cl-tools', null,
      el('button.btn.small', { onclick: copy }, `Copy for ${aiName()}`),
      el('button.btn.small', { onclick: () => openProject(block), title: openTitle }, `Open ${subjectName(block.subject)} ${ai().word} ↗`));
  }

  /** For Settings: the saved links, each removable. */
  function savedLinks() {
    const saved = Object.keys(links());
    if (!saved.length) return null;
    return el('div.cl-saved', null,
      el('span.muted.small', null, 'Subject chat links: '),
      saved.map((id) => el('button.chip', { title: `Forget the ${subjectName(id)} link`, onclick: () => forgetLink(id) }, `${subjectName(id)} ×`)));
  }

  window.Nook.ClaudeLink = { tools, promptFor, savedLinks };
})();
