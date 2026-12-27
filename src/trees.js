import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, lerp, clamp, rng, smooth } from './util.js';

/* Tree models. Real leaf scans sit on twigs, twigs on branches, branches on a trunk with bark. Each species is one
   function that builds the same tree at three levels: 2 full (about 2000 triangles), 1 middle (about 350) and 0 cheap (about 100,
   for the shadow map of the whole world). The random numbers that shape the crown are drawn before any that depend
   on the level, so all three have the same outline and can fade into each other. */

const S = 2048, px = (x, y, w, h) => [x / S, 1 - (y + h) / S, w / S, h / S]; // left, bottom, width, height
export const CELL = {
  blossom: px(0, 0, 512, 512), broad: px(512, 0, 512, 512), jungle: px(1024, 0, 512, 512), pine: px(0, 512, 512, 512), spruce: px(512, 512, 512, 512), snow: px(1024, 512, 512, 512),
  cypress: px(0, 1024, 512, 512), maple: px(512, 1024, 512, 512), clump: px(1024, 1024, 512, 512), frond: px(0, 1536, 256, 512), banana: px(256, 1536, 256, 512), fern: px(512, 1536, 256, 512),
  sprig: px(768, 1536, 256, 512), head: px(1024, 1536, 128, 512), daisy: px(1152, 1536, 128, 128), poppy: px(1152, 1664, 128, 128), bract: px(1280, 1536, 256, 256), twig: px(1280, 1792, 256, 256),
};
const BARK = { grey: 0, brown: 1, birch: 2, pale: 3 }, MEAN = [[0.15, 0.13, 0.115], [0.3, 0.17, 0.06], [1, 1, 1], [0.34, 0.34, 0.27]], // the average colour of each bark picture, so that a tint is the colour you get
  DARK = [CELL.clump[0] + CELL.clump[2] * 0.62, CELL.clump[1] + CELL.clump[3] * 0.4];

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return l > 1e-6 ? mul(a, 1 / l) : [0, 1, 0]; }, mix = (a, b, t) => add(mul(a, 1 - t), b, t);
const ball = r => { const y = 1 - 2 * r(), a = r() * TAU, q = Math.sqrt(1 - y * y); return [Math.cos(a) * q, y, Math.sin(a) * q]; };
const rgb = c => { const k = new THREE.Color(c); return [k.r, k.g, k.b]; };

/** Collects vertices. `color` is the tint with the crown's own shade in it; `leaf` says how much a vertex flutters and lets light through. */
class Mesh {
  constructor() { this.P = []; this.N = []; this.T = []; this.C = []; this.L = []; this.I = []; }
  v(p, n, u, w, c, flutter = 0, thin = 0) { this.P.push(...p); this.N.push(...n); this.T.push(u, w); this.C.push(...c); this.L.push(flutter, thin); return this.P.length / 3 - 1; }
  /** A tapering tube through `pts` = [[x, y, z, radius], ...]. */
  wood(pts, bark, tint, seg = 6, tile = 0.13) {
    const u0 = 0.75 + bark / 16 + 0.004, uw = 1 / 16 - 0.008; let up = 0, prev = null, side = null; tint = tint.map((v, i) => v / MEAN[bark][i]);
    pts.forEach((p, i) => {
      const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])); side = norm(side ? add(side, d, -dot(side, d)) : cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])); const b = cross(d, side);
      if (i) up += Math.hypot(...sub(p, pts[i - 1])) * tile; const ring = [];
      for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, n = add(mul(side, Math.cos(a)), b, Math.sin(a)); ring.push(this.v(add(p, n, p[3]), n, u0 + uw * Math.abs(1 - 2 * k / seg), up, tint)); }
      if (prev) for (let k = 0; k < seg; k++) this.I.push(prev[k], prev[k + 1], ring[k], ring[k], prev[k + 1], ring[k + 1]); prev = ring;
    });
  }
  /** One flat spray of leaves from `p` along `d`. `shade(point, tip)` gives colour, `n` the way the crown faces there. */
  card(p, d, face, len, wide, cell, n, shade, o = {}) {
    let s = cross(d, face); s = norm(Math.hypot(...s) < 0.05 ? cross(d, [0.6, 0.2, 0.7]) : s); const f = cross(s, d), [u, v, w, h] = CELL[cell], parts = o.parts || 1, q = o.root ?? 0.04; let last = null;
    for (let i = 0; i <= parts; i++) {
      const k = i / parts, c = add(add(p, d, len * (k - q)), [0, -1, 0], (o.droop || 0) * len * k * k), row = [];
      for (const e of [-1, 1]) { const at = add(add(c, s, e * wide * 0.5), f, -(o.cup || 0) * wide); row.push(this.v(at, norm(add(mul(n, 1), f, (o.flat || 0) * (dot(f, n) < 0 ? -1 : 1))), u + w * (o.flip ? 0.5 - e * 0.494 : 0.5 + e * 0.494), v + h * (0.004 + 0.992 * k), shade(at, k), (o.flutter ?? 1) * (0.25 + 0.75 * k), o.thin ?? 1)); }
      if (last) this.I.push(last[0], last[1], row[0], row[0], last[1], row[1]); last = row;
    }
  }
  /** A long leaf folded along its rib that rises, bends over and hangs. */
  blade(p, a, len, rise, droop, wide, fold, cell, parts, shade, o = {}) {
    const dx = Math.sin(a), dz = Math.cos(a), [u, v, w, h] = CELL[cell], roll = o.roll || 0, at = k => { const f = len * (k - 0.16 * k * k * droop); return [p[0] + dx * f, p[1] + len * (rise * k - droop * k * k), p[2] + dz * f]; }; let last = null;
    for (let i = 0; i <= parts; i++) {
      const k = i / parts, c = at(k), d = norm(sub(at(Math.min(1, k + 0.02)), at(Math.max(0, k - 0.02)))), s = norm(cross(d, [dz * roll, 1, -dx * roll])), up = cross(s, d), hw = wide * 0.5, row = [];
      for (const e of [-1, 0, 1]) { const q = add(add(c, s, e * hw * Math.cos(fold)), up, -Math.abs(e) * hw * Math.sin(fold)), n = norm(add(add(up, s, e * Math.sin(fold)), [0, 1, 0], o.lift ?? 0.35)); row.push(this.v(q, n, u + w * (0.5 + e * 0.49), v + h * (0.004 + 0.99 * k), shade(q, k), 0.2 + 0.8 * k, o.thin ?? 1)); }
      if (last) for (const j of [0, 1]) this.I.push(last[j], last[j + 1], row[j], row[j], last[j + 1], row[j + 1]); last = row;
    }
  }
  /** A small round fruit. */
  core(c, rx, ry, rz, tint, seg = 6) { const rows = []; for (let j = 0; j <= 3; j++) { const t = j / 3 * Math.PI, row = []; for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, n = [Math.sin(t) * Math.cos(a), -Math.cos(t), Math.sin(t) * Math.sin(a)]; row.push(this.v([c[0] + n[0] * rx, c[1] + n[1] * ry, c[2] + n[2] * rz], n, ...DARK, tint, 0, 0)); } rows.push(row); } for (let j = 0; j < 3; j++) for (let k = 0; k < seg; k++) this.I.push(rows[j][k], rows[j + 1][k], rows[j][k + 1], rows[j][k + 1], rows[j + 1][k], rows[j + 1][k + 1]); }
  done() { const g = new THREE.BufferGeometry(), f = (k, a, n) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); f('position', this.P, 3); f('normal', this.N, 3); f('uv', this.T, 2); f('color', this.C, 3); f('leaf', this.L, 2); g.setIndex(this.I); g.computeBoundingBox(); g.computeBoundingSphere(); return g; }
}
const curve = (a, b, bend, r0, r1, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = add(mix(a, b, t), bend, 4 * t * (1 - t)); return [...p, lerp(r0, r1, Math.pow(t, 0.8))]; });

/** Leaves over a set of lobes [x, y, z, rx, ry]. Sprays grow from points on the lobes' outer side, darker towards the inside and
    underneath. Returns where they grow, so branches can lead there. */
function crown(m, r, level, lobes, o) {
  const dark = o.dark ?? 0.34, lo = Math.min(...lobes.map(b => b[1] - b[4])), hi = Math.max(...lobes.map(b => b[1] + b[4])), mid = [0, 1, 2].map(k => lobes.reduce((s, b) => s + b[k], 0) / lobes.length), tints = o.tints.map(t => mul(rgb(t), o.gain ?? (o.cell === 'jungle' ? 1.45 : 1.8)));
  const area = lobes.map(b => b[3] * (b[3] + b[4])), all = area.reduce((a, b) => a + b, 0), nodes = [];
  const inside = p => { let k = 0; for (const b of lobes) k = Math.max(k, 1 - Math.hypot((p[0] - b[0]) / b[3], (p[1] - b[1]) / b[4], (p[2] - b[2]) / b[3])); return k; };
  lobes.forEach((b, i) => { const n = Math.max(2, Math.round(o.nodes * area[i] / all)); for (let k = 0; k < n; k++) { let d, p, best = -1; for (let j = 0; j < 5; j++) { // the most open of a few tries
    const e = ball(r); if (e[1] < (o.under ?? -0.55)) e[1] = -e[1]; const q = o.fill ? 0.22 + 0.7 * Math.sqrt(r()) : 0.62 + 0.3 * r(), at = [b[0] + e[0] * b[3] * q, b[1] + e[1] * b[4] * q, b[2] + e[2] * b[3] * q]; let near = 9; for (const a of nodes) near = Math.min(near, Math.hypot(...sub(a.p, at))); near -= inside(at) * 2.2; if (near > best || !d) { best = near; d = e; p = at; } }
    nodes.push({ p, d: norm(add(d, norm(sub(p, mid)), 0.5)), b, tone: r(), leaf: r(), seed: (r() * 1e9) | 0 }); } });
  const each = level === 2 ? o.each ?? 6 : 1, grow = level === 2 ? 1 : level === 1 ? o.grow ?? 1.75 : 3, step = level ? 1 : o.skip ?? 4;
  nodes.forEach((q, i) => {
    if (i % step) return; const a = rng(q.seed), base = mix(tints[0], tints[1], clamp(q.tone)), c0 = q.leaf < (o.odd ?? 0) ? tints[2] : base;
    for (let k = 0; k < each; k++) {
      const d = norm(add(add(q.d, ball(a), o.loose ?? 0.95), [0, 1, 0], o.lift ?? 0.12)), len = o.size * grow * (0.75 + a() * 0.5), face = a() < 0.36 ? norm(add([0, 1, 0], ball(a), 0.6)) : norm(add(q.d, ball(a), 0.7)), v = 0.86 + a() * 0.28, hue = (a() - 0.5) * 0.14;
      const p = level === 2 ? q.p : add(q.p, d, -len * 0.42), n = norm(add(add(norm(sub(q.p, [q.b[0], q.b[1] - q.b[4] * 0.3, q.b[2]])), norm(sub(q.p, mid)), 0.8), [0, 1, 0], 0.25));
      const shade = (at, tip) => { const h = clamp((at[1] - lo) / (hi - lo)), e = lerp(1, dark, smooth(0.02, 0.62, inside(at))) * lerp(0.66, 1.06, h) * (level === 2 ? 0.8 + 0.2 * tip : 0.92) * v; return [c0[0] * e * (1 + hue), c0[1] * e, c0[2] * e * (1 - hue)]; };
      m.card(p, d, face, len, len * (o.wide ?? 0.95), level === 2 ? o.cell : o.far || o.cell, n, shade, { flip: a() < 0.5, flat: 0.3, droop: o.droop, thin: o.thin });
    }
  });
  return nodes;
}
/** Branches: the trunk splits into limbs, each limb runs to a lobe and sends twigs to where the leaves grow. */
function limbs(m, level, from, lobes, nodes, o) {
  const tint = rgb(o.tint), seg = level === 2 ? 6 : 3;
  lobes.forEach((b, i) => {
    if (!level && i % 3) return; const start = from[i % from.length], to = [b[0], b[1] - b[4] * 0.25, b[2]], L = Math.hypot(...sub(to, start)); if (L < 0.4) return;
    m.wood(curve(start, to, [0, -L * (o.sag ?? 0.08), 0], Math.min(o.r, start[3] * 0.8), o.r * 0.32, level === 2 ? 3 : 2), o.bark, tint, seg);
    if (level === 2) for (const q of nodes.filter((n, k) => n.b === b && k % (o.twigs ?? 2) === 0)) m.wood(curve(to, q.p, [0, 0, 0], o.r * 0.3, o.r * 0.1, 1), o.bark, tint, 3);
  });
}
const trunk = (m, level, pts, o) => { if (level < 2) pts = pts.filter((_, i) => i === 0 || i === pts.length - 1 || i % 2 === 0); m.wood(pts, o.bark, rgb(o.tint), level === 2 ? o.seg ?? 9 : level ? 5 : 3, o.tile); };
/** A trunk that leans and wanders, thick at the foot. */
const stem = (r, H, r0, r1, lean = 0.3, n = 6) => { const a = r() * TAU, b = r() * TAU; return Array.from({ length: n + 1 }, (_, i) => { const t = i / n, w = lean * t; return [Math.cos(a) * w + Math.sin(t * 5 + b) * lean * 0.2 * t, -0.7 + t * (H + 0.7), Math.sin(a) * w + Math.cos(t * 4 + b) * lean * 0.2 * t, lerp(r0, r1, Math.pow(t, 0.75)) * (1 + 0.55 * Math.exp(-t * 14))]; }); };
const at = (pts, t) => { const f = clamp(t) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f)); return pts[i].map((v, k) => lerp(v, pts[i + 1][k], f - i)); };
const ring = (r, n, dist, y, rad, flat, jit = 0.25) => Array.from({ length: n }, (_, i) => { const a = (i + r() * 0.7) * TAU / n, d = dist * (1 - jit + r() * jit * 2), s = rad * (0.8 + r() * 0.45); return [Math.cos(a) * d, y + (r() - 0.5) * rad * 1.1, Math.sin(a) * d, s, s * flat]; });

export const TREES = {
  cherry(m, r, level) { // low and wide, with limbs that fork near the ground
    const H = 1.9 + r() * 0.5, t = stem(r, H, 0.3, 0.22, 0.25), top = at(t, 1), lobes = [...ring(r, 6, 2.5, H + 1.75, 1.35, 0.7), ...ring(r, 3, 1, H + 2.9, 1.45, 0.72), ...ring(r, 2, 3.4, H + 1.1, 0.95, 0.68)];
    trunk(m, level, t, { bark: BARK.grey, tint: '#6b5250' }); const n = crown(m, r, level, lobes, { nodes: 118, each: 6, size: 0.92, cell: 'blossom', gain: 1.12, tints: ['#fff4f6', '#ffdbe4', '#ffffff'], odd: 0.3, dark: 0.66, under: -0.75, loose: 1.1, lift: 0 }); limbs(m, level, [at(t, 0.8), top, at(t, 0.9)], lobes, n, { bark: BARK.grey, tint: '#5e4646', r: 0.15, twigs: 2 });
  },
  broad(m, r, level, o = {}) {
    const H = (o.h ?? 3.6) + r() * 1.4, t = stem(r, H, 0.3, 0.17, 0.5), top = at(t, 1), w = o.w ?? 1, lobes = [...ring(r, 5, 1.9 * w, H + 0.7, 1.55 * w, 0.82), ...ring(r, 4, 1.25 * w, H + 2.4, 1.5 * w, 0.85), [0, H + 3.7 * (o.tall ?? 1), 0, 1.35 * w, 1.15 * w]];
    trunk(m, level, t, { bark: BARK.grey, tint: o.wood || '#8a8078' }); const n = crown(m, r, level, lobes, { nodes: 128, each: 6, size: 1.02 * w, cell: o.cell || 'broad', far: o.far || o.cell || 'broad', tints: o.tints || ['#a9b58c', '#dce2a6', '#f0dc98'], odd: o.odd ?? 0.12, ...o.leaf }); limbs(m, level, [at(t, 0.7), at(t, 0.85), top], lobes, n, { bark: BARK.grey, tint: o.wood || '#8a8078', r: 0.12 });
  },
  jungle(m, r, level) { // a bare pole up to the light, then a wide head
    const H = 6.5 + r() * 2.5, t = stem(r, H, 0.32, 0.17, 0.9), top = at(t, 1), lobes = ring(r, 7, 2.3, H + 0.9, 1.6, 0.6).concat(ring(r, 3, 0.9, H + 2.1, 1.6, 0.6)).map(b => [b[0] + top[0], b[1], b[2] + top[2], b[3], b[4]]);
    trunk(m, level, t, { bark: BARK.pale, tint: '#a59c86' }); const n = crown(m, r, level, lobes, { nodes: 122, each: 6, size: 1.2, cell: 'jungle', tints: ['#a2b094', '#d2dca4', '#f0eaa0'], odd: 0.1, dark: 0.26 }); limbs(m, level, [at(t, 0.8), at(t, 0.9), top], lobes, n, { bark: BARK.pale, tint: '#8f8872', r: 0.12 });
    if (level === 2) for (let i = 0; i < 5; i++) { const q = n[(r() * n.length) | 0].p, L = 2 + r() * (H - 3); m.wood(curve(q, [q[0] + 0.3, q[1] - L, q[2]], [0.15, 0, 0.1], 0.03, 0.02, 3), BARK.grey, rgb('#5d6a3a'), 3); }
  },
  kapok(m, r, level) { // the giants: a pale column on fins with a flat crown over everything else
    const H = 19 + r() * 5, t = stem(r, H, 0.95, 0.5, 0.8, 8), top = at(t, 1), lobes = ring(r, 9, 7.2, H + 1.2, 3.3, 0.4).concat(ring(r, 5, 3, H + 2.6, 3.4, 0.4)).map(b => [b[0] + top[0], b[1], b[2] + top[2], b[3], b[4]]);
    trunk(m, level, t, { bark: BARK.pale, tint: '#c2bba6', seg: 10, tile: 0.08 }); const c = rgb('#a8a18c').map((v, i) => v / MEAN[3][i]);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + r() * 0.5, x = Math.sin(a), z = Math.cos(a), w = 2.4 + r() * 1.4, h = 3.4 + r() * 2.4; if (level === 2 || (level && i % 2)) for (const s of [-1, 1]) { const q = 0.12 * s, n = [z * s, 0.1, -x * s], v = [[0.35, h], [0.95, h * 0.34], [w, -0.8], [0.3, -0.8]].map(([d, y]) => m.v([x * d + z * q, y, z * d - x * q], n, 0.94 + 0.05 * d / w, y * 0.1, c)); m.I.push(v[0], v[1], v[3], v[1], v[2], v[3]); } }
    const n = crown(m, r, level, lobes, { nodes: 124, each: 6, size: 2.5, cell: 'jungle', tints: ['#a8b490', '#dce2a0', '#f0ecae'], odd: 0.1, dark: 0.3, under: -0.4, grow: 1.7 }); limbs(m, level, [at(t, 0.86), at(t, 0.93), top], lobes, n, { bark: BARK.pale, tint: '#b2aa94', r: 0.34, sag: 0.14, twigs: 3 });
    if (level === 2) for (let i = 0; i < 9; i++) { const q = n[(r() * n.length) | 0].p, L = 5 + r() * 10; m.wood(curve(q, [q[0] + 0.5, q[1] - L, q[2]], [0.3, 0, 0.3], 0.05, 0.03, 3), BARK.grey, rgb('#5d6a3a'), 3); }
  },
  birch(m, r, level) { // white stems are the first thing a headlight finds
    const H = 8 + r() * 2.5, stems = [stem(r, H, 0.15, 0.035, 0.9, 7)]; if (r() < 0.7) { const a = r() * TAU, k = 0.8, s = stem(r, H * k, 0.12, 0.03, 1.4, 7); stems.push(s.map((p, i) => [p[0] + Math.cos(a) * (0.25 + i * 0.12), p[1], p[2] + Math.sin(a) * (0.25 + i * 0.12), p[3]])); }
    const lobes = []; for (const s of stems) for (let i = 0; i < 6; i++) { const q = at(s, 0.42 + i * 0.11), a = r() * TAU, d = 0.75 * (1.15 - i * 0.14); lobes.push([q[0] + Math.cos(a) * d, q[1], q[2] + Math.sin(a) * d, 0.95 - i * 0.07, 0.85]); }
    for (const s of stems) trunk(m, level, s, { bark: BARK.birch, tint: '#ffffff', seg: 7, tile: 0.16 });
    const n = crown(m, r, level, lobes, { nodes: 124, each: 5, size: 0.62, cell: 'broad', tints: ['#d8b878', '#ffdc90', '#e0a468'], odd: 0.2, dark: 0.55, droop: 0.3, lift: -0.25, loose: 1.1 }); limbs(m, level, stems.flatMap(s => [0.45, 0.55, 0.65, 0.75].map(k => at(s, k))), lobes, n, { bark: BARK.birch, tint: '#8a8078', r: 0.045, twigs: 3, sag: -0.05 });
  },
  pine(m, r, level) { // umbrella pine
    const H = 7.6 + r() * 1.8, t = stem(r, H, 0.34, 0.2, 1.3, 7), top = at(t, 1), lobes = ring(r, 8, 2.7, H + 0.7, 1.4, 0.56, 0.16).concat(ring(r, 5, 1.15, H + 1.25, 1.6, 0.6)).map(b => [b[0] + top[0], b[1], b[2] + top[2], b[3], b[4]]);
    trunk(m, level, t, { bark: BARK.brown, tint: '#80685a', tile: 0.1 }); const n = crown(m, r, level, lobes, { nodes: 230, each: 5, size: 0.74, cell: 'pine', tints: ['#a4b48a', '#d8dea8', '#d0c890'], odd: 0.06, dark: 0.42, under: -0.45, lift: 0.7, loose: 0.9, grow: 1.6 }); limbs(m, level, [at(t, 0.74), at(t, 0.84), at(t, 0.94)], lobes, n, { bark: BARK.brown, tint: '#6e5a4e', r: 0.12, sag: 0.1, twigs: 4 });
  },
  cypress(m, r, level) { // a flame: sprays all point up, around a dark heart
    const H = 9.5 + r() * 2.5, w = 0.95 + r() * 0.2, wide = t => w * Math.pow(Math.sin(Math.PI * (0.13 + 0.87 * t)), 0.8) * (1 + 0.1 * Math.sin(t * 19)), c = ['#a8ac7c', '#dedcae'].map(t => mul(rgb(t), 2.3)), core = rgb('#39431f'), N = level === 2 ? 760 : level ? 130 : 44, a0 = r() * TAU, k0 = r();
    m.wood([[0, -0.6, 0, 0.2], [0, 1, 0, 0.16]], BARK.grey, rgb('#8a7060'), 5); const rows = level === 2 ? 9 : 5, seg = level === 2 ? 8 : 5; m.wood(Array.from({ length: rows + 1 }, (_, i) => { const t = i / rows; return [0, 0.5 + t * (H - 0.9), 0, wide(t) * 0.6 + 0.01]; }), BARK.grey, core, seg);
    for (let i = 0; i < N; i++) { const t = (i + 0.5) / N, a = a0 + i * 2.399963, e = [Math.cos(a), 0, Math.sin(a)], q = wide(t), y = 0.35 + t * (H - 0.75), s = (level === 2 ? 0.78 : level ? 1.55 : 2.4) * lerp(1, 0.75, t), v = 0.72 + r() * 0.42, tone = r(), lump = 0.86 + 0.22 * Math.sin(a * 3 + y * 1.4 + k0 * 9) * Math.sin(y * 2.1); const col = mix(c[0], c[1], clamp(tone * 0.7 + 0.2 * t)); // lumps catch the sun, gaps stay dark
      m.card([e[0] * q * 0.72 * lump, y - s * 0.3, e[2] * q * 0.72 * lump], norm([e[0] * 0.3 + (r() - 0.5) * 0.3, 1, e[2] * 0.3 + (r() - 0.5) * 0.3]), add(e, [(r() - 0.5) * 0.9, 0, (r() - 0.5) * 0.9]), s, s * 0.8, 'cypress', norm([e[0], 0.25, e[2]]), (p, k) => mul(col, v * lerp(0.42, 1.05, k) * lerp(0.6, 1, smooth(0.8, 1.05, lump)) * lerp(0.75, 1.05, t)), { flip: r() < 0.5, flutter: 0.4, thin: 0.5 }); }
  },
  spruce(m, r, level, { snow, bare = 0.08, h = 10, slim = 1, tints } = {}) {
    const H = h + r() * h * 0.35, tiers = level === 2 ? 23 : level ? 18 : 7, cell = snow ? 'snow' : 'spruce', W = (2.35 + r() * 0.4) * slim, tint = (snow ? ['#e4eaf2', '#ffffff'] : tints || ['#a4b4a4', '#d8e2c8']).map(t => mul(rgb(t), snow ? 1 : 2.2)), lean = r() * 0.2;
    m.wood([[0, -0.7, 0, 0.26], [0, H * 0.45, 0, 0.15], [lean, H * 0.97, 0, 0.02]], BARK.grey, rgb(bare > 0.2 ? '#6a4c3c' : '#6e6058'), level === 2 ? 7 : 4);
    if (level) m.wood(Array.from({ length: 5 }, (_, i) => { const t = i / 4; return [lean * t, bare * H + 0.5 + t * (H * (1 - bare) - 0.9), 0, W * 0.3 * Math.pow(1 - t, 0.8) + 0.01]; }), BARK.grey, rgb(snow ? '#33454e' : '#26352a'), 5);
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y = bare * H + t * (H * (1 - bare) - 0.2), len = W * Math.pow(1 - t, 0.78) + 0.32, n = level === 2 ? Math.round(lerp(9, 4, t)) : level ? 5 : 4;
      for (let k = 0; k < n; k++) { const a = (k + (i % 2) * 0.5) * TAU / n + i * 0.7 + (r() - 0.5) * 0.4, L = len * (0.62 + r() * 0.62), v = 0.68 + r() * 0.42, col = mix(tint[0], tint[1], r()), rise = lerp(0.12, 0.75, t);
        m.blade([lean * t, y + (r() - 0.5) * 0.62, 0], a, L, rise, lerp(0.62, 0.5, t), L * (level === 2 ? 1.05 : level ? 1.35 : 1.6), 0.5, cell, level === 2 ? 3 : 1, (p, q) => mul(col, v * lerp(snow ? 0.5 : 0.3, snow ? 1.25 : 1.05, smooth(0, snow ? 0.6 : 0.85, q)) * lerp(0.8, 1.05, t)), { lift: snow ? 1.1 : 0.5, thin: 0.25, roll: Math.sin(a * 7 + i * 3) * 0.45 }); }
    }
    m.card([lean, H - 0.9, 0], [0, 1, 0], [0, 0, 1], 1.1, 0.5, cell, [0, 1, 0], () => tint[1]); if (level) m.card([lean, H - 0.9, 0], [0, 1, 0], [1, 0, 0], 1.1, 0.5, cell, [0, 1, 0], () => tint[1]);
  },
  /** Bare trees of the fen: limbs fork again and again into a haze of fine twigs. */
  snag(m, r, level) {
    const H = 2 + r() * 0.8, c = rgb('#9a8f82'), t = stem(r, H, 0.24, 0.15, 0.4, 4), tips = []; trunk(m, level, t, { bark: BARK.grey, tint: '#9a8f82', seg: 8 });
    const grow = (p, d, L, w, depth) => { const q = add(p, d, L), draw = level === 2 ? depth > 0 || w > 0.02 : depth > 1; if (draw) m.wood(curve(p, q, [0, 0.07 * L, 0], w, w * 0.62, depth > 1 && level === 2 ? 3 : 1), BARK.grey, c, depth > 1 && level === 2 ? 5 : 3); if (!depth) return tips.push([q, d]); const n = depth > 1 ? 3 : 2, a0 = r() * TAU, s = norm(cross(d, [0.3, 0.1, 0.9])), b = cross(d, s); for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + (r() - 0.5) * 0.8, e = norm(add(add(add(d, s, Math.cos(a) * 0.62), b, Math.sin(a) * 0.62), [0, 1, 0], 0.16)); grow(q, e, L * (0.66 + r() * 0.2), w * 0.62, depth - 1); } };
    const top = at(t, 1); for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + r() * 0.7; grow(top, norm([Math.cos(a) * 0.62, 0.9, Math.sin(a) * 0.62]), 1.5 + r() * 0.5, 0.11, 3); }
    tips.forEach(([p, d], i) => { const f = ball(r), v = 0.75 + r() * 0.4, k = r(); if (level < 2 && i % (level ? 2 : 6)) return; for (const e of level === 2 ? [0, 1] : [0]) { const L = (level === 2 ? 1.7 : level ? 2.3 : 3.2) * (0.8 + k * 0.4); m.card(add(p, d, -0.35 * L), d, e ? cross(d, f) : f, L, L, 'twig', norm(add(d, [0, 0.4, 0])), () => mul(c, v * 2.1), { flutter: 0.3, thin: 0.12 }); } });
  },
  bamboo(m, r, level) { // a clump of jointed canes that lean out and hang their heads
    const n = 13, cane = ['#7f9440', '#a8ac58', '#8fa04a'].map(rgb), leaf = ['#c4cc90', '#f0f0b4'].map(t => mul(rgb(t), 1.25));
    for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), k = Math.sqrt((i + 0.5) / n), H = 8 + r() * 4, out = 0.6 + r() * 2.2, x = Math.cos(a) * k * 0.8, z = Math.sin(a) * k * 0.8, col = cane[(r() * 3) | 0], seeds = [r(), r(), r(), r(), r(), r(), r(), r(), r(), r()], at2 = t => [x + Math.cos(a) * out * t * t * t, -0.3 + H * (t - 0.12 * t * t * t), z + Math.sin(a) * out * t * t * t]; if (!level && i % 3) continue;
      const N = level === 2 ? 6 : 2; m.wood(Array.from({ length: N + 1 }, (_, j) => [...at2(j / N), lerp(0.055, 0.015, j / N)]), BARK.pale, col, level === 2 ? 5 : 3, 0.4);
      const L = level === 2 ? 10 : level ? 5 : 3; for (let j = 0; j < L; j++) { const q = seeds[j], t = 0.42 + 0.57 * (j + q) / L, b = q * 40 + j * 2.1, p = at2(t), s = (level === 2 ? 1.05 : level ? 1.7 : 2.6) * (0.7 + q * 0.5), v = 0.6 + 0.5 * t; for (const e of level === 2 ? [0, 2.4, 4.4] : [0]) m.card(p, norm([Math.cos(b + e), 0.1 - q * 0.5, Math.sin(b + e)]), [0.2, 1, 0.3 * Math.cos(e)], s, s * 0.8, 'jungle', norm([Math.cos(b + e), 0.6, Math.sin(b + e)]), (_, h) => mul(mix(leaf[0], leaf[1], q), v * lerp(0.55, 1.05, h)), { droop: 0.35, parts: level === 2 ? 2 : 1 }); } }
  },
  palm(m, r, level, o = {}) {
    const H = (o.h ?? 5.5) + r() * (o.more ?? 3.5), a0 = r() * TAU, L = 1 + r() * 1.6, X = Math.cos(a0) * L, Z = Math.sin(a0) * L, n = 9, t = Array.from({ length: n }, (_, i) => { const k = i / (n - 1), b = k * k; return [X * b, -0.6 + k * (H + 0.6), Z * b, lerp(0.17, 0.105, k) * (1 + 0.7 * Math.exp(-k * 12)) * (i % 2 ? 1.05 : 0.97)]; });
    trunk(m, level, t, { bark: BARK.pale, tint: '#b8aa92', seg: 7, tile: 0.35 }); const N = level === 2 ? 25 : level ? 14 : 9, green = ['#b0b880', '#e6eaa8'].map(t => mul(rgb(t), 1.4)), dry = mul(rgb('#d0a878'), 1.5), top = [X, H, Z];
    for (let i = 0; i < N; i++) { const k = i / N, dead = k < 0.1, a = i * 2.399963 + r() * 0.3, len = (o.frond ?? 3.1) * (0.85 + r() * 0.3) * (dead ? 0.8 : 1), v = 0.75 + r() * 0.35, col = dead ? dry : mix(green[0], green[1], clamp(k + r() * 0.3)); m.blade(add(top, [0, 0.12 * k, 0]), a, len, dead ? -0.6 : lerp(0.05, 1.25, Math.pow(k, 1.2)), lerp(0.85, 0.72, k), len * (level === 2 ? 0.42 : 0.5), 0.55, 'frond', level === 2 ? 6 : level ? 3 : 2, (p, q) => mul(col, v * lerp(0.4, 1.05, smooth(0, 0.4, q))), { roll: (r() - 0.5) * 0.7 }); }
    if (o.nuts && level === 2) for (let i = 0; i < 6; i++) { const a = i * 1.05; m.core([X + Math.cos(a) * 0.2, H - 0.14, Z + Math.sin(a) * 0.2], 0.12, 0.15, 0.12, rgb('#7c8a3a'), 5); }
  },
  banana(m, r, level) {
    const n = level === 2 ? 10 : level ? 7 : 5, H = 0.9 + r() * 0.7, c = ['#cdd2a0', '#f6f8c8'].map(t => mul(rgb(t), 0.95)); m.wood([[0, -0.4, 0, 0.13], [0, H * 0.6, 0, 0.11], [0.03, H, 0, 0.07]], BARK.pale, rgb('#a6b070'), level === 2 ? 7 : 3);
    for (let i = 0; i < n; i++) { const k = i / n, len = 1.7 + r() * 0.9, v = 0.78 + r() * 0.32, col = mix(c[0], c[1], r()); m.blade([0, H * (0.72 + 0.3 * k), 0], i * 2.4 + r() * 0.5, len, lerp(0.55, 1.7, k), lerp(0.75, 1.15, k), len * 0.36, 0.32, 'banana', level === 2 ? 6 : 3, (p, q) => mul(col, v * lerp(0.45, 1.05, smooth(0, 0.5, q))), { roll: (r() - 0.5) * 0.9 }); }
  },
  fern(m, r, level) {
    const tree = r() < 0.5, H = tree ? 1.9 + r() * 0.8 : 0.05, n = level === 2 ? 24 : level ? 12 : 7, c = ['#c4d0a0', '#f2f6c4'].map(t => mul(rgb(t), 1.35)); if (tree) m.wood([[0, -0.4, 0, 0.11], [0.05, H * 0.5, 0, 0.08], [0, H, 0, 0.07]], BARK.grey, rgb('#5a4636'), level === 2 ? 6 : 3);
    for (let i = 0; i < n; i++) { const k = i / n, len = 1.35 + r() * 0.6, v = 0.75 + r() * 0.4, col = mix(c[0], c[1], r()); m.blade([0, H, 0], i * 2.4 + r() * 0.4, len, lerp(0.55, 1.7, k), lerp(0.85, 1.1, k), len * 0.5, 0.25, 'fern', level === 2 ? 5 : 2, (p, q) => mul(col, v * lerp(0.35, 1.05, smooth(0, 0.45, q))), { roll: (r() - 0.5) * 0.6 }); }
  },
  /** Shrubs of every kind: what they carry is in `o`. */
  bush(m, r, level, o = {}) {
    const lobes = [[0, 0.42, 0, 0.78, 0.6], ...ring(r, 4, 0.62, 0.34, 0.55, 0.85)];
    const n = crown(m, r, level, lobes, { nodes: 60, each: 5, size: 0.52, cell: o.cell || 'broad', far: o.far, tints: o.tints || ['#a8b08a', '#dfe2aa', '#ffffff'], odd: 0, under: -0.3, dark: 0.42, lift: 0.4, skip: 3, fill: o.dense, ...o.leaf });
    if (level === 2) for (let i = 0; i < n.length; i += 5) m.wood(curve([0, -0.1, 0], n[i].p, [0, 0.05, 0], 0.03, 0.01, 2), BARK.grey, rgb('#7a6450'), 3);
    if (o.flower) { const f = o.flower, col = f.tints.map(rgb), N = level === 2 ? f.count : level ? f.count / 4 | 0 : 0; for (let i = 0; i < N; i++) { const q = n[(r() * n.length) | 0], d = norm(add(q.d, ball(r), 0.5)), s = f.size * (0.7 + r() * 0.6) * (level === 2 ? 1 : 2), v = 0.8 + r() * 0.3, k = mul(col[(r() * col.length) | 0], v), p = add(q.p, d, 0.3 + r() * 0.12), up = norm(cross(d, ball(r))); m.card(add(p, up, -s * 0.5), up, d, s, s, f.cell, norm(add(d, [0, 0.4, 0])), () => k, { root: 0 }); } }
  },
  scrub(m, r, level, o = {}) { // creosote and sage: thin upright stems with sky between them
    const n = level === 2 ? 46 : level ? 16 : 8, c = (o.tints || ['#c0b890', '#ece4b8']).map(t => mul(rgb(t), 1.9)); for (let i = 0; i < n; i++) { const a = i * 2.4 + r(), k = Math.sqrt((i + 0.5) / n), d = norm([Math.cos(a) * k * 0.9, 1.1, Math.sin(a) * k * 0.9]), s = (level === 2 ? 0.85 : 1.1) * (0.75 + r() * 0.5), v = 0.75 + r() * 0.4, col = mix(c[0], c[1], r()); m.card([Math.cos(a) * k * 0.3, -0.06, Math.sin(a) * k * 0.3], d, [Math.cos(a + r() * 2), 0.2, Math.sin(a + r() * 2)], s, s * 0.62, 'sprig', norm([Math.cos(a) * k, 0.8, Math.sin(a) * k]), (p, q) => mul(col, v * lerp(0.4, 1.05, q)), { flip: r() < 0.5, flutter: 0.5, thin: 0.6 }); }
  },
  saguaro(m, r, level) {
    const H = 5.5 + r() * 3, c = rgb('#6f8650').map((v, i) => v / MEAN[3][i]), ribs = level === 2 ? 14 : 5, pale = rgb('#aeba84').map((v, i) => v / MEAN[3][i]);
    const tube = (pts, rad) => { const step = level === 2 ? 2 : 1, n = ribs * step, P = []; pts.forEach((p, i) => P.push([...p, rad * (0.9 + 0.1 * Math.sin(i * 1.7))])); const top = P.at(-1), d = norm(sub(P.at(-1), P.at(-2))); for (const a of [35, 65, 88]) P.push([...add(top, d, rad * Math.sin(a * Math.PI / 180)), rad * Math.cos(a * Math.PI / 180)]); let prev = null, side = null;
      P.forEach((p, i) => { const e = norm(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)])); side = norm(side ? add(side, e, -dot(side, e)) : cross(e, [0, 0, 1])); const b = cross(e, side), row = []; for (let k = 0; k <= n; k++) { const a = k / n * TAU, out = step === 1 || k % 2 === 0, q = add(mul(side, Math.cos(a)), b, Math.sin(a)), v = out ? 1 : 0.42; row.push(m.v(add(p, q, p[3] * (out ? 1 : 0.84)), q, 0.95 + 0.03 * (k % 2), i * 0.09, out ? mix(c, pale, 0.35) : mul(c, v))); } if (prev) for (let k = 0; k < n; k++) m.I.push(prev[k], prev[k + 1], row[k], row[k], prev[k + 1], row[k + 1]); prev = row; }); };
    const N = level === 2 ? 5 : 2; tube(Array.from({ length: N + 1 }, (_, i) => [0, -0.5 + (H + 0.5) * i / N, 0]), 0.33); const arms = 1 + (r() * 3.4 | 0), a0 = r() * TAU;
    for (let i = 0; i < arms; i++) { const a = a0 + i * 2.4 + r() * 0.5, y = H * (0.36 + r() * 0.24), u = 1 + r() * 1.8, x = Math.cos(a), z = Math.sin(a), q = 0.85 + r() * 0.3; tube(level === 2 ? [[0, y, 0], [x * 0.5 * q, y + 0.04, z * 0.5 * q], [x * 0.86 * q, y + 0.22, z * 0.86 * q], [x * q, y + 0.62, z * q], [x * q * 1.02, y + 0.6 + u * 0.5, z * q * 1.02], [x * q, y + 0.6 + u, z * q]] : [[0, y, 0], [x * 0.86 * q, y + 0.2, z * 0.86 * q], [x * q, y + 0.6 + u, z * q]], 0.21); }
  },
};
/** `kind` built three times from the same seed: [cheap, middle, full]. */
export const buildTree = (kind, seed, o) => [0, 1, 2].map(level => { const m = new Mesh(); TREES[kind](m, rng(seed), level, o); return m.done(); });

/** A boulder: a ball cut by a few flat planes and roughened. */
export function boulder(noise, seed, detail) {
  const r = rng(seed), cuts = Array.from({ length: 11 }, () => [ball(r), 0.5 + r() * 0.34]), g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) { let p = [P.getX(i), P.getY(i), P.getZ(i)]; const n = p; for (const [d, h] of cuts) { const k = dot(p, d) - h; if (k > 0) p = add(p, d, -k * 0.92); } p = mul(p, 1 + 0.1 * noise(n[0] * 2.3 + n[1] * 1.7 + seed, n[2] * 2.3 - n[1]) + 0.05 * noise(n[0] * 6 + n[1] * 3, n[2] * 6 + n[1] * 5)); P.setXYZ(i, p[0] * 1.45, p[1] * 1.05, p[2] * 1.2); }
  const w = mergeVertices(g.deleteAttribute('normal').deleteAttribute('uv'), 1e-3); w.computeVertexNormals(); w.computeBoundingBox(); w.computeBoundingSphere(); return w;
}
