import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';
import { sheet, cut, hem, ribbon, fold, bar, skinOf, sdBox, sdPoly, finish, lit, DARK, GLOSS, CHROME, PIT, LAMP } from './skin.js';
import { DETAILS } from './car-details.js';

/* How the four cars are built. A body is one sheet that runs from the middle of the tail round the corner, along the
   side and into the nose, at a dozen or so heights, with a bonnet and boot deck across the top and a cabin set into it.
   Each height is a line you can follow round the car, which is what makes it read as a design. Lamps, grilles, vents and
   windows are then cut out of the sheet and folded inwards. x is the car's left, y is up, z is forward. */

/** Smooth interpolation through [x, y] knots. */
export function curve(pts) {
  const n = pts.length, slope = k => (k <= 0 ? (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]) : k >= n - 1 ? (pts[n - 1][1] - pts[n - 2][1]) / (pts[n - 1][0] - pts[n - 2][0]) : (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0])), M = pts.map((_, i) => slope(i));
  return x => {
    if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * M[i] + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * M[i + 1];
  };
}
const bump = (x, w) => Math.exp(-((x / w) ** 4)), hump = (x, w) => Math.exp(-((x / w) ** 2));
const bez = (a, b, c, t) => a * (1 - t) * (1 - t) + 2 * b * t * (1 - t) + c * t * t;

/* `wide` is the plan of the car, `edge` and `mid` the height of the deck at its edge and down the middle.
   Each row of `rows` is one of the lines: where it sits on the side ([0 sill to 1 edge, how far out]), on the tail and on the nose
   ([height, how far in from the end]). `belly` is how much of a wheel's bulge that line takes. */
const SHAPES = {
  kite: {
    wide: [[-2.0, 0.85], [-1.75, 0.89], [-1.28, 0.935], [-0.75, 0.875], [0, 0.86], [0.7, 0.875], [1.28, 0.93], [1.65, 0.9], [2.0, 0.83]],
    edge: [[-2.0, 0.93], [-1.3, 0.945], [-0.6, 0.91], [0.4, 0.88], [1.28, 0.845], [1.7, 0.78], [2.0, 0.70]], mid: [[-2.0, 0.95], [-0.6, 0.95], [0.6, 0.945], [1.1, 0.925], [1.6, 0.86], [2.0, 0.75]],
    bulge: 0.012, sill: [[-2.0, 0.27], [-1.7, 0.24], [-1.2, 0.2], [1.3, 0.2], [1.7, 0.2], [2.0, 0.21]], tail: { crown: 0.075, rc: 0.24, n: 3.6 }, nose: { crown: 0.14, rc: 0.3, n: 3 }, flare: 0.052, hip: 0.018,
    rows: [
      [[0, -0.06], [0.265, 0.17], [0.19, 0.15]], [[0.03, -0.02], [0.28, 0.12], [0.205, 0.09]], [[0.12, -0.008], [0.35, 0.05], [0.27, 0.035]], [[0.19, -0.03], [0.43, 0.012], [0.35, 0.01]],
      [[0.34, -0.036], [0.50, 0.0], [0.43, 0.0]], [[0.52, -0.024], [0.525, 0.004], [0.50, 0.004]], [[0.62, -0.005], [0.545, 0.03], [0.55, 0.01]], [[0.65, 0.0], [0.60, 0.04], [0.565, 0.016]],
      [[0.68, -0.008], [0.72, 0.04], [0.60, 0.04]], [[0.80, -0.03], [0.84, 0.045], [0.65, 0.08]], [[0.93, -0.045], [0.90, 0.055], [0.68, 0.125]], [[1, -0.085], [0.935, 0.085], [0.72, 0.18]]],
    cab: { front: 1.02, rear: -1.93, rf: 0.24, rr: -1.42, low: 0.80, top: 0.665, taper: 0.07, cf: 0.13, rcf: 0.15, cr: 0.07, rcr: 0.17, n: 3, frontBow: 0.3, rearBow: 0.42, dome: 0.03, fall: 0.03 },
    glass: [[0.86, 0.02], [0.20, 0.98], [-1.02, 0.98], [-1.36, 0.42], [-1.28, 0.10]], pillar: -0.44, rearGlass: [0.10, 0.80, 0.10], doors: [-0.42, 0.78], number: [0.16, 0.62], lid: 0.545,
  },
  corso: {
    wide: [[-2.275, 0.875], [-1.95, 0.925], [-1.36, 0.965], [-0.8, 0.905], [-0.1, 0.875], [0.6, 0.89], [1.36, 0.95], [1.8, 0.92], [2.1, 0.87], [2.275, 0.83]],
    edge: [[-2.275, 0.865], [-2.0, 0.855], [-1.4, 0.85], [-0.7, 0.80], [0.1, 0.775], [0.8, 0.785], [1.36, 0.80], [1.85, 0.705], [2.275, 0.56]], mid: [[-2.275, 0.90], [-1.9, 0.885], [-1.2, 0.87], [-0.4, 0.84], [0.6, 0.855], [1.2, 0.825], [1.8, 0.725], [2.275, 0.585]],
    bulge: 0.014, sill: [[-2.275, 0.27], [-1.9, 0.22], [-1.3, 0.165], [1.4, 0.165], [2.275, 0.17]], tail: { crown: 0.13, rc: 0.3, n: 3 }, nose: { crown: 0.19, rc: 0.29, n: 2.8 }, flare: 0.035, hip: 0.035,
    rows: [
      [[0, -0.075], [0.25, 0.23], [0.17, 0.15]], [[0.025, -0.03], [0.265, 0.18], [0.182, 0.09]], [[0.10, -0.008], [0.33, 0.10], [0.25, 0.03]], [[0.17, -0.04], [0.42, 0.045], [0.33, 0.005]],
      [[0.32, -0.058], [0.50, 0.018], [0.40, 0.0]], [[0.50, -0.042], [0.565, 0.006], [0.44, 0.006]], [[0.615, -0.008], [0.60, 0.012], [0.465, 0.014]], [[0.645, -0.002], [0.625, 0.035], [0.48, 0.02]],
      [[0.675, -0.010], [0.70, 0.066], [0.50, 0.034]], [[0.80, -0.028], [0.80, 0.066], [0.52, 0.056]], [[0.93, -0.048], [0.848, 0.018], [0.54, 0.095]], [[1, -0.10], [0.868, 0.008], [0.56, 0.16]]],
    cab: { front: 0.66, rear: -1.98, rf: -0.2, rr: -0.72, low: 0.80, top: 0.60, taper: 0.17, cf: 0.15, rcf: 0.16, cr: 0.13, rcr: 0.24, n: 3, frontBow: 0.3, rearBow: 0.36, dome: 0.03, fall: 0.012 },
    glass: [[0.44, 0.03], [-0.10, 0.93], [-0.62, 0.95], [-1.30, 0.34], [-1.10, 0.10]], pillar: -0.72, rearGlass: [0.10, 0.86, 0.13], doors: [-0.74, 0.46], number: [-0.14, 0.56], lid: 0.51, boot: -1.99,
  },
  falco: {
    wide: [[-2.275, 0.93], [-1.9, 0.975], [-1.34, 1.0], [-0.75, 0.955], [-0.1, 0.875], [0.5, 0.89], [1.34, 0.992], [1.8, 0.955], [2.1, 0.875], [2.275, 0.81]],
    edge: [[-2.275, 0.84], [-1.9, 0.86], [-1.34, 0.86], [-0.7, 0.80], [0, 0.725], [0.7, 0.745], [1.30, 0.80], [1.8, 0.67], [2.275, 0.455]], mid: [[-2.275, 0.855], [-1.6, 0.86], [-0.8, 0.84], [0.2, 0.76], [1.0, 0.70], [1.5, 0.63], [2.0, 0.50], [2.275, 0.425]],
    bulge: -0.02, sill: [[-2.275, 0.29], [-1.9, 0.24], [-1.3, 0.15], [1.4, 0.15], [2.275, 0.15]], tail: { crown: 0.09, rc: 0.24, n: 4 }, nose: { crown: 0.24, rc: 0.27, n: 2.6 }, flare: 0.035, hip: 0.01,
    rows: [
      [[0, -0.07], [0.32, 0.30], [0.15, 0.13]], [[0.03, -0.02], [0.335, 0.25], [0.162, 0.06]], [[0.10, 0.006], [0.38, 0.17], [0.20, 0.015]], [[0.15, -0.045], [0.43, 0.115], [0.25, 0.0]],
      [[0.30, -0.085], [0.48, 0.07], [0.29, 0.004]], [[0.46, -0.075], [0.53, 0.045], [0.325, 0.014]], [[0.58, -0.035], [0.565, 0.05], [0.345, 0.03]], [[0.635, 0.0], [0.60, 0.07], [0.36, 0.045]],
      [[0.66, -0.006], [0.68, 0.075], [0.375, 0.07]], [[0.80, -0.03], [0.76, 0.05], [0.39, 0.10]], [[0.95, -0.045], [0.825, 0.008], [0.405, 0.14]], [[1, -0.10], [0.845, 0.0], [0.43, 0.20]]],
    cab: { front: 1.30, rear: -1.55, rf: 0.12, rr: -0.50, low: 0.80, top: 0.585, taper: 0.12, cf: 0.18, rcf: 0.17, cr: 0.08, rcr: 0.20, n: 3, frontBow: 0.3, rearBow: 0.42, dome: 0.025, fall: 0.015 },
    glass: [[0.98, 0.04], [0.20, 0.93], [-0.22, 0.94], [-0.62, 0.50], [-0.46, 0.10]], pillar: null, rearGlass: [0.12, 0.80, 0.18], doors: [-0.36, 0.84], number: [0.26, 0.50], boot: -0.82,
  },
  bruto: {
    wide: [[-2.375, 0.915], [-2.0, 0.955], [-1.43, 0.985], [-0.8, 0.935], [0, 0.915], [0.7, 0.925], [1.43, 0.975], [1.95, 0.955], [2.375, 0.90]],
    edge: [[-2.375, 0.955], [-2.0, 0.945], [-1.43, 0.955], [-0.9, 0.93], [-0.3, 0.875], [0.4, 0.87], [1.43, 0.865], [2.0, 0.83], [2.375, 0.775]], mid: [[-2.375, 0.985], [-1.9, 0.965], [-1.2, 0.955], [0.4, 0.935], [1.2, 0.93], [1.9, 0.885], [2.375, 0.81]],
    bulge: 0.03, sill: [[-2.375, 0.29], [-1.9, 0.24], [-1.4, 0.2], [1.5, 0.2], [2.375, 0.21]], tail: { crown: 0.06, rc: 0.22, n: 4.4 }, nose: { crown: 0.10, rc: 0.24, n: 4 }, flare: 0.04, hip: 0.03,
    rows: [
      [[0, -0.07], [0.28, 0.20], [0.20, 0.14]], [[0.03, -0.025], [0.295, 0.15], [0.215, 0.085]], [[0.10, -0.01], [0.36, 0.075], [0.28, 0.035]], [[0.18, -0.03], [0.45, 0.02], [0.37, 0.01]],
      [[0.36, -0.042], [0.54, 0.0], [0.46, 0.0]], [[0.56, -0.026], [0.60, 0.004], [0.54, 0.004]], [[0.665, -0.002], [0.625, 0.016], [0.575, 0.012]], [[0.695, 0.002], [0.645, 0.045], [0.595, 0.045]],
      [[0.72, -0.008], [0.75, 0.055], [0.66, 0.06]], [[0.84, -0.026], [0.89, 0.05], [0.745, 0.055]], [[0.955, -0.038], [0.935, 0.004], [0.785, 0.01]], [[1, -0.085], [0.965, 0.0], [0.805, 0.035]]],
    cab: { front: 0.62, rear: -1.86, rf: -0.12, rr: -0.98, low: 0.80, top: 0.62, taper: 0.10, cf: 0.11, rcf: 0.15, cr: 0.08, rcr: 0.17, n: 3, frontBow: 0.28, rearBow: 0.33, dome: 0.03, fall: 0.012 },
    glass: [[0.42, 0.03], [-0.06, 0.93], [-0.74, 0.94], [-1.24, 0.36], [-1.10, 0.10]], pillar: -0.76, rearGlass: [0.10, 0.84, 0.10], doors: [-0.74, 0.46], number: [-0.12, 0.63], lid: 0.43, boot: -1.88,
  },
  /* the everyday hatchback that shares the road, see traffic-body.js */
  hatch: {
    wide: [[-1.95, 0.80], [-1.7, 0.84], [-1.2, 0.868], [-0.5, 0.855], [0.6, 0.855], [1.22, 0.865], [1.6, 0.84], [1.95, 0.78]],
    edge: [[-1.95, 0.98], [-1.0, 0.965], [0, 0.93], [0.9, 0.90], [1.5, 0.82], [1.95, 0.74]], mid: [[-1.95, 1.0], [-0.6, 0.98], [0.6, 0.97], [1.1, 0.95], [1.6, 0.875], [1.95, 0.78]], bulge: 0.008,
    sill: [[-1.95, 0.27], [-1.2, 0.2], [1.3, 0.2], [1.95, 0.21]], tail: { crown: 0.07, rc: 0.22, n: 3.6 }, nose: { crown: 0.13, rc: 0.28, n: 3 }, flare: 0.012, hip: 0.004,
    rows: [
      [[0, -0.05], [0.27, 0.13], [0.20, 0.12]], [[0.03, -0.015], [0.285, 0.08], [0.21, 0.07]], [[0.12, -0.004], [0.36, 0.02], [0.28, 0.02]], [[0.19, -0.016], [0.47, 0.0], [0.38, 0.0]],
      [[0.34, -0.022], [0.55, 0.0], [0.48, 0.0]], [[0.52, -0.012], [0.575, 0.012], [0.54, 0.006]], [[0.66, 0.0], [0.60, 0.045], [0.58, 0.012]], [[0.69, 0.0], [0.65, 0.05], [0.60, 0.02]],
      [[0.72, -0.008], [0.76, 0.05], [0.64, 0.045]], [[0.82, -0.022], [0.87, 0.055], [0.69, 0.075]], [[0.94, -0.036], [0.95, 0.065], [0.72, 0.115]], [[1, -0.07], [0.985, 0.095], [0.755, 0.17]]],
    cab: { front: 1.12, rear: -1.88, rf: 0.30, rr: -1.50, low: 0.76, top: 0.64, taper: 0.05, cf: 0.13, rcf: 0.15, cr: 0.06, rcr: 0.15, n: 3, frontBow: 0.3, rearBow: 0.22, dome: 0.03, fall: 0.03 },
    glass: [[1.0, 0.03], [0.20, 0.96], [-1.20, 0.96], [-1.42, 0.40], [-1.36, 0.10]], pillar: -0.34, rearGlass: [0.10, 0.80, 0.10], doors: [-0.32, 0.84],
  },
};

/** The bare metal of a car: a set of functions that answer "where is the skin here?". */
export function frame(c) {
  const d = SHAPES[c.id], h = c.L / 2, wide = curve(d.wide), edge = curve(d.edge), mid = curve(d.mid), sill = curve(d.sill), wz = c.wb / 2;
  const near = z => bump(z - wz, 0.5) + bump(z + wz, 0.52), hip = z => hump(z + wz, 0.52);
  const deck = (x, z) => {
    const u = clamp(Math.abs(x) / wide(z)), e = edge(z), m = mid(z); let y = m - (m - e) * u ** 2.6;
    y += (0.026 * bump(z - wz, 0.45) + d.hip * hip(z)) * smooth(0.5, 0.8, u) * (1 - 0.35 * smooth(0.85, 1, u)); // fenders stand a little above the bonnet
    if (z > c.cowl - 0.1) y += d.bulge * smooth(0.52, 0.4, u) * smooth(h - 0.12, h - 0.7, z) * smooth(c.cowl - 0.1, c.cowl + 0.3, z); // the raised middle of the bonnet
    return y;
  };
  /* one corner of the plan: 0 on the centre line, 1 where the side takes over */
  const turn = (e, s) => { const th = s * Math.PI / 2, k = 2 / e.n, a = Math.sin(th) ** k; return [a, e.crown * a * a + e.rc * (1 - Math.max(0, Math.cos(th)) ** k)]; };
  const rows = d.rows, K = rows.length;
  /** A point on the body: `s` runs 0 at the middle of the tail, 1 at its corner, 2 at the front corner and 3 at the middle of the nose; `k` is the line, and may fall between two. */
  const at = (s, k) => {
    const i = Math.min(K - 2, Math.floor(k)), f = k - i, one = i => {
      const [S, T, N] = rows[i], tl = turn(d.tail, 1), nl = turn(d.nose, 1); let x, y, z;
      const z0 = -h + T[1] + tl[1], z1 = h - N[1] - nl[1];
      const side = z => { const g = near(z), v = S[0], y0 = sill(z), e = edge(z), o = S[1] < -0.005 && v > 0.05 && v < 0.99 ? S[1] * (1 - 0.72 * g) : S[1]; return [wide(z) + o + d.flare * g * smooth(0, 0.3, v) * (1 - 0.55 * smooth(0.72, 1, v)), lerp(y0, e, v)]; };
      if (s < 1) { const [a, o] = turn(d.tail, s); z = -h + T[1] + o; const q = side(Math.max(z, -h + 0.02)), t = 1 - smooth(0.55, 1, s); x = a * q[0]; y = lerp(q[1], T[0], t); }
      else if (s > 2) { const [a, o] = turn(d.nose, 3 - s); z = h - N[1] - o; const q = side(z), t = 1 - smooth(0.5, 1, 3 - s); x = a * q[0]; y = lerp(q[1], N[0], t); }
      else { z = lerp(z0, z1, s - 1); [x, y] = side(z); }
      if (i === K - 1) y = deck(x, z); return [x, y, z];
    };
    const a = one(i); if (f < 1e-6) return a; const b = one(i + 1); return a.map((v, j) => lerp(v, b[j], f));
  };
  /** The same, found by height. Returns a point and which way the skin faces. */
  const skin = (s, y) => {
    let lo = 0, hi = K - 1; for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; at(s, m)[1] < y ? lo = m : hi = m; } const k = (lo + hi) / 2, p = at(s, k), a = at(Math.min(3, s + 0.01), k), b = at(Math.max(0, s - 0.01), k), u = at(s, Math.min(K - 1, k + 0.25)), v = at(s, Math.max(0, k - 0.25));
    const A = a.map((x, i) => x - b[i]), B = u.map((x, i) => x - v[i]); if (s < 0.02 || s > 2.98) A[2] = A[1] = 0;
    const n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]].map(x => -x), l = Math.hypot(...n) || 1; return { p, n: n.map(x => x / l), s };
  };
  /* Distances along the skin in metres, from the middle of the tail (or the nose) round the corner, to lay lamps out with. */
  const table = front => { const t = [[0, 0]]; let p = at(front ? 3 : 0, 7), u = 0; for (let i = 1; i <= 60; i++) { const s = i <= 40 ? i / 40 : 1 + (i - 40) * 0.02, q = at(front ? 3 - s : s, 7); u += Math.hypot(q[0] - p[0], q[2] - p[2]); t.push([s, u]); p = q; } return t; }, T0 = table(false), T1 = table(true);
  const look = (t, v, a, b) => { let i = 0; while (i < t.length - 2 && v > t[i + 1][a]) i++; const p = t[i], q = t[i + 1]; return p[b] + (q[b] - p[b]) * (v - p[a]) / (q[a] - p[a]); };
  const arc = s => (s < 1.5 ? look(T0, s, 0, 1) : look(T1, 3 - s, 0, 1)), sAt = (u, front) => (front ? 3 - look(T1, u, 1, 0) : look(T0, u, 1, 0));
  /* the cabin: the same trip round the car, `v` up from the waist to the roof */
  const cab = d.cab, X = v => bez(cab.low, cab.top + 0.055, cab.top - 0.03, v), yTop = c.roofY - cab.dome;
  const ends = v => [bez(cab.rear, cab.rr - cab.rearBow, cab.rr + 0.1, v), bez(cab.front, cab.rf + cab.frontBow, cab.rf - 0.1, v)];
  const cabin = (s, v) => {
    const [zr, zf] = ends(v), back = s < 1, end = back ? s : s > 2 ? 3 - s : 1, k = 1 - 0.35 * v, tr = turn({ crown: cab.cr, rc: cab.rcr * k, n: cab.n }, back ? s : 1), tf = turn({ crown: cab.cf, rc: cab.rcf * k, n: cab.n }, s > 2 ? 3 - s : 1);
    const z = back ? zr + tr[1] : s > 2 ? zf - tf[1] : lerp(zr + tr[1], zf - tf[1], s - 1), a = back ? tr[0] : s > 2 ? tf[0] : 1, mid = (cab.front + cab.rear) / 2;
    const x = a * X(v) * (1 - cab.taper * (1 - v * 0.4) * clamp((mid - z) / (mid - cab.rear)) ** 1.6 - 0.05 * clamp((z - mid) / (cab.front - mid)) ** 2);
    const f = 1 - smooth(0.5, 0.98, end), g = lerp(v, bez(0, back ? 0.92 : 0.93, 1, v), f), y0 = deck(x, z) - 0.03; return [x, lerp(y0, yTop - cab.fall * f, g), z];
  };
  return { c, d, h, wide, edge, mid, sill, deck, turn, at, skin, arc, sAt, cabin, ends, X, yTop, K, wz };
}

/** `q` is the detail: 0 is the car you look at, 1 the car ahead, 2 a car in the distance and the one that casts shadows. */
export function buildCar(c, q, atlasUV) {
  const F = frame(c), { d, h, deck, at, skin, arc, sAt, cabin, K, wz, sill } = F, full = q === 0, far = q === 2, id = c.id;
  const paint = [], glass = [], trim = [], loose = {}; let into = trim; const put = (s, o) => into.push([s, o]), both = (s, o) => put(s.both(), o);
  const part = (name, fn) => { const keep = into; into = loose[name] ||= []; fn(); into = keep; };
  const Ra = c.R + 0.045;

  /* ---- the sheet ---- */
  const S = []; const run = (a, b, n, e = x => x) => { for (let i = 0; i < n; i++) S.push(lerp(a, b, e(i / n))); };
  const [nt, ns, nn] = [[22, 44, 20], [10, 18, 9], [5, 9, 5]][q]; run(0, 1, nt); run(1, 2, ns); run(2, 3, nn); S.push(3);
  const lines = []; for (let k = 0; k < K; k++) { lines.push(k); if (full && k < K - 1 && ![0, 6, 7].includes(k)) lines.push(k + 0.5); }
  /* between two lines the panel bows a little instead of running straight */
  const bow = (s, k) => { const i = Math.floor(k); if (k === i) return at(s, k); const p = at(s, k), a = at(s, Math.max(0, i - 1)), b = at(s, i), e = at(s, i + 1), f = at(s, Math.min(K - 1, i + 2)); return i === 0 || i >= K - 2 ? p : p.map((v, j) => v + (b[j] + e[j] - a[j] - f[j]) * 0.045); };
  const use = far ? [0, 2, 4, 6, 8, 10, 11] : q === 1 ? lines.filter(k => ![1, 7].includes(k)) : lines;
  let body = sheet(use.map(k => S.map(s => [...bow(s, k), s, k])), true, 0);
  const cols = [[1, 0.955, 0.9, 0.82, 0.74, 0.66, 0.6, 0.55, 0.5, 0.44, 0.38, 0.25, 0.12, 0], [1, 0.9, 0.76, 0.6, 0.5, 0.4, 0.2, 0], [1, 0.7, 0.4, 0]][q], cb = d.cab;
  let top = sheet(cols.map(t => S.map(s => { const p = at(s, K - 1), x = p[0] * t; return [x, deck(x, p[2]), p[2], s, K + 1 - t]; })), true, 0);
  if (!far) top = top.keep((x, y, z) => !(Math.abs(x) < cb.low * 0.78 && z < cb.front - 0.42 && z > cb.rear + 0.28)); // hidden under the cabin

  /* ---- wheel arches ---- */
  const wheelCut = p => p[0] < 0.4 ? 1 : Math.min(...[wz, -wz].map(w => Math.hypot(p[2] - w, p[1] - c.R) - Ra)); let r = cut(body, wheelCut); body = r.out;
  if (!far) { paint.push([hem(r.edge, full ? [[0, 0, 0, 1], [-0.004, 0.006, 0.2, 1], [0.004, 0.009, 0.75, 0.7], [0.011, 0.003, 1, 0], [0.012, -0.05, 1, 0]] : fold(0.05)).both(), {}]); }
  for (const w of [wz, -wz]) { // the liner
    const n = far ? 6 : full ? 16 : 10, x1 = F.wide(w) - 0.02, x0 = x1 - 0.32, ring = Array.from({ length: n + 1 }, (_, i) => { const a = -0.45 + (Math.PI + 0.9) * i / n; return [w + Math.cos(a) * (Ra + 0.012), c.R + Math.sin(a) * (Ra + 0.012)]; });
    const under = x => ring.map(([z, y]) => [x, Math.min(y, deck(x, z) - 0.02), z]); both(sheet([under(x1), under(x0)], true), PIT); both(sheet([under(x0), ring.map(() => [x0, c.R, w])], true), PIT);
  }

  /* ---- things cut into the body ---- */
  /** Press an opening `depth` deep. `floor` is the style of its bottom. */
  const press = (f, depth, floor, o = {}) => { const r = cut(body, f); if (!r.in.tris) return r; body = r.out; if (o.none) return r; into.push([r.in.moved(full ? depth : Math.min(depth, 0.012)).both(), floor]); if (full) (o.skin ? paint : into).push([hem(r.edge, fold(depth, o.r)).both(), o.skin ? {} : floor === PIT ? DARK : floor]); return r; };
  const pressTop = (f, depth, floor) => { const r = cut(top, f); if (!r.in.tris) return; top = r.out; into.push([r.in.moved(full ? depth : 0.004).both(), floor]); if (full) paint.push([hem(r.edge, fold(depth, 0.006)).both(), {}]); };
  /** A thin dark line on the skin, where two panels meet, for cars that carry no painted picture. */
  const engrave = f => { if (q < 2) both(ribbon(body, f), PIT); };
  /** A frame that stands proud along an edge. */
  const trimLine = (edge, w, o, up = 0.004) => { if (full) both(hem(edge, [[-w, 0, -0.4, 1], [-w * 0.8, up, -0.2, 1], [0, up, 0.3, 1], [w * 0.25, -0.006, 1, 0.3]]), o); };
  /** Points along the skin from `u0` to `u1` metres round the corner, at a height that may change on the way. */
  const path = (u0, u1, y, n, sink = 0, nose = false) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, q = skin(sAt(lerp(u0, u1, t), nose), typeof y === 'function' ? y(t) : y); const l = Math.hypot(q.n[0], q.n[2]) || 1, m = [q.n[0] / l, 0, q.n[2] / l]; return { p: q.p.map((v, j) => v - m[j] * sink), n: m }; }); // lamps stand upright however the metal leans
  /** Mirror a path so a bar can run right across the car. */
  const span = p => [...p.slice(1).reverse().map(({ p, n }) => ({ p: [-p[0], p[1], p[2]], n: [-n[0], n[1], n[2]] })), ...p];
  const N = n => Math.max(2, Math.round(n * [1, 0.5, 0.3][q])), led = (p, w, lamp, depth = 0.008, taper = 0) => { const s = bar(p, w, depth, taper), full2 = p[0].p[0] < -0.01; glass.push([full2 ? s : s.both(), lit(lamp)]); };
  const tail = f => p => (p[6] < 1.4 ? f(arc(p[6]), p[1]) : 1), front = f => p => (p[6] > 1.6 ? f(arc(p[6]), p[1]) : 1);
  const box3 = (w, hh, l, x, y, z, o, rx = 0, ry = 0, rz = 0, two = true) => { const g = new THREE.BoxGeometry(w, hh, l); if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x, y, z); const s = skinOf(g); two ? both(s, o) : put(s, o); };
  const E = {};
  if (!far) DETAILS[id]({ F, c, d, h, q, full, press, pressTop, engrave, trimLine, path, span, led, N, tail, front, box3, both, put, part, paint, glass, skin, sAt, deck, at, E, wz, Ra, sill, plate, bar, lit });
  else { // from far off only the lamps and the dark parts matter
    const lo = d.rows[3][1][0]; press(tail((u, y) => y - lo), 0, DARK); press(front((u, y) => sdBox(u, y - lerp(d.rows[2][2][0], d.rows[6][2][0], 0.5), F.wide(h) * 0.6, 0.09)), 0, DARK); const [t, n] = LIGHTS[id]; led(path(t[0], t[1], t[2], 3), t[3], LAMP.tail); led(path(n[0], n[1], n[2], 2, 0, true), n[3], LAMP.head);
  }
  /** The number plate, just proud of the floor of a recess `depth` deep. */
  function plate(y, depth) { if (!full) return; const a = skin(0, y - 0.05).p, b = skin(0, y + 0.05).p, out = Math.min(...[-0.05, -0.03, -0.01, 0.01, 0.03, 0.05].map(d => skin(0, y + d).p[2] - lerp(a[2], b[2], (d + 0.05) / 0.1))), g = new THREE.PlaneGeometry(0.44, 0.105); g.rotateY(Math.PI); g.rotateX(Math.atan2(b[2] - a[2], b[1] - a[1])); g.translate(0, y, (a[2] + b[2]) / 2 + out + depth - 0.008); const s = skinOf(g); s.v.forEach((v, i) => { if (i % 8 === 0) { s.v[i + 6] = (0.22 - v) / 0.44 * 0.215; } }); const Y = s.v.filter((_, i) => i % 8 === 1), lo = Math.min(...Y), hi = Math.max(...Y); for (let i = 0; i < s.v.length; i += 8) s.v[i + 7] = (s.v[i + 1] - lo) / (hi - lo) * 0.0508; paint.push([s, { plate: true }]); }

  /* ---- cabin ---- */
  const m = [[12, 14, 14], [6, 6, 7], [3, 3, 3]][q], cs = []; for (let i = 0; i < m[0]; i++) cs.push(i / m[0]); for (let i = 0; i < m[1]; i++) cs.push(1 + i / m[1]); for (let i = 0; i <= m[2]; i++) cs.push(2 + i / m[2]);
  const V = [[0, 0.06, 0.14, 0.24, 0.35, 0.46, 0.57, 0.67, 0.76, 0.84, 0.9, 0.95, 0.98, 1], [0, 0.15, 0.35, 0.55, 0.75, 0.9, 1], [0, 0.35, 0.75, 1]][q];
  const ring = V.map(v => cs.map(s => [...cabin(s, v), s, v])); let shell = sheet(ring, true, 0);
  const last = ring.at(-1), rc = [[1, 0.94, 0.85, 0.7, 0.5, 0.25, 0], [1, 0.8, 0.4, 0], [1, 0.5, 0]][q], z0 = last[0][2], z1 = last.at(-1)[2];
  const lid = sheet(rc.map(t => last.map(p => [p[0] * t, p[1] + (cb.dome + cb.fall * 0.5) * (1 - t * t) * (1 - clamp((p[2] - z0) / (z1 - z0) * 2 - 1, -1, 1) ** 2), p[2], 0, 2])), true, 0);
  /* the windows: one behind, one in front, and one along each side */
  const { yTop, ends } = F, zMid = (cb.front + cb.rear) / 2, H = 0.4, [g0, g1, gm] = d.rearGlass, sideF = sdPoly(d.glass.map(([z, v]) => [z, v * H]), 0.03);
  const winBack = p => { if (p[2] > zMid || p[6] > 1) return 1; const v = p[7]; return sdBox(p[0], (v - (g0 + g1) / 2) * 0.62, F.X(v) * (1 - cb.taper * (1 - v * 0.4)) - gm - 0.02 * v, (g1 - g0) / 2 * 0.62, 0.06); };
  const winFront = p => { if (p[2] < zMid || p[6] < 2) return 1; const v = p[7]; return sdBox(p[0], (v - 0.47) * 0.6, F.X(v) * 0.95 - 0.055, 0.415 * 0.6, 0.05); };
  const winSide = p => { if (p[0] < 0.3 || p[6] < 0.55 || p[6] > 2.2) return 1; const v = p[7], f = ends(v)[1] - cb.cf - cb.rcf * (1 - 0.35 * v) - 0.015; return Math.max(sideF(p[2], v * H), p[2] - f); };
  const GLASS = { c: '#0a0c10', r: 0.05, open: 1 };
  if (far) { const w = cut(shell, p => Math.min(winBack(p), winFront(p), winSide(p))); shell = w.out; glass.push([w.in.both(), GLASS]); }
  else for (const [f, name] of [[winBack, 'back'], [winFront, 'front'], [winSide, 'side']]) {
    const w = cut(shell, f); shell = w.out; glass.push([w.in.moved(full ? 0.006 : 0).both(), GLASS]);
    if (full) into.push([hem(w.edge, [[0, 0, 0.3, 1], [0.003, -0.003, 1, 0.5], [0.004, -0.004, 0, 1], [0.013, -0.0045, 0, 1]]).both(), GLOSS]);
    if (name === 'side' && (id === 'corso' || id === 'bruto')) trimLine(w.edge, 0.011, id === 'corso' ? CHROME : GLOSS);
  }
  if (full && d.pillar != null) { const p = [0.1, 0.3, 0.5, 0.7, 0.86].map(v => { const s = 1 + clamp((d.pillar - cabin(1, v)[2]) / (cabin(2, v)[2] - cabin(1, v)[2])), a = cabin(s, v), b = cabin(s, v + 0.03), u = [b[0] - a[0], b[1] - a[1], 0], l = Math.hypot(...u); return { p: a, n: [u[1] / l, -u[0] / l, 0] }; }); both(bar(p, 0.075, 0.003), GLOSS); }
  if (!far) { const z = cut(body, atlasUV.number); body = z.out; paint.push([z.in.both(), { uv: atlasUV.zoom }]); }
  paint.push([body.both(), {}], [top.both(), { uv: atlasUV.top }], [shell.both(), { uv: atlasUV.cabin }], [lid.both(), { uv: atlasUV.top }]);

  /* ---- underside ---- */
  { const pts = S.filter((_, i) => i % (far ? 2 : full ? 3 : 2) === 0 || i === S.length - 1).map(s => at(s, 0)); both(sheet([pts.map(p => [p[0] - 0.005, p[1] + 0.004, p[2]]), pts.map(p => [0, p[1] + 0.004, p[2]])]), PIT); }

  /* ---- finish ---- */
  const ao = occlusion(F, wheelCut), hung = PART_ORDER.flatMap(n => loose[n] || []);
  const P = finish(paint, ao, atlasUV.body), G = finish(glass, ao, atlasUV.blank), T = finish([...trim, ...hung], ao, atlasUV.blank);
  let n = trim.reduce((a, [s]) => a + s.v.length / 8, 0); const whole = n, starts = {}; for (const name of PART_ORDER) { starts[name] = n; n += (loose[name] || []).reduce((a, [s]) => a + s.v.length / 8, 0); }
  return { F, P, G, T, whole, starts, end: n, E };
}
export const PART_ORDER = ['wing', 'mirrorR', 'lip', 'mirrorL'];

/** Baked shade: fill a coarse grid with the solid car and the road, blur it, and ask how crowded the air is just above each point. */
function occlusion(F, wheelCut) {
  const inset = (y, e) => { const r = d.rows; let i = 0; while (i < r.length - 2 && y > r[i + 1][e][0]) i++; const [a, b] = [r[i][e], r[i + 1][e]]; return lerp(a[1], b[1], clamp((y - a[0]) / (b[0] - a[0]))); }, round = (o, a) => o.crown * a * a + o.rc * (1 - (1 - a ** o.n) ** (1 / o.n));
  const C = 0.07, { c, h, wide, sill, deck, d } = F, nx = Math.ceil(1.35 / C), ny = Math.ceil(1.75 / C), nz = Math.ceil((c.L + 0.8) / C), I = (x, y, z) => (z * ny + y) * nx + x; let g = new Float32Array(nx * ny * nz), b = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * C, z = (k + 0.5) * C - h - 0.4, W = wide(z) - 0.03, dk = deck(x, z), s0 = sill(z); for (let j = 0; j < ny; j++) { const y = (j - 1.5) * C; let v = 0; if (y < 0) v = 1; else if (Math.abs(z) < h && x < W && y > s0 && y < dk && (Math.abs(z) < h - 0.75 || h - Math.abs(z) > inset(y, z < 0 ? 1 : 2) + round(z < 0 ? d.tail : d.nose, x / W) + 0.02) && (x < 0.55 || wheelCut([x, y, z, 1]) > 0)) v = 1; else if (y >= dk && y < c.roofY && x < d.cab.low - 0.18 * (y - dk) / 0.4) { const t = (y - dk) / (c.roofY - dk); if (z < lerp(d.cab.front, c.rf, t) && z > lerp(d.cab.rear, c.rr, t)) v = 1; } g[I(i, j, k)] = v; } }
  for (const [s, n] of [[1, nx], [nx, ny], [nx * ny, nz]]) for (let r = 0; r < 2; r++) { for (let p = 0; p < g.length; p++) { const q = Math.floor(p / s) % n, a = q ? g[p - s] : s === 1 ? g[p] : 0, e = q < n - 1 ? g[p + s] : 0; b[p] = (a + g[p] + e) / 3; } [g, b] = [b, g]; }
  const T = (i, j, k) => (i < 0 && (i = 0), i >= nx || j >= ny || k < 0 || k >= nz ? 0 : j < 0 ? 1 : g[I(i, j, k)]);
  return (x, y, z, a, e, f) => { const px = Math.abs(x + a * 0.11) / C - 0.5, py = (y + e * 0.11) / C + 1, pz = (z + f * 0.11 + h + 0.4) / C - 0.5, i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz), u = px - i, v = py - j, w = pz - k; let s = 0; for (let m = 0; m < 8; m++) s += T(i + (m & 1), j + (m >> 1 & 1), k + (m >> 2)) * (m & 1 ? u : 1 - u) * (m & 2 ? v : 1 - v) * (m & 4 ? w : 1 - w); return clamp(1.12 - s * 1.9, 0.06, 1); };
}

/** The far cars' lamps: from and to along the skin, height and thickness. */
const LIGHTS = {
  kite: [[0.5, 0.95, 0.80, 0.10], [0.5, 0.9, 0.62, 0.08]], corso: [[0.04, 1.0, 0.75, 0.035], [0.5, 0.95, 0.52, 0.05]],
  falco: [[0.35, 1.0, 0.74, 0.03], [0.55, 1.0, 0.40, 0.04]], bruto: [[0.25, 0.86, 0.77, 0.09], [0.55, 0.85, 0.67, 0.08]], hatch: [[0.62, 1.0, 0.80, 0.14], [0.55, 0.92, 0.66, 0.08]],
};
