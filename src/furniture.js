import * as THREE from 'three';
import { TAU, clamp, mod, makeNoise, merge, paint, canvasTex, rng } from './util.js';
import { atmos } from './atmos.js';
import { K, Kit, archMat, roadId, tone } from './arch.js';
import { instanced, place } from './road.js';

/* What stands along the road: walls, rails, boards, lamps, bridges, tunnels and the start. Every 150 m or so is one mesh. */
const XY = p => [p[0], p[1]], HIGH = p => [p[0], p[1] + 40]; // a pattern laid straight across several faces; HIGH is out of reach of the mud
const { PAINT, RUBBLE, WOOD, CONCRETE, SNOW, METAL, GLOW, OLD, COPE, CANE, CHEVRON, LINING, PLASTER, GLASS } = K;
const LAMP = [1, 0.54, 0.22], STEEL = '#a3a8ab';

export function furnish(course, t, terrain, group, lampGap) {
  const E = t.edge, noise = makeNoise(course.seed + 5), mat = archMat(), id = roadId(course), made = [], n0 = Math.round(t.length / 150), kits = Array.from({ length: n0 }, () => new Kit());
  const start = c => Math.floor(c * t.N / n0), kitAt = f => kits[Math.min(n0 - 1, Math.floor(mod(f, t.N) * n0 / t.N))], add = (kit, change = 28, cast = true) => { if (kit.empty) return; const m = kit.mesh(mat, cast, change); group.add(m); made.push(m); return m; };
  group.userData.detail = camera => { for (const m of made) m.userData.detail(camera.position); };
  /** Stretches of barrier in each piece, stopping where a side road leaves. */
  const each = fn => kits.forEach((k, c) => { for (const sd of [-1, 1]) { let from = null; const a = start(c), b = start(c + 1); for (let i = a; i <= b; i++) { const shut = i < b && !t.gap(i, sd); if (shut) from ??= i; else if (from != null) { if (i - from > 0) fn(k, sd, from, i - from, from > a, i < b); from = null; } } } });
  const strip = (k, sd, a, n, line, kind, c, o = {}) => k.sweep(t, a, n, line.map(([l, h]) => [sd * (E + l), h]), kind, c, { ...o, flip: sd < 0 });
  /** Posts at even steps on both sides, each in a frame whose +z looks along the road and +x away from it. */
  const posts = (gap, off, fn, from = 0) => { const n = Math.round(t.length / gap); for (let i = 0; i < n; i++) for (const sd of [-1, 1]) { const f = (i + from) * t.N / n, p = t.pos(f, sd * (E + off), {}); if (!t.gap(f, sd)) kitAt(f).at(p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), k => fn(k, i, sd), 1, 0, 0); } };
  const cap = (k, sd, f, pts, kind, c, back) => { const p = t.pos(f, 0, {}); k.face((back ? pts : [...pts].reverse()).map(([l, h]) => { const L = sd * (E + l); return [p.x + p.rx * L, p.y0 + clamp(L, -E - 1, E + 1) * p.slope + h, p.z + p.rz * L]; }), kind, c); };

  const B = course.barrier;
  if (B === 'stone') {
    const keys = id === 'keys', c = keys ? '#dcd6c6' : '#c0a47c', top = keys ? '#e9e4d8' : '#cdb48e', wob = (f, q) => 0.035 * noise(f * 0.83, q * 3.1) + 0.03 * noise(f * 0.11, 5);
    each((k, sd, a, n, open, shut) => {
      strip(k, sd, a, n, [[-0.03, -0.5], [0.03, 0.74]], RUBBLE, c); strip(k, sd, a, n, [[0.47, 0.74], [0.56, -0.7]], RUBBLE, c); strip(k, sd, a, n, [[-0.02, 0.70], [-0.06, 0.78], [-0.02, 0.86], [0.10, 0.915], [0.25, 0.93], [0.40, 0.915], [0.52, 0.86], [0.56, 0.78], [0.52, 0.70]], COPE, top, { jag: wob });
      for (const [on, f] of [[open, a], [shut, a + n]]) if (on) { const p = t.pos(f, sd * (E + 0.25), {}); k.at(p.px, p.py, p.pz, p.yaw, () => k.box(0, -0.9, 0, 0.8, 1.95, 0.8, RUBBLE, c, { b: 0.06, v0: -0.9 }).box(0, 1.05, 0, 0.96, 0.17, 0.96, COPE, top, { b: 0.06, skip: '' })); }
    });
  } else if (B === 'rail' || B === 'post') { // W-beam: a folded steel band bolted to posts through a spacer
    const dark = B === 'post', c = dark ? '#7d8386' : STEEL, fold = [[0.02, 0.45], [-0.045, 0.485], [-0.055, 0.54], [0.025, 0.60], [-0.055, 0.66], [-0.045, 0.715], [0.02, 0.75]];
    each((k, sd, a, n, open, shut) => { k.near(() => strip(k, sd, a, n, fold, METAL, c)); k.far(() => strip(k, sd, a, n, [[0.02, 0.45], [-0.055, 0.52], [0.025, 0.60], [-0.055, 0.68], [0.02, 0.75]], METAL, c)); for (const [on, f, s] of [[open, a, -1], [shut, a + n, 1]]) if (on) { const p = t.pos(f, sd * (E - 0.02), {}); k.at(p.px, p.py, p.pz, p.yaw, () => { k.lathe(0, 0.44, 0, [[0.16, 0], [0.16, 0.32]], 10, METAL, c); }); } });
    posts(4, 0.14, (k, i) => { k.near(() => { if (dark) k.box(-0.05, -0.8, 0, 0.17, 1.52, 0.15, WOOD, '#6a5a48', { b: 0.015 }); else k.box(-0.02, -0.8, 0, 0.012, 1.55, 0.1, METAL, '#8e9294').box(-0.095, -0.8, 0, 0.012, 1.55, 0.15, METAL, '#989c9e').box(0.055, -0.8, 0, 0.012, 1.55, 0.15, METAL, '#989c9e'); k.box(0.10, 0.44, 0, 0.09, 0.32, 0.14, dark ? WOOD : METAL, dark ? '#5d4f40' : '#8a8e90', { skip: '' }); k.at(0.13, 0.60, 0, 0, () => k.lathe(0, 0, 0, [[0.03, 0], [0.026, 0.02], [0, 0.024]], 6, METAL, '#6d6f70'), 1, 0, -Math.PI / 2); }); k.far(() => k.box(-0.02, -0.4, 0, 0.15, 1.12, 0.13, dark ? WOOD : METAL, dark ? '#6a5a48' : '#94989a')); if (i % 4 === 0) k.box(0.16, 0.56, 0, 0.02, 0.09, 0.09, PAINT, dark ? '#d8d8d0' : '#d8622c'); });
    if (dark) posts(24, 0.3, k => k.box(0, -0.4, 0, 0.13, 1.5, 0.11, PAINT, '#d6d6ce', { b: 0.03 }).box(0, 0.78, 0, 0.136, 0.2, 0.116, PAINT, '#16171a', { skip: '' }));
  } else if (B === 'bamboo') { // three thick canes lashed to posts
    const hex = (y, r, n) => Array.from({ length: n + 1 }, (_, q) => [0.1 - Math.cos(q * TAU / n) * r, y - Math.sin(q * TAU / n) * r]);
    each((k, sd, a, n) => { for (const [y, c, i] of [[0.34, '#9c8142', 1], [0.63, '#b89a50', 2], [0.91, '#ab8d48', 3]]) { const w = f => 0.02 * noise(f * 0.7, i * 9); k.near(() => strip(k, sd, a, n, hex(y, 0.068, 6), CANE, c, { id: i + sd * 4, jag: w })); k.far(() => strip(k, sd, a, n, [[0.1, y - 0.068], [0.035, y], [0.1, y + 0.068], [0.165, y]], CANE, c, { id: i + sd * 4, jag: w })); } });
    posts(3.6, 0.24, (k, i) => { const h = 1.02 + 0.12 * noise(i * 1.7, 2); k.near(() => { k.lathe(0, -0.5, 0, [[0.095, 0], [0.088, h + 0.5], [0.07, h + 0.52], [0, h + 0.46]], 8, CANE, '#8c7638'); for (const y of [0.34, 0.63, 0.91]) for (const s of [-1, 1]) k.at(0.05, y, 0, 0, () => k.lathe(0, -0.045, 0, [[0.142, 0], [0.142, 0.09]], 6, PAINT, '#46382a'), 1, s * 0.5, 0); }); k.far(() => k.box(0, -0.3, 0, 0.17, h + 0.3, 0.17, CANE, '#7d6a35')); });
  } else if (B === 'lacquer') { // red rails between round posts with black bronze caps
    const red = '#a83420', bar = (x, y, w, h) => [[x - w, y - h * 0.6], [x - w, y + h * 0.6], [x - w * 0.55, y + h], [x + w * 0.55, y + h], [x + w, y + h * 0.6], [x + w, y - h * 0.6], [x + w * 0.55, y - h], [x - w * 0.55, y - h], [x - w, y - h * 0.6]];
    each((k, sd, a, n) => { k.near(() => { strip(k, sd, a, n, bar(0.1, 0.90, 0.075, 0.07), PAINT, red); strip(k, sd, a, n, bar(0.1, 0.58, 0.045, 0.055), PAINT, tone(red, 0.9)); strip(k, sd, a, n, bar(0.1, 0.28, 0.045, 0.055), PAINT, tone(red, 0.85)); }); k.far(() => { for (const [y, w, h] of [[0.90, 0.075, 0.07], [0.58, 0.045, 0.055], [0.28, 0.045, 0.055]]) strip(k, sd, a, n, [[0.1 - w, y - h], [0.1 - w, y + h], [0.1 + w, y + h], [0.1 + w, y - h]], PAINT, red); }); });
    posts(4, 0.1, (k, i) => { k.near(() => { k.lathe(0, -0.35, 0, [[0.125, 0], [0.125, 1.5]], 8, PAINT, red).lathe(0, 1.13, 0, [[0.135, -0.1], [0.14, 0], [0.075, 0.05], [0.12, 0.14], [0.09, 0.23], [0, 0.31]], 8, METAL, '#33312f').lathe(0, -0.12, 0, [[0.2, 0], [0.2, 0.14], [0.12, 0.17]], 6, OLD, '#8d897e'); k.box(0, 0.42, 0.9, 0.06, 0.32, 0.05, PAINT, tone(red, 0.85)).box(0, 0.42, -0.9, 0.06, 0.32, 0.05, PAINT, tone(red, 0.85)); }); k.far(() => k.box(0, -0.2, 0, 0.22, 1.36, 0.22, PAINT, red, { skip: 'bt' }).box(0, 1.1, 0, 0.23, 0.28, 0.23, METAL, '#33312f')); });
  } else { // what the ploughs threw up, with marker poles standing in it
    const lump = (f, q) => q > 0 && q < 7 ? noise(f * 0.21, q * 0.6) * 0.26 + noise(f * 0.9, q * 1.3) * 0.10 : 0;
    each((k, sd, a, n) => strip(k, sd, a, n, [[-0.62, -0.25], [-0.46, 0.22], [-0.22, 0.58], [0.10, 0.86], [0.55, 0.98], [1.10, 0.84], [1.75, 0.36], [2.6, -0.9]], SNOW, '#dbe5f1', { jag: lump }));
    posts(16, 0.5, k => { k.lathe(0, 0, 0, [[0.045, 0], [0.04, 2.15], [0, 2.17]], 7, PAINT, '#c8431f').lathe(0, 1.5, 0, [[0.05, 0], [0.05, 0.24]], 7, PAINT, '#f0f0ea').box(0.03, 1.84, 0, 0.05, 0.14, 0.07, GLOW, [0.32, 0.10, 0.025], { skip: '' }); });
  }

  /* Boards outside the bends. A row starts before the apex and faces the approach. Turn-offs stay open, also on reversed days. */
  const yellow = { noon: 1, sol: 1, jungle: 1 }[id], board = yellow ? '#e0a81c' : '#0d0f12';
  for (const dir of [-1, 1]) for (let i = 0; i < t.N; i++) {
    const severity = Math.max(t.k[i] * dir, t.k[(i + 8) % t.N] * dir); if (severity < 0.008 || t.gallery[i] || t.gap(i, -dir) || t.gap(i + 2, -dir)) continue;
    const p = t.pos(i, -dir * (E + 0.95), {}); kitAt(i).at(p.px, p.py, p.pz, p.yaw + Math.PI + dir * 0.62, k => { const w = 1.3, a = 1.28, b = 2.42; k.face([[-w, a, 0.03], [w, a, 0.03], [w, b, 0.03], [-w, b, 0.03]], CHEVRON, board, dir > 0 ? 0 : 2, 0, dir > 0 ? 1 / w : -1 / w, 1 / (b - a)); k.box(0, a - 0.02, -0.005, 2 * w + 0.04, b - a + 0.04, 0.05, METAL, '#8d9193', { skip: '' }); for (const s of [-1, 1]) k.box(s * 0.85, -0.9, -0.07, 0.075, 3.25, 0.075, METAL, '#84888a').near(() => { for (const y of [a + 0.2, b - 0.25]) k.box(s * 0.85, y, -0.05, 0.16, 0.05, 0.12, METAL, '#6d7173', { skip: '' }); }); });
    i += severity > 0.012 ? 4 : 7;
  }

  for (let i = 0; i < t.N; i++) if (t.bridge[i] && !t.bridge[mod(i - 1, t.N)]) { let n = 0; while (t.bridge[(i + n) % t.N]) n++; bridge(i, n); }
  for (let i = 0; i < t.N; i++) if (t.gallery[i] && !t.gallery[mod(i - 1, t.N)]) { let n = 0; while (t.gallery[(i + n) % t.N]) n++; (course.tunnel ? tunnel : gallery)(i, n); }

  /* Road bridges: old ones stand on stone arches, newer ones are girders on round columns. */
  function bridge(i0, n) {
    const arch = id === 'dusk' || id === 'jungle', kind = id === 'jungle' ? OLD : arch ? RUBBLE : CONCRETE, c = { jungle: '#99937c', dark: '#77787a', dusk: '#c4a57c', keys: '#cfcabc', haku: '#bdbab0' }[id] || '#b8b4aa', span = arch ? 11 : 14, bays = Math.max(1, Math.round(n / span)), len = n / bays; let k = new Kit();
    for (let b = 0; b <= bays; b++) {
      const f = i0 + b * len, p = t.pos(f, 0, {}), down = Math.min(terrain.at(p.x, p.z), p.y0 - 6) - 4, H = p.y0 - down;
      if (b < bays) for (const sd of [-1, 1]) { const a = Math.round(f) - (b ? 0 : 5), m = Math.round(f + len) + (b === bays - 1 ? 5 : 0) - a; strip(k, sd, a, m, arch ? [[1.02, -0.62], [1.02, -0.34], [0.94, -0.26], [0.94, 0.04], [0.4, 0.04]].map(([l, h]) => [l, h]).reverse() : [[0.4, 0.05], [0.95, 0.05], [0.95, -0.55], [0.55, -0.72], [-0.7, -0.78]], arch ? PAINT : CONCRETE, tone(c, 1.12), { lift: 40 }); if (!arch) strip(k, sd, a, m, [[-0.7, -0.75], [-0.9, -2.0], [-1.7, -2.0], [-1.9, -0.75]], CONCRETE, tone(c, 0.92), { lift: 40 }); }
      if (!arch) {
        if (b < bays) { const a = Math.round(f), m = Math.round(f + len) - a; k.sweep(t, a, m, [[-E + 0.4, -0.76], [E - 0.4, -0.76]], CONCRETE, tone(c, 0.8), { lift: 40 }); k.sweep(t, a, m, [[-0.5, -0.75], [-0.4, -2.0], [0.4, -2.0], [0.5, -0.75]], CONCRETE, tone(c, 0.9), { lift: 40 }); }
        k.at(p.x, p.y0, p.z, p.yaw, () => { k.at(0, 0, 0, 0, () => { const X = E + 0.2, a = -2.18, m = -2.7, q = -3.5; for (const z of [0.85, -0.85]) k.at(0, 0, 0, z > 0 ? 0 : Math.PI, () => k.face([[-X * 0.62, q, 0.85], [X * 0.62, q, 0.85], [X, m, 0.85], [X, a, 0.85], [-X, a, 0.85], [-X, m, 0.85]], CONCRETE, c, 0, 1.2)); k.face([[-X, a, 0.85], [X, a, 0.85], [X, a, -0.85], [-X, a, -0.85]], CONCRETE, c); for (const s of [-1, 1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => k.face([[X, m, 0.85], [X, m, -0.85], [X, a, -0.85], [X, a, 0.85]], CONCRETE, c, 0, 1).face([[X * 0.62, q, 0.85], [X * 0.62, q, -0.85], [X, m, -0.85], [X, m, 0.85]], CONCRETE, tone(c, 0.8), 0, 1)); k.near(() => { for (const x of [-E + 1.3, 0, E - 1.3]) k.box(x, -2.18, 0, 0.7, 0.18, 0.6, PAINT, '#33332f', { skip: '' }); for (const s of [-1, 1]) k.box(s * (E + 0.955), -0.6, 0, 0.02, 0.66, 0.07, PAINT, '#1d1c1b', { skip: '' }).lathe(s * (E + 0.7), -1.5, 1.6, [[0.05, 0], [0.05, 0.8]], 6, METAL, '#6f7274'); }); }, 1, 0, -Math.atan(p.slope)); for (const s of [-1, 1]) k.lathe(s * E * 0.5, -H, 0, [[0.78, 0], [0.78, H - 3.3]], 16, CONCRETE, c); if (course.water != null && terrain.at(p.x, p.z) < course.water) k.box(0, course.water - p.y0 - 0.9, 0, E * 1.5, 1.7, 3.4, CONCRETE, tone(c, 0.85), { b: 0.25 }); });
      } else {
        k.at(p.x, p.y0, p.z, p.yaw, () => { k.box(0, -H, 0, 2 * E + 1.4, H - 1, 2.5, kind, c, { b: 0.12, v0: 2, skip: 'bt' }); for (const y of [-7.7]) k.box(0, y, 0, 2 * E + 1.8, 0.4, 2.9, PAINT, tone(c, 1.05), { b: 0.12, skip: '' }); });
        if (b < bays) { const a = t.pos(f + len / 2, 0, {}), half = len * t.ds / 2 - 0.75, Z = E + 0.66, yc = -1.6 - Math.min(half, 6.4), rise = Math.min(half, 6.4), N = 14; k.at(a.x, a.y0, a.z, a.yaw + Math.PI / 2, () => {
          const at = i => { const q = Math.PI * (1 - i / N); return [Math.cos(q) * half, yc + Math.sin(q) * rise]; }; for (const s of [0, 1]) k.at(0, 0, 0, s * Math.PI, () => { for (let i = 0; i < N; i++) { const [x0, y0] = at(i), [x1, y1] = at(i + 1); k.over(HIGH, () => k.face([[x0, y0, Z], [x1, y1, Z], [x1, -0.3, Z], [x0, -0.3, Z]], kind, c)); k.near(() => { const g = (x, y, q) => { const d = Math.hypot(x / half, (y - yc) / rise) || 1; return [x * (1 + q / half), y + q * (y - yc) / rise / d]; }, [u0, w0] = g(x0, y0, 0.55), [u1, w1] = g(x1, y1, 0.55); k.face([[x0, y0, Z + 0.05], [x1, y1, Z + 0.05], [u1, w1, Z + 0.05], [u0, w0, Z + 0.05]], PAINT, tone(c, 0.9 + 0.25 * Math.abs(Math.sin(i * 7 + b)))); }); } }); // a ring of cut stones round the arch
          k.sheet(N, 1, (i, j) => { const [x, y] = at(i); return [x, y, j ? -Z : Z, i, j * 2 * Z]; }, kind, tone(c, 0.72)); }); }
      }
      if (b % 3 === 2 || b === bays) { add(k, 60); k = new Kit(); }
    }
  }

  /* Avalanche galleries: open on the valley side, with columns, beams, warm lamps and a winter's snow on the roof. */
  function gallery(i, n) {
    const mid = (i + n / 2) | 0, L0 = t.pos(mid, -E - 25, {}), R0 = t.pos(mid, E + 25, {}), hill = terrain.at(L0.px, L0.pz) > terrain.at(R0.px, R0.pz) ? -1 : 1, H = 6.6, c = '#8b9197';
    for (let q = 0; q < n; q += 34) { const m = Math.min(34, n - q), a = i + q, k = new Kit(), s = (line, kind, col) => k.sweep(t, a, m, line.map(([l, h]) => [l * hill, h]), kind, col, { flip: hill < 0 });
      s([[E + 1.4, -1.2], [E + 1.4, H]], LINING, c); s([[E + 1.4, H], [-E - 1.7, H]], LINING, c); s([[-E - 1.7, H], [-E - 1.7, H + 1.1]].reverse(), CONCRETE, '#99a0a6'); s([[-E - 1.85, H + 1.05], [-E - 1.7, H + 1.5], [-E - 0.6, H + 1.85], [2, H + 2.9], [E + 9, H + 5], [E + 17, H + 1]].reverse(), SNOW, '#dbe5f1'); s([[E + 1.38, 1.1], [E + 1.3, 1.1], [E + 1.3, 1.3], [E + 1.38, 1.3]], PAINT, '#d6d2c4');
      for (let j = 0; j < m; j += 4) { const e = t.pos(a + j, 0, {}); k.at(e.x, e.y0, e.z, e.yaw, () => k.at(0, 0, 0, 0, () => { const x = hill * (E + 1.35); k.box(x, -1.5, 0, 0.75, H + 1.5, 0.75, CONCRETE, c, { b: 0.09, skip: 'bt' }).box(0, H - 0.5, 0, 2 * E + 2.6, 0.5, 0.55, LINING, tone(c, 0.9), { skip: '' }).box(x, 0, 0, 0.95, 0.9, 0.95, CONCRETE, tone(c, 0.9), { b: 0.1 }); k.face([[x - hill * 1.5, H - 0.5, 0.2], [x, H - 1.9, 0.2], [x, H - 0.5, 0.2]], CONCRETE, c).face([[x - hill * 1.5, H - 0.5, -0.2], [x, H - 1.9, -0.2], [x, H - 0.5, -0.2]], CONCRETE, c); // yaw frames have +x to the driver's left
        k.box(-hill * (E - 1.5), H - 0.16, 2.1, 0.5, 0.16, 2.6, METAL, '#4b5056', { skip: 't' }).box(-hill * (E - 1.5), H - 0.19, 2.1, 0.3, 0.04, 2.3, GLOW, tone(LAMP, 0.5), { skip: '' }); k.near(() => { for (let u = 0; u < 12; u++) { const L = 0.25 + 0.7 * Math.abs(Math.sin(u * 7.3 + j)); k.rod([x + hill * 0.42, H - 0.02, u * 0.62 + 0.5], [x + hill * 0.42, H - L, u * 0.62 + 0.5], 0.045, 4, GLASS, '#dfeaf5', 0.004); } }); }, 1, 0, -Math.atan(e.slope))); }
      for (const [on, f] of [[!q, a], [q + 34 >= n, a + m]]) if (on) { const e = t.pos(f, 0, {}); k.at(e.x, e.y0, e.z, e.yaw, () => k.box(0, H - 0.6, 0, 2 * E + 4, 1.9, 0.9, CONCRETE, '#a2a8ac', { b: 0.12, skip: '' }).box(0, H + 1.25, 0, 2 * E + 4, 0.35, 1.2, SNOW, '#dfe9f5', { b: 0.14 })); } add(k, 60); }
  }

  /* Tunnels follow the road's bank and grade. Both mouths have the same trim, so they also read well in the other direction. */
  function tunnel(i, n) {
    const X = E + 1.5, warm = id === 'noon', c = '#8f8b84', face = { noon: '#b98a66', dusk: '#c4a57c', keys: '#d2ccbd' }[id], fk = id === 'noon' ? CONCRETE : RUBBLE, bore = [[X, 0], [X, 4.6], [X - 1.2, 6.8], [X - 4, 8.2], [4, 8.8]], line = [...bore, ...bore.map(([x, y]) => [-x, y]).reverse()];
    for (let q = 0; q < n; q += 36) { const m = Math.min(36, n - q), a = i + q, k = new Kit(), s = (l, kind, col, o = 0, len = m) => k.sweep(t, a + o, len, l, kind, col);
      s([[X, 2.5], ...bore.slice(1), ...line.slice(5, 9), [-X, 2.5]], LINING, c); for (const sd of [-1, 1]) { const L = (pts, kind, col, o, len) => k.sweep(t, a + (o || 0), len || m, pts.map(([x, y]) => [(X - x) * sd, y]), kind, col, { flip: sd < 0 }); L([[0.0, -0.8], [0.0, 0.95], [0.02, 2.5]], PLASTER, '#cbc7ba'); L([[0.02, 2.5], [0.09, 2.52], [0.09, 2.64], [0, 2.66]], METAL, '#6d6f70'); L([[1.4, 0.0], [1.4, 0.34], [1.25, 0.4], [0, 0.4]], CONCRETE, '#a7a296'); L([[0.5, 5.05], [0.62, 5.05], [0.72, 5.3], [0.6, 5.3]], METAL, '#55585a');
        for (let j = 0; j < m; j += 4) { L([[1.35, 6.72], [1.5, 6.5], [2.3, 6.9], [2.25, 7.2]], METAL, '#3c4042', j, Math.min(2, m - j)); L([[1.6, 6.53], [2.2, 6.83]], GLOW, tone(LAMP, 0.55), j, Math.min(2, m - j)); } }
      for (let j = 8; j < m; j += 18) { const e = t.pos(a + j, 0, {}); k.near(() => k.at(e.x, e.y0, e.z, e.yaw, () => { for (const sd of [-1, 1]) k.box(sd * (X - 0.05), 0.4, 0, 0.12, 1.9, 1.1, PAINT, '#3f6b52', { skip: '' }).box(sd * (X - 0.12), 2.75, 0, 0.1, 0.34, 0.8, GLOW, [0.03, 0.16, 0.07], { skip: '' }); })); }
      k.sweep(t, a, m, line.map(([x, y]) => [x * 1.12, y * 1.17 - 0.6]).reverse(), CONCRETE, tone(face, 0.8)); add(k, 80); }
    for (const [end, f] of [[0, i], [1, i + n]]) { const p = t.pos(f, 0, {}), k = new Kit(); k.at(p.x, p.y0, p.z, p.yaw + (end ? 0 : Math.PI), () => {
      const b = (x, y) => [x, y + clamp(x, -E - 1, E + 1) * p.slope * (end ? -1 : 1)], w = X + 5, top = 11.6, outer = [[w, -3], [w, 5.2], [w - 2.4, 8.4], [w - 4.6, 9.6], [4, top], [-4, top], [4.6 - w, 9.6], [2.4 - w, 8.4], [-w, 5.2], [-w, -3]], inner = line.map(([x, y], j) => b(x, j === 0 || j === 9 ? -3 : y));
      k.over(XY, () => { for (let j = 0; j < 9; j++) { const A = inner[j], B0 = inner[j + 1], C = outer[j + 1], D = outer[j]; k.face([[A[0], A[1], 1], [D[0], D[1], 1], [C[0], C[1], 1], [B0[0], B0[1], 1]], fk, face); } });
      const put = (pts, z0, z1, kind, col) => { for (let j = 0; j + 1 < pts.length; j++) { const [x0, y0] = pts[j], [x1, y1] = pts[j + 1]; k.face([[x0, y0, z1], [x1, y1, z1], [x1, y1, z0], [x0, y0, z0]], kind, col); } };
      for (let j = 0; j < 9; j++) { const A = inner[j], B0 = inner[j + 1], g = 0.09, C = [B0[0] * (1 + g * 0.6), B0[1] * (1 + g)], D = [A[0] * (1 + g * 0.6), A[1] * (1 + g)]; k.face([[A[0], A[1], 1.22], [D[0], D[1], 1.22], [C[0], C[1], 1.22], [B0[0], B0[1], 1.22]], CONCRETE, '#bdb6a6'); put([D, C], 1, 1.22, CONCRETE, '#bdb6a6'); } put(inner, -0.4, 1.22, CONCRETE, '#a59f91'); put(outer, -5, 1, fk, tone(face, 0.85));
      const lip = outer.map(([x, y]) => [x * 1.02, y + 0.42]); for (let j = 1; j < 8; j++) { const A = outer[j], B0 = outer[j + 1], C = lip[j + 1], D = lip[j]; k.face([[A[0], A[1], 1.35], [D[0], D[1], 1.35], [C[0], C[1], 1.35], [B0[0], B0[1], 1.35]], CONCRETE, '#cbc3b1'); put([D, C], -0.2, 1.35, CONCRETE, '#cbc3b1'); put([B0, A], 1, 1.35, CONCRETE, '#8f887a'); }
      for (const sd of [-1, 1]) { k.box(sd * (X + 0.55), -0.5, 1.6, 1.05, 3.3, 0.7, CONCRETE, '#b5ae9e', { b: 0.08 }); for (let j = 0; j < 4; j++) k.face([[-0.48, 0, 0], [0.48, 0.38 * sd, 0], [0.48, 0.38 * sd + 0.3, 0], [-0.48, 0.3, 0]].map(([x, y]) => [sd * (X + 0.55) + x, 0.45 + j * 0.62 + y, 1.97]), PAINT, j % 2 ? '#17181a' : '#d9a023');
        const cx = sd * t.W * 0.5, y = 7.1; k.box(cx, y, 1.5, 1.7, 1.25, 0.32, PAINT, '#17191c', { b: 0.06, skip: '' }); for (const s of [-1, 1]) k.face([[0, -0.36, 0], [s * 0.42, 0.06, 0], [s * 0.42, 0.3, 0], [0, -0.12, 0]].map(([x, yy]) => [cx + x, y + 0.65 + yy, 1.67]), GLOW, warm ? [0.10, 0.6, 0.3] : [0.05, 0.3, 0.15]); k.rod([cx, y + 1.2, 1.5], [cx, 8.7, 1.3], 0.06, 5, METAL, '#6a6d6e'); }
    }); add(k, 90); }
  }

  if (course.lamps) { // road lamps
    const list = [], n = Math.round(t.length / lampGap); group.userData.lamps = [];
    for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, f = (i + 0.5) * t.N / n, p = t.pos(f, sd * (E + 0.6), {}); if (t.gallery[Math.floor(f)] || t.gap(f, sd)) continue; list.push([p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), 1]); const q = t.pos(f, sd * (E - 2), {}); group.userData.lamps.push([q.px, q.py + 6.6, q.pz]);
      kitAt(f).at(p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), k => { k.lathe(0, -0.6, 0, [[0.17, 0], [0.17, 1.6], [0.1, 1.68], [0.065, 6.9]], 10, METAL, '#565e66'); let q = [0, 6.3, 0]; for (let j = 1; j <= 6; j++) { const a = j / 6 * Math.PI / 2, w = [-1.0 * (1 - Math.cos(a)), 6.3 + 0.78 * Math.sin(a), 0]; k.rod(q, w, 0.048, 6, METAL, '#565e66'); q = w; } k.rod(q, [-1.9, 7.1, 0], 0.045, 6, METAL, '#565e66'); k.box(-2.3, 7.02, 0, 0.95, 0.13, 0.32, PAINT, '#4a5056', { b: 0.05, skip: '' }).box(-2.35, 6.985, 0, 0.62, 0.04, 0.24, GLOW, LAMP, { skip: '' }).box(-2.3, 7.15, 0, 0.8, 0.09, 0.28, SNOW, '#e2ebf6', { b: 0.04 }); k.near(() => k.box(0.17, 0.35, 0, 0.02, 0.5, 0.13, PAINT, '#3c4248')); }); }
    const cone = new THREE.ConeGeometry(4.6, 7, 24, 1, true); cone.translate(-2.3, 3.4, 0);
    const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, vertexShader: 'varying float h; varying float f; void main(){ h = position.y/7.; vec4 w = modelMatrix*instanceMatrix*vec4(position, 1.); vec3 n = normalize(mat3(instanceMatrix)*normal); f = abs(dot(n, normalize(cameraPosition - w.xyz))); f *= smoothstep(260., 60., distance(cameraPosition, w.xyz)); gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float h; varying float f; void main(){ gl_FragColor = vec4(vec3(1., .62, .3)*pow(max(h, 0.), 3.2)*f*f*f*.30, 0.); }' });
    group.add(...instanced(cone, cm, list, false));
  }
  for (const k of kits) add(k); grid(course, t, terrain, group, add);
}

const CD = { value: 0 };
export const setStartLights = v => { CD.value = v; };
/** The start: a steel gantry, banners on the barrier, tents, a stand and a crowd. */
function grid(course, t, terrain, group, add) {
  const E = t.edge, p = t.pos(0, 0, {}), g = new THREE.Group(), w = 2 * E + 3.4, steel = '#3a3d42', kit = new Kit(); g.position.set(p.x, p.y0, p.z); g.rotation.y = p.yaw;
  kit.at(p.x, p.y0, p.z, p.yaw, k => {
    for (const s of [-1, 1]) { k.box(s * w / 2, -1, 0, 1.9, 1.45, 1.9, CONCRETE, '#a39e95', { b: 0.09 }); for (const x of [-0.5, 0.5]) for (const z of [-0.5, 0.5]) k.rod([s * w / 2 + x, 0.4, z], [s * w / 2 + x, 9, z], 0.06, 7, METAL, steel); for (let i = 0; i < 7; i++) for (let q = 0; q < 4; q++) k.at(s * w / 2, 0.7 + i * 1.18, 0, q * Math.PI / 2, () => k.rod([-0.5, 0, 0.5], [0.5, 0, 0.5], 0.03, 4, METAL, steel).rod([-0.5, 0, 0.5], [0.5, 1.18, 0.5], 0.025, 4, METAL, steel)); }
    const n = 18; for (const z of [-0.5, 0.5]) { for (const y of [6.25, 8.6]) k.rod([-w / 2, y, z], [w / 2, y, z], 0.06, 7, METAL, steel); } for (let i = 0; i < n; i++) { const a = (i / n - 0.5) * w, b = ((i + 1) / n - 0.5) * w; for (const y of [6.25, 8.6]) k.rod([a, y, i % 2 ? 0.5 : -0.5], [b, y, i % 2 ? -0.5 : 0.5], 0.025, 4, METAL, steel); }
    k.box(0, 5.35, -0.42, 3.1, 0.76, 0.3, PAINT, '#141215', { b: 0.05, skip: '' }); for (const x of [-1.2, 1.2]) k.rod([x, 6.1, -0.42], [x, 6.25, -0.5], 0.04, 5, METAL, steel);
  });
  const tex = canvasTex(2048, 256, (c, W, H) => {
    c.fillStyle = course.accent; c.fillRect(0, 0, W, H); c.fillStyle = course.ink; c.textBaseline = 'middle'; c.fontKerning = 'normal';
    c.font = '800 190px "Archivo", sans-serif'; c.fillText(course.name, 60, 142);
    c.font = '500 96px "Archivo", sans-serif'; c.textAlign = 'right'; c.fillText('Long Light, ' + course.hour, W - 60, 146);
    c.fillRect(0, H - 14, W, 14);
  });
  const cloth = atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: course.beams ? 0.55 : 0.08, roughness: 0.7 }), { key: 'banner' }), sides = []; for (const s of [0, 1]) sides.push(new THREE.PlaneGeometry(w - 1.2, 2.2).translate(0, 7.42, 0.62).rotateY(s * Math.PI)); g.add(new THREE.Mesh(merge(sides), cloth));
  const lights = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 20).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uCD: CD }, vertexShader: 'varying float id; void main(){ id = float(gl_InstanceID); gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position, 1.); }',
    fragmentShader: 'varying float id; uniform float uCD; void main(){ float k = floor(id + .5); vec3 c = vec3(.05, .02, .02); if (uCD > 3.5) c = vec3(.4, 9., 2.); else if (k < uCD) c = vec3(9., .5, .15); gl_FragColor = vec4(c, 1.); }',
  }), 3); lights.frustumCulled = false; place(lights, [-1, 0, 1].map(i => [i * -0.85, 5.72, -0.6, 0, 1])); g.add(lights); group.add(g);
  // four printed banners share one picture
  const ads = [['Sundial Tyres', '#f4ead7', '#22304f'], ['Meridian Fuel', '#d8402b', '#fff2dc'], ['Long Light', course.accent, course.ink], ['Fathom Radio', '#1d3b3a', '#f2e3b4']], print = canvasTex(1024, 640, (c, W) => ads.forEach(([txt, bg, fg], k) => { c.fillStyle = bg; c.fillRect(0, k * 160, W, 160); c.fillStyle = fg; c.font = '800 118px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, W / 2, k * 160 + 88); })), sheets = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) { const q = t.pos(mod(-46 + (i * 4 + k + (sd > 0 ? 2 : 0)) * 4.1, t.N), sd * (E - 0.12), {}), s = new THREE.PlaneGeometry(7.6, 1.0), v = s.attributes.uv; for (let j = 0; j < 4; j++) v.setY(j, (3 - k + v.getY(j)) / 4); sheets.push(s.rotateY(q.yaw + sd * Math.PI / 2).translate(q.px, q.py + 0.52, q.pz)); }
  const ad = new THREE.Mesh(merge(sheets), atmos(new THREE.MeshStandardMaterial({ map: print, roughness: 0.8, side: THREE.DoubleSide }), { key: 'ad' })); ad.receiveShadow = true; group.add(ad);
  // tents behind the crowd, and a small stand where the ground is level enough
  const r = rng(9), snow = course.barrier === 'snow' ? 1.6 : 0, dye = ['#e8e2d4', course.accent, '#d8d3c6', '#b8452f'];
  for (let i = 0; i < 12; i++) { const sd = i % 2 ? 1 : -1, q = t.pos(mod(-48 + Math.floor(i / 2) * 15, t.N), sd * (E + 8.2 + snow), {}), y = terrain.at(q.px, q.pz); if (terrain.roadDist(q.px, q.pz) < E + 5.5 || Math.abs(y - q.py) > 2.5 || y < (course.water ?? -99) + 1) continue; terrain.pitch = [...(terrain.pitch || []), [q.px, q.pz, 7]];
    kit.at(q.px, y, q.pz, q.yaw - sd * Math.PI / 2, k => { if (i % 5 === 2) { for (let s = 0; s < 6; s++) k.box(0, -0.6, -s * 0.8, 9, 0.6 + 0.45 + s * 0.42, 0.8, s % 2 ? PAINT : METAL, s % 2 ? '#b8b4aa' : '#8d9092').box(0, 0.46 + s * 0.42, -s * 0.8 - 0.1, 9, 0.06, 0.34, WOOD, '#93714c', { skip: '' }); return; }
      const a = 2.1, c = dye[i % 4]; for (const x of [-a, a]) for (const z of [-a, a]) k.rod([x, -0.4, z], [x, 2.3, z], 0.035, 5, METAL, '#c8c6be'); for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => { k.sheet(4, 4, (u, j) => { const v = j / 4, e = u / 4 * 2 - 1; return [e * (a + 0.1) * (1 - v), 2.35 + 1.5 * (v * 0.45 + 0.55 * v * v), (a + 0.1) * (1 - v), e, v]; }, PAINT, c); k.face([[-a - 0.1, 2.02, a + 0.1], [a + 0.1, 2.02, a + 0.1], [a + 0.1, 2.36, a + 0.1], [-a - 0.1, 2.36, a + 0.1]], PAINT, tone(c, 0.92)); }); k.box(0, 0, 1.5, 3.4, 0.85, 0.7, PAINT, tone(c, 0.85)); }); }
  add(kit, 90);
  const people = [], cols = ['#b5533c', '#c79a3c', '#8a9d78', '#5c7f98', '#d8d0c0', '#2f3a55', '#9a5545', '#c4a5a0', '#3c3a3c', '#73624e'].map(c => new THREE.Color(c));
  for (let i = 0; i < 240; i++) { const sd = r() < 0.5 ? -1 : 1, q = t.pos(mod(-55 + r() * 100, t.N), sd * (E + 1.4 + r() * 3.4 + snow), {}); people.push([q.px, q.py - 0.15, q.pz, q.yaw - sd * Math.PI / 2 + (r() - 0.5), 0.9 + r() * 0.2]); }
  const limb = (r0, r1, h, x, y, z, rz, c, seg = 5) => paint(new THREE.CylinderGeometry(r0, r1, h, seg, 1, true).rotateZ(rz).translate(x, y, z), c), torso = new THREE.CylinderGeometry(0.21, 0.16, 0.56, 7).scale(1, 1, 0.62).translate(0, 1.13, 0), head = new THREE.IcosahedronGeometry(0.115, 1).scale(0.9, 1.15, 1).translate(0, 1.6, 0), hair = new THREE.SphereGeometry(0.128, 7, 3, 0, TAU, 0, 1.2).translate(0, 1.62, -0.02);
  const pm = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { key: 'crowd', vMain: 'float ph = instanceMatrix[3].x*3.7 + instanceMatrix[3].z*2.1, up = step(.55, fract(ph*1.7)); if (color.g > .985 && abs(position.x) > .2) { transformed.y += up*max(0., 1.3 - position.y)*1.45; } transformed.y += abs(sin(uTime*(3.2 + fract(ph)*2.) + ph))*.10*step(.5, position.y)*up; transformed.x += sin(uTime*2. + ph)*.03*position.y;' });
  group.add(...instanced(merge([paint(torso, '#ffffff'), limb(0.055, 0.045, 0.56, 0.25, 1.1, 0, 0.13, '#ffffff'), limb(0.055, 0.045, 0.56, -0.25, 1.1, 0, -0.13, '#ffffff'), limb(0.085, 0.06, 0.88, 0.085, 0.44, 0, 0, '#2c2c34'), limb(0.085, 0.06, 0.88, -0.085, 0.44, 0, 0, '#2c2c34'), paint(head, '#b98a6a'), paint(hair, '#2b211c')]), pm, people, false, 1, (a, i) => cols[i % cols.length]));
}
