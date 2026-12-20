/* Nook — ambient sounds: real recordings (sound-catalog.js) plus noise, a warm pad and binaural tones generated live. */
(function () {
  'use strict';

  let ac = null;
  let master = null;
  const playing = {}; // key -> { gain, stop }

  function audio() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = 0.9;
      master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }

  /** Returns a looping noise buffer: 'white', 'pink' or 'brown'. */
  const bufferCache = {};
  function noiseBuffer(kind) {
    if (bufferCache[kind]) return bufferCache[kind];
    const len = ac.sampleRate * 4;
    const buf = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch += 1) {
      const d = buf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, last = 0;
      for (let i = 0; i < len; i += 1) {
        const white = Math.random() * 2 - 1;
        if (kind === 'white') d[i] = white * 0.5;
        else if (kind === 'pink') {
          b0 = 0.997 * b0 + white * 0.029591;
          b1 = 0.985 * b1 + white * 0.032534;
          b2 = 0.95 * b2 + white * 0.048056;
          d[i] = (b0 + b1 + b2 + white * 0.05) * 0.9;
        } else {
          last = (last + 0.02 * white) / 1.02;
          d[i] = last * 3.2;
        }
      }
    }
    bufferCache[kind] = buf;
    return buf;
  }

  function noiseSource(kind) {
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer(kind);
    src.loop = true;
    src.start(0, Math.random() * 3);
    return src;
  }

  function filter(type, freq, q) {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    if (q) f.Q.value = q;
    return f;
  }

  function lfo(target, rate, depth, offset) {
    const osc = ac.createOscillator();
    const amt = ac.createGain();
    osc.frequency.value = rate;
    amt.gain.value = depth;
    osc.connect(amt).connect(target);
    if (offset !== undefined) target.value = offset;
    osc.start();
    return osc;
  }

  const plainNoise = (kind, label, icon, chain = []) => ({
    label, icon,
    build(out) {
      const src = noiseSource(kind);
      chain.reduce((node, next) => node.connect(next), src).connect(out);
      return () => src.stop();
    },
  });

  /* Generated in code: plain noise colours and a soft chord. */
  const SOUNDS = {
    white: plainNoise('white', 'White noise', 'waveform'),
    pink: plainNoise('pink', 'Pink noise', 'waveform'),
    brown: plainNoise('brown', 'Brown noise', 'waveform'),
    pad: {
      label: 'Warm pad', icon: 'piano',
      build(out) {
        const notes = [130.81, 164.81, 196.0, 246.94]; // C3 E3 G3 B3, a soft Cmaj7
        const f = filter('lowpass', 900);
        const g = ac.createGain();
        g.gain.value = 0.12;
        f.connect(g).connect(out);
        const oscs = notes.flatMap((n) => [-4, 4].map((cents) => {
          const o = ac.createOscillator();
          o.type = 'triangle';
          o.frequency.value = n;
          o.detune.value = cents;
          o.connect(f);
          o.start();
          return o;
        }));
        const l = lfo(f.frequency, 0.04, 400, 900);
        return () => { oscs.forEach((o) => o.stop()); l.stop(); };
      },
    },
  };


  /* ---------- recorded sounds (real recordings, see sound-catalog.js) ---------- */
  const decoded = new Map(); // file -> Promise<AudioBuffer>; kept so toggling a sound is instant
  const MAX_DECODED = 8; // a 60 s stereo loop is ~21 MB decoded; keep memory bounded

  function loadBuffer(file) {
    if (decoded.has(file)) {
      const p = decoded.get(file);
      decoded.delete(file); // re-insert: most recently used goes last
      decoded.set(file, p);
      return p;
    }
    const p = fetch(file)
      .then((r) => { if (!r.ok) throw new Error(`${file}: HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((data) => ac.decodeAudioData(data));
    p.catch(() => decoded.delete(file));
    decoded.set(file, p);
    while (decoded.size > MAX_DECODED) decoded.delete(decoded.keys().next().value);
    return p;
  }

  /** Plays a file as a gapless loop (Web Audio loops sample-exactly; <audio loop> leaves a gap). */
  function recording(file) {
    return (out) => {
      let src = null;
      let stopped = false;
      loadBuffer(file).then((buffer) => {
        if (stopped) return;
        src = ac.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(out);
        src.start(0, Math.random() * buffer.duration); // random start so layered sounds never line up
      }).catch((err) => {
        console.warn('Nook: sound failed to load', err);
        if (window.Nook.toast) window.Nook.toast('A sound could not be loaded. Is Nook running from Start Nook.cmd?');
      });
      return () => { stopped = true; if (src) src.stop(); };
    };
  }

  /* Binaural beats: a slightly different tone in each ear; the brain hears the difference as a pulse.
     Needs headphones. Evidence for focus effects is mixed, so they're here as an option, not a promise. */
  function binaural(beatHz, carrier = 200) {
    return (out) => {
      const merger = ac.createChannelMerger(2);
      const g = ac.createGain();
      g.gain.value = 0.35;
      const oscs = [carrier, carrier + beatHz].map((f, ch) => {
        const o = ac.createOscillator();
        o.frequency.value = f;
        o.connect(merger, 0, ch);
        o.start();
        return o;
      });
      merger.connect(g).connect(out);
      return () => oscs.forEach((o) => o.stop());
    };
  }

  const GENERATED_KEEP = ['white', 'pink', 'brown', 'pad'];
  const ALL = {};
  (window.Nook.SOUND_CATALOG || []).forEach((s) => {
    ALL[s.key] = { label: s.label, icon: s.icon, group: s.group, tags: s.tags, build: recording(s.file) };
  });
  const NOISE_TAGS = { white: ['focus', 'sleep'], pink: ['focus', 'sleep'], brown: ['focus', 'sleep'], pad: ['relax'] };
  GENERATED_KEEP.forEach((k) => { ALL[k] = { ...SOUNDS[k], group: 'Noise & tones', tags: NOISE_TAGS[k] }; });
  [['gamma', 'Binaural γ (40 Hz)', 40, ['focus']], ['beta', 'Binaural β (18 Hz)', 18, ['focus']],
    ['alpha', 'Binaural α (10 Hz)', 10, ['relax']], ['theta', 'Binaural θ (6 Hz)', 6, ['relax']],
    ['delta', 'Binaural δ (2 Hz)', 2, ['sleep']]].forEach(([k, label, hz, tags]) => {
    ALL[`bin-${k}`] = { label, icon: 'binaural', group: 'Noise & tones', tags, build: binaural(hz) };
  });

  function setVolume(key, vol) {
    const def = ALL[key];
    if (!def) return;
    const v = Math.max(0, Math.min(1, Number(vol) || 0));
    if (v === 0) {
      if (playing[key]) {
        const p = playing[key];
        p.gain.gain.setTargetAtTime(0, ac.currentTime, 0.2);
        delete playing[key];
        setTimeout(() => { try { p.stop(); } catch (e) { /* already stopped */ } }, 800);
      }
      return;
    }
    audio();
    if (!playing[key]) {
      const gain = ac.createGain();
      gain.gain.value = 0;
      gain.connect(master);
      playing[key] = { gain, stop: def.build(gain) };
    }
    playing[key].gain.gain.setTargetAtTime(v * v, ac.currentTime, 0.25);
  }

  function stopAll() {
    Object.keys(playing).forEach((k) => setVolume(k, 0));
  }

  /** Soft two-note chime when a timer ends. */
  function chime(volume) {
    audio();
    const t = ac.currentTime;
    [[659.25, 0], [880, 0.18], [1318.5, 0.36]].forEach(([freq, delay]) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, t + delay);
      g.gain.linearRampToValueAtTime(0.3 * volume, t + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.6);
      o.connect(g).connect(master);
      o.start(t + delay);
      o.stop(t + delay + 1.7);
    });
  }

  window.Nook = window.Nook || {};
  window.Nook.Sounds = {
    list: () => Object.entries(ALL).map(([key, s]) => ({ key, label: s.label, icon: s.icon, group: s.group, tags: s.tags || [] })),
    setVolume,
    stopAll,
    chime,
    isPlaying: () => Object.keys(playing).length > 0,
  };
})();
