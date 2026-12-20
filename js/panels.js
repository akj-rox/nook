/* Nook — the Sounds mixer (filters, presets, your saved mixes) and the Scenes picker
   (categories, per-mode scenes, random, solid colour, your picture, YouTube). */
(function () {
  'use strict';

  const { Store, Sounds, Scenes, el, mount, toast } = window.Nook;

  const MIXES = [
    { name: 'Exam conditions', mix: { 'exam-hall': 0.7, clock: 0.3 } },
    { name: 'Storm night', mix: { 'heavy-rain': 0.6, thunder: 0.55 } },
    { name: 'Cabin', mix: { fire: 0.65, rain: 0.35 } },
    { name: 'Café study', mix: { cafe: 0.55, 'light-rain': 0.3 } },
    { name: 'Library', mix: { library: 0.6, clock: 0.2, typing: 0.15 } },
    { name: 'Lofi room', mix: { vinyl: 0.45, rain: 0.35, purr: 0.25 } },
    { name: 'Night train', mix: { train: 0.6, rain: 0.3 } },
    { name: 'Seaside', mix: { waves: 0.7, wind: 0.2 } },
    { name: 'Camping', mix: { 'tent-rain': 0.6, campfire: 0.35 } },
    { name: 'Deep work', mix: { brown: 0.5, 'bin-beta': 0.2 } },
  ];
  const GROUP_ORDER = ['Rain', 'Nature', 'Places', 'Things', 'Noise & tones'];
  const PURPOSES = [['', 'All'], ['focus', 'Focus'], ['relax', 'Relax'], ['sleep', 'Sleep']];
  let purpose = '';

  function setMix(mix) {
    Sounds.list().forEach(({ key }) => Sounds.setVolume(key, mix[key] || 0));
    Store.update((s) => ({ ...s, soundMix: { ...mix } }));
  }

  function saveCurrentMix(rerender) {
    const mix = Object.fromEntries(Object.entries(Store.get().soundMix).filter(([, v]) => v > 0));
    if (!Object.keys(mix).length) return toast('Turn on a sound first, then save the mix.');
    const name = `My mix ${Store.get().savedMixes.length + 1}`;
    Store.update((s) => ({ ...s, savedMixes: [...s.savedMixes, { id: Store.uid(), name, mix }] }));
    toast(`Saved as "${name}". Rename it below.`);
    rerender();
  }

  function myMixes(rerender) {
    const saved = Store.get().savedMixes;
    if (!saved.length) return null;
    const patch = (id, fn) => Store.update((s) => ({ ...s, savedMixes: fn(s.savedMixes, id) }));
    return [el('h4', null, 'Your mixes'), el('ul.my-mixes', null, saved.map((m) => el('li', null,
      el('button.chip', { title: 'Play this mix', 'aria-label': 'Play this mix', onclick: () => { setMix(m.mix); rerender(); } }, window.Nook.icon('play')),
      el('input.grow', { value: m.name, maxLength: 30, 'aria-label': 'Mix name', onchange: (e) => {
        const name = e.target.value.trim();
        if (name) patch(m.id, (xs, id) => xs.map((x) => (x.id === id ? { ...x, name } : x)));
      } }),
      el('button.icon-btn.tiny', { title: 'Delete mix', onclick: () => { patch(m.id, (xs, id) => xs.filter((x) => x.id !== id)); rerender(); } }, '×'))))];
  }

  function renderSounds(container) {
    const rerender = () => renderSounds(container);
    const mix = Store.get().soundMix;
    const list = Sounds.list().filter((s) => !purpose || s.tags.includes(purpose));
    mount(container,
      el('div.preset-row', null,
        MIXES.map((m) => el('button.chip', { onclick: () => { setMix(m.mix); rerender(); } }, m.name)),
        el('button.chip.ghost', { onclick: () => { setMix({}); rerender(); } }, 'Silence')),
      myMixes(rerender),
      el('div.segmented.small-seg', null, PURPOSES.map(([id, label]) => el('button', {
        className: purpose === id ? 'on' : '', onclick: () => { purpose = id; rerender(); },
      }, label))),
      GROUP_ORDER.map((group) => {
        const rows = list.filter((s) => s.group === group);
        if (!rows.length) return null;
        return [el('h4', null, group), el('div.mixer', null, rows.map(({ key, label, icon }) => mixRow(key, label, icon, mix[key] || 0)))];
      }),
      el('button.btn', { onclick: () => saveCurrentMix(rerender) }, window.Nook.icon('plus'), 'Save this mix'),
      el('p.muted', null, 'Real recordings, looped seamlessly, all stored in Nook so they work offline. Binaural tones need headphones.'));
  }

  function mixRow(key, label, icon, value) {
    return el('label', { className: value > 0 ? 'mix-row on' : 'mix-row' },
      el('span.mix-icon', { 'aria-hidden': 'true' }, window.Nook.icon(window.Nook.hasIcon(icon) ? icon : 'waveform')),
      el('span.mix-name', null, label),
      el('input', {
        type: 'range', min: 0, max: 1, step: 0.01, value,
        'aria-label': `${label} volume`,
        oninput: (e) => {
          const v = Number(e.target.value);
          Sounds.setVolume(key, v);
          e.target.closest('.mix-row').classList.toggle('on', v > 0);
        },
        onchange: (e) => Store.update((s) => ({ ...s, soundMix: { ...s.soundMix, [key]: Number(e.target.value) } })),
      }));
  }

  /* ---------- scenes ---------- */
  let applyTo = 'all'; // 'all' or the current mode

  function pickScene(key) {
    const mode = Store.get().viewMode;
    Store.update((st) => {
      const settings = applyTo === 'all'
        ? { ...st.settings, scene: key, sceneByMode: {}, youtubeBg: '' }
        : { ...st.settings, sceneByMode: { ...st.settings.sceneByMode, [mode]: key }, youtubeBg: '' };
      return { ...st, settings };
    });
    Scenes.set(Store.sceneFor(mode));
  }

  function renderScenes(container) {
    const rerender = () => renderScenes(container);
    const st = Store.get();
    const s = st.settings;
    const mode = st.viewMode;
    const active = Store.sceneFor(mode);
    const upload = el('input', {
      type: 'file', accept: 'image/*', hidden: true,
      onchange: async (e) => {
        try {
          await Scenes.setCustomImage(e.target.files[0]);
          pickScene('custom');
          rerender();
        } catch (err) {
          toast(err.message);
        }
      },
    });
    const slider = (label, key, max) => el('label.setting', null, el('span', null, label),
      el('input', {
        type: 'range', min: 0, max, step: max / 50, value: s[key],
        oninput: (e) => document.documentElement.style.setProperty(`--${key}`, e.target.value),
        onchange: (e) => Store.setSetting(key, Number(e.target.value)),
      }));
    const byCat = Scenes.list().reduce((acc, sc) => ({ ...acc, [sc.cat]: [...(acc[sc.cat] || []), sc] }), {});
    const tile = ({ key, label, thumb }) => el('button', {
      className: `scene-tile scene-${key}${active === key && !s.youtubeBg ? ' on' : ''}`,
      style: key === 'solid' ? { background: s.solidColor }
        : thumb ? { background: `linear-gradient(transparent 45%, rgba(0,0,0,.6)), url("${thumb}") center/cover` } : null,
      onclick: () => { if (key === 'custom') upload.click(); else { pickScene(key); rerender(); } },
    }, el('span', null, key === 'custom' ? [window.Nook.icon('plus'), 'Your picture'] : label));
    const bgField = el('div');
    window.Nook.Media.renderBackgroundField(bgField);
    const modeName = { home: 'Home', focus: 'Focus', ambient: 'Ambient' }[mode];
    mount(container,
      el('div.row', null,
        el('div.segmented.small-seg', null, [['all', 'All modes'], [mode, `${modeName} only`]].map(([id, label]) =>
          el('button', { className: applyTo === id ? 'on' : '', onclick: () => { applyTo = id; rerender(); } }, label))),
        el('button.chip', {
          title: 'Random scene',
          onclick: () => {
            const keys = Scenes.list().map((x) => x.key).filter((k) => k !== 'custom' && k !== active);
            pickScene(keys[Math.floor(Math.random() * keys.length)]);
            rerender();
          },
        }, window.Nook.icon('shuffle'), 'Random')),
      Object.entries(byCat).map(([cat, scenes]) => [el('h4', null, cat), el('div.scene-grid', null, scenes.map(tile))]),
      el('label.setting', null, el('span', null, 'Solid colour'),
        el('input', { type: 'color', value: s.solidColor, onchange: (e) => {
          Store.setSetting('solidColor', e.target.value);
          pickScene('solid');
          Scenes.redraw();
          rerender();
        } })),
      upload,
      bgField,
      slider('Dim', 'dim', 0.8),
      slider('Blur', 'blur', 12));
  }

  window.Nook.Panels = { renderSounds, renderScenes };
})();
