/* Nook — the plant inside the timer. Each scene has its own species, drawn as vector art that grows with the round.
   Everything is built from numbers and constants (no user text), so plain SVG markup is safe here. */
(function () {
  'use strict';

  const W = 200;
  const H = 170;


  /* ---------- drawing helpers ---------- */
  const clamp = (v) => Math.max(0, Math.min(1, v));
  /** How far v has got from a to b, as 0..1 with a soft start and stop. */
  const seg = (v, a, b) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const n = (v) => Math.round(v * 10) / 10;
  const rad = (deg) => (deg * Math.PI) / 180;
  const times = (count, fn) => Array.from({ length: count }, (_, i) => fn(i)).join('');

  const stops = (list) => list.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('');
  const along = (id, list) => `<linearGradient id="${id}">${stops(list)}</linearGradient>`;
  const down = (id, list) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops(list)}</linearGradient>`;
  const radial = (id, list) => `<radialGradient id="${id}">${stops(list)}</radialGradient>`;
  const halo = (id, color, a) => radial(id, [[0, color, a], [0.45, color, a * 0.35], [1, color, 0]]);

  const ell = (x, y, rx, ry, fill, extra = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${fill}" ${extra}/>`;
  const dot = (x, y, r, fill, extra) => ell(x, y, r, r, fill, extra);
  const group = (x, y, rot, scale, inner) => (scale <= 0.01 ? '' : `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rot)}) scale(${Math.round(scale * 1000) / 1000})">${inner}</g>`);

  /** A cubic curve you can walk along: at(t) gives the point and the heading in degrees. */
  function curve(...p) {
    return (t) => {
      const u = 1 - t;
      const mix = (i) => u * u * u * p[0][i] + 3 * u * u * t * p[1][i] + 3 * u * t * t * p[2][i] + t * t * t * p[3][i];
      const slope = (i) => u * u * (p[1][i] - p[0][i]) + 2 * u * t * (p[2][i] - p[1][i]) + t * t * (p[3][i] - p[2][i]);
      return { x: mix(0), y: mix(1), a: (Math.atan2(slope(1), slope(0)) * 180) / Math.PI };
    };
  }

  /** A stem that gets thinner towards its tip, drawn as far as `to`. */
  function stem(at, to, w0, w1, fill) {
    if (to <= 0.01) return '';
    const left = [];
    const right = [];
    for (let i = 0; i <= 16; i += 1) {
      const p = at((to * i) / 16);
      const half = (w0 + (w1 - w0) * (i / 16)) / 2;
      const nx = Math.cos(rad(p.a + 90)) * half;
      const ny = Math.sin(rad(p.a + 90)) * half;
      left.push(`${n(p.x + nx)} ${n(p.y + ny)}`);
      right.unshift(`${n(p.x - nx)} ${n(p.y - ny)}`);
    }
    return `<path d="M${left.concat(right).join('L')}Z" fill="${fill}" stroke="${fill}" stroke-width=".6" stroke-linejoin="round"/>`;
  }

  /** A leaf or petal pointing along +x from the origin; bend curls the tip. */
  const blade = (len, wid, fill, vein, bend = 0) => {
    const tip = `${n(len)} ${n(bend)}`;
    return `<path d="M0 0C${n(len * 0.22)} ${n(-wid)} ${n(len * 0.7)} ${n(-wid * 0.85 + bend * 0.4)} ${tip}C${n(len * 0.72)} ${n(wid * 0.7 + bend * 0.7)} ${n(len * 0.28)} ${n(wid * 0.9)} 0 0Z" fill="${fill}"/>`
      + (vein ? `<path d="M${n(len * 0.06)} 0Q${n(len * 0.55)} ${n(bend * 0.1)} ${n(len * 0.88)} ${n(bend * 0.8)}" fill="none" stroke="${vein}" stroke-width=".9" stroke-linecap="round"/>` : '');
  };
  const leaf = (x, y, rot, g, len, wid, fill, vein, bend) => group(x, y, rot, g, blade(len, wid, fill, vein, bend));

  /** Leaves along a stem: [position on the stem, side, length, width, spread angle]. They unfold once the stem has passed. */
  const leaves = (at, grown, list, fill, vein, bend = 5) => list.map(([s, side, len, wid, spread = 52]) => {
    const p = at(s);
    return leaf(p.x, p.y, p.a + side * spread, seg(grown, s, Math.min(1, s + 0.26)), len, wid, typeof fill === 'function' ? fill(side) : fill, vein, side * bend);
  }).join('');

  /** Open flower seen from the front. */
  const rosette = (count, len, wid, fill, turn = 0, vein) => times(count, (i) => `<g transform="rotate(${n((360 / count) * i + turn)})">${blade(len, wid, fill, vein)}</g>`);

  /** Flower seen from the side: a bud at open 0, fanned out at open 1. */
  const fan = (angles, len, wid, fill, open, vein) => angles.map((a) => `<g transform="rotate(${n(-90 + a * (0.18 + 0.82 * open))})">${blade(len * (1 - Math.abs(a) / 520), wid, fill, vein)}</g>`).join('');

  /** A closed bud on the tip of a stem; it makes way as the flower opens. */
  const bud = (tip, open, petal, sepal) => group(tip.x, tip.y + 2, tip.a + 90, 1 - open, fan([-26, 26, 0], 17, 5.5, petal, 0.3) + fan([-50, 50, 0], 10, 4, sepal, 0.5));

  const sparkle = (x, y, r, fill, cls = 'pl-twinkle', delay = 0) => `<g transform="translate(${n(x)} ${n(y)})"><path class="${cls}" style="--d:${delay}s" d="M0 ${-r}Q${n(r * 0.14)} ${n(-r * 0.14)} ${r} 0Q${n(r * 0.14)} ${n(r * 0.14)} 0 ${r}Q${n(-r * 0.14)} ${n(r * 0.14)} ${-r} 0Q${n(-r * 0.14)} ${n(-r * 0.14)} 0 ${-r}Z" fill="${fill}"/></g>`;

  const mound = (rx, top, fill) => `<path d="M${100 - rx} 156Q${100 - rx * 0.6} ${top} 100 ${top - 1}Q${100 + rx * 0.6} ${top} ${100 + rx} 156Q100 165 ${100 - rx} 156Z" fill="${fill}"/>`;

  /* ---------- species: each gets g (how grown, 0..1) and returns SVG markup ---------- */

  /** Milky Way: a star-flower on a drifting rock, with a small planet circling the bloom. */
  function cosmic(g) {
    const at = curve([100, 146], [80, 118], [122, 88], [101, 46]);
    const tip = at(g);
    const open = seg(g, 0.62, 1);
    const stars = [[42, 60, 5, 0.2], [158, 72, 4, 0.35], [58, 24, 3.5, 0.5], [148, 20, 5, 0.7], [30, 104, 3, 0.45], [170, 112, 3.5, 0.6], [126, 4, 3, 0.85]];
    const orbit = (half) => `<path d="M-38 0A38 11 0 0 ${half} 38 0" fill="none" stroke="#bfe9ff" stroke-opacity=".75" stroke-width="1.3"/>`;
    return `<defs>${along('co-l', [[0, '#39289a'], [0.55, '#8a63f5'], [1, '#86f1ff']])}${down('co-s', [[0, '#a99bff'], [1, '#4a37a8']])}
      ${along('co-p', [[0, '#fff3ff'], [0.35, '#ff9ff0'], [1, '#7a5cff']])}${along('co-q', [[0, '#ffffff'], [1, '#9beeff']])}
      ${halo('co-h', '#a87bff', 0.75)}${radial('co-c', [[0, '#fff'], [0.4, '#fff2b8'], [1, '#ffb86b']])}${down('co-r', [[0, '#6f5bb8'], [0.35, '#3d2f78'], [1, '#17112f']])}</defs>
      ${ell(100, 152, 62, 20, 'url(#co-h)', 'opacity=".6"')}
      <path d="M60 150Q70 143 86 145Q102 140 118 145Q134 143 141 150Q134 160 120 162Q108 171 97 164Q80 165 72 158Q63 157 60 150Z" fill="url(#co-r)"/>
      <path d="M62 150Q72 144 86 146Q102 141 118 146Q133 144 139 150" fill="none" stroke="#b9a6ff" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>
      ${ell(84, 153, 5, 2, '#1d1540')}${ell(116, 155, 7, 2.4, '#1d1540')}
      ${leaves(at, g, [[0.14, -1, 42, 9], [0.27, 1, 46, 10], [0.45, -1, 38, 9], [0.6, 1, 31, 8]], 'url(#co-l)', 'rgba(225,245,255,.6)', 9)}
      ${stem(at, g, 5, 2.6, 'url(#co-s)')}
      ${dot(tip.x, tip.y, 20 + 36 * open, 'url(#co-h)', 'class="pl-pulse"')}
      ${group(tip.x, tip.y, -18, seg(g, 0.8, 1), orbit(1))}
      ${group(tip.x, tip.y, 0, 0.26 + 0.74 * open, rosette(8, 29, 6.5, 'url(#co-p)', 22.5) + rosette(8, 18, 4.4, 'url(#co-q)', 0) + dot(0, 0, 5.4, 'url(#co-c)'))}
      ${group(tip.x, tip.y, -18, seg(g, 0.8, 1), orbit(0) + dot(27, 7.8, 3.6, '#ffd59a') + dot(26, 6.8, 1.4, '#fff3dc'))}
      ${stars.map(([x, y, r, s], i) => (g > s ? sparkle(x, y, r, i % 3 ? '#fff' : '#a9efff', 'pl-twinkle', -i * 0.7) : '')).join('')}`;
  }

  /** Fireplace: a charred twig with flame leaves and a fire lily. */
  function ember(g) {
    const at = curve([100, 148], [112, 118], [84, 92], [101, 58]);
    const tip = at(g);
    const open = seg(g, 0.6, 1);
    return `<defs>${along('em-l', [[0, '#a81c0c'], [0.45, '#ff5a1f'], [0.85, '#ffc04d'], [1, '#fff0b8']])}${along('em-i', [[0, '#ff8a2b'], [1, '#fff3c4']])}
      ${halo('em-h', '#ff7a2a', 0.8)}${down('em-c', [[0, '#5a3a32'], [1, '#170d0c']])}</defs>
      ${ell(100, 152, 60, 18, 'url(#em-h)', 'class="pl-pulse"')}
      ${[[72, 154, 15, 8], [128, 154, 16, 8], [88, 157, 15, 7], [113, 157, 16, 7], [100, 151, 15, 8]].map(([x, y, rx, ry]) => ell(x, y, rx, ry, 'url(#em-c)')).join('')}
      <path d="M66 156Q74 151 82 155M92 151Q100 147 108 152M117 157Q126 151 136 155M84 160Q92 156 99 160" fill="none" stroke="#ff7b2e" stroke-width="1.8" stroke-linecap="round" class="pl-pulse"/>
      ${dot(tip.x, tip.y, 16 + 32 * open, 'url(#em-h)', 'class="pl-pulse"')}
      ${stem(at, g, 7, 3, '#38211c')}${stem((t) => { const p = at(t); return { ...p, x: p.x + 1 }; }, g, 1.8, 0.8, '#ff8a3a')}
      ${leaves(at, g, [[0.16, 1, 34, 9, 46], [0.28, -1, 38, 10, 46], [0.46, 1, 34, 9, 44], [0.62, -1, 27, 8, 42]], 'url(#em-l)', '#ffe2a0', -8)}
      ${group(tip.x, tip.y + 2, 4, 0.34 + 0.66 * open, fan([-84, 84, -56, 56], 35, 8, 'url(#em-l)', open) + fan([-28, 28, 0], 37, 9, 'url(#em-l)', open, '#ffd98a') + fan([-14, 14], 22, 4, 'url(#em-i)', open))}
      ${[[78, 60], [124, 74], [90, 30], [116, 26], [140, 48]].map(([x, y], i) => (g > 0.25 + i * 0.14 ? dot(x, y, 1.7, '#ffc46b', `class="pl-rise" style="--d:${-i * 1.1}s"`) : '')).join('')}`;
  }

  /** Forest: ferns uncurling out of the moss, with fireflies once they are full. */
  function fern(g) {
    const frond = (bx, tipX, tipY, start, fill, size) => {
      const t = seg(g, start - 0.25, Math.min(1, start + 0.78));
      if (t <= 0.01) return '';
      const dir = tipX < bx ? -1 : 1;
      const at = curve([bx, 150], [bx + (tipX - bx) * 0.12, 150 - (150 - tipY) * 0.62], [bx + (tipX - bx) * 0.45, tipY - 10], [tipX, tipY]);
      const count = 15;
      const pinnae = times(count, (i) => {
        const s = 0.14 + (i / count) * 0.84;
        if (s > t) return '';
        const p = at(s);
        const len = size * Math.sin(Math.PI * (0.2 + 0.78 * ((s - 0.14) / 0.86))) * seg(t, s, s + 0.2) + 2;
        return [-1, 1].map((side) => leaf(p.x, p.y, p.a + side * 62, 1, len, len * 0.17 + 0.8, fill, '', -side * 1.5)).join('');
      });
      const end = at(t);
      const curl = (1 - t) * 6;
      return stem(at, t, 2.6, 1, '#4c7a35') + pinnae
        + (curl > 0.6 ? `<g transform="translate(${n(end.x)} ${n(end.y)}) rotate(${n(end.a)})"><path d="M0 0C${n(curl * 1.6)} 0 ${n(curl * 1.6)} ${n(dir * curl * 1.8)} ${n(curl * 0.3)} ${n(dir * curl * 1.5)}C${n(-curl * 0.4)} ${n(dir * curl * 1.1)} ${n(curl * 0.3)} ${n(dir * curl * 0.5)} ${n(curl * 0.7)} ${n(dir * curl * 0.9)}" fill="none" stroke="#8fc25a" stroke-width="2" stroke-linecap="round"/></g>` : '');
    };
    return `<defs>${along('fe-a', [[0, '#2f6b34'], [1, '#6fb04b']])}${along('fe-b', [[0, '#4f9a3e'], [1, '#b4e06a']])}${halo('fe-h', '#eaff8f', 0.9)}
      ${down('fe-m', [[0, '#7da544'], [0.5, '#476b2c'], [1, '#22331a']])}</defs>
      ${frond(97, 34, 84, 0.3, 'url(#fe-a)', 17)}${frond(103, 168, 80, 0.36, 'url(#fe-a)', 17)}
      ${frond(98, 62, 40, 0.18, 'url(#fe-a)', 19)}${frond(102, 143, 36, 0.24, 'url(#fe-a)', 19)}
      ${frond(100, 106, 14, 0.05, 'url(#fe-b)', 21)}
      ${frond(96, 46, 116, 0.42, 'url(#fe-b)', 13)}${frond(104, 156, 114, 0.46, 'url(#fe-b)', 13)}
      ${mound(44, 144, 'url(#fe-m)')}${[[74, 151], [88, 147], [108, 147], [124, 151], [99, 153]].map(([x, y], i) => ell(x, y, 8, 3.6, i % 2 ? '#8db552' : '#6d9640', 'opacity=".75"')).join('')}
      ${[[50, 58], [152, 60], [84, 20], [128, 96], [66, 104]].map(([x, y], i) => (g > 0.4 + i * 0.13 ? `<g class="pl-twinkle" style="--d:${-i * 0.9}s">${dot(x, y, 8, 'url(#fe-h)')}${dot(x, y, 1.6, '#fbffd9')}</g>` : '')).join('')}`;
  }

  /** Snowy forest: a pine that gains a tier at a time, loaded with snow. */
  function pine(g) {
    const size = 0.3 + 0.7 * g;
    const tier = (y, w, h, i) => {
      const e = 5;
      const wave = times(e, (k) => {
        const x0 = w - ((2 * w) / e) * k;
        const x1 = x0 - (2 * w) / e;
        return `Q${n((x0 + x1) / 2)} ${n(y + 7)} ${n(x1)} ${n(y - (k === e - 1 ? 0 : 3))}`;
      });
      const body = `<path d="M0 ${n(y - h)}Q${n(w * 0.3)} ${n(y - h * 0.4)} ${n(w)} ${n(y)}${wave}Q${n(-w * 0.3)} ${n(y - h * 0.4)} 0 ${n(y - h)}Z" fill="url(#pi-t)"/>`;
      const snow = `<path d="M0 ${n(y - h - 1)}Q${n(w * 0.32)} ${n(y - h * 0.42)} ${n(w)} ${n(y)}Q${n(w * 0.78)} ${n(y - 1)} ${n(w * 0.62)} ${n(y - h * 0.24)}Q${n(w * 0.45)} ${n(y - h * 0.06)} ${n(w * 0.28)} ${n(y - h * 0.38)}Q${n(w * 0.08)} ${n(y - h * 0.2)} ${n(-w * 0.12)} ${n(y - h * 0.44)}Q${n(-w * 0.36)} ${n(y - h * 0.12)} ${n(-w * 0.55)} ${n(y - h * 0.26)}Q${n(-w * 0.76)} ${n(y - 1)} ${n(-w)} ${n(y)}Q${n(-w * 0.32)} ${n(y - h * 0.42)} 0 ${n(y - h - 1)}Z" fill="url(#pi-s)"/>`;
      return group(0, 0, 0, i === 0 ? 1 : seg(g, i * 0.13 - 0.1, i * 0.13 + 0.12), body + snow);
    };
    // Bottom tier first, so each one rests on the tier below it.
    const tiers = [[-10, 45, 38, 0], [-31, 38, 36, 1], [-52, 31, 34, 2], [-73, 23, 31, 3], [-92, 15, 29, 4]];
    return `<defs>${down('pi-t', [[0, '#3f7f72'], [1, '#17423f']])}${down('pi-s', [[0, '#ffffff'], [1, '#c9e2f2']])}${down('pi-g', [[0, '#ffffff'], [1, '#a9c8dd']])}${halo('pi-h', '#fff3c9', 0.95)}</defs>
      ${ell(100, 157, 58, 8, 'rgba(20,45,60,.35)')}
      ${group(100, 150, 0, size, `<rect x="-4.5" y="-12" width="9" height="16" rx="2" fill="#5a4034"/>${tiers.map((t) => tier(...t)).join('')}`)}
      ${mound(52, 146, 'url(#pi-g)')}
      ${group(100, 150 - 122 * size, 0, seg(g, 0.88, 1), dot(0, 0, 20, 'url(#pi-h)', 'class="pl-pulse"') + sparkle(0, 0, 10, '#fff6d6', ''))}
      ${[[38, 40], [160, 30], [58, 84], [148, 92], [118, 8], [80, 14]].map(([x, y], i) => dot(x, y, 1.5 + (i % 3) * 0.5, '#fff', `class="pl-fall" style="--d:${-i * 1.3}s"`)).join('')}`;
  }

  /** Lakes and sea: a lotus that rises off the water and opens. */
  function lotus(g) {
    const top = 142 - 72 * g;
    const at = curve([100, 152], [92, 138], [108, top + 28], [100, top]);
    const open = seg(g, 0.45, 1);
    const side = curve([112, 153], [126, 140], [140, 126], [138, 100]);
    const budG = seg(g, 0.4, 0.95);
    const budTip = side(budG);
    const pad = (x, y, rx, scale, flip) => group(x, y, 0, scale, `<g transform="scale(${flip} 1)"><path d="M0 0L${rx} -2.4A${rx} ${n(rx * 0.29)} 0 1 0 ${n(rx * 0.86)} ${n(rx * 0.15)}Z" fill="url(#lo-l)"/><path d="M0 0L${n(-rx * 0.85)} -1M0 0L${n(-rx * 0.4)} ${n(-rx * 0.22)}M0 0L${n(-rx * 0.4)} ${n(rx * 0.22)}M0 0L${n(rx * 0.3)} ${n(rx * 0.24)}" stroke="rgba(214,255,226,.45)" stroke-width=".9"/></g>`);
    return `<defs>${along('lo-p', [[0, '#fff6e8'], [0.4, '#ffc9de'], [1, '#e8649c']])}${along('lo-b', [[0, '#f7a8c8'], [1, '#c9447f']])}${along('lo-l', [[0, '#2c7a63'], [1, '#6cc79a']])}
      ${down('lo-s', [[0, '#8ccf98'], [1, '#2f7a62']])}${halo('lo-h', '#ffd3e6', 0.7)}</defs>
      ${[66, 48, 30].map((r, i) => `<ellipse cx="100" cy="154" rx="${r}" ry="${n(r * 0.17)}" fill="${i ? 'none' : 'rgba(150,205,230,.16)'}" stroke="#d3f0ff" stroke-opacity="${0.28 + i * 0.12}" stroke-width="1" class="pl-pulse" style="--d:${-i}s"/>`).join('')}
      ${pad(66, 154, 27, 0.45 + 0.55 * seg(g, 0, 0.5), -1)}${pad(138, 157, 22, seg(g, 0.12, 0.55), 1)}
      ${stem(side, budG, 2.8, 2, 'url(#lo-s)')}${group(budTip.x, budTip.y + 2, 6, budG * 0.62, fan([-30, 30, -12, 12, 0], 30, 9, 'url(#lo-b)', 0.25))}
      ${stem(at, 1, 4.2, 3, 'url(#lo-s)')}
      ${dot(100, top - 12, 20 + 36 * open, 'url(#lo-h)', 'class="pl-pulse"')}
      ${group(100, top + 3, 0, 0.36 + 0.64 * open, fan([-96, 96, -72, 72, -46, 46, -20, 20, 0], 43, 9.5, 'url(#lo-b)', open)
        + fan([-80, 80, -54, 54], 40, 9.5, 'url(#lo-p)', open, 'rgba(214,82,140,.3)') + ell(0, -11, 7 * open, 5 * open, '#ffd970') + fan([-32, 32, -11, 11], 33, 10, 'url(#lo-p)', open, 'rgba(214,82,140,.3)'))}
      ${pad(97, 159, 25, seg(g, 0.05, 0.6), 1)}`;
  }

  /** Beach sunset: a leaning palm with the low sun behind it. */
  function palm(g) {
    const at = curve([88, 150], [94, 122], [98, 84], [116, 52]);
    const t = 0.16 + 0.84 * g;
    const top = at(t);
    const size = 0.34 + 0.66 * g;
    const frond = (deg, len, droop, fill) => {
      const end = [Math.cos(rad(deg)) * len, Math.sin(rad(deg)) * len + droop];
      const rib = curve([0, 0], [Math.cos(rad(deg)) * len * 0.35, Math.sin(rad(deg)) * len * 0.5 - 7], [end[0] * 0.75, end[1] - droop * 0.75 - 5], end);
      return times(17, (i) => {
        const s = 0.1 + i * 0.055;
        const p = rib(s);
        const l = 17 * Math.sin(Math.PI * (0.18 + 0.76 * s)) + 2;
        return [-1, 1].map((side) => leaf(p.x, p.y, p.a + side * 44, 1, l, 1.9, fill, '', 3)).join('');
      }) + stem(rib, 1, 1.9, 0.6, '#d8c06a');
    };
    return `<defs>${along('pa-a', [[0, '#1f6a55'], [1, '#6fbf73']])}${along('pa-b', [[0, '#3f9a62'], [1, '#e6d673']])}${down('pa-t', [[0, '#c98f5e'], [1, '#6b4230']])}
      ${down('pa-s', [[0, '#ffe0a8'], [1, '#c78a5a']])}${radial('pa-o', [[0, '#fff0c2', 0.95], [0.5, '#ffb46b', 0.8], [0.72, '#ff8a5c', 0.35], [1, '#ff7a5c', 0]])}</defs>
      ${dot(100, 104, 24 + 28 * g, 'url(#pa-o)', 'class="pl-pulse"')}
      ${mound(54, 144, 'url(#pa-s)')}
      ${stem(at, t, 9.5, 5, 'url(#pa-t)')}
      ${times(12, (i) => { const s = 0.05 + i * 0.08; if (s > t) return ''; const p = at(s); return `<path d="M${n(p.x - 4 + s * 1.6)} ${n(p.y)}Q${n(p.x)} ${n(p.y + 2.6)} ${n(p.x + 4 - s * 1.6)} ${n(p.y - 1.2)}" fill="none" stroke="#5a3526" stroke-opacity=".6" stroke-width="1.1"/>`; })}
      ${group(top.x, top.y, 0, size, frond(-158, 50, 24, 'url(#pa-a)') + frond(-22, 50, 26, 'url(#pa-a)') + frond(-112, 40, 4, 'url(#pa-a)') + frond(-66, 42, 6, 'url(#pa-a)')
        + frond(172, 44, 38, 'url(#pa-b)') + frond(4, 44, 38, 'url(#pa-b)') + frond(-138, 50, 10, 'url(#pa-b)') + frond(-42, 50, 11, 'url(#pa-b)'))}
      ${group(top.x, top.y, 0, seg(g, 0.6, 0.95), dot(-5, 5, 5, '#7a4a2c') + dot(5, 6, 5.2, '#8d5835') + dot(0, 9, 5, '#6b3f26') + dot(3.6, 4.4, 1.5, '#c48a5c'))}
      ${group(136, 152, 0, seg(g, 0.35, 0.7), `<path d="M0 0L-8 -6Q-6 -10 -3 -9Q0 -12 3 -9Q6 -10 8 -6Z" fill="#ffc9b0"/><path d="M0 0L-4 -8M0 0L0 -10M0 0L4 -8" stroke="#d9826a" stroke-width=".8"/>`)}`;
  }

  /** Tokyo: a cherry-blossom bonsai in a dark glazed tray. */
  function sakura(g) {
    const trunk = curve([96, 146], [124, 124], [70, 104], [104, 66]);
    const limbs = [
      [0.34, curve(...[[0, 0], [14, -4], [26, -4], [44, -14]]), 0.3],
      [0.55, curve(...[[0, 0], [-12, -6], [-26, -6], [-42, -18]]), 0.42],
      [0.78, curve(...[[0, 0], [12, -4], [22, -14], [34, -26]]), 0.55],
      [0.94, curve(...[[0, 0], [-6, -10], [-12, -16], [-20, -28]]), 0.66],
    ];
    const bloom = (x, y, r, turn) => group(x, y, turn, r / 10, times(5, (i) => `<g transform="rotate(${i * 72})"><path d="M0 0C-5.6 -3 -6 -9.4 -2 -10.6L0 -9.2L2 -10.6C6 -9.4 5.6 -3 0 0Z" fill="url(#sa-f)"/></g>`) + dot(0, 0, 1.9, '#d9396f') + dot(0, 0, 0.9, '#ffe58a'));
    const puff = (x, y, s, seed) => group(x, y, 0, s, [[-13, 3, 11], [12, 4, 11], [0, -5, 14], [-3, 6, 11]].map(([cx, cy, r], i) => dot(cx, cy, r, i === 2 ? 'url(#sa-b)' : 'url(#sa-a)')).join('')
      + [[-14, 0, 6], [-4, -11, 7], [9, -6, 6.6], [16, 5, 5.6], [2, 5, 6.6], [-9, 9, 5.4]].map(([cx, cy, r], i) => bloom(cx, cy, r, seed * 31 + i * 47)).join(''));
    const tip = trunk(clamp(g * 1.3));
    let clouds = '';
    const wood = limbs.map(([s, at, start], i) => {
      const o = trunk(s);
      const t = seg(g, start - 0.12, start + 0.2);
      const e = at(t);
      clouds += puff(o.x + e.x, o.y + e.y, seg(g, start + 0.04, start + 0.36) * [0.86, 0.92, 0.88, 0.94][i], i + 1);
      return group(o.x, o.y, 0, t > 0 ? 1 : 0, stem(at, t, 4.6, 1.8, '#5b3a37'));
    }).join('');
    return `<defs>${radial('sa-a', [[0, '#ffc2d8'], [1, '#e8799f']])}${radial('sa-b', [[0, '#ffdbe8'], [1, '#f394b5']])}${down('sa-f', [[0, '#fff5f9'], [1, '#ffb3cf']])}
      ${along('sa-w', [[0, '#3d2526'], [0.55, '#7a5148'], [1, '#45292a']])}${down('sa-t', [[0, '#3f5c78'], [1, '#141d2c']])}</defs>
      ${ell(100, 164, 46, 4, 'rgba(0,0,0,.35)')}
      <path d="M58 149H142L136 161Q135 163 132 163H68Q65 163 64 161Z" fill="url(#sa-t)"/><rect x="55" y="146" width="90" height="5" rx="2" fill="#5f83a3"/>
      <path d="M62 147Q78 138 100 140Q124 138 138 147Z" fill="#6f9147"/><path d="M70 146Q84 141 98 143" fill="none" stroke="#a5c56c" stroke-width="1.6" stroke-linecap="round"/>
      ${stem(trunk, clamp(g * 1.3), 11, 4.6, 'url(#sa-w)')}${wood}
      ${leaf(tip.x, tip.y, -130, 1 - seg(g, 0.4, 0.7), 14, 4, '#9ccf6c', '#e2f5b4')}${leaf(tip.x, tip.y, -45, 1 - seg(g, 0.4, 0.7), 14, 4, '#86bd5a', '#e2f5b4')}
      ${clouds}${puff(tip.x, tip.y - 4, seg(g, 0.6, 1) * 1.02, 5)}
      ${[[64, 74], [142, 80], [112, 100], [82, 108]].map(([x, y], i) => (g > 0.6 + i * 0.09 ? `<path d="M${x} ${y}q4 -3 6 1q-3 4 -6 -1Z" fill="#ffc4d9" class="pl-fall" style="--d:${-i * 1.9}s"/>` : '')).join('')}`;
  }

  /** City lights: a plant bent out of neon tube. */
  function neon(g) {
    const at = curve([100, 148], [114, 118], [86, 92], [100, 56]);
    const tip = at(g);
    const open = seg(g, 0.62, 1);
    const tube = (d, color, w = 2.6) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="${color}" stroke-opacity=".16" stroke-width="${w * 4.4}"/><path d="${d}" stroke="${color}" stroke-opacity=".35" stroke-width="${w * 2.3}"/><path d="${d}" stroke="${color}" stroke-width="${w}"/><path d="${d}" stroke="#fff" stroke-opacity=".85" stroke-width="${w * 0.36}"/></g>`;
    const outline = (len, wid) => `M0 0C${n(len * 0.22)} ${-wid} ${n(len * 0.7)} ${n(-wid * 0.9)} ${len} 0C${n(len * 0.7)} ${n(wid * 0.9)} ${n(len * 0.22)} ${wid} 0 0M${n(len * 0.24)} 0H${n(len * 0.66)}`;
    const line = `M${Array.from({ length: 17 }, (_, i) => { const p = at((g * i) / 16); return `${n(p.x)} ${n(p.y)}`; }).join('L')}`;
    return `<defs>${halo('ne-h', '#ff3fb4', 0.6)}${halo('ne-c', '#28e0ff', 0.5)}</defs>
      ${ell(100, 154, 64, 18, 'url(#ne-c)', 'class="pl-pulse"')}
      ${tube('M58 154A42 7 0 1 0 142 154A42 7 0 1 0 58 154', '#28dcff', 2.2)}
      ${dot(tip.x, tip.y, 18 + 38 * open, 'url(#ne-h)', 'class="pl-pulse"')}
      ${tube(line, '#38f5a8', 2.8)}
      ${[[0.2, -1, 42, 11], [0.34, 1, 44, 11], [0.54, -1, 34, 9]].map(([s, side, len, wid]) => { const p = at(s); return group(p.x, p.y, p.a + side * 54, seg(g, s, s + 0.26), tube(outline(len, wid), side < 0 ? '#38f5a8' : '#28dcff', 2.2)); }).join('')}
      ${group(tip.x, tip.y, 0, 0.6 + 0.4 * open, times(open > 0.02 ? 6 : 0, (i) => `<g transform="rotate(${i * 60 + 30}) scale(${n(open * 10) / 10})">${tube('M7 0C10 -10 25 -11 29 0C25 11 10 10 7 0', '#ff4fbd', 2.2)}</g>`) + tube('M-5 0A5 5 0 1 0 5 0A5 5 0 1 0 -5 0', '#ffd84d', 2.2))}`;
  }

  /** Rain: bluebells on an arching stem, dripping. */
  function bluebell(g) {
    const main = curve([98, 150], [90, 104], [98, 44], [146, 50]);
    const second = curve([102, 150], [106, 122], [98, 76], [56, 82]);
    const side = seg(g, 0.3, 1);
    const bell = (x, y, s, tilt, i) => group(x, y, tilt, s, `<path d="M0 -3V3" stroke="#6da07a" stroke-width="1.6"/><path d="M0 2C6.6 2 8 9 8.6 15C9 19 11.6 20.6 13 22.6C9.6 24.4 7.4 22 5.8 21.4C4 25 1.4 25 0 22C-1.4 25 -4 25 -5.8 21.4C-7.4 22 -9.6 24.4 -13 22.6C-11.6 20.6 -9 19 -8.6 15C-8 9 -6.6 2 0 2Z" fill="url(#bl-f)"/><path d="M-3.4 6Q-5 12 -4.6 18M2.4 6Q3.6 12 3.4 18" fill="none" stroke="#dfe6ff" stroke-opacity=".55" stroke-width="1" stroke-linecap="round"/><path d="M-5 4Q0 -1.6 5 4Q0 5.6 -5 4Z" fill="#6da07a"/>${i % 2 ? '' : '<g class="pl-drip"><path d="M0 25Q2.8 29.4 0 31Q-2.8 29.4 0 25Z" fill="#d6f0ff"/></g>'}`);
    const bells = (at, grown, list) => list.map(([s, size], i) => { const p = at(s); return bell(p.x, p.y + 2, seg(grown, s, s + 0.22) * size, i % 2 ? 7 : -7, i); }).join('');
    const grass = [[-66, 62], [-112, 66], [-38, 50], [-142, 52], [-88, 46]];
    return `<defs>${down('bl-f', [[0, '#5a68e8'], [0.55, '#8ba0ff'], [1, '#d3deff']])}${along('bl-l', [[0, '#35806a'], [1, '#a8ecc8']])}${down('bl-s', [[0, '#b4ecb8'], [1, '#3f8a6e']])}
      ${down('bl-m', [[0, '#5b7d6a'], [1, '#1d2b2c']])}</defs>
      <ellipse cx="100" cy="157" rx="60" ry="8" fill="rgba(150,190,225,.2)" stroke="#cfe6ff" stroke-opacity=".4" stroke-width="1" class="pl-pulse"/>
      ${grass.map(([a, len], i) => leaf(100, 152, a, 0.35 + 0.65 * seg(g, i * 0.07, 0.45 + i * 0.07), len, 5, 'url(#bl-l)', 'rgba(210,245,225,.4)', a > -90 ? 9 : -9)).join('')}
      ${stem(second, side, 3, 1.4, 'url(#bl-s)')}${bells(second, side, [[0.6, 0.72], [0.78, 0.8], [0.96, 0.7]])}
      ${stem(main, g, 3.8, 1.6, 'url(#bl-s)')}${bells(main, g, [[0.5, 0.86], [0.65, 1.02], [0.8, 1], [0.95, 0.84]])}
      ${mound(32, 147, 'url(#bl-m)')}
      ${[[74, 118], [128, 122], [118, 104]].map(([x, y], i) => (g > 0.3 + i * 0.2 ? dot(x, y, 1.9, '#e4f6ff', 'opacity=".9"') : '')).join('')}`;
  }

  const POT = (id, x0, x1, base) => `<path d="M${x0} 138H${x1}L${x1 - 7} 162Q${x1 - 8} 165 ${x1 - 11} 165H${x0 + 11}Q${x0 + 8} 165 ${x0 + 7} 162Z" fill="url(#${id})"/><rect x="${x0 - 3}" y="132" width="${x1 - x0 + 6}" height="9" rx="2.5" fill="url(#${id})"/><path d="M${x0} 141.5H${x1}" stroke="${base}" stroke-opacity=".45" stroke-width="1.6"/>`;

  /** Café: a coffee tree in terracotta, with ripe cherries. */
  function coffee(g) {
    const at = curve([100, 136], [96, 110], [105, 74], [100, 30]);
    const top = at(g);
    const pairs = [[0.16, 47, 11], [0.34, 46, 11], [0.52, 40, 10], [0.69, 32, 8.5], [0.84, 23, 6.5]];
    const cherries = (s, start) => { const p = at(s); return group(p.x, p.y, 0, seg(g, start, start + 0.16), [[-7, 3, 1], [7, 2, 0], [-2, 6, 0], [4, 7.5, 1], [-6.4, 8.4, 0]].map(([x, y, ripe]) => dot(x, y, 4.1, ripe ? '#f0a030' : '#d1322d') + dot(x - 1.2, y - 1.3, 1.1, '#ffd9c4')).join('')); };
    return `<defs>${along('cf-l', [[0, '#1d5a35'], [0.6, '#37884a'], [1, '#7cc06a']])}${along('cf-k', [[0, '#17492d'], [1, '#2f7a45']])}${along('cf-p', [[0, '#a4502f'], [0.35, '#df8455'], [1, '#8d4127']])}${down('cf-s', [[0, '#7fa858'], [1, '#6b4a31']])}</defs>
      ${ell(100, 165, 40, 4, 'rgba(0,0,0,.35)')}
      ${leaves(at, g, pairs.map(([s, l, w]) => [s - 0.05, 1, l * 0.8, w, 74]).concat(pairs.map(([s, l, w]) => [s - 0.05, -1, l * 0.8, w, 74])), 'url(#cf-k)', '', 10)}
      ${stem(at, g, 5, 2, 'url(#cf-s)')}
      ${leaves(at, g, pairs.flatMap(([s, l, w]) => [[s, -1, l, w, 50], [s, 1, l, w, 50]]), 'url(#cf-l)', 'rgba(215,245,190,.65)', 11)}
      ${leaf(top.x, top.y, -112, 0.8, 19, 5, 'url(#cf-l)', '#d7f5be')}${leaf(top.x, top.y, -68, 0.8, 19, 5, 'url(#cf-l)', '#d7f5be')}
      ${cherries(0.34, 0.66)}${cherries(0.52, 0.76)}${cherries(0.69, 0.84)}
      ${ell(100, 134, 30, 4, '#3a241b')}${POT('cf-p', 70, 130, '#5d2817')}`;
  }

  /** Bookshelf: a peace lily in a cream pot. */
  function peaceLily(g) {
    const blades = [[-24, -34, 58, 15, 0], [27, -32, 58, 15, 0.08], [-38, -10, 50, 13, 0.18], [40, -12, 50, 13, 0.24], [-7, -52, 58, 15, 0.12], [15, -48, 54, 14, 0.3]];
    const flowers = [[-15, -98, 0.42, 1, -8], [24, -84, 0.54, 0.86, 14], [2, -116, 0.62, 0.95, 4]];
    return `<defs>${along('li-l', [[0, '#1f5b3f'], [0.6, '#3b8f58'], [1, '#79bf7a']])}${along('li-p', [[0, '#dcebc4'], [0.35, '#ffffff'], [1, '#f3ead6']])}${along('li-c', [[0, '#b9a78c'], [0.35, '#fff5e2'], [1, '#a8957a']])}${halo('li-h', '#fff4d6', 0.5)}</defs>
      ${ell(100, 165, 42, 4, 'rgba(0,0,0,.35)')}
      ${flowers.map(([dx, dy, start, size, tilt]) => {
        const t = seg(g, start - 0.25, start + 0.22);
        const at = curve([100, 136], [100 + dx * 0.1, 110], [100 + dx * 0.7, 136 + dy * 0.7], [100 + dx, 136 + dy]);
        const p = at(t);
        const open = seg(g, start + 0.06, start + 0.38);
        return stem(at, t, 2.6, 2, '#7db06a') + dot(p.x, p.y - 12, 30 * open, 'url(#li-h)')
          + group(p.x, p.y + 2, tilt, (0.3 + 0.7 * open) * size * (t > 0.05 ? 1 : 0), `<g transform="rotate(-104)">${blade(38, 4 + 11 * open, 'url(#li-p)', 'rgba(150,180,120,.5)', 5)}</g><g transform="rotate(-84)"><rect x="3" y="-2.3" width="19" height="4.6" rx="2.3" fill="#f2d675"/>${times(5, (i) => dot(6 + i * 3.4, (i % 2) * 1.6 - 0.8, 0.7, '#c99a35'))}</g>`);
      }).join('')}
      ${blades.map(([dx, dy, len, wid, start]) => {
        const t = 0.22 + 0.78 * seg(g, start - 0.1, start + 0.55);
        const at = curve([100, 138], [100 + dx * 0.2, 128], [100 + dx * 0.6, 136 + dy * 0.8], [100 + dx, 136 + dy]);
        const p = at(t);
        return stem(at, t, 2.6, 1.8, '#4f8f55') + leaf(p.x, p.y, -90 + dx * 1.7, t, len, wid, 'url(#li-l)', 'rgba(214,245,205,.55)', dx < 0 ? -9 : 9);
      }).join('')}
      ${ell(100, 134, 30, 4, '#33241c')}${POT('li-c', 70, 130, '#8c6f4a')}<path d="M75 151H125" stroke="#c0794f" stroke-width="3"/>`;
  }

  /** Golden hills: a sunflower. */
  function sunflower(g) {
    const at = curve([100, 150], [92, 118], [108, 88], [101, 50]);
    const tip = at(g);
    const open = seg(g, 0.5, 1);
    return `<defs>${along('su-a', [[0, '#e07b12'], [1, '#ffc93c']])}${along('su-b', [[0, '#f5a11c'], [1, '#ffe680']])}${radial('su-c', [[0, '#8a5226'], [0.6, '#5a3015'], [1, '#33190b']])}
      ${along('su-l', [[0, '#3a6b2c'], [1, '#93c457']])}${down('su-s', [[0, '#93bd58'], [1, '#44702f']])}${down('su-m', [[0, '#a8743f'], [1, '#4a2d1b']])}${halo('su-h', '#ffd873', 0.6)}</defs>
      ${mound(42, 146, 'url(#su-m)')}
      ${dot(tip.x, tip.y, 20 + 36 * open, 'url(#su-h)', 'class="pl-pulse"')}
      ${stem(at, g, 5.6, 4, 'url(#su-s)')}
      ${leaves(at, g, [[0.14, 1, 42, 14, 56], [0.26, -1, 46, 15, 56], [0.44, 1, 38, 13, 54], [0.56, -1, 30, 10, 54]], 'url(#su-l)', 'rgba(232,250,190,.6)', 9)}
      ${bud(tip, open, 'url(#su-b)', 'url(#su-l)')}
      ${group(tip.x, tip.y, 0, open, rosette(5, 16, 6, 'url(#su-l)', 10) + `<g transform="scale(${n(0.4 + 0.6 * open)})">${rosette(16, 34, 5.4, 'url(#su-a)', 11)}${rosette(16, 31, 5, 'url(#su-b)', 0)}</g>`
        + dot(0, 0, 13, 'url(#su-c)') + times(34, (i) => { const r = 1.95 * Math.sqrt(i); const a = i * 2.39996; return dot(Math.cos(a) * r, Math.sin(a) * r, 0.85, i < 12 ? '#c98a3d' : '#e2a94c'); }))}`;
  }

  /** Aurora: tall blades of light. */
  function aurora(g) {
    const list = [[-46, 88, 0.3, 'c'], [48, 82, 0.34, 'a'], [-30, 58, 0.16, 'a'], [34, 50, 0.2, 'b'], [-16, 30, 0.06, 'b'], [18, 26, 0.1, 'c'], [2, 12, 0, 'a']];
    return `<defs>${down('au-a', [[0, '#e6fff4'], [0.3, '#6ff5bd'], [1, '#12705f']])}${down('au-b', [[0, '#f0e4ff'], [0.3, '#a98bff'], [1, '#2a3f8f']])}${down('au-c', [[0, '#ffe3f3'], [0.3, '#ff8fcb'], [1, '#4a3594']])}
      ${halo('au-h', '#7dffd0', 0.6)}${halo('au-o', '#ffffff', 0.9)}${down('au-m', [[0, '#3f5f86'], [1, '#121a30']])}</defs>
      ${ell(100, 100, 66, 74 * (0.4 + 0.6 * g), 'url(#au-h)', 'class="pl-pulse" opacity=".7"')}
      ${list.map(([dx, y, start, k], i) => {
        const t = 0.16 + 0.84 * seg(g, start - 0.15, start + 0.66);
        const s = dx < 0 ? -1 : 1;
        const at = curve([100 + dx * 0.22, 151], [100 + dx * 0.1 - s * 8, 151 - (151 - y) * 0.4], [100 + dx * 0.95, 151 - (151 - y) * 0.6], [100 + dx + s * 6, y]);
        const p = at(t);
        const orb = seg(g, start + 0.42, start + 0.68);
        return stem(at, t, 8.5, 0.7, `url(#au-${k})`) + group(p.x, p.y, 0, orb, `<g class="pl-twinkle" style="--d:${-i * 0.8}s">${dot(0, 0, 11, 'url(#au-o)')}${dot(0, 0, 2.6, '#fff')}</g>`);
      }).join('')}
      ${mound(36, 147, 'url(#au-m)')}`;
  }

  /** Your own picture or a plain colour: a garden plant with a pink bloom. */
  function garden(g) {
    const at = curve([100, 148], [88, 116], [112, 90], [100, 50]);
    const tip = at(g);
    const open = seg(g, 0.62, 1);
    return `<defs>${along('ga-l', [[0, '#357a4e'], [1, '#a5e3a4']])}${down('ga-s', [[0, '#a4dca0'], [1, '#3f7f52']])}${along('ga-p', [[0, '#ff7fa8'], [1, '#ffe0ea']])}${along('ga-q', [[0, '#ff9dbd'], [1, '#fff4f7']])}
      ${down('ga-m', [[0, '#8a5f45'], [1, '#38241b']])}${halo('ga-h', '#ffc1d5', 0.6)}</defs>
      ${mound(42, 146, 'url(#ga-m)')}
      ${dot(tip.x, tip.y, 14 + 36 * open, 'url(#ga-h)', 'class="pl-pulse"')}
      ${stem(at, g, 5, 2.8, 'url(#ga-s)')}
      ${leaves(at, g, [[0.12, -1, 40, 12], [0.26, 1, 45, 13], [0.42, -1, 40, 12], [0.58, 1, 32, 10]], 'url(#ga-l)', 'rgba(232,255,226,.6)', 8)}
      ${bud(tip, open, 'url(#ga-p)', 'url(#ga-l)')}
      ${group(tip.x, tip.y, 0, open, rosette(7, 29, 10, 'url(#ga-p)', 25) + rosette(7, 19, 7, 'url(#ga-q)', 0) + dot(0, 0, 6, '#ffd666') + times(7, (i) => dot(Math.cos(i * 0.9) * 3.6, Math.sin(i * 0.9) * 3.6, 0.9, '#d98f2b')))}`;
  }

  const BY_SCENE = {
    'v-milky-way': cosmic, night: cosmic,
    'v-fireplace': ember,
    'v-forest': fern, forest: fern,
    'v-snow-forest': pine,
    'v-misty-lake': lotus, ocean: lotus,
    'v-beach-sunset': palm,
    'v-tokyo-alley': sakura,
    'v-skyline': neon, city: neon,
    'v-rain-window': bluebell, rain: bluebell, 'v-rainy-street': bluebell,
    'v-cafe': coffee,
    'v-library': peaceLily,
    dusk: sunflower,
    aurora,
  };

  /** The plant for a scene at a point in the round (progress 0..1), as an <svg> element. */
  function draw(scene, { progress, wilted, running }) {
    const species = Object.prototype.hasOwnProperty.call(BY_SCENE, scene) ? BY_SCENE[scene] : garden;
    const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    root.setAttribute('viewBox', `0 0 ${W} ${H}`);
    root.setAttribute('class', `plant-svg${wilted ? ' wilted' : ''}${running ? ' sway' : ''}`);
    root.setAttribute('aria-hidden', 'true');
    // It is redrawn as it grows; picking the animations up at the clock's position keeps the sway from jumping.
    root.style.setProperty('--phase', `${-(Date.now() % 60000) / 1000}s`);
    root.innerHTML = species(0.14 + 0.86 * clamp(progress));
    return root;
  }

  window.Nook.Plants = { draw };
})();
