/* Nook — animated backgrounds, drawn on a canvas so the app works offline. */
(function () {
  'use strict';

  const canvas = document.getElementById('scene');
  const ctx = canvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let w = 0;
  let h = 0;
  let current = null;
  let rafId = 0;
  let customImage = null;

  const rand = (a, b) => a + Math.random() * (b - a);

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (current && current.init) current.state = current.init();
  }

  function gradient(stops) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    stops.forEach(([p, c]) => g.addColorStop(p, c));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function hills(baseY, amp, freq, color, phase) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      const y = baseY + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + phase * 1.7) * amp * 0.35;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  }

  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const SCENES = {
    rain: {
      label: 'Rainy window', cat: 'Cozy',
      init: () => ({
        drops: Array.from({ length: 260 }, () => ({ x: rand(0, w), y: rand(0, h), l: rand(10, 26), v: rand(7, 14) })),
        lights: Array.from({ length: 28 }, () => ({
          x: rand(0, w), y: rand(h * 0.35, h), r: rand(20, 70),
          c: ['rgba(255,190,120,', 'rgba(255,120,140,', 'rgba(140,200,255,'][Math.floor(rand(0, 3))],
          a: rand(0.15, 0.45), p: rand(0, Math.PI * 2),
        })),
      }),
      draw(s, t) {
        gradient([[0, '#0d1424'], [0.6, '#1b2540'], [1, '#2a2438']]);
        s.lights.forEach((l) => glow(l.x, l.y, l.r, l.c + (l.a + Math.sin(t / 1400 + l.p) * 0.06) + ')'));
        ctx.strokeStyle = 'rgba(190,210,255,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        s.drops.forEach((d) => {
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - 1.5, d.y + d.l);
          d.y += d.v;
          if (d.y > h) { d.y = -d.l; d.x = rand(0, w); }
        });
        ctx.stroke();
      },
    },

    night: {
      label: 'Starry night',
      init: () => ({
        stars: Array.from({ length: 220 }, () => ({ x: rand(0, w), y: rand(0, h * 0.7), r: rand(0.3, 1.6), p: rand(0, 6.28) })),
        shoot: null,
      }),
      draw(s, t) {
        gradient([[0, '#050816'], [0.55, '#151a3d'], [1, '#3b2f5c']]);
        s.stars.forEach((st) => {
          ctx.globalAlpha = 0.5 + Math.sin(t / 900 + st.p) * 0.45;
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(st.x, st.y, st.r, 0, 6.28);
          ctx.fill();
        });
        ctx.globalAlpha = 1;
        if (!s.shoot && Math.random() < 0.004) s.shoot = { x: rand(w * 0.2, w), y: rand(0, h * 0.3), life: 1 };
        if (s.shoot) {
          const sh = s.shoot;
          ctx.strokeStyle = `rgba(255,255,255,${sh.life})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(sh.x, sh.y);
          ctx.lineTo(sh.x + 80, sh.y - 30);
          ctx.stroke();
          sh.x -= 9; sh.y += 3.4; sh.life -= 0.02;
          if (sh.life <= 0) s.shoot = null;
        }
        hills(h * 0.8, 40, 0.004, '#1a1533', 1);
        hills(h * 0.88, 30, 0.006, '#0e0b1f', 3);
      },
    },

    dusk: {
      label: 'Golden hills',
      init: () => ({
        clouds: Array.from({ length: 7 }, () => ({ x: rand(0, w), y: rand(h * 0.08, h * 0.4), s: rand(0.6, 1.4), v: rand(0.05, 0.2) })),
      }),
      draw(s, t) {
        gradient([[0, '#2b2d5c'], [0.45, '#c96f6f'], [0.75, '#f2b27a'], [1, '#f7d6a0']]);
        glow(w * 0.7, h * 0.62, h * 0.35, 'rgba(255,220,150,0.55)');
        s.clouds.forEach((c) => {
          ctx.fillStyle = 'rgba(255,225,215,0.22)';
          for (let i = 0; i < 4; i += 1) {
            ctx.beginPath();
            ctx.ellipse(c.x + i * 40 * c.s, c.y + Math.sin(i) * 8, 60 * c.s, 18 * c.s, 0, 0, 6.28);
            ctx.fill();
          }
          c.x += c.v;
          if (c.x > w + 100) c.x = -260;
        });
        const p = t / 40000;
        hills(h * 0.68, 26, 0.003, '#a0566a', p);
        hills(h * 0.76, 30, 0.004, '#6d3b5a', p * 0.6 + 2);
        hills(h * 0.86, 22, 0.005, '#3a2340', 4);
      },
    },

    forest: {
      label: 'Firefly forest',
      init: () => ({
        trees: Array.from({ length: 3 }, (_, layer) =>
          Array.from({ length: 26 }, () => ({ x: rand(-40, w + 40), hgt: rand(0.25, 0.5) * h * (1 + layer * 0.25), wid: rand(30, 60) * (1 + layer * 0.3) }))),
        flies: Array.from({ length: 45 }, () => ({ x: rand(0, w), y: rand(h * 0.35, h), p: rand(0, 6.28), v: rand(0.2, 0.6) })),
      }),
      draw(s, t) {
        gradient([[0, '#0b1d1a'], [0.6, '#16332b'], [1, '#0a1512']]);
        glow(w * 0.3, h * 0.25, h * 0.4, 'rgba(160,220,190,0.12)');
        const colors = ['#163a30', '#0f2a23', '#081a15'];
        s.trees.forEach((layer, i) => {
          ctx.fillStyle = colors[i];
          layer.forEach((tr) => {
            const base = h * (0.82 + i * 0.07);
            ctx.beginPath();
            ctx.moveTo(tr.x, base - tr.hgt);
            ctx.lineTo(tr.x - tr.wid, base);
            ctx.lineTo(tr.x + tr.wid, base);
            ctx.closePath();
            ctx.fill();
          });
          ctx.fillRect(0, h * (0.82 + i * 0.07), w, h);
        });
        s.flies.forEach((f) => {
          const a = 0.35 + Math.sin(t / 600 + f.p) * 0.35;
          glow(f.x, f.y, 10, `rgba(230,255,150,${Math.max(a, 0)})`);
          f.x += Math.cos(t / 2000 + f.p) * f.v;
          f.y += Math.sin(t / 1700 + f.p) * f.v * 0.6;
        });
      },
    },

    ocean: {
      label: 'Moonlit sea',
      init: () => ({}),
      draw(s, t) {
        gradient([[0, '#0a1630'], [0.5, '#1d3557'], [0.52, '#14294a'], [1, '#07101f']]);
        glow(w * 0.5, h * 0.24, 90, 'rgba(255,250,230,0.9)');
        glow(w * 0.5, h * 0.24, 260, 'rgba(200,220,255,0.15)');
        for (let i = 0; i < 6; i += 1) {
          const y = h * (0.55 + i * 0.08);
          ctx.fillStyle = `rgba(${20 + i * 4},${40 + i * 6},${80 + i * 8},0.6)`;
          ctx.beginPath();
          ctx.moveTo(0, h);
          for (let x = 0; x <= w; x += 10) ctx.lineTo(x, y + Math.sin(x * 0.01 + t / (1600 - i * 150) + i) * (6 + i * 2));
          ctx.lineTo(w, h);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,250,220,0.25)';
        for (let i = 0; i < 18; i += 1) {
          const y = h * 0.56 + i * 14;
          const ww = 60 - i * 2 + Math.sin(t / 500 + i) * 12;
          ctx.fillRect(w * 0.5 - ww / 2, y, ww, 2);
        }
      },
    },

    city: {
      label: 'City at night', cat: 'City',
      init: () => {
        const buildings = [];
        let x = -20;
        while (x < w + 20) {
          const bw = rand(50, 120);
          const bh = rand(h * 0.15, h * 0.42);
          const lit = [];
          for (let wy = h - bh + 14; wy < h - 20; wy += 18) {
            for (let wx = x + 8; wx < x + bw - 12; wx += 14) if (Math.random() < 0.35) lit.push({ x: wx, y: wy, p: rand(0, 6.28), warm: Math.random() < 0.8 });
          }
          buildings.push({ x, bw, bh, shade: rand(10, 24), lit });
          x += bw + rand(2, 10);
        }
        return { buildings };
      },
      draw(s, t) {
        gradient([[0, '#0b0f24'], [0.6, '#27264a'], [1, '#4a2f4f']]);
        glow(w * 0.8, h * 0.2, 60, 'rgba(255,245,220,0.8)');
        s.buildings.forEach((b) => {
          ctx.fillStyle = `rgb(${b.shade},${b.shade},${b.shade + 14})`;
          ctx.fillRect(b.x, h - b.bh, b.bw, b.bh);
          b.lit.forEach((win) => {
            const a = 0.4 + Math.sin(t / 4000 + win.p) * 0.2;
            ctx.fillStyle = win.warm ? `rgba(255,205,130,${a})` : `rgba(160,200,255,${a})`;
            ctx.fillRect(win.x, win.y, 6, 9);
          });
        });
      },
    },

    aurora: {
      label: 'Aurora gradient', cat: 'Abstract',
      init: () => ({
        blobs: [['255,140,180', 0.2, 0.3], ['120,140,255', 0.75, 0.35], ['120,230,200', 0.45, 0.75], ['255,200,120', 0.85, 0.85]]
          .map(([c, x, y]) => ({ c, x, y, p: rand(0, 6.28) })),
      }),
      draw(s, t) {
        gradient([[0, '#141428'], [1, '#1d1330']]);
        s.blobs.forEach((b, i) => {
          const bx = w * (b.x + Math.sin(t / (9000 + i * 1500) + b.p) * 0.12);
          const by = h * (b.y + Math.cos(t / (11000 + i * 1300) + b.p) * 0.1);
          glow(bx, by, Math.max(w, h) * 0.45, `rgba(${b.c},0.45)`);
        });
      },
    },

    solid: {
      label: 'Solid colour', cat: 'Abstract',
      init: () => ({}),
      draw() {
        const st = window.Nook.Store && window.Nook.Store.get();
        ctx.fillStyle = (st && st.settings.solidColor) || '#2b2d42';
        ctx.fillRect(0, 0, w, h);
      },
    },

    custom: {
      label: 'Your picture', cat: 'Yours',
      init: () => ({}),
      draw() {
        if (!customImage) {
          gradient([[0, '#22223b'], [1, '#4a4e69']]);
          return;
        }
        const scale = Math.max(w / customImage.width, h / customImage.height);
        const iw = customImage.width * scale;
        const ih = customImage.height * scale;
        ctx.drawImage(customImage, (w - iw) / 2, (h - ih) / 2, iw, ih);
      },
    },
  };

  /* Filmed scenes: free Pexels stock clips (Pexels licence), re-encoded as silent seamless 2560x1440 loops in /scenes. */
  const VIDEO_SCENES = {
    'v-rain-window': ['Rain on the window', 'Cozy', 'rain-window'],
    'v-fireplace': ['Fireplace', 'Cozy', 'fireplace'],
    'v-library': ['Bookshelf', 'Cozy', 'library'],
    'v-cafe': ['Café', 'Cozy', 'cafe'],
    'v-rainy-street': ['Rainy street', 'City', 'rainy-street'],
    'v-tokyo-alley': ['Tokyo in the rain', 'City', 'tokyo-alley'],
    'v-skyline': ['City lights', 'City', 'skyline'],
    'v-forest': ['Forest', 'Nature', 'forest'],
    'v-misty-lake': ['Misty lake', 'Nature', 'misty-lake'],
    'v-beach-sunset': ['Beach sunset', 'Nature', 'beach-sunset'],
    'v-snow-forest': ['Snowy forest', 'Nature', 'snow-forest'],
    'v-milky-way': ['Milky Way', 'Nature', 'milky-way'],
  };
  const videoEl = document.getElementById('scene-video');
  const isVideo = (key) => Object.prototype.hasOwnProperty.call(VIDEO_SCENES, key);

  function showVideo(key) {
    const file = VIDEO_SCENES[key][2];
    videoEl.hidden = false;
    if (!videoEl.src.endsWith(`scenes/${file}.mp4`)) {
      videoEl.classList.remove('ready');
      videoEl.poster = `scenes/${file}.jpg`;
      videoEl.src = `scenes/${file}.mp4`;
      videoEl.oncanplay = () => videoEl.classList.add('ready');
      videoEl.onerror = () => console.warn('Nook: scene video failed to load', file);
    }
    if (reducedMotion) videoEl.pause();
    else videoEl.play().catch(() => { /* autoplay can wait for the first click; muted video normally plays */ });
  }

  function hideVideo() {
    videoEl.pause();
    videoEl.hidden = true;
    videoEl.classList.remove('ready');
  }

  const STATIC = new Set(['custom', 'solid']);

  function loop(t) {
    if (!current) return;
    current.draw(current.state, t);
    if (!reducedMotion && !STATIC.has(current.key)) rafId = requestAnimationFrame(loop);
  }

  function setScene(key) {
    cancelAnimationFrame(rafId);
    if (isVideo(key)) {
      current = { key, draw: () => {}, state: null };
      showVideo(key);
      return;
    }
    hideVideo();
    const def = SCENES[key] || SCENES.rain;
    current = { key: SCENES[key] ? key : 'rain', draw: def.draw, init: def.init, state: def.init() };
    rafId = requestAnimationFrame(loop);
  }

  // Don't burn the laptop battery decoding video in a hidden tab.
  document.addEventListener('visibilitychange', () => {
    if (!current || !isVideo(current.key)) return;
    if (document.hidden) videoEl.pause();
    else if (!reducedMotion) videoEl.play().catch(() => {});
  });

  /* Custom picture is kept in IndexedDB so it survives reloads without filling localStorage. */
  const DB_NAME = 'nook-media';
  function withDb(mode, fn) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction('files', mode);
        const req = fn(tx.objectStore('files'));
        tx.oncomplete = () => resolve(req && req.result);
        tx.onerror = () => reject(tx.error);
      };
    });
  }

  function showBlob(blob) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => { customImage = img; resolve(); };
      img.onerror = () => reject(new Error('That file is not a picture the browser can show.'));
      img.src = URL.createObjectURL(blob);
    });
  }

  async function setCustomImage(file) {
    if (!file || !file.type.startsWith('image/')) throw new Error('Pick an image file (JPG, PNG, WebP or GIF).');
    await showBlob(file);
    await withDb('readwrite', (store) => store.put(file, 'background'));
    setScene('custom');
  }

  async function restoreCustomImage() {
    try {
      const blob = await withDb('readonly', (store) => store.get('background'));
      if (blob) {
        await showBlob(blob);
        if (current && current.key === 'custom') setScene('custom');
      }
    } catch (err) {
      console.warn('Nook: saved background could not be loaded.', err);
    }
  }

  window.addEventListener('resize', () => {
    resize();
    if (reducedMotion || (current && STATIC.has(current.key))) loop(performance.now());
  });
  resize();

  window.Nook = window.Nook || {};
  window.Nook.Scenes = {
    /** Filmed scenes first, then the lightweight drawn ones. */
    list: () => [
      ...Object.entries(VIDEO_SCENES).map(([key, [label, cat, file]]) => ({ key, label, cat, thumb: `scenes/${file}.jpg` })),
      ...Object.entries(SCENES).map(([key, s]) => ({ key, label: s.label, cat: s.cat === 'Yours' ? 'Yours' : 'Drawn (light on battery)' })),
    ],
    current: () => (current ? current.key : null),
    set: setScene,
    /** Redraw once (for static scenes after a setting such as the solid colour changes). */
    redraw: () => { if (current) current.draw(current.state, performance.now()); },
    setCustomImage,
    restoreCustomImage,
  };
})();
