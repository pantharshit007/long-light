import * as THREE from 'three';
import { clamp } from './util.js';

/* A small sheet-metal kit for building cars. A `Skin` is a loose pile of triangles. Shapes are cut out of a skin with a
   signed distance function (negative inside), which splits every triangle on the line, so an opening keeps its true
   outline however coarse the sheet is, and the shading around it does not change. The cut edge can then be folded inwards
   with a rolled lip, the way a pressed panel is. */

const key = (x, y, z) => Math.round(x * 5e3) * 73856093 ^ Math.round(y * 5e3) * 19349663 ^ Math.round(z * 5e3) * 83492791;
const norm = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** `v` holds 8 numbers per corner: position, normal and two free coordinates that say where on the sheet it is. */
export class Skin {
  constructor(v = []) { this.v = v; }
  get tris() { return this.v.length / 24; }
  corner(i) { return this.v.slice(i * 8, i * 8 + 8); }
  add(...skins) { for (const s of skins) for (let i = 0; i < s.v.length; i++) this.v.push(s.v[i]); return this; }
  tri(a, b, c) { for (const p of [a, b, c]) for (let i = 0; i < 8; i++) this.v.push(p[i]); }
  /** The same skin on the other side of the car. */
  mirrored() { const o = [], v = this.v; for (let i = 0; i < v.length; i += 24) for (const k of [0, 16, 8]) o.push(-v[i + k], v[i + k + 1], v[i + k + 2], -v[i + k + 3], v[i + k + 4], v[i + k + 5], v[i + k + 6], v[i + k + 7]); return new Skin(o); }
  both() { return new Skin(this.v.slice()).add(this.mirrored()); }
  /** Push every corner along its own normal, or along `d` when given. */
  moved(depth, d) { const v = this.v.slice(); for (let i = 0; i < v.length; i += 8) for (let k = 0; k < 3; k++) v[i + k] += depth * (d ? d[k] : -v[i + 3 + k]); return new Skin(v); }
  keep(fn) { const o = []; for (let i = 0; i < this.v.length; i += 24) if (fn((this.v[i] + this.v[i + 8] + this.v[i + 16]) / 3, (this.v[i + 1] + this.v[i + 9] + this.v[i + 17]) / 3, (this.v[i + 2] + this.v[i + 10] + this.v[i + 18]) / 3)) for (let k = 0; k < 24; k++) o.push(this.v[i + k]); return new Skin(o); }
}

/** A sheet through rows of [x, y, z, s, t] points. The normals are averaged by area, so a tight pair of rows reads as a
    rolled crease and the wide panels beside it stay calm. `mid` says the first column lies on the centre line. */
export function sheet(rows, flip = false, mid = -1) {
  const n = rows[0].length, N = rows.map(r => r.map(() => [0, 0, 0])), at = new Map();
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) {
    const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j + 1], d = rows[i + 1][j];
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2], k = flip ? -1 : 1;
    const x = (uy * vz - uz * vy) * k, y = (uz * vx - ux * vz) * k, z = (ux * vy - uy * vx) * k;
    for (const [p, q] of [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]]) { const m = N[p][q]; m[0] += x; m[1] += y; m[2] += z; }
  }
  // Rows that meet in one point, such as the tip of a tail, share a normal.
  rows.forEach((r, i) => r.forEach((p, j) => { const k = key(p[0], p[1], p[2]), m = at.get(k), q = N[i][j]; if (m) { m[0] += q[0]; m[1] += q[1]; m[2] += q[2]; N[i][j] = m; } else at.set(k, q); }));
  const V = rows.map((r, i) => r.map((p, j) => { const m = N[i][j]; return [p[0], p[1], p[2], ...norm(Math.abs(p[0]) < 1e-5 && mid >= 0 ? 0 : m[0], m[1], m[2]), p[3] ?? 0, p[4] ?? 0]; }));
  const s = new Skin(), put = (a, b, c) => { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-8) flip ? s.tri(a, c, b) : s.tri(a, b, c); };
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = V[i][j], b = V[i][j + 1], c = V[i + 1][j + 1], d = V[i + 1][j]; put(a, b, c); put(a, c, d); }
  return s;
}

/** Split a skin along the zero line of `f(corner)`. Returns the part outside, the part inside and the `edge` between them,
    as [from, to] pairs with the inside on the left. */
export function cut(skin, f) {
  const out = new Skin(), inn = new Skin(), edge = [], mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  const cross = (a, b, fa, fb) => { let t = fa / (fa - fb), lo = 0, hi = 1, p = mix(a, b, t); for (let i = 0; i < 3; i++) { const g = f(p); if (Math.abs(g) < 2e-4) break; if (g < 0 === fa < 0) { lo = t; fa = g; } else { hi = t; fb = g; } t = lo + (hi - lo) * clamp(fa / (fa - fb), 0.05, 0.95); p = mix(a, b, t); } const l = Math.hypot(p[3], p[4], p[5]) || 1; p[3] /= l; p[4] /= l; p[5] /= l; return p; };
  const memo = new Map(), side = (a, b, fa, fb) => { const swap = a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]; return swap ? cross(b, a, fb, fa) : cross(a, b, fa, fb); }; // the same point from both sides
  for (let i = 0; i < skin.v.length / 8; i += 3) {
    const t = [skin.corner(i), skin.corner(i + 1), skin.corner(i + 2)], F = t.map(p => { const v = f(p); return v === 0 ? 1e-9 : v; }), m = F.filter(x => x < 0).length;
    if (!m) { out.tri(...t); continue; } if (m === 3) { inn.tri(...t); continue; }
    const k = F.findIndex(x => (m === 1 ? x < 0 : x > 0)), a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], fa = F[k], ab = side(a, b, fa, F[(k + 1) % 3]), ac = side(a, c, fa, F[(k + 2) % 3]);
    const one = m === 1 ? inn : out, two = m === 1 ? out : inn; one.tri(a, ab, ac); two.tri(ab, b, c); two.tri(ab, c, ac);
    if (Math.hypot(ab[0] - ac[0], ab[1] - ac[1], ab[2] - ac[2]) > 1e-5) edge.push(m === 1 ? [ab, ac] : [ac, ab]);
  }
  return { out, in: inn, edge };
}

/** For each corner of an edge: the direction, along the sheet, towards the inside. Neighbours agree on it. */
function inward(edge) {
  const at = new Map();
  for (const [a, b] of edge) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = a, l = [n[4] * d[2] - n[5] * d[1], n[5] * d[0] - n[3] * d[2], n[3] * d[1] - n[4] * d[0]]; for (const p of [a, b]) { const k = key(p[0], p[1], p[2]), m = at.get(k); if (m) for (let i = 0; i < 3; i++) m[i] += l[i]; else at.set(k, l.slice()); } }
  return p => norm(...at.get(key(p[0], p[1], p[2])));
}
/** Sweep a small section along an edge. The section is [along the sheet towards the inside, out from the sheet] pairs. `dir`
    replaces the way out, for openings that are pressed straight in. */
export function hem(edge, section, dir) {
  const l = inward(edge), s = new Skin(), ring = p => { const w = l(p), o = dir ? [-dir[0], -dir[1], -dir[2]] : [p[3], p[4], p[5]]; return section.map(([a, b, na, nb]) => [p[0] + w[0] * a + o[0] * b, p[1] + w[1] * a + o[1] * b, p[2] + w[2] * a + o[2] * b, ...norm(w[0] * na + o[0] * nb, w[1] * na + o[1] * nb, w[2] * na + o[2] * nb), p[6], p[7]]); };
  for (const [a, b] of edge) { const A = ring(a), B = ring(b); for (let i = 0; i < A.length - 1; i++) { s.tri(A[i], B[i], B[i + 1]); s.tri(A[i], B[i + 1], A[i + 1]); } }
  return s;
}
/** Draw the line `f` = 0 on a skin as a thin ribbon: the gap between two panels. */
export const ribbon = (skin, f, w = 0.0045) => hem(cut(skin, f).edge, [[-w, 0.001, 0, 1], [w, 0.001, 0, 1]]);
/** The section of a pressed opening: a rolled lip of radius `r`, then a wall `depth` deep. */
export const fold = (depth, r = 0.005) => [[0, 0, 0.3, 1], [r, -r * 0.8, 1, 0.45], [r, -depth, 1, 0]];

/** Turn a three.js geometry into a skin. */
export function skinOf(g) { if (g.index) g = g.toNonIndexed(); const P = g.attributes.position.array, N = g.attributes.normal.array, v = []; for (let i = 0; i < P.length; i += 3) v.push(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], 0, 0); return new Skin(v); }
/** A ribbon or bar along `path`, a list of { p, n } on a sheet: `h` tall, standing `d` proud of it. */
export function bar(path, h, d, taper = 0) {
  const n = path.length, rows = path.map(({ p, n: N }, i) => {
    const a = path[Math.max(0, i - 1)].p, b = path[Math.min(n - 1, i + 1)].p, T = norm(b[0] - a[0], b[1] - a[1], b[2] - a[2]), U = norm(N[1] * T[2] - N[2] * T[1], N[2] * T[0] - N[0] * T[2], N[0] * T[1] - N[1] * T[0]), k = h / 2 * (1 - taper * Math.abs(i / (n - 1) * 2 - 1)), c = Math.min(h, d) * 0.25;
    return [[-k, 0], [-k, d - c], [-k + c, d], [k - c, d], [k, d - c], [k, 0]].map(([u, o]) => [p[0] + U[0] * u + N[0] * o, p[1] + U[1] * u + N[1] * o, p[2] + U[2] * u + N[2] * o]);
  });
  const s = sheet(rows), mid = path[n >> 1]; let dot = 0; for (let i = 0; i < s.v.length; i += 8) dot += s.v[i + 3] * mid.n[0] + s.v[i + 4] * mid.n[1] + s.v[i + 5] * mid.n[2];
  if (dot < 0) return bar.flip(rows, path); caps(s, rows, path); return s;
}
function caps(s, rows, path) { for (const [r, o] of [[rows[0], path[1].p], [rows.at(-1), path.at(-2).p]]) { const n = norm(r[2][0] - o[0], r[2][1] - o[1], r[2][2] - o[2]); for (let k = 1; k < 5; k++) { const q = [r[0], r[k], r[k + 1]].map(p => [...p, ...n, 0, 0]), a = q[0], b = q[1], c = q[2]; const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); nx * n[0] + ny * n[1] + nz * n[2] > 0 ? s.tri(a, b, c) : s.tri(a, c, b); } } }
bar.flip = (rows, path) => { const s = sheet(rows, true); caps(s, rows, path); return s; };

/* ---------- distance helpers for the outlines ---------- */
export const sdBox = (x, y, w, h, r = 0) => { const a = Math.abs(x) - w + r, b = Math.abs(y) - h + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
/** A polygon with rounded corners. */
export function sdPoly(points, r = 0) {
  const n = points.length; let area = 0; points.forEach(([x, y], i) => { const [u, v] = points[(i + 1) % n]; area += x * v - u * y; }); const s = Math.sign(area);
  // Move each side in by r first, so the rounded shape keeps its size.
  const L = points.map(([x, y], i) => { const [u, v] = points[(i + 1) % n], l = Math.hypot(u - x, v - y), nx = -(v - y) / l * s, ny = (u - x) / l * s; return [nx, ny, x * nx + y * ny + r]; });
  const P = r ? L.map((b, i) => { const a = L[(i + n - 1) % n], d = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - b[2] * a[1]) / d, (a[0] * b[2] - b[0] * a[2]) / d]; }) : points;
  return (x, y) => { let d = 1e9, inside = false; for (let i = 0, j = n - 1; i < n; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t)); if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside; } return (inside ? -d : d) - r; };
}

/** Finished geometry from [skin, style] pairs. Colour holds the tint and `aM` roughness, metalness, open sky (baked
    occlusion) and which lamp it is. */
export function finish(list, ao, uv) {
  let n = 0; for (const [s] of list) n += s.v.length / 8; const P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), C = new Uint8Array(n * 4), M = new Uint8Array(n * 4), c = new THREE.Color(); let i = 0;
  for (const [s, o] of list) {
    c.set(o.c || '#fff'); const v = s.v, rough = (o.r ?? 0.5) * 255, metal = (o.m ?? 0) * 255, lamp = (o.lamp ?? 0) * 32;
    for (let k = 0; k < v.length; k += 8, i++) {
      P.set([v[k], v[k + 1], v[k + 2]], i * 3); N.set([v[k + 3], v[k + 4], v[k + 5]], i * 3); if (o.plate) { T[i * 2] = v[k + 6]; T[i * 2 + 1] = v[k + 7]; } else if (uv) { const q = (o.uv || uv)(v, k - k % 24); T[i * 2] = q(v[k], v[k + 1], v[k + 2], 0); T[i * 2 + 1] = q(v[k], v[k + 1], v[k + 2], 1); }
      C.set([Math.sqrt(c.r) * 255, Math.sqrt(c.g) * 255, Math.sqrt(c.b) * 255, o.c ? 0 : 255], i * 4); M.set([rough, metal, 255 * (o.open ?? ao(v[k], v[k + 1], v[k + 2], v[k + 3], v[k + 4], v[k + 5])), lamp], i * 4);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); if (uv) g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aM', new THREE.BufferAttribute(M, 4, true)); return g;
}
/** Several finished pieces as one. */
export const join = list => { const g = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv', 'aC', 'aM']) { const a = list.map(x => x.attributes[k]), out = new a[0].array.constructor(a.reduce((n, x) => n + x.array.length, 0)); let i = 0; for (const x of a) { out.set(x.array, i); i += x.array.length; } g.setAttribute(k, new THREE.BufferAttribute(out, a[0].itemSize, a[0].normalized)); } return g; };
/** Share corners that are the same, keeping the order of the triangles. */
export function weld(g) {
  const names = Object.keys(g.attributes), A = names.map(k => g.attributes[k]), n = A[0].count, D = A.map(a => a.array), W = A.map(a => a.itemSize), Q = D.map(d => (d instanceof Float32Array ? 4e3 : 1)), size = 1 << Math.ceil(Math.log2(n * 2)), table = new Int32Array(size).fill(-1), from = [], index = new Uint32Array(n);
  const same = (a, b) => { for (let k = 0; k < D.length; k++) for (let c = 0; c < W[k]; c++) if (Math.round(D[k][a * W[k] + c] * Q[k]) !== Math.round(D[k][b * W[k] + c] * Q[k])) return false; return true; };
  for (let i = 0; i < n; i++) { let h = 17; for (let k = 0; k < D.length; k++) for (let c = 0; c < W[k]; c++) h = Math.imul(h ^ Math.round(D[k][i * W[k] + c] * Q[k]), 0x5bd1e995) ^ h >>> 13; h &= size - 1; while (table[h] >= 0 && !same(from[table[h]], i)) h = h + 1 & size - 1; if (table[h] < 0) { table[h] = from.length; from.push(i); } index[i] = table[h]; }
  const o = new THREE.BufferGeometry(); names.forEach((k, m) => { const w = W[m], a = new D[m].constructor(from.length * w); from.forEach((v, i) => { for (let c = 0; c < w; c++) a[i * w + c] = D[m][v * w + c]; }); o.setAttribute(k, new THREE.BufferAttribute(a, w, A[m].normalized)); }); o.setIndex(new THREE.BufferAttribute(from.length < 65536 ? Uint16Array.from(index) : index, 1)); o.computeBoundingSphere(); return o;
}

/* ---------- what trim is made of: colour, roughness, metalness ---------- */
export const DARK = { c: '#0b0b0d', r: 0.62 }, GLOSS = { c: '#050506', r: 0.12 }, RUBBER = { c: '#0a0a0b', r: 0.85 }, CARBON = { c: '#0d0d10', r: 0.32 }, ALU = { c: '#b9bcc4', r: 0.3, m: 1 }, CHROME = { c: '#e6e7ea', r: 0.12, m: 1 }, PIT = { c: '#030304', r: 0.9 };
/** Which lamp a lit part belongs to, see the glass shader in car.js. */
export const LAMP = { head: 1, tail: 2, stop: 3, glow: 4, amber: 5 };
export const lit = (lamp, c = '#fff') => ({ c, r: 0.25, lamp, open: 1 });

