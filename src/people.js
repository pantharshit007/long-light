import * as THREE from 'three';
import { atmos, U } from './atmos.js';
import { clamp, lerp, merge, mod, paint, rng, smooth } from './util.js';

/* People, sculpted in code. A figure is a skeleton posed by saying where its hands and feet are, dressed in tubes that follow
   the bones. Every pose has the same points in the same order, so all poses live in one small texture, a crowd is a single
   draw call, and moving is a blend between two poses of the same person: hands apart and together, arm left and right. What
   someone wears is chosen per person: the points of a hat they do not have shrink to nothing. */

/* ---------- a little vector arithmetic on plain arrays ---------- */
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixv = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), square = (v, t) => unit(add(v, t, -dot(v, t))); // v made perpendicular to t
/** Turn a vector by [yaw, lean forward, lean to the left]. */
function turn([a, p, r], [x, y, z]) { const x1 = x * Math.cos(r) + y * Math.sin(r), y1 = y * Math.cos(r) - x * Math.sin(r), y2 = y1 * Math.cos(p) - z * Math.sin(p), z2 = y1 * Math.sin(p) + z * Math.cos(p); return [x1 * Math.cos(a) + z2 * Math.sin(a), y2, z2 * Math.cos(a) - x1 * Math.sin(a)]; }
/** The smallest turn that takes direction s to direction t, applied to v. */
function carry(v, s, t) { const c = cross(s, t), d = dot(s, t); if (d < -0.99) return v; const k = 1 / (1 + d), e = cross(c, v), f = cross(c, e); return add(add(v, e), f, k); }
/** Elbow or knee between two ends, bent towards `hint`. */
function bend(a, b, la, lb, hint) { let d = sub(b, a), l = len(d); const most = (la + lb) * 0.997; d = unit(d); if (l > most) { l = most; b = add(a, d, l); } const x = (l * l + la * la - lb * lb) / (2 * l), y = Math.sqrt(Math.max(0, la * la - x * x)); return [add(add(a, d, x), square(hint, d), y), b]; }

/* Which colour a point takes, and what it belongs to. Garments a person may or may not wear have a bit in their flags. */
const SKIN = 0, TOP = 1, SLEEVE = 2, THIGH = 3, SHIN = 4, HAIR = 5, SHOE = 6, EXTRA = 7, BLACK = 8, HAND = 9, FACE = 10, VISOR = 11, METAL = 12, WHITE = 13;
export const HAS = { hair: 1, long: 2, bun: 3, cap: 4, beanie: 5, sunhat: 6, collar: 7, skirt: 8, peaked: 9, helmet: 10, vest: 11, belt: 12, bareArms: 13, bareShins: 14, bareLegs: 15, beard: 16, gloves: 17, paleShoes: 18 };
const flags = (list, pattern = 0) => list.reduce((s, k) => s + 2 ** HAS[k], 0) + pattern * 2 ** 19;

/* The head, from under the chin to the crown: height, half width, front, back. */
const HEAD = [[-0.122, 0.030, 0.070, 0.012], [-0.104, 0.047, 0.086, 0.040], [-0.072, 0.058, 0.086, 0.068], [-0.044, 0.065, 0.087, 0.086], [-0.022, 0.069, 0.088, 0.093], [0.004, 0.071, 0.084, 0.098], [0.032, 0.073, 0.091, 0.102], [0.068, 0.070, 0.083, 0.098], [0.100, 0.053, 0.060, 0.076], [0.119, 0.027, 0.030, 0.042]];
function skull(y, s, c, grow = 0) {
  let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++; const a = HEAD[i], b = HEAD[i + 1], t = clamp((y - a[0]) / (b[0] - a[0])), w = lerp(a[1], b[1], t), f = lerp(a[2], b[2], t), k = lerp(a[3], b[3], t);
  return [(w + grow) * s, y, ((c > 0 ? f : k) + grow) * c];
}
const NOSE = { 2: 0.001, 3: 0.021, 4: 0.015, 5: 0.004 };
const FACE_AT = [0, 13, 33, 60, 92, 135, 180, 225, 268, 300, 327, 347].map(d => d * Math.PI / 180);

/** Builds one pose. Called again for every pose with the same `q` it lays the same points in the same order. */
class Clay {
  constructor(q, law) { this.q = q; this.law = law; this.P = []; this.index = []; this.kind = []; this.shape = []; this.local = []; this.weld = []; }
  point(p, kind, shape, local) { this.P.push(p[0], p[1], p[2]); this.kind.push(...kind); this.shape.push(...shape); this.local.push(...local); }
  /** Skin a row of rings. Each has a centre, two axes and its half sizes: sideways, front and back. */
  tube(rings, around, { part = SKIN, has = 0, ends = 0, weld = false, head = 0 } = {}) {
    if (!this.q) { const few = rings.filter(r => r.lo); if (few.length > 1) rings = few; }
    const A = Array.isArray(around) ? around : Array.from({ length: around }, (_, i) => i / around * Math.PI * 2), n = A.length, at = this.P.length / 3, last = this.last;
    for (const r of rings) {
      const e = 2 / (r.n || 2.2), fem = r.fem || 0, puff = r.puff || 0;
      A.forEach((a, i) => {
        const s0 = Math.sin(a), c0 = Math.cos(a), s = Math.sign(s0) * Math.abs(s0) ** e, c = Math.sign(c0) * Math.abs(c0) ** e, k = r.rough ? 1 + r.rough * (Math.sin(a * 3 + r.y * 57) * 0.6 + Math.sin(a * 2 - r.y * 91) * 0.4) : 1;
        const x = r.rx * s * k, z = (c > 0 ? r.f ?? r.rx : r.b ?? r.f ?? r.rx) * c * k, up = r.wave ? r.wave(a) : 0, w = r.h ? r.h(s0, c0, i) : null, o = w || [x, up, z];
        const p = add(add(add(r.c, r.x, o[0]), r.z, o[2]), r.t, o[1]);
        this.point(p, [r.part ?? part, has, r.cloth || 0, r.crease || 0], [fem + (r.bust || 0) * Math.max(c0, 0) ** 1.5 * (0.35 + Math.abs(s0) * 1.1), puff + (r.belly || 0) * Math.max(c0, 0), head], w ? o : [x, r.y || 0, z]);
      });
    }
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = at + j * n + i, b = at + j * n + (i + 1) % n; this.index.push(a, b, a + n, b, b + n, a + n); }
    const cap = (r, row, flip) => { const m = this.P.length / 3, o = r.h ? [0, r.top ?? HEAD[HEAD.length - 1][0] + 0.004, 0] : [0, 0, 0]; this.point(add(add(r.c, r.t, o[1] + (r.dome || 0)), r.z, o[2]), [r.part ?? part, has, r.cloth || 0, 0], [r.fem || 0, r.puff || 0, head], r.h ? o : [0, r.y || 0, 0]); for (let i = 0; i < n; i++) { const a = at + row * n + i, b = at + row * n + (i + 1) % n; this.index.push(...(flip ? [b, a, m] : [a, b, m])); } };
    if (ends & 1) cap(rings[0], 0, true); if (ends & 2) cap(rings[rings.length - 1], rings.length - 1, false);
    if (weld) for (let i = 0; i < n; i++) this.weld.push(last + i, at + i);
    this.last = at + (rings.length - 1) * n; return at;
  }
  box(c, X, Y, Z, hx, hy, hz, part, has = 0, shape = [0, 0, 0]) {
    for (const [a, b, d, u, v, w] of [[X, Y, Z, hx, hy, hz], [Y, Z, X, hy, hz, hx], [Z, X, Y, hz, hx, hy]]) for (const s of [1, -1]) {
      const at = this.P.length / 3; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.point(add(add(add(c, a, u * i * s), b, v * j), d, w * s), [part, has, 0, 0], shape, [u * i, v * j, w * s]); this.index.push(at, at + 1, at + 2, at, at + 2, at + 3);
    }
  }
}

/* ---------- the body ---------- */
/* Half width, front and back of the trunk at heights above the hips, in metres. */
const TRUNK = [[-0.055, 0.186, 0.124, 0.138], [0.03, 0.180, 0.124, 0.126], [0.115, 0.163, 0.116, 0.106], [0.20, 0.160, 0.115, 0.104], [0.29, 0.172, 0.122, 0.114], [0.365, 0.183, 0.124, 0.122], [0.43, 0.180, 0.112, 0.120], [0.478, 0.150, 0.088, 0.106], [0.520, 0.106, 0.068, 0.090], [0.543, 0.078, 0.064, 0.074]];
// How each of those grows with the build: a woman's shape all round and in front, a thick coat or a heavy body all round and in front.
const GROW = [[0.012, 0, 0.030, 0.05], [0.004, 0, 0.030, 0.075], [-0.016, 0, 0.030, 0.085], [-0.016, 0, 0.030, 0.07], [-0.012, 0.020, 0.026, 0.035], [-0.010, 0.034, 0.024, 0.012], [-0.006, 0.010, 0.022, 0], [-0.010, 0, 0.018, 0], [-0.010, 0, 0.012, 0], [-0.010, 0, 0.010, 0]];
function sculpt(q, law, pose) {
  const o = new Clay(q, law), hero = q > 1, X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const P = pose.hip || [0, 0.93, 0], pel = pose.pel || [0, 0, 0], che = pose.chest || [0, 0, 0], hd = pose.head || [0, 0, 0], prop = pose.prop;
  /** Centre and axes of the trunk a distance above the hips: the back bends evenly from pelvis to chest. */
  const spine = h => { let c = P, a = pel; const n = Math.max(1, Math.ceil(Math.abs(h) / 0.09)); for (let i = 0; i < n; i++) { const u = h * (i + 0.5) / n; a = mixv(pel, che, smooth(0.02, 0.36, u)); c = add(c, turn(a, Y), h / n); } a = mixv(pel, che, smooth(0.02, 0.36, h)); return { c, x: turn(a, X), t: turn(a, Y), z: turn(a, Z), y: h }; };
  const body = (h, grow = 0) => { let i = 0; while (i < TRUNK.length - 2 && TRUNK[i + 1][0] < h) i++; const a = TRUNK[i], b = TRUNK[i + 1], t = clamp((h - a[0]) / (b[0] - a[0])), g = mixv(GROW[i], GROW[i + 1], t); return { ...spine(h), rx: lerp(a[1], b[1], t) + grow, f: lerp(a[2], b[2], t) + grow, b: lerp(a[3], b[3], t) + grow, n: 2.5, fem: g[0], bust: g[1], puff: g[2], belly: g[3] }; };
  const bones = [], bone = (a, b, r) => bones.push([a, b, r]); // for the baked shade

  /* trousers from the crotch to the belt, and the shirt over them */
  const wide = [6, 14, 20][q], scoop = d => a => -d * Math.max(0, Math.cos(a)) ** 2; // a neckline sits lower in front
  o.tube([{ ...spine(-0.13), rx: 0.10, f: 0.075, b: 0.09, lo: 1 }, { ...spine(-0.085), rx: 0.150, f: 0.098, b: 0.120 }, { ...spine(-0.02), rx: 0.170, f: 0.108, b: 0.124, lo: 1, fem: 0.012 }, { ...spine(0.06), rx: 0.163, f: 0.106, b: 0.112, fem: 0.008, lo: 1 }], wide, { part: THIGH, ends: 1 });
  o.tube(TRUNK.map(([h], i) => ({ ...body(h), lo: [0, 2, 5, 7, 9].includes(i), rough: [0.03, 0.03, 0.035, 0.03, 0.015, 0, 0, 0, 0, 0][i], crease: [0.5, 0.8, 1, 0.9, 0.6, 0.45, 0.4, 0.2, 0, 0][i], wave: i > 7 ? scoop([0.012, 0.034][i - 8]) : null })), wide, { part: TOP });
  if (q) o.tube([{ ...body(0.537, 0.003), y: 0.553, wave: scoop(0.034) }, { ...body(0.543, 0.001), c: spine(0.550).c, y: 0.565, wave: scoop(0.034) }], wide, { part: TOP }); // the rib of the neckline
  bone(spine(0.02).c, spine(0.36).c, 0.115);

  /* neck and head */
  const neck = spine(0.545), hx = turn(hd, X), hy = turn(hd, Y), hz = turn(hd, Z), H = add(add(neck.c, turn(mixv(che, hd, 0.5), Y), 0.155), hz, 0.018), at = { c: H, x: hx, t: hy, z: hz };
  o.tube([{ ...spine(0.505), rx: 0.064, f: 0.054, b: 0.066, y: 0.505, lo: 1, fem: -0.008 }, { c: mixv(neck.c, H, 0.42), x: hx, t: hy, z: hz, rx: 0.056, f: 0.053, b: 0.058, y: 0.57, fem: -0.007 }, { c: add(add(H, hy, -0.065), hz, -0.022), x: hx, t: hy, z: hz, rx: 0.055, f: 0.052, b: 0.058, y: 0.63, lo: 1, fem: -0.006 }], [4, 8, 12][q], { part: SKIN });
  const looks = q ? FACE_AT : 6, rows = q ? HEAD.map((h, i) => i) : [0, 2, 6, 8];
  o.tube(rows.map(i => ({ ...at, lo: 1, y: HEAD[i][0], fem: i < 3 ? -0.005 : -0.002, h: (s, c, j) => { const p = skull(HEAD[i][0], s, c); if (q && NOSE[i]) { if (j === 0) p[2] += NOSE[i]; if (j === 1 || j === 11) { p[2] += NOSE[i] * 0.22; p[0] *= 0.82; } } if (q && i === 5 && (j === 2 || j === 10)) p[2] -= 0.007; if (q && i === 6 && (j === 1 || j === 2 || j === 10 || j === 11)) p[2] += 0.002; return p; } })), looks, { part: FACE, ends: 3, head: 1 });
  if (q) for (const s of [1, -1]) o.tube([[-0.030, 0.004, 0.006], [-0.016, 0.009, 0.013], [0.016, 0.012, 0.018], [0.032, 0.006, 0.010]].map(([y, a, b]) => ({ c: add(add(add(H, hx, s * 0.074), hy, y), hz, -0.012 - y * 0.15), x: hx, t: hy, z: hz, rx: a, f: b, b, y })), 5, { part: SKIN, head: 1, ends: 3 });
  bone(add(H, hy, -0.03), add(H, hy, 0.03), 0.082);

  /* what grows and sits on the head: shells over the skull that start at a line which differs front, side and back */
  const shell = (line, grow, rings, opt) => {
    const full = q ? rings : [0, 0.55, 0.9]; o.tube(full.map((u, k) => ({ ...at, lo: 1, y: u, top: opt.top ?? 0.139, h: (s, c) => { const low = line(s, c), y = lerp(low, opt.high ?? 0.119, u), g = typeof grow === 'function' ? grow(u, s, c, k) : grow, p = skull(Math.max(y, opt.fall ? -0.03 : -0.2), s, c, g); p[1] = y; if (y > 0.1) p[1] += g * 0.6; if (opt.shape) opt.shape(p, u, s, c); return p; } })), q ? FACE_AT : 5, { ...opt, ends: 2, head: 1 });
  };
  const brow = (front, side, back) => (s, c) => c > 0 ? lerp(side, front, smooth(0.15, 0.85, c)) : lerp(side, back, smooth(0, 0.7, -c));
  shell(brow(0.066, 0.004, -0.078), (u, s, c) => 0.005 + 0.013 * smooth(0, 0.4, u) + (c > 0.3 ? 0.006 * smooth(0.1, 0.5, u) : 0), [0, 0.2, 0.5, 0.78, 1], { part: HAIR, has: HAS.hair });
  shell((s, c) => c > 0.6 ? lerp(0.030, 0.076, smooth(0.6, 0.93, c)) : c > 0.1 ? lerp(-0.17, 0.030, smooth(0.1, 0.6, c)) : lerp(-0.17, -0.225, smooth(-0.1, -0.8, c)), (u, s, c) => 0.008 + 0.016 * smooth(0, 0.7, u) + 0.014 * smooth(0.55, 0.1, u) * (c < 0.5 ? 1 : 0) + 0.004 * Math.sin(Math.atan2(s, c) * 5), [0, 0.22, 0.46, 0.66, 0.84, 1], { part: HAIR, has: HAS.long, fall: 1, shape: (p, u, s, c) => { if (c < 0.2) p[2] -= 0.018 * smooth(0.55, 0, u); if (c > 0.05 && c < 0.95 && p[1] < 0.05) { p[2] -= 0.030 * smooth(0.06, -0.03, p[1]); p[0] += Math.sign(s) * 0.006; } } });
  if (q) o.tube([[0, 0.012], [0.02, 0.034], [0.05, 0.038], [0.078, 0.016]].map(([y, r]) => ({ c: add(add(H, hy, 0.02 + y * 0.6), hz, -0.103 - y * 0.62), x: hx, t: unit(add(hy, hz, -0.9)), z: unit(add(hz, hy, 0.9)), rx: r, f: r, b: r, y })), 6, { part: HAIR, has: HAS.bun, ends: 3, head: 1 });
  const brim = (line, out, droop, sides, has, part) => o.tube([[1, 0.004], [1, 0], [0, 0], [0, 0.006]].map(([far, up], k) => ({ ...at, lo: k === 0 || k === 2, y: 0, h: (s, c) => { const y = line(s, c), reach = out * (sides ? 1 : smooth(0.25, 0.95, c)), p = skull(y, s, c, 0.012 + far * reach); p[1] = y + up - far * droop * (sides ? 1 + 0.35 * Math.sin(Math.atan2(s, c) * 2 + 1) : smooth(0.2, 1, c) + s * s * 0.5); return p; } })).reverse(), q ? 14 : 6, { part, has, head: 1 });
  const rim = brow(0.058, 0.044, 0.022);
  shell(rim, (u) => 0.016 + 0.008 * smooth(0, 0.35, u), [0, 0.35, 0.7, 1], { part: EXTRA, has: HAS.cap, top: 0.142 }); brim(rim, 0.072, 0.018, false, HAS.cap, EXTRA);
  shell(brow(0.046, 0.012, -0.030), (u, s, c, k) => q ? [0.020, 0.024, 0.017, 0.022, 0.018, 0.010][k] : 0.02, [0, 0.26, 0.29, 0.6, 0.85, 1], { part: EXTRA, has: HAS.beanie, top: 0.158, high: 0.137 });
  shell(brow(0.054, 0.042, 0.026), u => 0.018 + 0.010 * smooth(0, 0.5, u), [0, 0.5, 0.85, 1], { part: EXTRA, has: HAS.sunhat, top: 0.150, high: 0.128 }); brim(brow(0.054, 0.042, 0.026), 0.098, 0.022, true, HAS.sunhat, EXTRA);
  if (law) {
    const line = brow(0.056, 0.046, 0.030); // a peaked cap: a band, a crown that flares out over it and a glossy peak
    shell(line, (u, s, c, k) => [0.012, 0.014, 0.052, 0.050, 0.012][k] + (k > 1 && c > 0 ? 0.012 * c : 0), [0, 0.30, 0.62, 0.74, 1], { part: EXTRA, has: HAS.peaked, top: 0.136, high: 0.128, shape: (p, u, s, c) => { if (u > 0.5) p[1] += 0.016 * Math.max(c, 0) - 0.004; } }); brim(line, 0.058, 0.026, false, HAS.peaked, VISOR);
    o.box(add(add(H, hy, 0.112), hz, 0.146), hx, hy, hz, 0.017, 0.020, 0.004, METAL, HAS.peaked, [0, 0, 1]);
    const e = (y, s, c, g = 0) => { const r = Math.sqrt(Math.max(0.02, 1 - ((y - 0.012) / 0.158) ** 2)); return [(0.126 + g) * s * r, y, (c > 0 ? 0.152 + g : 0.150 + g) * c * r - 0.004]; };
    o.tube([-0.135, -0.115, -0.08, -0.03, 0.03, 0.08, 0.125, 0.155].map(y => ({ ...at, y, top: 0.17, h: (s, c) => { const p = e(y, s, c); if (c > 0.3 && y < -0.09) p[2] += 0.014 * c; return p; } })), 16, { part: WHITE, has: HAS.helmet, ends: 2, head: 1 });
    const V = [-34, -22, -10, 0, 10, 22, 34].map(a => a * 2.3 * Math.PI / 180), n = V.length; const v0 = o.P.length / 3; for (const y of [-0.045, -0.02, 0.03, 0.062]) for (const a of V) { const p = e(y, Math.sin(a), Math.cos(a), y === -0.045 || y === 0.062 ? 0.006 : 0.012); o.point(add(add(add(H, hx, p[0]), hy, p[1]), hz, p[2]), [VISOR, HAS.helmet, 0, 0], [0, 0, 1], p); } for (let j = 0; j < 3; j++) for (let i = 0; i < n - 1; i++) { const a = v0 + j * n + i; o.index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
  }
  /* a stand-up collar, hood or scarf round the neck */
  o.tube([[0.500, 0.034, 1], [0.535, 0.050, 1], [0.575, 0.042, 1], [0.585, 0.020, 0]].map(([h, g, lo], k) => { const r = spine(h); return { ...r, c: add(r.c, r.z, k > 1 ? 0.012 : 0), rx: 0.052 + g, f: 0.046 + g, b: 0.060 + g * 1.1, y: h, lo, crease: 0.8, puff: 0.008, fem: -0.006 }; }), q ? 10 : 5, { part: EXTRA, has: HAS.collar });

  /* arms: shoulder, elbow, wrist. The first ring hides in the chest so the sleeve grows out of it */
  for (const s of [1, -1]) {
    const a = s > 0 ? pose.L : pose.R, ch = spine(0.462), goal = a.at, lift = clamp((goal[1] - 1.30) / 0.45), S = add(add(add(ch.c, ch.x, s * (0.170 - 0.030 * lift)), ch.t, 0.050 * lift - 0.022), ch.z, -0.008 + clamp(goal[2], -0.2, 0.4) * 0.09);
    const hint = a.el || [s * 0.5, -0.5, -0.75], [E, W] = bend(S, goal, 0.285, 0.255, hint), d1 = unit(sub(E, S)), d2 = unit(sub(W, E)), h0 = cross(unit(sub(W, S)), square(hint, unit(sub(W, S)))), root = unit(add(turn(che, [s, 0.05, 0]), d1, 0.25));
    const h1 = square(h0, d1), h2 = square(h0, d2), mid = unit(add(d1, d2)), fold = Math.min(1.32, 1 / Math.max(0.5, dot(mid, d1))), ring = (c, t, x, r, y, m = {}) => ({ c, t, x, z: cross(x, t), rx: r, f: r, b: r, y, ...m });
    const top = unit(add(root, d1)), hS = carry(h1, d1, top), in1 = add(S, root, -0.085), n = [3, 7, 10][q], wear = { puff: 0.016, fem: -0.006 };
    const shoulder = o.P.length / 3;
    o.tube([ring(in1, root, carry(hS, top, root), 0.062, 0, { ...wear, lo: 1 }), ring(add(S, top, -0.016), top, hS, 0.064, 0.08, { ...wear, crease: 0.3 }), ring(add(S, d1, 0.045), d1, h1, 0.063, 0.14, { ...wear, lo: 1, crease: 0.4 }), ring(add(S, d1, 0.115), d1, h1, 0.057, 0.2, { ...wear, crease: 0.5 }), ring(add(S, d1, 0.165), d1, h1, 0.055, 0.25, { ...wear, crease: 0.6, lo: 1 })], n, { part: TOP });
    o.soft = (o.soft || []).concat([[shoulder + n, n * 2]]);
    o.tube([ring(add(S, d1, 0.165), d1, h1, 0.055, 0.25, { ...wear, cloth: 0.013, crease: 0.6, lo: 1 }), ring(add(S, d1, 0.235), d1, h1, 0.047, 0.32, { ...wear, cloth: 0.006, crease: 1 }), { ...ring(E, mid, square(h0, mid), 0.044, 0.37, { ...wear, cloth: 0.005, crease: 1, lo: 1 }), f: 0.044 * fold, b: 0.044 * Math.min(fold, 1.1) }, ring(add(E, d2, 0.045), d2, h2, 0.047, 0.42, { ...wear, cloth: 0.006, crease: 1 }), ring(add(E, d2, 0.13), d2, h2, 0.042, 0.50, { ...wear, cloth: 0.006, crease: 0.6 }), ring(add(E, d2, 0.232), d2, h2, 0.036, 0.6, { ...wear, puff: 0.008, cloth: 0.010, crease: 0.5, lo: 1 })], n, { part: SLEEVE, weld: true });
    bone(S, E, 0.042); bone(E, W, 0.034);
    /* the hand: a palm, four fingers and a thumb */
    const D = unit(a.d || d2), N = square(a.n || [-s, 0, 0], D), across = cross(D, N), thumb = across.map(v => v * -s), curl = a.curl ?? 0.35, H1 = (l, w, t, y) => ({ c: add(W, D, l), t: D, x: across.map(v => v), z: cross(across, D), rx: w, f: t, b: t, y, n: 2.8, lo: 1, crease: 0 });
    o.tube([{ ...H1(0, 0.020, 0.017, 0), c: add(W, d2, -0.045), t: d2, x: square(across, d2), z: cross(square(across, d2), d2) }, H1(0.0, 0.028, 0.018, 0.04), H1(0.035, 0.038, 0.017, 0.07), H1(q ? 0.088 : 0.17, q ? 0.041 : 0.03, q ? 0.013 : 0.01, 0.12)].filter((r, i) => q || i !== 1), [4, 6, 8][q], { part: HAND, ends: 2 });
    if (q) {
      const digit = (b, dir, l, r, c) => { const k1 = unit(add(dir.map(v => v * Math.cos(c * 0.6)), N, Math.sin(c * 0.6))), k2 = unit(add(dir.map(v => v * Math.cos(c * 1.7)), N, Math.sin(c * 1.7))), m = add(b, k1, l * 0.5), e = add(m, k2, l * 0.5), f = (c0, t, rr, y) => { const x = square(across, t); return { c: c0, t, x, z: cross(x, t), rx: rr, f: rr, b: rr, y }; }; o.tube([f(b, k1, r, 0.12), f(m, unit(add(k1, k2)), r * 0.95, 0.16), f(e, k2, r * 0.62, 0.2)], hero ? 6 : 4, { part: HAND, ends: 2 }); };
      const open = a.spread ?? 0.1; [[-0.031, 0.062], [-0.0105, 0.074], [0.0105, 0.080], [0.031, 0.070]].forEach(([u, l]) => digit(add(add(W, D, 0.082), thumb, u), unit(add(D, thumb, u * open * 60)), l, 0.0098, curl)); digit(add(add(W, D, 0.018), thumb, 0.026), unit(add(add(thumb, D, 0.9), N, 0.35 + curl * 0.6)), 0.066, 0.011, curl * 0.4);
    }
    if (s < 0) o.right = { W, D, N, thumb }; else o.left = { W, D, N, thumb };
  }

  /* legs, with cloth that gathers at the knee and breaks over the shoe */
  const legs = [];
  for (const s of [1, -1]) {
    const f = s > 0 ? pose.fl || [0.11, 0.02, 0.16] : pose.fr || [-0.11, 0.0, -0.16], yaw = f[2], up = f[3] || 0, way = [Math.sin(yaw), 0, Math.cos(yaw)], rootP = spine(-0.03), J = add(rootP.c, rootP.x, s * 0.088), [K, A] = pose.knee ? bend(J, pose.knee[s > 0 ? 0 : 1], 0.425, 0.425, [0, 0, 1]) : bend(J, [f[0], 0.088 + up, f[1]], 0.425, 0.42, [way[0] * 0.45 + s * 0.02, 0, way[2]]);
    const d1 = unit(sub(K, J)), d2 = unit(sub(A, K)), h0 = cross(unit(sub(A, J)), square([way[0] * 0.45, 0, way[2]], unit(sub(A, J)))), h1 = square(h0, d1), h2 = square(h0, d2), mid = unit(add(d1, d2)), hm = square(h0, mid), fold = Math.min(1.35, 1 / Math.max(0.5, dot(mid, d1)));
    const ring = (c, t, x, r, y, m = {}) => ({ c, t, x, z: cross(x, t), rx: r, f: r, b: r * 1.03, y, ...m }), n = [4, 8, 12][q], wear = { puff: 0.012 }, part = o.P.length / 3;
    o.tube([ring(add(J, d1, -0.03), d1, h1, 0.080, 0, { ...wear, lo: 1, fem: 0.006 }), ring(add(J, d1, 0.075), d1, h1, 0.092, 0.1, { ...wear, crease: 0.7, fem: 0.008, cloth: 0.012 }), ring(add(J, d1, 0.20), d1, h1, 0.082, 0.22, { ...wear, crease: 0.35, fem: 0.004, cloth: 0.014, lo: 1 }), ring(add(J, d1, 0.33), d1, h1, 0.069, 0.35, { ...wear, crease: 0.6, cloth: 0.014, rough: 0.03 }), ring(add(J, d1, 0.385), d1, h1, 0.065, 0.41, { ...wear, crease: 0.9, cloth: 0.012, lo: 1 })], n, { part: THIGH });
    o.soft = (o.soft || []).concat([[part + n, n * 1]]);
    o.tube([ring(add(J, d1, 0.385), d1, h1, 0.065, 0.41, { ...wear, crease: 0.9, cloth: 0.012, lo: 1 }), { ...ring(K, mid, hm, 0.062, 0.45, { ...wear, crease: 1, cloth: 0.010 }), f: 0.064 * fold }, ring(add(K, d2, 0.07), d2, h2, 0.061, 0.52, { ...wear, crease: 0.9, cloth: 0.010, rough: 0.03 }), ring(add(K, d2, 0.17), d2, h2, 0.061, 0.62, { ...wear, crease: 0.5, cloth: 0.010, lo: 1, b: 0.068 }), ring(add(K, d2, 0.29), d2, h2, 0.055, 0.74, { ...wear, crease: 0.7, cloth: 0.017, rough: 0.05 }), ring(add(K, d2, 0.345), d2, h2, 0.060, 0.80, { ...wear, crease: 1, cloth: 0.026, rough: 0.09, f: 0.066 }), ring(add(K, d2, 0.385), d2, h2, 0.058, 0.84, { ...wear, crease: 1, cloth: 0.025, rough: 0.08, f: 0.070 }), { ...ring(add(K, d2, 0.415), d2, h2, 0.062, 0.87, { ...wear, crease: 0.6, cloth: 0.026, f: 0.080, lo: 1 }), wave: a => -0.018 * Math.max(0, Math.cos(a)) + 0.012 * Math.max(0, -Math.cos(a)) }], n, { part: SHIN, weld: true });
    const toe = pose.knee ? unit(add(way, d2, 0.9)) : up ? unit([way[0], -up * 4, way[2]]) : way, sx = unit(cross(toe, Y)), high = cross(sx, toe), sole = add(A, high, -0.088), S = (z, w, h, y0 = 0, lo = 0) => ({ c: add(add(sole, toe, z), high, 0.030 + y0), t: toe, x: sx, z: high, rx: w, f: h - 0.03, b: 0.030, y: z, n: 2.9, lo, crease: 0 });
    o.tube([S(-0.073, 0.022, 0.060, 0, 1), S(-0.062, 0.036, 0.085), S(-0.015, 0.039, 0.105, 0, 1), S(0.035, 0.041, 0.095), S(0.095, 0.048, 0.066, 0, 1), S(0.150, 0.045, 0.053, 0.001), S(0.186, 0.028, 0.042, 0.003, 1)], [4, 8, 10][q], { part: SHOE, ends: 3 });
    bone(J, K, 0.062); bone(K, A, 0.046); legs.push([J, K, A]);
  }
  /* a skirt hangs round both legs together */
  if (!law) o.tube([0.60, 0.50, 0.36, 0.2, 0.06, -0.06].map((d, i) => { const drop = Math.max(d, 0), leg = l => drop < 0.425 ? mixv(l[0], l[1], drop / 0.425) : mixv(l[1], l[2], (drop - 0.425) / 0.42), a = leg(legs[0]), b = leg(legs[1]), m = mixv(a, b, 0.5), up = spine(-0.02), half = Math.abs(dot(sub(a, b), up.x)) / 2, deep = Math.abs(dot(sub(a, b), up.z)) / 2, g = d < 0 ? 0 : 0.012 + d * 0.075; return { ...up, c: d < 0 ? spine(0.05).c : [m[0], P[1] - 0.03 - d, m[2]], x: up.x, t: Y, z: square(up.z, Y), rx: d < 0 ? 0.168 : half + 0.088 + g, f: d < 0 ? 0.11 : deep + 0.098 + g, b: d < 0 ? 0.118 : deep + 0.112 + g, y: -d, n: 2.1, part: THIGH, cloth: -0.001, crease: 0.4, lo: i === 0 || i === 3 || i === 5, fem: 0.008, h: null, rough: 0, wave: null, pleat: d }; }).map(r => ({ ...r, h: r.pleat > 0.1 ? (s, c) => { const a = Math.atan2(s, c), k = 1 + 0.10 * r.pleat * Math.sin(a * 7 + 1); return [r.rx * s * k, r.y, (c > 0 ? r.f : r.b) * c * k]; } : null })).map(r => r.h ? { ...r, c: add(r.c, r.t, -r.y) } : r), q ? 16 : 6, { part: THIGH, has: HAS.skirt });

  if (law) { // vest, belt with its pouches, badge and radio
    o.tube([[0.075, 0.020], [0.085, 0.030], [0.20, 0.032], [0.30, 0.032], [0.385, 0.030], [0.43, 0.012]].map(([h, g]) => ({ ...body(h, g), y: h, crease: 0.15 })), wide, { part: BLACK, has: HAS.vest });
    for (const s of [1, -1]) { const v = spine(0.45); o.box(add(add(v.c, v.x, s * 0.092), v.t, 0.026), unit(add(v.x, v.t, -0.35 * s)), unit(add(v.t, v.x, 0.35 * s)), v.z, 0.026, 0.014, 0.112, BLACK, HAS.vest); }
    o.tube([[0.028, 0.006], [0.030, 0.014], [0.072, 0.014], [0.075, 0.004]].map(([h, g]) => ({ ...body(h, g), y: h })), wide, { part: BLACK, has: HAS.belt }); const b = body(0.05, 0.014);
    const pouch = (a, w, h, t, part = BLACK, drop = 0, has = HAS.belt) => { const s = Math.sin(a), c = Math.cos(a), at2 = add(add(add(b.c, b.x, s * (b.rx + t * 0.7)), b.z, c * ((c > 0 ? b.f : b.b) + t * 0.7)), b.t, -drop), out = unit(add(b.x.map(v => v * s), b.z, c)); o.box(at2, unit(cross(b.t, out)), b.t, out, w, h, t, part, has); };
    pouch(0, 0.026, 0.020, 0.006, METAL); pouch(-1.62, 0.026, 0.085, 0.024, BLACK, 0.075); pouch(1.45, 0.022, 0.050, 0.020, BLACK, 0.012); pouch(0.72, 0.024, 0.036, 0.016); pouch(-0.75, 0.024, 0.036, 0.016); pouch(2.5, 0.030, 0.034, 0.018); pouch(-2.45, 0.030, 0.034, 0.018);
    const v = body(0.405, 0.030), on = [-0.008, 0.020, 0]; o.box(add(add(v.c, v.x, 0.085), v.z, v.f * 0.95), unit(add(v.x, v.z, -0.35)), v.t, unit(add(v.z, v.x, 0.35)), 0.020, 0.025, 0.004, METAL, HAS.vest, on); o.box(add(add(add(v.c, v.x, -0.098), v.t, 0.03), v.z, v.f * 0.92), v.x, v.t, v.z, 0.020, 0.036, 0.014, BLACK, HAS.vest, on);
  }
  /* things people hold: a pose without one folds it away at the hips */
  const hidden = [P, X, Y, Z, 0, 0, 0], put = (on, args, part) => o.box(...(on ? args : hidden), part);
  { const l = o.left.W, r = o.right.W, m = add(mixv(l, r, 0.5), Y, 0.085); if (q) put(prop === 'phone', [add(m, Z, 0.022), X, unit([0, 1, -0.1]), unit([0, 0.1, 1]), 0.078, 0.038, 0.0045], BLACK); }
  if (law) {
    const { W, D } = o.right, up = square(Y, D), side = cross(up, D), g = add(add(W, D, 0.085), up, 0.015), on = prop === 'pistol'; put(on, [add(add(g, up, 0.042), D, 0.055), side, up, D, 0.013, 0.016, 0.098], BLACK); put(on, [add(g, D, -0.012), side, unit(add(up, D, 0.18)), unit(add(D, up, -0.18)), 0.012, 0.052, 0.022], BLACK); put(on, [add(add(g, up, 0.008), D, 0.045), side, up, D, 0.004, 0.018, 0.018], BLACK);
    const w = o.left; put(prop === 'radio', [add(add(w.W, w.D, 0.075), w.N, 0.030), cross(Y, w.N), Y, w.N, 0.026, 0.058, 0.016], BLACK); put(prop === 'radio', [add(add(add(w.W, w.D, 0.075), w.N, 0.030), Y, 0.10), cross(Y, w.N), Y, w.N, 0.006, 0.05, 0.006], BLACK);
  } else {
    const { W, D } = o.right, pole = unit(pose.pole || Y), g = add(W, D, 0.05), flag = prop === 'flag', umb = prop === 'umbrella', px = square(X, pole), pz = cross(px, pole);
    const stick = (a, b, r, on) => o.tube([a, b].map((l, y) => ({ c: on ? add(g, pole, l) : P, t: pole, x: px, z: pz, rx: on ? r : 0, f: on ? r : 0, b: on ? r : 0, y, lo: 1 })), q ? 5 : 3, { part: BLACK });
    stick(-0.14, flag ? 1.35 : 0.72, 0.010, flag || umb);
    o.tube([[0.50, 0.54], [0.60, 0.40], [0.68, 0.21], [0.715, 0.02]].map(([l, r], i) => ({ c: umb ? add(g, pole, l) : P, t: pole, x: px, z: pz, rx: umb ? r : 0, f: umb ? r : 0, b: umb ? r : 0, n: 2, y: i, lo: i !== 1 })), 8, { part: EXTRA });
    const nx = q ? 8 : 3, ny = q ? 3 : 1, base = o.P.length / 3, fly = square(pose.fly || [0.4, 0, 1], pole); for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, p = flag ? add(add(add(g, pole, 0.72 + v * 0.62 - u * u * 0.10), fly, u * 0.92), cross(fly, pole), Math.sin(u * 7 + v) * 0.055 * u) : P; o.point(p, [EXTRA, 0, 0, 0], [0, 0, flag ? 0 : 0], [u, 9 + v, 0]); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; o.index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1); }
  }
  return finish(o, bones, neck.c);
}

/** Normals, the soft joins at shoulders and hips, and how much sky each point sees past the rest of the body. */
function finish(o, bones, neck) {
  const n = o.P.length / 3, P = o.P, N = new Float32Array(n * 3), I = o.index, out = new Float32Array(n * 8);
  for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const k of [a, b, c]) { N[k] += x; N[k + 1] += y; N[k + 2] += z; } }
  for (let i = 0; i < o.weld.length; i += 2) { const a = o.weld[i] * 3, b = o.weld[i + 1] * 3; for (let k = 0; k < 3; k++) N[a + k] = N[b + k] = N[a + k] + N[b + k]; }
  for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); if (l > 1e-12) { N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; } else N[i * 3 + 1] = 1; }
  if (o.q) for (const [from, count] of o.soft) for (let i = from; i < from + count; i++) { // lean towards the normals of the trunk nearby
    let x = 0, y = 0, z = 0, w = 0; for (let j = 0; j < from; j++) { const part = o.kind[j * 4]; if (part !== TOP && part !== THIGH || o.kind[j * 4 + 1]) continue; const d = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]); if (d > 0.085) continue; const k = (1 - d / 0.085) ** 2 * Math.max(0, N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2]); x += N[j * 3] * k; y += N[j * 3 + 1] * k; z += N[j * 3 + 2] * k; w += k; }
    if (w > 0) { x = N[i * 3] + x; y = N[i * 3 + 1] + y; z = N[i * 3 + 2] + z; const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; } }
  for (let i = 0; i < n; i++) {
    let open = 1; for (const reach of [0.055, 0.14]) { const x = P[i * 3] + N[i * 3] * reach, y = P[i * 3 + 1] + N[i * 3 + 1] * reach, z = P[i * 3 + 2] + N[i * 3 + 2] * reach; let near = 9; for (const [a, b, r] of bones) { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], t = clamp(((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz + 1e-9)); near = Math.min(near, Math.hypot(x - a[0] - bx * t, y - a[1] - by * t, z - a[2] - bz * t) - r); } open -= clamp(1 - near / reach) * (reach < 0.1 ? 0.42 : 0.40); }
    out.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], clamp(open * (0.86 + 0.14 * N[i * 3 + 1]) + 0.04, 0.12, 1), N[i * 3], N[i * 3 + 1], N[i * 3 + 2], 0], i * 8);
  }
  out[7] = neck[0]; out[15] = neck[1]; out[23] = neck[2]; // where the head turns
  return { ...o, n, out };
}

/* ---------- poses ---------- */
/* Each is two frames, and `move` says how one becomes the other: how fast, how much it comes in bursts, how far the weight
   sways and how high it hops. Hands: where the wrist is, which way the fingers and the palm point. */
const LEFT = { fl: [0.10, 0.03, 0.22], fr: [-0.13, 0.06, -0.38] }, RIGHT = { fl: [0.13, 0.07, 0.40], fr: [-0.09, 0.02, -0.20] }; // standing on one leg, the other one at ease
const onLeft = { ...LEFT, hip: [0.035, 0.935, 0], pel: [-0.06, 0, -0.05], chest: [0.02, 0.02, 0.035] }, onRight = { ...RIGHT, hip: [-0.035, 0.935, 0], pel: [0.06, 0, 0.05], chest: [-0.02, 0.02, -0.035] };
const down = (s, z = 0.05) => ({ at: [s * 0.255, 0.90, z], d: [s * 0.05, -1, 0.15], n: [-s, 0, -0.2], el: [s * 0.4, 0, -1], curl: 0.6 });
const onHip = s => ({ at: [s * 0.215, 1.02, 0.035], d: [-s * 0.55, -0.35, 0.75], n: [-s, -0.1, -0.5], el: [s, 0, -0.35], curl: 0.5 });
const clap = w => ({ L: { at: [0.045 + 0.085 * w, 1.235 - 0.02 * w, 0.300], d: [-0.10 + 0.05 * w, 0.72, 0.65], n: [-1, 0, -0.1], el: [0.8, -0.7, -0.2], curl: 0.15 }, R: { at: [-0.045 - 0.085 * w, 1.215 - 0.02 * w, 0.300], d: [0.22 - 0.05 * w, 0.62, 0.75], n: [1, 0, -0.1], el: [-0.8, -0.7, -0.2], curl: 0.15 } });
const CROWD = {
  clap: { move: [13, 1, 1, 0], a: { ...onLeft, ...clap(1), head: [0.05, 0.02, 0] }, b: { ...onLeft, ...clap(0), head: [0.05, 0.05, 0.02] } },
  wave: { move: [6.5, 0.6, 1, 0], a: { ...onRight, head: [-0.05, -0.05, 0.05], R: { at: [-0.40, 1.80, 0.12], d: [-0.30, 1, 0.05], n: [0, 0, 1], el: [-1, -0.4, 0.1], curl: 0.12, spread: 0.32 }, L: down(1) }, b: { ...onRight, head: [-0.05, -0.05, -0.02], R: { at: [-0.22, 1.86, 0.14], d: [0.28, 1, 0.05], n: [0, 0, 1], el: [-1, -0.4, 0.1], curl: 0.12, spread: 0.32 }, L: down(1, 0.08) } },
  film: { move: [0.7, 0, 0.6, 0], a: { ...onLeft, prop: 'phone', chest: [0.10, 0, 0.02], head: [0.12, 0.02, 0], L: { at: [0.115, 1.475, 0.375], d: [-0.35, 0.8, 0.25], n: [-0.7, 0.1, -0.7], el: [0.7, -0.9, 0], curl: 0.9 }, R: { at: [-0.075, 1.475, 0.385], d: [0.35, 0.8, 0.25], n: [0.7, 0.1, -0.7], el: [-0.7, -0.9, 0], curl: 0.9 } }, b: { ...onLeft, prop: 'phone', chest: [-0.10, 0, 0.02], head: [-0.10, 0.02, 0], L: { at: [0.075, 1.485, 0.385], d: [-0.35, 0.8, 0.25], n: [-0.7, 0.1, -0.7], el: [0.7, -0.9, 0], curl: 0.9 }, R: { at: [-0.115, 1.485, 0.375], d: [0.35, 0.8, 0.25], n: [0.7, 0.1, -0.7], el: [-0.7, -0.9, 0], curl: 0.9 } } },
  lean: { move: [0.6, 0, 0.3, 0], rail: true },
  fold: { move: [0.5, 0, 0.8, 0], a: { ...onRight, chest: [-0.02, -0.03, -0.03], head: [0.08, 0.02, 0.03], L: { at: [-0.115, 1.225, 0.205], d: [-0.9, 0.05, -0.10], n: [0, -0.25, -1], el: [0.85, -0.65, 0.35], curl: 0.5 }, R: { at: [0.105, 1.170, 0.235], d: [0.85, 0.25, -0.35], n: [0, -0.1, -1], el: [-0.85, -0.65, 0.35], curl: 0.6 } }, b: null },
  cheer: { move: [5.8, 1, 0.8, 0.07], a: { fl: [0.14, 0.02, 0.25], fr: [-0.14, 0.0, -0.25], hip: [0, 0.885, -0.02], chest: [0, 0.04, 0], head: [0, -0.10, 0], L: { at: [0.33, 1.78, 0.14], d: [0.1, 1, 0.1], n: [-0.3, 0, 1], el: [1, -0.6, 0.3], curl: 1.7 }, R: { at: [-0.33, 1.76, 0.16], d: [-0.1, 1, 0.1], n: [0.3, 0, 1], el: [-1, -0.6, 0.3], curl: 1.7 } }, b: { fl: [0.14, 0.02, 0.25], fr: [-0.14, 0.0, -0.25], hip: [0, 0.94, 0], chest: [0, -0.04, 0], head: [0, -0.16, 0], L: { at: [0.27, 1.97, 0.08], d: [0, 1, 0], n: [-0.3, 0, 1], el: [1, -0.6, 0.3], curl: 1.7 }, R: { at: [-0.27, 1.95, 0.10], d: [0, 1, 0], n: [0.3, 0, 1], el: [-1, -0.6, 0.3], curl: 1.7 } } },
  hips: { move: [0.5, 0, 1, 0], a: { ...onLeft, head: [-0.1, 0.02, 0], L: onHip(1), R: down(-1) }, b: { ...onLeft, hip: [0.045, 0.932, 0.005], head: [0.12, 0.03, 0.03], L: onHip(1), R: down(-1, 0.09) } },
  stand: { move: [0.45, 0, 1, 0], a: { ...onRight, head: [0.12, 0.03, 0.02], L: { ...down(1), at: [0.225, 0.985, 0.10], d: [-0.3, -1, 0.1], el: [0.8, 0, -0.8] }, R: { ...down(-1), at: [-0.225, 0.985, 0.10], d: [0.3, -1, 0.1], el: [-0.8, 0, -0.8] } }, b: null },
  point: { move: [0.9, 0.7, 0.8, 0], a: { ...onLeft, chest: [0.14, 0.02, 0.02], head: [0.30, 0.02, 0], R: down(-1), L: { at: [0.42, 1.44, 0.44], d: [0.45, 0.02, 0.9], n: [-0.3, -1, 0], el: [0.5, -1, 0], curl: 0.5 } }, b: { ...onLeft, chest: [0.18, 0.02, 0.02], head: [0.34, 0.0, 0], R: down(-1, 0.1), L: { at: [0.45, 1.50, 0.42], d: [0.5, 0.05, 0.85], n: [-0.3, -1, 0], el: [0.5, -1, 0], curl: 0.4 } } },
  flag: { move: [2.6, 0, 1, 0], a: { ...onRight, prop: 'flag', pole: [-0.30, 1, 0.12], head: [0.05, -0.04, 0], R: { at: [-0.34, 1.66, 0.20], d: [0.2, 0.2, 1], n: [1, 0, -0.2], el: [-1, -0.7, 0], curl: 1.6 }, L: { at: [0.23, 1.46, 0.28], d: [0, 1, 0.1], n: [-1, 0, 0.2], el: [1, -0.8, 0], curl: 1.7 } }, b: { ...onRight, prop: 'flag', pole: [0.12, 1, 0.14], head: [0.02, -0.05, 0.03], R: { at: [-0.25, 1.69, 0.22], d: [0.2, 0.2, 1], n: [1, 0, -0.2], el: [-1, -0.7, 0], curl: 1.6 }, L: { at: [0.24, 1.50, 0.26], d: [0, 1, 0.1], n: [-1, 0, 0.2], el: [1, -0.8, 0], curl: 1.7 } } },
  brolly: { move: [0.6, 0, 0.7, 0], a: { ...onLeft, prop: 'umbrella', pole: [0.10, 1, -0.12], head: [0.05, 0.03, 0], R: { at: [-0.155, 1.24, 0.24], d: [0.2, 0.25, 1], n: [1, 0, -0.2], el: [-0.8, -1, -0.3], curl: 1.6 }, L: { ...down(1), at: [0.225, 0.985, 0.10], d: [-0.3, -1, 0.1], el: [0.8, 0, -0.8] } }, b: null },
  carry: { move: [0.8, 0, 1, 0], a: { fl: [0.12, 0.03, 0.2], fr: [-0.12, 0.0, -0.2], hip: [0, 0.935, 0], chest: [0, 0.03, 0], head: [0, 0.06, 0], L: { at: [0.115, 1.29, 0.20], d: [-0.6, 0.3, 0.2], n: [-0.2, 0, -1], el: [1, -0.8, 0], curl: 1.2 }, R: { at: [-0.115, 1.29, 0.20], d: [0.6, 0.3, 0.2], n: [0.2, 0, -1], el: [-1, -0.8, 0], curl: 1.2 } }, b: null },
  // A child on somebody's shoulders. Drawn at 0.6 of the size, so everything here is larger than life; the hips are at the bearer's neck.
  perch: { move: [5.5, 1, 1, 0], a: { hip: [0, 0.93, -0.03], knee: [[0.16, 0.48, 0.40], [-0.16, 0.48, 0.40]], fl: [0, 0, 0.1], fr: [0, 0, -0.1], chest: [0, 0.06, 0], L: { at: [0.42, 1.62, 0.16], d: [0.3, 1, 0], n: [0, 0, 1], el: [1, -0.7, 0], curl: 0.2, spread: 0.3 }, R: { at: [-0.10, 1.28, 0.30], d: [0, -0.2, 1], n: [0, -1, 0], el: [-1, -0.6, 0], curl: 0.8 } }, b: { hip: [0, 0.93, -0.03], knee: [[0.16, 0.48, 0.41], [-0.16, 0.48, 0.39]], fl: [0, 0, 0.1], fr: [0, 0, -0.1], chest: [0, 0.02, 0.05], L: { at: [0.27, 1.70, 0.18], d: [-0.2, 1, 0], n: [0, 0, 1], el: [1, -0.7, 0], curl: 0.2, spread: 0.3 }, R: { at: [-0.10, 1.28, 0.30], d: [0, -0.2, 1], n: [0, -1, 0], el: [-1, -0.6, 0], curl: 0.8 } } },
};
/** Both hands on top of the barrier, weight on the arms. `y` is how high it stands above the ground. */
const leaning = y => [0, 1].map(k => ({ fl: [0.12, -0.10, 0.18], fr: [-0.13, 0.05, -0.25], hip: [0.02 - k * 0.04, 0.905, -0.10], pel: [0, 0.10, 0], chest: [0.04 - k * 0.08, 0.26, 0], head: [0.25 - k * 0.5, 0.02, 0], L: { at: [0.27, y + 0.035, REACH - 0.05], d: [0.12, -0.12, 1], n: [0, -1, 0], el: [1, 0.1, -0.4], curl: 0.3 }, R: { at: [-0.25, y + 0.035, REACH - 0.05], d: [-0.12, -0.12, 1], n: [0, -1, 0], el: [-1, 0.1, -0.4], curl: 0.3 } }));
const REACH = 0.34;
/** A pose that only shifts: the same figure a moment later. */
const later = p => ({ ...p, chest: (p.chest || [0, 0, 0]).map((v, i) => v + [0.05, 0.015, 0.01][i]), head: (p.head || [0, 0, 0]).map((v, i) => v + [-0.35, 0.03, -0.02][i]) });
const LAW = {
  aim: { move: [0.9, 0, 0.12, 0], a: aiming(0), b: aiming(1) },
  crouch: { move: [0.8, 0, 0.1, 0], a: aiming(0, 0.09), b: aiming(1, 0.09) },
  radio: { move: [0.6, 0, 0.5, 0], a: { ...onRight, prop: 'radio', head: [0.22, 0.06, 0.05], L: { at: [0.135, 1.445, 0.20], d: [-0.25, 0.9, 0.2], n: [-0.5, 0, -1], el: [0.8, -1, 0.1], curl: 1.1 }, R: { at: [-0.225, 0.985, 0.015], d: [0.1, -1, 0.2], n: [1, 0, 0], el: [-0.8, 0, -1], curl: 0.8 } }, b: null },
  ready: { move: [0.6, 0, 0.5, 0], a: { fl: [0.15, 0.10, 0.2], fr: [-0.15, -0.06, -0.35], hip: [0, 0.915, 0], chest: [-0.10, 0.05, 0], head: [0.05, 0.02, 0], L: { at: [0.33, 1.13, 0.30], d: [0.2, 0.35, 1], n: [-0.2, -0.9, 0.5], el: [0.8, -1, -0.3], curl: 0.2, spread: 0.2 }, R: { at: [-0.225, 0.985, -0.005], d: [0.05, -1, 0.15], n: [1, 0, 0], el: [-0.8, 0, -1], curl: 0.9 } }, b: null },
  caught: { move: [1.3, 0, 0.4, 0], a: { fl: [0.15, 0.02, 0.2], fr: [-0.15, 0, -0.2], hip: [0, 0.925, 0], chest: [0, -0.02, 0], head: [0, 0.03, 0], L: { at: [0.355, 1.700, 0.12], d: [-0.05, 1, 0.05], n: [0, 0, 1], el: [1, -0.75, 0.05], curl: 0.15, spread: 0.3 }, R: { at: [-0.355, 1.690, 0.12], d: [0.05, 1, 0.05], n: [0, 0, 1], el: [-1, -0.75, 0.05], curl: 0.15, spread: 0.3 } }, b: null },
};
function aiming(k, low = 0) { const y = 1.435 - low * 1.1 + k * 0.006; return { prop: 'pistol', fl: [0.17, 0.16 + low, 0.12], fr: [-0.19, -0.13 - low, -0.55], hip: [0, 0.895 - low, 0], pel: [-0.18, 0.02, 0], chest: [-0.10, 0.10, 0], head: [0.02, 0.05, 0], R: { at: [-0.020, y, 0.485], d: [0.03, 0.02, 1], n: [1, 0, 0], el: [-0.8, -0.9, 0], curl: 1.5 }, L: { at: [0.045, y - 0.020, 0.470], d: [-0.35, 0.08, 1], n: [-1, 0.1, -0.2], el: [0.8, -0.9, 0], curl: 1.4 } }; }

/* ---------- a set of figures ready to draw ---------- */
const kept = new Map();
/** Sculpt every pose at one level of detail and pack them into a texture: two texels a point, and as few rows as a 4096 wide texture allows. */
function cast(q, law, poses) {
  const sheets = []; for (const { a, b } of poses) { const A = sculpt(q, law, a); sheets.push(A, sculpt(q, law, b || later(a))); }
  const { n, index, kind, shape, local } = sheets[0], rows = Math.ceil(n / 2048), row = Math.ceil(n / rows), w = row * 2, d = new Float32Array(w * 4 * rows * sheets.length); sheets.forEach((s, i) => d.set(s.out, i * rows * w * 4));
  const tex = new THREE.DataTexture(d, w, rows * sheets.length, THREE.RGBAFormat, THREE.FloatType); tex.needsUpdate = true;
  const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set(sheets[0].out.subarray(i * 8, i * 8 + 3), i * 3);
  const g = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(new Int8Array(n * 4), 4, true), // the real ones come from the texture, but without any three.js shades flat
    aKind: new THREE.Float32BufferAttribute(kind, 4), aShape: new THREE.Float32BufferAttribute(shape, 3), aLocal: new THREE.Float32BufferAttribute(local, 3), index: new THREE.Uint16BufferAttribute(index, 1) };
  return { g, tex, rows, row, n, tris: index.length / 3 };
}
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const eye = { value: new THREE.Vector3(0, 1e4, 0) };

/* From one row of the texture to a person in the world. */
const MOVE = kinds => `attribute vec4 aKind, iAt, iForm, iTint, iLook; attribute vec3 aShape, aLocal; uniform highp sampler2D tPose; uniform ivec2 uRows; uniform vec4 uMove[${kinds}]; uniform vec3 uGaze; uniform float uLively;
  vec4 frameAt(int f, int id, int n){ return texelFetch(tPose, ivec2((id % uRows.x)*2 + n, f*uRows.y + id/uRows.x), 0); }
  bool worn(float k){ return k < .5 || ((int(iLook.y) >> int(k + .5)) & 1) == 1; }
  vec3 unpack(float c){ vec3 v = vec3(mod(c, 256.), mod(floor(c/256.), 256.), floor(c/65536.))/255.; return v*v; }
  void person(out vec3 p, out vec3 n, out float shade){
    int kind = int(iLook.w + .5), f = kind*2; vec4 mv = uMove[kind]; float ph = iLook.z*6.2832, t = uTime*uLively;
    float burst = mix(1., smoothstep(-.35, .15, sin(t*.31 + ph*5.) + .35*sin(t*.83 + ph*2.)), mv.y), beat = .5 - .5*cos(t*mv.x*(.86 + .28*fract(iLook.z*7.3)) + ph*3.), k = beat*burst; if (mv.x > 9.) k = mix(.65, beat, burst); // hands rest a little apart
    vec4 a = frameAt(f, gl_VertexID, 0), b = frameAt(f + 1, gl_VertexID, 0), na = frameAt(f, gl_VertexID, 1), nb = frameAt(f + 1, gl_VertexID, 1);
    p = mix(a.xyz, b.xyz, k); n = mix(na.xyz, nb.xyz, k); n /= max(length(n), 1e-3); shade = a.a;
    float flags = iLook.y, bare = aKind.x > 1.5 && aKind.x < 2.5 ? (worn(13.) ? 1. : 0.) : aKind.x > 3.5 && aKind.x < 4.5 ? (worn(14.) ? 1. : 0.) : aKind.x > 2.5 && aKind.x < 3.5 && aKind.y < .5 ? (worn(15.) ? 1. : 0.) : 0.;
    p += n*(aShape.x*iForm.z + aShape.y*iForm.w*(1. - bare) - aKind.z*bare); p.x *= 1. - .075*max(iForm.z, 0.)*smoothstep(1.05, 1.35, p.y)*(1. - aShape.z);
    if (aShape.z > .5) { // the head follows what goes by, and a child's is large for its body
      vec3 nk = mix(vec3(frameAt(f, 0, 1).a, frameAt(f, 1, 1).a, frameAt(f, 2, 1).a), vec3(frameAt(f + 1, 0, 1).a, frameAt(f + 1, 1, 1).a, frameAt(f + 1, 2, 1).a), k); vec2 g = uGaze.xz - iAt.xz; float s = sin(iAt.w), c = cos(iAt.w); g = vec2(g.x*c - g.y*s, g.x*s + g.y*c);
      float want = clamp(atan(g.x, max(g.y, .5)), -.9, .9)*smoothstep(45., 20., length(g))*(.35 + .5*fract(iLook.z*13.7)); s = sin(want); c = cos(want); vec3 q = p - nk; q = vec3(q.x*c + q.z*s, q.y, q.z*c - q.x*s); p = nk + q*iForm.y; n = vec3(n.x*c + n.z*s, n.y, n.z*c - n.x*s); }
    float up = max(p.y, 0.); up *= up*.30; p.x += up*mv.z*.030*sin(t*.55 + ph*2.); p.z += up*mv.z*.018*sin(t*.43 + ph*4.); p.y += mv.w*k*k;
    if (aLocal.y > 8.5 && aKind.x > 6.5 && aKind.x < 7.5) p += vec3(.5, .1, .8)*sin(t*5.5 - aLocal.x*6. + ph)*.07*aLocal.x; // a flag in the wind
    if (aKind.x > 4.5 && aKind.x < 5.5 && aLocal.y > .04 && (int(iLook.y) & ${2 ** 4 + 2 ** 5 + 2 ** 6 + 2 ** 9}) != 0) p -= n*.014; // a hat presses the hair flat
    if (!worn(aKind.y)) p = vec3(0., -.4, 0.);
    float s = sin(iAt.w), c = cos(iAt.w); p *= iForm.x; p = iAt.xyz + vec3(p.x*c + p.z*s, p.y, p.z*c - p.x*s); n = vec3(n.x*c + n.z*s, n.y, n.z*c - n.x*s); }`;

const LOOK = `varying vec3 vTint, vAlt; varying vec4 vBody; varying vec3 vLoc; varying vec3 vHairC;
  // Cloth hangs in long soft ridges that gather at the joints, with a fine weave on top.
  float ridge(float v){ v = abs(v*2. - 1.)*2.6; return 1./(1. + v*v); }
  float cloth(vec3 q){ float ax = abs(q.x); vec2 a = vec2(q.x*1.5 + q.z*.9, q.y*1.05 + ax*1.7), b = vec2(q.x*.8 - q.z*1.1 + q.y*1.3, q.y*2.0 - q.x*1.1); return ridge(textureLod(tNoise, a*.62 + .13, 2.5).r)*.65 + ridge(textureLod(tNoise, b*.62 + .4, 2.5).a)*.55 + textureLod(tNoise, b*1.9, 1.).r*.12; }`;
function material(set, moves, sky = 0.55) { // `sky`: how much light comes from all around, more over snow
  const kinds = moves.length, uniforms = { tPose: { value: set.tex }, uRows: { value: new THREE.Vector2(set.row, set.rows) }, uMove: { value: moves.map(m => new THREE.Vector4(...m)) }, uGaze: eye, uLively: { value: still() ? 0.18 : 1 } };
  const m = atmos(new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, envMapIntensity: sky, side: THREE.DoubleSide }), {
    key: 'people' + kinds, uniforms, vPars: MOVE(kinds) + 'varying vec3 vTint, vAlt; varying vec4 vBody; varying vec3 vLoc; varying vec3 vHairC;',
    vNormal: 'vec3 personAt; float shade0; person(personAt, objectNormal, shade0);',
    vMain: `transformed = personAt; int part = int(aKind.x + .5); vec3 top = unpack(iTint.x), low = unpack(iTint.y), skin = unpack(iTint.z), hair = unpack(iTint.w), extra = unpack(iLook.x); vHairC = hair; vAlt = extra; vLoc = aLocal; float pat = floor(iLook.y/524288.);
      bool sleeveless = worn(13.), shins = worn(14.), legs = worn(15.); if (part == 2) part = sleeveless ? 0 : 1; if (part == 3 && legs && aKind.y < .5) part = 0; if (part == 4) part = shins ? 0 : 3; if (part == 9 && worn(17.)) part = 7;
      vTint = part == 1 ? top : part == 3 ? low : part == 5 ? hair : part == 6 ? (worn(18.) ? vec3(.58) : vec3(.018)) : part == 7 ? (aKind.y > 6.5 && aKind.y < 7.5 && (pat == 2. || pat == 6.) ? top*.92 : extra) : part == 8 ? vec3(.012, .013, .016) : part == 11 ? vec3(.006, .007, .010) : part == 12 ? vec3(.62, .46, .16) : part == 13 ? vec3(.80) : skin;
      vBody = vec4(float(part), shade0, aKind.w, pat + (worn(16.) ? 100. : 0.));`,
    fPars: LOOK,
    fColor: `int part = int(vBody.x + .5); bool beard = vBody.w > 50.; int pat = int(mod(vBody.w, 50.) + .5); vec3 q = vLoc, tone = vTint; float px = max(fwidth(q.y), fwidth(q.x)) + 1e-5, near = smoothstep(.012, .002, px), rgh = .9, fuzz = 0.;
      bool fabric = part == 1 || part == 3 || part == 7;
      if (part == 1 && vBody.z >= 0.) { // what the top is: hoops, an open jacket over a shirt, a print, a yoke of another colour, or a race suit
        float ax = abs(q.x), front = step(0., q.z)*step(.02, .2 - ax);
        if (pat == 1) tone = mix(tone, vAlt, smoothstep(-px*14., px*14., sin(q.y*105.))*.9);
        else if (pat == 2 && q.z > .02) { float open_ = .018 + .055*smoothstep(.0, .5, q.y); tone = mix(tone, vAlt, smoothstep(open_ + px, open_ - px, ax)); tone *= 1. - .6*smoothstep(px + .006, .0, abs(ax - open_)); }
        else if (pat == 3 && q.z > 0. && q.y > .2 && q.y < .5) { vec2 u = vec2(q.x, q.y - .345); float d = max(abs(u.x) - .070, abs(u.y) - .030); tone = mix(tone, vAlt, smoothstep(px, -px, d)*(.25 + .75*step(.35, fract(u.y*33. + .3))*step(.30, fract(u.x*41. + floor(u.y*33. + .3)*.37)))); }
        else if (pat == 4) tone = mix(tone, vAlt, smoothstep(-px, px, q.y - .375)*step(.0, q.y));
        else if (pat == 5) { float side = smoothstep(px, -px, abs(abs(q.x) - .105) - .016)*step(.05, q.y); tone = mix(tone, vec3(.75), side); tone *= 1. - .7*smoothstep(px + .003, 0., ax)*step(0., q.z); }
        else if (pat == 6) tone *= 1. - .5*smoothstep(px + .003, 0., ax)*step(0., q.z)*.8; }
      if (part == 8 && vBody.w > 5.5 && q.y > .295 && q.y < .345 && abs(q.x) < .098 && abs(q.z) > .08) { // POLICE, front and back, four by five dots a letter
        int[6] word = int[6](0xE9E88, 0x69996, 0x8888F, 0xE444E, 0x78887, 0xF8E8F); vec2 u = vec2((q.x*sign(q.z) + .098)/.0327, (.345 - q.y)/.010); int letter = clamp(int(u.x), 0, 5), cx = int(fract(u.x)*5.), cy = clamp(int(u.y), 0, 4);
        if (cx < 4) tone = mix(tone, vec3(.62), float((word[letter] >> (19 - cy*4 - cx)) & 1)*smoothstep(.012, .004, px)); }
      if (part == 13) tone = mix(tone, vAlt, smoothstep(px, -px, abs(abs(q.x) - .030) - .011)*step(-.02, q.y)); // two stripes over the helmet
      if (part == 7 && q.y > 8.5) tone = mix(tone, vec3(.72), smoothstep(-.02, .02, abs(q.y - 9.5) - .18)*.95);
      if (part == 10) { // a face: sockets, eyes, brows, a mouth, and a beard for some
        vec2 e = vec2(abs(q.x) - .0315, q.y - .006); float front = smoothstep(.030, .055, q.z), soft = clamp(.004/px, .25, 1.), w = px/.004;
        tone *= 1. - .34*front*exp(-dot(e*vec2(36., 50.), e*vec2(36., 50.))); float lid = smoothstep(1. + w, .7, length(e/vec2(.0125, .0046))); tone = mix(tone, vec3(.36, .33, .31), lid*front*.6*soft); tone = mix(tone, vec3(.012, .009, .007), smoothstep(1. + w, .6, length(e/vec2(.0052, .0050)))*front*soft); tone *= 1. - .6*smoothstep(1. + w, .4, length((e - vec2(0., .0042))/vec2(.0145, .0022)))*front*soft;
        tone = mix(tone, vHairC*.7, smoothstep(1. + w, .5, length((e - vec2(.002, .0185 - e.x*e.x*22.))/vec2(.0165, .0034)))*front*.8*soft); vec2 m = vec2(q.x, q.y + .070); tone = mix(tone, tone*vec3(.72, .40, .38), smoothstep(1. + w, .6, length(m/vec2(.025, .0085)))*front*.8*soft); tone *= 1. - .55*smoothstep(1. + w, .3, length(m/vec2(.024, .0022)))*front*soft;
        tone *= 1. - .30*front*smoothstep(1., .3, length((q.xy - vec2(0., -.049))/vec2(.017, .007))); tone *= mix(vec3(1.), vec3(1.10, .92, .90), smoothstep(.03, .0, length(vec2(abs(q.x) - .045, q.y + .032)))*front*.8);
        if (beard) tone = mix(tone, mix(min(vHairC, vec3(.16)), tone, .25), .85*smoothstep(-.034, -.066, q.y - .045*smoothstep(.040, .070, abs(q.x)))*smoothstep(-.02, .02, q.z)*(1. - smoothstep(1.3, .7, length(m/vec2(.026, .009))))); }
      if (part == 0 || part == 10) rgh = .56; if (part == 5) { rgh = .62; tone *= .72 + .56*textureLod(tNoise, vec2(atan(q.x, q.z)*1.6, q.y*.35), 1.).g; }
      if (part == 6) { rgh = .5; tone = mix(tone, vec3(.55), 0.); } if (part == 8) rgh = .55; if (part == 11) rgh = .07; if (part == 12) rgh = .3; if (part == 13) rgh = .16;
      if (fabric) { tone *= .90 + .2*textureLod(tNoise, q.xy*3.1 + q.z*2., 0.).g; if (part == 3) tone *= .88 + .24*textureLod(tNoise, q.xy*.9 + q.z, 0.).r; }
      float shade = vBody.y; tone *= mix(vec3(shade), vec3(1.), .25 + (part == 0 || part == 10 ? vec3(.12, .04, .0) : vec3(0.))); diffuseColor.rgb = tone;`,
    fRough: 'roughnessFactor = rgh*(uWet > 0. && rgh > .3 ? .8 : 1.);',
    fNormal: `if (fabric && near > 0.) { float amt = (.35 + .9*vBody.z)*near*.018; vec3 dx = dFdx(vLoc), dy = dFdy(vLoc); float h = cloth(q), hx = (cloth(q + dx) - h)*amt, hy = (cloth(q + dy) - h)*amt; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 g = sign(det)*(hx*r1 + hy*r2); normal = normalize(abs(det)*normal - g*faceDirection + normal*1e-9); }`,
    fLights: 'if (part != 11 && part != 13 && part != 12) material.specularColor *= .6;',
  });
  const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }); depth.customProgramCacheKey = () => 'peopledepth' + kinds;
  depth.onBeforeCompile = sh => { Object.assign(sh.uniforms, uniforms, { uTime: U.uTime }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\n' + MOVE(kinds)).replace('#include <begin_vertex>', 'vec3 transformed, personN; float personS; person(transformed, personN, personS);'); };
  return [m, depth];
}

const pack = c => { const f = v => Math.round(Math.sqrt(clamp(v)) * 255); return f(c.r) + f(c.g) * 256 + f(c.b) * 65536; }, C = new THREE.Color(), dye = c => pack(C.set(c)), cloth = c => { C.set(c); const y = C.r * 0.25 + C.g * 0.65 + C.b * 0.1; C.lerp(new THREE.Color(y, y, y), 0.22); return pack(C); };
const FLOATS = 16;
/** One line of numbers for each person: place and turn, build, colours, then what they wear and do. */
const describe = (o, kind) => [o.x, o.y, o.z, o.yaw, o.size ?? 1, o.head ?? 1, o.fem ?? 0, o.puff ?? 0, cloth(o.top), cloth(o.low), dye(o.skin), dye(o.hair), dye(o.extra), flags(o.has, o.pattern), o.phase, kind];
function figures(set, mats, room) {
  const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'aKind', 'aShape', 'aLocal']) g.setAttribute(k, set.g[k]); g.setIndex(set.g.index); g.instanceCount = 0;
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(room * FLOATS), FLOATS); data.setUsage(THREE.DynamicDrawUsage); ['iAt', 'iForm', 'iTint', 'iLook'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(data, 4, i * 4)));
  const m = new THREE.Mesh(g, mats[0]); m.customDepthMaterial = mats[1]; m.frustumCulled = false; m.receiveShadow = true;
  /** Take over these people, as offsets into `from`. */
  m.userData.show = (from, list) => { list.forEach((o, i) => { for (let k = 0; k < FLOATS; k++) data.array[i * FLOATS + k] = from[o * FLOATS + k]; }); g.instanceCount = list.length; m.visible = list.length > 0; data.clearUpdateRanges(); data.addUpdateRange(0, list.length * FLOATS); data.needsUpdate = true; };
  return m;
}
/** Figures drawn only into the shadow map. Until the camera first moves that is everyone, so the map of still things gets them all. */
function shadeOnly(m) { m.castShadow = true; m.receiveShadow = false; const g = m.geometry, show = m.userData.show; let n = 0; m.userData.show = (from, list) => { show(from, list); n = list.length; }; m.userData.hide = () => { g.instanceCount = 0; }; m.onBeforeShadow = () => { g.instanceCount = n; }; m.onAfterShadow = m.userData.hide; return m; }

/* ---------- the crowd at the start ---------- */
const SKINS = ['#f0c8a8', '#e6b591', '#d69f78', '#bd8159', '#94603d', '#6d4329', '#4a2d1d'], HAIRS = ['#15100d', '#1d1512', '#2e1f16', '#4a3020', '#7a5232', '#b08a52', '#7d3a1e', '#8d8a86', '#c9c5be'];
const DRESS = {
  warm: { tops: ['#f2f0ea', '#e9e6df', '#22242a', '#2f3c56', '#8a8f96', '#c23b2e', '#e0b23c', '#3f7a8c', '#d97b4a', '#9db7a0', '#d9a6a0', '#4d6b47', '#6a8fc0', '#b8a58a'], lows: ['#2b3a55', '#3d516f', '#5b7396', '#1b1c20', '#a08d6e', '#c9bda3', '#50504f', '#6d6350'] },
  cool: { tops: ['#23272f', '#34455f', '#6b7078', '#b23a2c', '#c98a2b', '#2f5d57', '#7b8b58', '#d5d2c8', '#59324a', '#41434a'], lows: ['#1f2940', '#2c3b57', '#17181b', '#44464a', '#6d6350'] },
  snow: { tops: ['#c4342a', '#d9762b', '#1f3a63', '#1b1d22', '#2d6f73', '#d8b23a', '#5a2f57', '#3f5a3a', '#c9ccd2', '#74808f'], lows: ['#16181d', '#1f2738', '#2b2d31', '#3a3f4a'] },
};
const EXTRAS = ['#c5342b', '#f0ede4', '#1d2230', '#e8b431', '#2c6fa8', '#26282d', '#3d7d5a', '#d8d2c4'];
const RAIL = { stone: [0.21, 0.86], rail: [0.02, 0.78], post: [0.02, 0.73], bamboo: [0.10, 0.98], lacquer: [0.07, 0.88] }; // where the top of each barrier is: metres outside the road's edge, and up

const MID = -26; // metres: the middle of the grid, behind the line
/** Everybody behind the barriers near the line, standing in twos, threes and families. */
export function crowd(course, t, stone) {
  const rain = course.day?.sky === 'rain', snow = course.barrier === 'snow', cold = snow || course.day?.sky === 'frost', style = DRESS[cold ? 'snow' : rain || course.dark || course.id === 'dawn' ? 'cool' : 'warm'], top = RAIL[course.barrier], names = Object.keys(CROWD), poses = names.map(k => CROWD[k]);
  const r = rng(9 + course.seed), pick = a => a[Math.floor(r() * a.length) % a.length], chance = p => r() < p, E = t.edge, people = [], spots = [], moves = poses.map(p => p.move), rail = top ? top[1] + 0.02 : 0.95;
  const id = 'crowd' + rail; if (!kept.has(id)) { const [a, b] = leaning(rail), all = poses.map(p => p.rail ? { a, b } : p); for (const [k, sets] of kept) if (k !== 'law') { for (const s of sets) s.tex.dispose(); kept.delete(k); } kept.set(id, [cast(1, false, all), cast(0, false, all)]); }
  // The land behind a barrier lies half a metre below the road, so they stand on a low terrace of broad steps.
  const front = snow ? 2.75 : (top?.[0] ?? 0.1) + REACH, STEP = 0.84, first = snow ? 0.30 : -0.02, level = lat => first + 0.17 * clamp(Math.floor((Math.abs(lat) - E - front + 0.34) / STEP), 0, 3);
  const open = (f, sd) => { const i = Math.round(mod(f, t.N)) % t.N; return !t.gap(i, sd) && !t.bridge[i] && !t.gallery[i]; };
  const free = (x, z, gap) => spots.every(s => (s[0] - x) ** 2 + (s[1] - z) ** 2 > gap * gap);
  const stand = (f, lat, way, o = {}) => {
    const q = t.pos(mod(f, t.N), lat, {}), child = o.child; if (!free(q.px, q.pz, child ? 0.38 : 0.52)) return null; if (!open(f, Math.sign(lat))) return null; const y = t.pos(mod(f, t.N), Math.sign(lat) * E, {}).py + level(lat);
    spots.push([q.px, q.pz]); const woman = chance(0.46), long = woman ? chance(0.62) : chance(0.05), hatty = r(), has = [];
    const hat = cold ? hatty < 0.72 && 'beanie' : rain || course.dark || course.moon ? hatty < 0.25 && 'cap' : hatty < 0.24 ? 'cap' : hatty < 0.24 + (woman ? 0.2 : 0.07) && 'sunhat'; if (hat) has.push(hat);
    has.push(long ? 'long' : 'hair'); if (woman && !long && !hat) has.push('bun'); if (!woman && !child && chance(0.34)) has.push('beard'); 
    const light = !cold && !rain && !course.dark && course.id !== 'dawn'; if (light && chance(0.74)) has.push('bareArms'); if (light && chance(child ? 0.7 : 0.3)) { has.push('bareShins'); if (woman && chance(0.55)) has.push('skirt', 'bareLegs'); } else if (woman && !cold && chance(0.12)) has.push('skirt', 'bareLegs', 'bareShins'); if (cold && chance(0.8)) has.push('gloves'); if (chance(cold ? 0.1 : 0.42)) has.push('paleShoes');
    if (cold ? chance(0.9) : !has.includes('bareArms') && chance(rain ? 0.7 : 0.15)) has.push('collar'); const bare = has.includes('bareArms'), pattern = bare ? pick([0, 0, 0, 1, 3, 3]) : cold ? pick([0, 4, 6, 6]) : pick([0, 2, 2, 6, 6, 0]); if ((pattern === 2 || pattern === 6) && !has.includes('collar')) has.push('collar'); const kind = names.indexOf(o.pose), extra = o.pose === 'flag' ? pick(['#c5342b', '#2c6fa8', '#3d7d5a', '#e8b431', course.accent]) : pick(EXTRAS), p = { x: q.px, y: y - 0.012, z: q.pz, yaw: q.yaw + Math.sign(lat) * Math.PI / 2 + way, size: child ? 0.60 + r() * 0.16 : (woman ? 0.935 : 1) * (0.955 + r() * 0.085), head: child ? 1.24 : 1, fem: child ? 0 : woman ? 0.8 + r() * 0.35 : r() * 0.15 - 0.1, puff: (cold ? 0.75 + r() * 0.4 : bare ? 0 : 0.25) + (chance(0.25) ? r() * 0.7 : 0.05),
      top: pick(style.tops), low: pick(style.lows), skin: pick(SKINS), hair: child ? pick(HAIRS.slice(0, 7)) : pick(HAIRS), extra, has, phase: r(), pattern };
    people.push([p, kind]); return p;
  };
  const act = ['clap', 'clap', 'wave', 'film', 'film', 'fold', 'cheer', 'hips', 'stand', 'stand', 'point'];
  for (let g = 0; g < 400 && people.length < 250; g++) {
    // They line the whole grid, thickest around its middle and right at the barrier.
    const side = g % 2 ? 1 : -1, along = (r() * 1.35 + r() * 0.65 - 1) * 58 + MID, row = Math.min(3, Math.floor(r() * r() * 4.4)), n = 1 + Math.floor(r() * 3.6), f0 = along / t.ds, turnTo = (r() - 0.5) * 0.5;
    for (let i = 0; i < n && people.length < 250; i++) {
      const step = (i - (n - 1) / 2) * (0.60 + r() * 0.16), lat = side * (E + front + (row ? row * STEP + (r() - 0.5) * 0.36 : r() * 0.05)), inward = -(i - (n - 1) / 2) * 0.16 * side, small = chance(0.09);
      let pose = rain && chance(0.6) ? 'brolly' : pick(act); if (!row && top && chance(0.42)) pose = 'lean'; if (small && !row && pose === 'lean') pose = 'wave'; if (chance(0.045) && row < 3) pose = 'flag'; const bearer = !small && !rain && chance(0.05); if (bearer) pose = 'carry';
      const p = stand(f0 + step / t.ds, lat, turnTo + inward + (r() - 0.5) * 0.3, { pose, child: small }); if (!p) continue; if (pose === 'lean' && top) { /* the hands lie on the rail, so nobody turns away from it */ p.yaw = p.yaw - turnTo - inward; }
      if (bearer) { p.has = p.has.filter(h => h !== 'sunhat' && h !== 'long'); p.size = 1; const s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = 0.56, up = 1.52 - 0.85 * k; people.push([{ ...p, x: p.x - s * 0.05, z: p.z - c * 0.05, y: p.y + up, size: k, head: 1.2, top: pick(style.tops), low: pick(style.lows), hair: pick(HAIRS.slice(0, 7)), has: [cold ? 'beanie' : 'hair', 'hair', ...(cold ? ['collar', 'gloves'] : ['bareArms'])], pattern: 0, fem: 0 }, names.indexOf('perch')]); }
    }
  }
  const all = new Float32Array(people.length * FLOATS); people.forEach(([p, k], i) => all.set(describe(p, k), i * FLOATS));
  const [near, far] = kept.get(id), group = new THREE.Group(), mats = [near, far].map(s => material(s, moves, snow ? 1.5 : 0.6)), a = figures(near, mats[0], people.length), b = figures(far, mats[1], people.length), c = shadeOnly(figures(far, mats[1], people.length)); group.add(a, b, c);
  /* the steps, in runs that leave side roads open, and the ground they need kept clear of plants */
  const steps = [], a0 = Math.round((MID - 60) / t.ds), a1 = Math.round((MID + 60) / t.ds), clear = group.userData.clear = [];
  for (const sd of [-1, 1]) for (let i = a0, from = null; i <= a1; i++) {
    const on = i < a1 && open(i, sd) && open(i + 1, sd); if (on) { from ??= i; if (i % 2 === 0) { const q = t.pos(mod(i, t.N), sd * (E + front + 1.4), {}); clear.push([q.px, q.pz, 2.5]); } continue; } if (from == null) continue;
    const a = E + front - 0.44, line = [[a, -1.1], [a, first]]; for (let k = 1; k < 4; k++) line.push([a + 0.10 + k * STEP, first + 0.17 * (k - 1)], [a + 0.10 + k * STEP, first + 0.17 * k]); line.push([a + 0.1 + 4 * STEP, first + 0.51], [a + 0.1 + 4 * STEP, -1.4]);
    const P = [], I = []; for (let j = from; j <= i; j++) { const q = t.pos(mod(j, t.N), sd * E, {}); for (const [l, h] of line) P.push(q.x + q.rx * sd * l, q.py + h, q.z + q.rz * sd * l); } const w = line.length;
    for (let j = 0; j < i - from; j++) for (let k = 0; k < w - 1; k++) { const v = j * w + k; I.push(...(sd > 0 ? [v, v + w, v + 1, v + 1, v + w, v + w + 1] : [v, v + 1, v + w, v + 1, v + w + 1, v + w])); } for (const e of [0, (i - from) * w]) for (let k = 1; k < w - 1; k++) I.push(e, e + k, e + k + 1);
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); steps.push(paint(g, snow ? '#dfeaf7' : { noon: '#a07a5c', dusk: '#a89a86', jungle: '#6d6250', dark: '#4c4b48' }[course.id] || '#7f7468')); from = null;
  }
  if (steps.length) { const m = new THREE.Mesh(merge(steps), stone); m.receiveShadow = true; group.add(m); }
  const last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), was = new THREE.Vector3(), mid = t.pos(mod(MID / t.ds, t.N), 0, {}), every = people.map((_, i) => i); c.userData.show(all, every); b.userData.show(all, every); a.visible = false; let lens = 0;
  /** Who is in view, who is near enough for the full figure and whose shadow can be seen, whenever the camera has moved or turned a little. */
  group.userData.update = (camera, mobile) => {
    const X = camera.position, wide = camera.fov * Math.max(1, camera.aspect); eye.value.copy(X); camera.getWorldDirection(look); if (last.distanceToSquared(X) < 2.2 && look.dot(was) > 0.997 && Math.abs(wide - lens) < 3) return; last.copy(X); was.copy(look); lens = wide;
    const home = Math.hypot(X.x - mid.px, X.z - mid.pz); group.visible = home < 700; if (!group.visible) return;
    const full = [], small = [], shade = [], edge = mobile ? 14 : 22, half = Math.min(1.5, Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect) + 0.16), flat = Math.hypot(look.x, look.z), steep = flat < 0.6;
    for (const i of every) { const x = all[i * FLOATS] - X.x, z = all[i * FLOATS + 2] - X.z, d = Math.hypot(x, z); if (d < 64) shade.push(i); if (d > 5 && !steep && (x * look.x + z * look.z) / (d * flat) < Math.cos(Math.min(3, half + 2.5 / d))) continue; (d < edge ? full : small).push(i); }
    a.userData.show(all, full); b.userData.show(all, small); c.userData.show(all, shade); c.userData.hide();
  };
  group.userData.stats = () => ({ people: people.length, near: near.tris, far: far.tris, points: [near.n, far.n], bytes: [near, far].reduce((s, k) => s + k.tex.image.data.byteLength + Object.values(k.g).reduce((q, x) => q + x.array.byteLength, 0), 0) });
  return group;
}

/* ---------- the arrest ---------- */
/** Police and driver as one mesh. `list` = [{ pose, x, y, z, yaw, suit }]. */
export function arrested(list) {
  const names = Object.keys(LAW), poses = names.map(k => LAW[k]); if (!kept.has('law')) kept.set('law', [cast(2, true, poses)]); const [set] = kept.get('law'), mats = material(set, poses.map(p => p.move)), m = figures(set, mats, list.length), d = new Float32Array(list.length * FLOATS), r = rng(5);
  list.forEach((o, i) => { const police = !o.suit, woman = police && i % 3 === 2; d.set(describe({ ...o, size: police ? 0.97 + r() * 0.06 : 0.99, fem: woman ? 0.9 : 0, puff: police ? 0.15 + r() * 0.2 : 0.25, phase: r(), skin: SKINS[[1, 0, 4, 2, 5, 3][i % 6]], hair: HAIRS[[2, 4, 0, 3, 1, 5][i % 6]], top: police ? '#4a6496' : o.suit, low: police ? '#26304a' : o.suit, extra: police ? '#10141f' : '#16171b', has: police ? ['peaked', 'hair', 'vest', 'belt', ...(woman ? ['bun'] : [])] : ['helmet', 'gloves', 'collar'], pattern: police ? 6 : 5 }, names.indexOf(o.pose)), i * FLOATS); });
  m.userData.show(d, list.map((_, i) => i)); m.castShadow = true; return m;
}
