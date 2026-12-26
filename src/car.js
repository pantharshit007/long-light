import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { beams } from './headlights.js';
import { clamp, lerp, smooth, TAU, box, cyl, merge, paint, canvasTex } from './util.js';
import { atmos, U } from './atmos.js';

/* Bodies are lofted from a handful of curves: roofline, plan width and wheel positions. z is forward.
   The lights, grilles, vents and panel gaps are drawn on that surface by the paint shader, one design per `look`. */
export const CARS = [
  { id: 'kite', look: 0, name: 'Kite', kind: 'Rally hatch', blurb: 'Turns in the moment you ask.', stats: { speed: 0.55, accel: 0.85, grip: 0.95, drift: 0.7 },
    vmax: 71.5, acc: 25, lat: 29.5, slide: 40, L: 4.0, hw: 0.94, wb: 2.56, R: 0.352, sill: 0.2, roofY: 1.36, cowl: 0.94, rf: 0.22, rr: -1.24, deck: -1.9, B: -0.5, roofHW: 0.57, flare: 1.35, tuck: 0.045,
    top: [[-2.0, 0.9], [-1.7, 0.92], [-0.8, 0.9], [0.5, 0.88], [1.1, 0.84], [1.7, 0.77], [2.0, 0.72]], plan: [[-2.0, 0.8], [-1.75, 0.9], [-1.2, 0.93], [-0.1, 0.87], [1.1, 0.92], [1.6, 0.9], [1.88, 0.82], [2.0, 0.74]], wing: 'hatch', door: [-0.46, 0.72] },
  { id: 'corso', look: 1, name: 'Corso', kind: 'Grand tourer', blurb: 'Long nose, even temper, good at everything.', stats: { speed: 0.72, accel: 0.7, grip: 0.75, drift: 0.75 },
    vmax: 73.5, acc: 23.4, lat: 28, slide: 41, L: 4.55, hw: 0.96, wb: 2.72, R: 0.362, sill: 0.17, roofY: 1.2, cowl: 0.56, rf: -0.18, rr: -0.92, deck: -2.02, B: -0.86, roofHW: 0.5, flare: 1.1, tuck: 0.06,
    top: [[-2.28, 0.87], [-2.05, 0.86], [-1.4, 0.86], [-0.5, 0.8], [0.4, 0.8], [1.2, 0.78], [1.8, 0.7], [2.28, 0.58]], plan: [[-2.28, 0.76], [-2.0, 0.88], [-1.4, 0.96], [-0.3, 0.86], [0.6, 0.88], [1.35, 0.94], [1.85, 0.88], [2.12, 0.76], [2.28, 0.62]], wing: 'duck', door: [-0.78, 0.42] },
  { id: 'falco', look: 2, name: 'Falco', kind: 'Mid-engine wedge', blurb: 'Fastest on the straights, wide in the corners.', stats: { speed: 0.96, accel: 0.75, grip: 0.65, drift: 0.55 },
    vmax: 76.5, acc: 23.8, lat: 27, slide: 38.5, L: 4.55, hw: 1.0, wb: 2.68, R: 0.362, sill: 0.15, roofY: 1.08, cowl: 1.22, rf: 0.2, rr: -0.42, deck: -1.78, B: -0.5, roofHW: 0.5, flare: 1.25, tuck: 0.075,
    top: [[-2.28, 0.86], [-1.9, 0.87], [-1.2, 0.84], [-0.3, 0.72], [0.8, 0.7], [1.45, 0.67], [1.9, 0.55], [2.28, 0.42]], plan: [[-2.28, 0.9], [-1.9, 0.98], [-1.25, 1.0], [-0.35, 0.93], [0.4, 0.87], [1.3, 0.96], [1.85, 0.9], [2.12, 0.78], [2.28, 0.62]], wing: 'big', door: [-0.3, 0.86] },
  { id: 'bruto', look: 3, name: 'Bruto', kind: 'Heavy coupe', blurb: 'All launch and sideways. Loves a long drift.', stats: { speed: 0.8, accel: 0.95, grip: 0.5, drift: 1 },
    vmax: 74.5, acc: 26.2, lat: 26.2, slide: 43.5, L: 4.75, hw: 0.99, wb: 2.86, R: 0.375, sill: 0.2, roofY: 1.29, cowl: 0.56, rf: -0.12, rr: -0.96, deck: -1.7, B: -0.8, roofHW: 0.55, flare: 1.2, tuck: 0.05,
    top: [[-2.37, 0.95], [-2.1, 0.95], [-1.35, 0.95], [-0.4, 0.87], [0.5, 0.88], [1.4, 0.88], [2.05, 0.84], [2.37, 0.79]], plan: [[-2.37, 0.86], [-2.05, 0.94], [-1.4, 0.98], [-0.3, 0.9], [0.6, 0.91], [1.4, 0.97], [2.05, 0.93], [2.26, 0.87], [2.37, 0.8]], wing: 'lip', door: [-0.7, 0.44] },
];
export const LIVERIES = [
  { name: 'Ember', c: ['#d9341c', '#fff1dc', '#1b1420'], pat: 0, num: '7' }, { name: 'Tide', c: ['#0e5f7c', '#ffb45c', '#0b1f2c'], pat: 1, num: '23' },
  { name: 'Bone', c: ['#efe3cc', '#c4371f', '#203050'], pat: 2, num: '4' }, { name: 'Saffron', c: ['#f2a30f', '#25202c', '#fff4dd'], pat: 3, num: '51' },
  { name: 'Moss', c: ['#1f4a34', '#e8d9a6', '#0e1c16'], pat: 0, num: '12' }, { name: 'Violet', c: ['#4b2a7b', '#ff9aa8', '#150b26'], pat: 1, num: '88' },
  { name: 'Ice', c: ['#bcd7e6', '#17324f', '#ff6a3d'], pat: 2, num: '30' }, { name: 'Ink', c: ['#17171d', '#ff7a2f', '#f2e6d2'], pat: 3, num: '66' },
  // Earned with suns. Looks only: every car and road is open from the start.
  { name: 'First Light', c: ['#f6b7a0', '#5b3f8c', '#fff4e8'], pat: 1, num: '3', suns: 3 }, { name: 'High Noon', c: ['#f7f1e1', '#e8a21c', '#c23a1e'], pat: 0, num: '12', suns: 8 },
  { name: 'Last Ember', c: ['#5a1024', '#ff8f3a', '#1a0b12'], pat: 2, num: '19', suns: 14 }, { name: 'Long Light', c: ['#0d2b3a', '#7df5c8', '#f4c95d'], pat: 3, num: '24', suns: 21 },
];

function curve(pts) { // smooth interpolation through [x, y] knots
  return x => {
    if (x <= pts[0][0]) return pts[0][1]; const n = pts.length; if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0; while (x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, t = (x - x0) / h;
    const m = k => (k <= 0 ? (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]) : k >= n - 1 ? (pts[n - 1][1] - pts[n - 2][1]) / (pts[n - 1][0] - pts[n - 2][0]) : (pts[k + 1][1] - pts[k - 1][1]) / (pts[k + 1][0] - pts[k - 1][0]));
    const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i) + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m(i + 1);
  };
}
function loft(stations, section, pick, bumper) {
  const out = {}, put = (k, ...v) => { const a = out[k] || (out[k] = []); for (const p of v) a.push(p[0], p[1], p[2]); };
  const S = stations.map(z => section(z).map(([x, y]) => [x, y, z]));
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < S[i].length - 1; j++) {
    const k = pick(stations[i], stations[i + 1], j), a = S[i][j], b = S[i][j + 1], c = S[i + 1][j], d = S[i + 1][j + 1], f = p => [-p[0], p[1], p[2]];
    put(k, a, b, d, a, d, c); put(k, f(a), f(d), f(b), f(a), f(c), f(d));
  }
  if (bumper) for (const [s, front] of [[S[0], 0], [S.at(-1), 1]]) for (let j = 0; j < s.length - 1; j++) {
    if (s[j][1] === s[j + 1][1]) continue; // The flat underside already spans this strip.
    // Subdivide across the face so the lamps wrap around the corners.
    // Use the same displacement on the adjacent panels to keep the seams shut.
    const row = (p, u) => [p[0] * u, p[1], p[2]];
    for (let i = -8; i < 8; i++) {
      const a = row(s[j], i / 8), b = row(s[j + 1], i / 8);
      const c = row(s[j], (i + 1) / 8), d = row(s[j + 1], (i + 1) / 8);
      if (front) put('paint', a, c, d, a, d, b);
      else put('paint', a, d, c, a, b, d);
    }
  }
  if (bumper) {
    const p = out.paint;
    for (let i = 0; i < p.length; i += 3) p[i + 2] = bumper(p[i], p[i + 1], p[i + 2]);
  }
  /* a flat stretch at a cap gives triangles with no area: no normal, so they would draw as white dots */
  const solid = a => { const r = []; for (let i = 0; i < a.length; i += 9) { const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = a[i + 5] - a[i + 2], vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = a[i + 8] - a[i + 2]; if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) > 1e-6) for (let j = 0; j < 9; j++) r.push(a[i + j]); } return r; };
  const geo = {}; for (const k in out) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(solid(out[k]), 3)); geo[k] = toCreasedNormals(g, k === 'glass' ? 0.9 : 0.65); }
  return geo;
}

/* Parts that come off, first to go listed last. They sit at the end of the trim, so drawing less of it hides them.
   `loose` and `gone` are the health at which each starts to rattle and falls off; `hang` is how it sags. */
export const PARTS = [
  { name: 'wing', loose: 38, gone: 20, hang: [0.1, 0.05, 0.2], shake: 0.05 }, { name: 'mirrorR', loose: 60, gone: 46, hang: [0.3, 0, 0.75], shake: 0.14 },
  { name: 'lip', loose: 70, gone: 52, hang: [0.03, 0.03, 0.055], shake: 0.012 }, { name: 'mirrorL', loose: 90, gone: 80, hang: [0.3, 0, -0.75], shake: 0.14 },
];
function split(T) {
  const count = l => l.reduce((n, g) => n + g.attributes.position.count, 0), T0 = T.filter(g => !g.userData.part), lists = PARTS.map(p => T.filter(g => g.userData.part === p.name)), trim = merge([...T0, ...lists.flat()]); let at = count(T0);
  const parts = PARTS.map((p, i) => {
    const geo = new THREE.BufferGeometry(), start = at, n = count(lists[i]), box = new THREE.Box3(), v = new THREE.Vector3(); for (const k in trim.attributes) geo.setAttribute(k, trim.attributes[k]); geo.setDrawRange(start, n); at += n;
    for (let j = start; j < start + n; j++) box.expandByPoint(v.fromBufferAttribute(trim.attributes.position, j)); geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const mid = box.getCenter(new THREE.Vector3());
    if (p.name.startsWith('mirror')) mid.x = mid.x > 0 ? box.min.x : box.max.x; if (p.name === 'lip') mid.x = box.min.x; if (p.name === 'wing') mid.set(box.min.x * 0.6, box.min.y, mid.z); // where it still holds on
    return { ...p, geo, start, pivot: mid };
  });
  return { trim, parts, whole: at, spare: [] };
}

const cache = {};
function buildBody(c) {
  if (cache[c.id]) return cache[c.id];
  const top = curve(c.top), plan = curve(c.plan), zw = [c.wb / 2, -c.wb / 2], Ra = c.R + 0.055, h = c.L / 2;
  const arch = z => { let y = c.sill + 0.07 * smooth(h - 0.6, h, Math.abs(z)); for (const w of zw) { const d = Math.abs(z - w); if (d < Ra) y = Math.max(y, c.R + Math.sqrt(Ra * Ra - d * d)); } return y; };
  const fend = z => c.flare * Math.max(...zw.map(w => Math.exp(-(((z - w) / (Ra * 1.25)) ** 4)))), hip = z => Math.exp(-(((z + c.wb / 2) / 0.62) ** 2));
  /* bumpers: the last bit of each end curls in towards mid height like a real nose */
  const curl = z => { const r = z > 0 ? 0.34 : 0.24, t = clamp((Math.abs(z) - (h - r)) / r); return 1 - Math.sqrt(1 - t * t); }, mid = z => (z > 0 ? lerp(c.sill, top(z), 0.42) : lerp(c.sill, top(z), 0.52));
  const st = new Set(); for (let i = 0; i <= 64; i++) st.add(+(-h + (i / 64) * c.L).toFixed(4)); for (let i = 0; i < 12; i++) for (const s of [-1, 1]) st.add(+(s * (h - 0.34 * (1 - Math.sin(Math.PI / 2 * i / 12)))).toFixed(4)); for (const w of zw) for (let i = 0; i <= 22; i++) st.add(+(w - Ra * Math.cos(Math.PI * i / 22)).toFixed(4));
  const Z = [...st].sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.004);
  // Crown the nose and tail, fading the setback before the wheel openings.
  const bumper = (x, y, z) => {
    const edge = smooth(c.wb / 2 + Ra, h, Math.abs(z));
    const u = x / c.hw, v = (y - mid(z)) / 0.36;
    return z - Math.sign(z) * edge * (0.13 * u ** 2 + 0.09 * u ** 4 + 0.045 * v ** 2);
  };
  const g = loft(Z, z => {
    const H = top(z), W = plan(z), f = fend(z), q = hip(z), side = clamp(1 - f), B = Math.min(arch(z), H - 0.09), sh = Math.max(H - 0.15 + 0.03 * q, B + 0.03), e = curl(z), m = mid(z), y = t => lerp(B, sh, t);
    return [[W - 0.13, B], [W - 0.03 + 0.045 * f, B], [W + 0.004 + 0.062 * f, y(0.07)], [W - c.tuck * side + 0.06 * f, y(0.36)], [W - c.tuck * 0.45 * side + 0.06 * f, y(0.62)], [W + 0.016 + 0.055 * f + 0.012 * q, y(0.86)], [W + 0.006 + 0.055 * f, sh + 0.03 * f],
      [W - 0.034 + 0.045 * f, lerp(sh, H, 0.54) + 0.055 * f],
      [W - 0.105 + 0.022 * f, H - 0.014 + 0.07 * f + 0.025 * q],
      [W - 0.17, H + 0.009 + 0.058 * f + 0.02 * q], [W * 0.73, H + 0.016 + 0.032 * f], [W * 0.62, H + 0.03], [W * 0.32, H + 0.042], [0, H + 0.047]]
      .map(([x, yy]) => [x * (1 - 0.09 * e), lerp(yy, m, e * 0.36)]);
  }, () => 'paint', bumper);
  // cabin
  const knots = [[c.deck, top(c.deck)], [c.rr, c.roofY - 0.02], [(c.rr + c.rf) / 2, c.roofY], [c.rf, c.roofY - 0.02], [c.cowl, top(c.cowl)]];
  const roof = curve(knots), belt = top(c.B), full = c.roofY - belt;
  const cs = new Set([c.rf, c.rr, c.B - 0.045, c.B + 0.045]); for (let i = 0; i <= 46; i++) cs.add(lerp(c.deck, c.cowl, i / 46)); const CZ = [...cs].sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.006 || z === c.rf || z === c.rr);
  const cab = loft(CZ, z => {
    const y0 = top(z) + 0.012, y1 = Math.max(roof(z), y0 + 0.004), hh = y1 - y0, k = clamp(hh / 0.28), wb = plan(z) * 0.85, wr = lerp(wb * 0.93, c.roofHW, smooth(0, 1, hh / full));
    return [[wb, y0 - 0.05], [lerp(wb, wr, 0.5) + 0.022 * k, y0 + hh * 0.48], [wr + 0.028 * k, y1 - 0.06 * k], [wr - 0.046, y1 - 0.022 * k], [wr * 0.72, y1 + 0.006 * k], [wr * 0.4, y1 + 0.027 * k], [0, y1 + 0.035 * k]];
  }, (z0, z1, j) => {
    const z = (z0 + z1) / 2, hh = roof(z) - top(z);
    if (j <= 1) return hh > 0.13 && Math.abs(z - c.B) > 0.044 && z > c.deck + (c.B - c.deck) * 0.42 ? 'glass' : 'paint';
    if (j === 2) return 'paint'; return z > c.rf - 0.004 || z < c.rr + 0.004 ? (hh > 0.035 ? 'glass' : 'paint') : 'paint';
  });
  // everything bolted on: floor, splitter, skirts, diffuser, mirrors, pipes, wings
  const T = [], dk = '#101014', met = '#9a9ca4', wF = plan(h - 0.15), wR = plan(-h + 0.12), yF = top(h - 0.05), yR = top(-h + 0.05), both = fn => { for (const s of [-1, 1]) fn(s); };
  /** Mark what `fn` adds as a part that can come off. */
  const part = (name, fn) => { const n = T.length; fn(); for (let i = n; i < T.length; i++) T[i].userData.part = name; };
  T.push(box(c.hw * 1.56, 0.1, c.L * 0.88, dk, 0, c.sill + 0.05, 0));
  for (const w of zw) both(s => { const k = new THREE.CylinderGeometry(Ra, Ra, 0.42, 24, 1, false); k.rotateZ(Math.PI / 2); k.translate(s * (plan(w) - 0.25), c.R, w); T.push(paint(k, '#060608')); });
  // Sample the splitter and diffuser across their width to follow the bumper crown.
  // Both faces share a footprint so the thin outer edges remain vertical.
  const blade = (z0, z1, out, y, th, col = dk) => {
    const P = [], curved = z0 < -h || z1 > h, n = curved ? 8 : 14, spans = curved ? 10 : 1;
    const quad = (...v) => { for (const k of [0, 1, 2, 0, 2, 3]) P.push(...v[k]); };
    const rows = Array.from({ length: n + 1 }, (_, i) => {
      const z = lerp(z0, z1, i / n), zz = clamp(z, -h + 0.001, h - 0.001);
      const width = plan(zz) * (1 - 0.09 * curl(zz)) + out - Math.max(0, Math.abs(z) - h) * 1.4;
      return Array.from({ length: spans + 1 }, (_, j) => {
        const x = width * (2 * j / spans - 1), depth = curved ? bumper(x, y + th, z) : z;
        return [[x, y, depth], [x, y + th, depth]];
      });
    });
    for (let i = 0; i < n; i++) for (let j = 0; j < spans; j++) {
      const [a, A] = rows[i][j], [b, B] = rows[i + 1][j];
      const [d, D] = rows[i][j + 1], [e, E] = rows[i + 1][j + 1];
      quad(A, B, E, D); quad(a, d, e, b);
      if (!j) quad(a, b, B, A);
      if (j === spans - 1) quad(d, D, E, e);
      if (!i) quad(d, a, A, D);
      if (i === n - 1) quad(b, e, E, B);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); T.push(paint(g, col));
  };
  part('lip', () => blade(h - 0.42, h + 0.035, 0.012, c.sill - 0.03, 0.022)); blade(-c.wb / 2 + Ra + 0.02, c.wb / 2 - Ra - 0.02, 0.035, c.sill - 0.03, 0.05); blade(-h - 0.02, -h + 0.34, -0.04, c.sill + 0.045, 0.026);
  part('lip', () => both(s => { const cn = new THREE.BoxGeometry(0.018, 0.13, 0.2); cn.translate(s * (wF - 0.02), c.sill + 0.03, bumper(wF - 0.02, c.sill, h - 0.2)); T.push(paint(cn, dk)); }));
  for (let k = -2; k <= 2; k++) { const fin = new THREE.BoxGeometry(0.018, 0.1, 0.32); fin.rotateX(-0.2); fin.translate(k * wR * 0.27, c.sill + 0.035, bumper(k * wR * 0.27, c.sill + 0.07, -h) + 0.16); T.push(paint(fin, '#1b1b20')); }
  const mz = c.cowl - 0.36; both(s => part(s < 0 ? 'mirrorR' : 'mirrorL', () => { const m = new THREE.SphereGeometry(0.1, 14, 10); m.scale(1.1, 0.55, 0.55); m.rotateY(-s * 0.2); m.translate(s * (plan(mz) + 0.05), top(mz) + 0.125, mz); const arm = new THREE.BoxGeometry(0.17, 0.02, 0.06); arm.rotateZ(s * 0.36); arm.translate(s * (plan(mz) - 0.05), top(mz) + 0.075, mz + 0.01); T.push(paint(m, dk), paint(arm, dk)); }));
  /* pipes: where they sit is part of each car's face from behind */
  const pipe = [[0.34, 0.12, 0.052, 0], [0.62, 0.11, 0.062, 1], [0.13, 0.4, 0.06, 0], [0.66, 0.1, 0.066, 1]][c.look], ey = c.sill + pipe[1], ez = -h + 0.02;
  both(s => { for (let k = 0; k <= pipe[3]; k++) { const x = s * (wR * pipe[0] - k * 0.15), o = new THREE.CylinderGeometry(pipe[2], pipe[2] * 0.96, 0.17, 18, 1, true); o.rotateX(Math.PI / 2); o.translate(x, ey, ez); const rim = new THREE.TorusGeometry(pipe[2], 0.008, 8, 20); rim.translate(x, ey, ez - 0.085); const inn = new THREE.CircleGeometry(pipe[2] * 0.96, 16); inn.rotateY(Math.PI); inn.translate(x, ey, ez - 0.02); T.push(paint(o, met), paint(rim, '#d6d8de'), paint(inn, '#050506')); } });
  /** A wing section swept across the car, with a slight droop towards the tips. */
  const foil = (span, chord, th, x, y, z, tilt, droop = 0.03, col = dk) => { const pr = [[0.5, 0], [0.32, 0.55], [0, 0.6], [-0.35, 0.25], [-0.5, 0.05], [-0.35, -0.1], [0, -0.28], [0.35, -0.3]], P = [], n = 10, at = (i, k) => { const u = i / n * 2 - 1, [a, b] = pr[(k + 8) % 8], cz = a * chord * (1 - 0.18 * u * u), cy = b * th, C = Math.cos(tilt), S = Math.sin(tilt); return [x + u * span / 2, y + cy * C - cz * S - droop * u * u, z + cy * S + cz * C]; };
    for (let i = 0; i < n; i++) for (let k = 0; k < 8; k++) { const a = at(i, k), b = at(i + 1, k), e = at(i + 1, k + 1), d = at(i, k + 1); P.push(...a, ...b, ...e, ...a, ...e, ...d); } for (const i of [0, n]) for (let k = 1; k < 7; k++) { const a = at(i, 0), b = at(i, k), e = at(i, k + 1); i ? P.push(...a, ...e, ...b) : P.push(...a, ...b, ...e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); T.push(paint(toCreasedNormals(g, 0.7), col)); };
  part('wing', () => {
    if (c.wing === 'big') { foil(1.8, 0.34, 0.05, 0, yR + 0.34, -h + 0.2, 0.12, 0.05); both(s => { const e = new THREE.BoxGeometry(0.016, 0.13, 0.36); e.translate(s * 0.9, yR + 0.28, -h + 0.19); const p = new THREE.BoxGeometry(0.022, 0.38, 0.13); p.rotateX(0.3); p.translate(s * 0.46, yR + 0.19, -h + 0.3); T.push(paint(e, dk), paint(p, dk)); }); }
    if (c.wing === 'duck') foil(wR * 1.7, 0.26, 0.045, 0, yR + 0.055, -h + 0.16, 0.26, 0.03);
    if (c.wing === 'lip') foil(wR * 1.8, 0.2, 0.04, 0, yR + 0.115, -h + 0.16, 0.16, 0.03);
    if (c.wing === 'hatch') {
      // Leave daylight between the roof crown and the blade even from behind.
      const y = c.roofY + 0.145, z = c.rr - 0.16;
      foil(1.37, 0.35, 0.075, 0, y, z, 0.13, 0.026, '#26272e');
      both(s => {
        const mount = new THREE.BoxGeometry(0.048, 0.23, 0.12);
        mount.rotateX(-0.45); mount.translate(s * 0.46, y - 0.105, z + 0.08);
        const tip = new THREE.BoxGeometry(0.024, 0.10, 0.30);
        tip.rotateX(0.13); tip.translate(s * 0.685, y - 0.03, z);
        T.push(paint(mount, dk), paint(tip, dk));
      });
    }
  });
  const fin = new THREE.ConeGeometry(0.05, 0.1, 4); fin.scale(0.3, 0.6, 1.6); fin.translate(0, c.roofY + 0.045, c.rr + 0.16); if (c.look !== 2) T.push(paint(fin, dk));
  const mergeP = list => { const l = list.filter(Boolean).map(q => { q = q.index ? q.toNonIndexed() : q; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; }); return merge(l); };
  const tailX = wR * 0.78, tailY = c.sill + (yR - c.sill) * 0.66;
  return (cache[c.id] = { paint: mergeP([g.paint, cab.paint]), glass: mergeP([cab.glass]), ...split(T), tailAt: [tailX, tailY, bumper(tailX, tailY, -h)], exhaust: [wR * pipe[0] - pipe[3] * 0.075, ey, ez - 0.09], pipeR: pipe[2] * (1 + pipe[3] * 0.7),
    dims: { dim: [h, wF * 0.93, wR * 0.93, c.sill], face: [lerp(c.sill + 0.07, mid(h), 0.36), lerp(yF, mid(h), 0.36), lerp(c.sill + 0.07, mid(-h), 0.36), lerp(yR, mid(-h), 0.36)], plan: [c.cowl, c.rr, c.wb / 2, c.R], belt } });
}

let wheelGeo;
function wheelGeometry() {
  if (wheelGeo) return wheelGeo; const parts = [], prof = [[0.66, -0.36], [0.93, -0.36], [0.985, -0.3], [1, -0.2], [1, 0.2], [0.985, 0.3], [0.93, 0.36], [0.66, 0.36]].map(p => new THREE.Vector2(...p));
  const tyre = new THREE.LatheGeometry(prof, 30); tyre.rotateZ(Math.PI / 2); parts.push(paint(tyre, '#101012'));
  const barrel = new THREE.CylinderGeometry(0.73, 0.69, 0.62, 32, 1, true); barrel.rotateZ(Math.PI / 2); parts.push(paint(barrel, '#26272c'));
  const lip = new THREE.TorusGeometry(0.735, 0.028, 8, 36); lip.rotateY(Math.PI / 2); lip.translate(0.34, 0, 0); parts.push(paint(lip, '#e2e4ea'));
  const wall = new THREE.TorusGeometry(0.86, 0.012, 6, 36); wall.rotateY(Math.PI / 2); wall.translate(0.352, 0, 0); parts.push(paint(wall, '#3a3a40'));
  const disc = new THREE.CylinderGeometry(0.56, 0.56, 0.05, 28); disc.rotateZ(Math.PI / 2); disc.translate(0.02, 0, 0); parts.push(paint(disc, '#6a6c74'), box(0.17, 0.36, 0.24, '#e03a1c', 0.05, 0.42, 0.06)); const back = new THREE.CylinderGeometry(0.7, 0.7, 0.02, 24); back.rotateZ(Math.PI / 2); back.translate(-0.2, 0, 0); parts.push(paint(back, '#08080a'));
  /* split five-spoke: each arm leaves the hub as one and forks towards the rim */
  for (let i = 0; i < 5; i++) { const arm = new THREE.BoxGeometry(0.085, 0.36, 0.15); arm.translate(0.25, 0.2, 0); arm.rotateX(i * TAU / 5); parts.push(paint(arm, '#a9acb6')); for (const o of [-1, 1]) { const f = new THREE.BoxGeometry(0.07, 0.46, 0.062); f.rotateZ(-0.1); f.rotateX(o * 0.34); f.translate(0.285, 0.52, o * 0.085); f.rotateX(i * TAU / 5); parts.push(paint(f, '#c4c7d0')); } }
  const hub = new THREE.CylinderGeometry(0.12, 0.15, 0.1, 14); hub.rotateZ(Math.PI / 2); hub.translate(0.31, 0, 0); parts.push(paint(hub, '#e6e8ec')); return (wheelGeo = merge(parts));
}
export class Wheels {
  constructor(n) { this.mesh = new THREE.InstancedMesh(wheelGeometry(), atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35 }), { key: 'wheel' }), n * 4); this.mesh.castShadow = true; this.mesh.frustumCulled = false; this.a = new THREE.Matrix4(); this.b = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3(); }
  /** `bent` is 0 to 1: the front left wheel leans and wobbles. */
  set(slot, view, spec, steer, spin, susp, bent = 0) {
    for (let i = 0; i < 4; i++) { const side = i & 1 ? 1 : -1, front = i < 2; this.e.set(spin * (side > 0 ? 1 : -1) , (front ? -steer : 0) + (side > 0 ? 0 : Math.PI) + (bent && i === 1 ? bent * (0.1 + 0.05 * Math.sin(spin)) : 0), bent && i === 1 ? bent * (0.16 + 0.05 * Math.cos(spin)) : bent && i === 2 ? -bent * 0.09 : 0); this.p.set(side * (spec.hw - 0.09), spec.R + (susp ? susp[i] : 0), (front ? 1 : -1) * spec.wb / 2); this.a.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(spec.R)); this.b.multiplyMatrices(view.matrixWorld, this.a); this.mesh.setMatrixAt(slot * 4 + i, this.b); }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide(slot) { this.b.makeScale(0, 0, 0); for (let i = 0; i < 4; i++) this.mesh.setMatrixAt(slot * 4 + i, this.b); this.mesh.instanceMatrix.needsUpdate = true; }
}

const numTex = {};
const numberTexture = n => n === 'POLICE' ? (numTex[n] ||= canvasTex(512, 128, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#000'; c.font = '800 118px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 256, 70, 490); }, false)) : numTex[n] || (numTex[n] = canvasTex(256, 256, c => { c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#000'; c.font = '800 190px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(n, 128, 140, 200); }, false));
let trimMat, blobMat, beamMat, flameGeo;
/** The dark patch under a car. */
export const groundShadow = () => blobMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 v; void main(){ v = uv*2. - 1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; void main(){ vec2 q = max(abs(v) - vec2(.52, .70), 0.)/vec2(.48, .30); gl_FragColor = vec4(0., 0., 0., .72*pow(max(1. - length(q), 0.), 1.4)); }' });

/* Everything on the skin of the car that is not a shape: livery, panel gaps, vents, grilles and lights. Coordinates
   are metres on the car. Boxes are placed in units of the nose or tail (0 at the bottom, 1 at the top; 0 at the
   middle, 1 at the corner) so one drawing fits its own body exactly. blk = black parts, hl / tl = lit parts. */
const PAINT_PARS = `varying vec3 vO; varying vec3 vON; uniform vec3 uC1, uC2, uC3, uHead, uTail; uniform float uPat, uLook, uWear, uSeed; uniform sampler2D tNum; uniform vec4 uDoor, uDim, uFace, uPl;
  float st(float v, float a, float b){ float w = fwidth(v)*.75 + .001; return smoothstep(a - w, a + w, v)*smoothstep(b + w, b - w, v); }
  float aa(float d){ float w = fwidth(d)*.8 + 1e-4; return smoothstep(w, -w, d); }
  float sdB(vec2 p, vec2 b, float r, float k){ p.y -= p.x*k; vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
  float bx(vec2 p, vec2 c, vec2 b, float r, float k){ return aa(sdB(p - c, b, r, k)); }
  float rg(vec2 p, vec2 c, float a, float b){ float d = length(p - c); return aa(abs(d - (a + b)*.5) - (b - a)*.5); }
  float hexm(vec2 p){ p *= vec2(1., 1.1547); vec2 a = mod(p, vec2(1., 1.7320)) - vec2(.5, .8660), b = mod(p + vec2(.5, .8660), vec2(1., 1.7320)) - vec2(.5, .8660); vec2 g = dot(a, a) < dot(b, b) ? a : b; g = abs(g); return max(g.x*.8660 + g.y*.5, g.y); }`;
const PAINT_COLOR = `vec3 pc = uC1; vec3 on = normalize(vON); float ax = abs(vO.x), sd = step(.55, abs(on.x)), blk = 0., hl = 0., tl = 0., gl = 0.;
  if (uPat < .5) { float e = st(ax, .085, .27); pc = mix(pc, uC2, e); pc = mix(pc, uC2, st(ax, .30, .318)); }
  else if (uPat < 1.5) { float l = vO.y - .47 - vO.z*.09 - .05*sin(vO.z*1.3); pc = mix(pc, uC3, st(l, -9., 0.)*sd); pc = mix(pc, uC2, st(l, 0., .045)*sd); pc = mix(pc, uC2, st(l, .07, .082)*sd); pc = mix(pc, uC2, st(vO.x, -.42, -.24)*(1. - sd)); pc = mix(pc, uC2, st(vO.x, -.20, -.185)*(1. - sd)); }
  else if (uPat < 2.5) { float l = vO.z*.8 + vO.y*1.1; pc = mix(pc, uC2, st(l, -1.35, -.86)); pc = mix(pc, uC3, st(l, -.78, -.60)); pc = mix(pc, uC3, st(l, -.52, -.46)); }
  else if (uPat < 3.5) { float l = vO.z*.55 + vO.y; pc = mix(pc, uC2, st(ax, -1., .20 + max(0., .16 - vO.z*.07))*(1. - sd)); pc = mix(pc, uC3, st(ax - max(0., .16 - vO.z*.07), .225, .245)*(1. - sd)); pc = mix(pc, uC2, sd*st(l, -.62, -.05)*step(vO.z, -.2)); }
  else { pc = mix(pc, uC2, max(sd*st(vO.z, uDoor.x, uDoor.y)*step(uDoor.w, vO.y), step(uDoor.z + .10, vO.y))); pc = mix(pc, uC3, sd*st(vO.y, uDoor.w + .02, uDoor.w + .055)); vec2 q = vec2((vO.z - (uDoor.x + uDoor.y)*.5)*(vO.x > 0. ? -1. : 1.)/.98, (vO.y - mix(uDoor.w, uDoor.z, .52))/.245) + .5; if (sd > .5 && q == clamp(q, 0., 1.)) pc = mix(pc, vec3(.02, .025, .05), 1. - texture2D(tNum, q).r); }
  vec2 rc = vec2(vO.z - mix(uDoor.x, uDoor.y, .47), vO.y - mix(uDoor.w, uDoor.z, .40)); float rr = length(rc)*1.12;
  if (uPat < 3.5 && sd > .5 && rr < .24) { vec3 disc = mix(vec3(.93, .9, .84), vec3(.03), st(rr, .188, .205)); vec2 q = vec2(rc.x*(vO.x > 0. ? -1. : 1.), rc.y)/.37 + .5; vec4 nt = texture2D(tNum, clamp(q, 0., 1.)); disc = mix(vec3(.03), disc, nt.r); pc = mix(pc, disc, aa(rr - .222)); }
  float cabin = step(uDoor.z + .10, vO.y)*step(vO.z, uPl.x)*step(uPl.y - 1., vO.z); if (uLook > 1.5 && uLook < 2.5) blk = max(blk, cabin*step(.8, vO.y));
  float nose = smoothstep(.12, .30, on.z)*step(uDim.x - .75, vO.z), rear = smoothstep(.12, .30, -on.z)*step(vO.z, -uDim.x + .6)*step(vO.y, uFace.w + .06), up = smoothstep(.55, .75, on.y);
  vec2 pf = vec2(ax, vO.y); vec2 fo = vec2(uDim.y, uFace.y - uFace.x), ro = vec2(uDim.z, uFace.w - uFace.z);
  #define F(a, b) vec2((a)*fo.x, uFace.x + (b)*fo.y)
  #define R(a, b) vec2((a)*ro.x, uFace.z + (b)*ro.y)
  float hx = hexm(vO.xy*34.), mesh = smoothstep(.36, .46, hx), slat = smoothstep(.25, .45, abs(fract(vO.y*26.) - .5)*2. - .2), line = 0., chrome = 0.; vec2 dz = vec2(ax, vO.z);
  if (uLook < .5) {
    float g = bx(pf, F(0., .20), vec2(.44, .105), .05, 0.), g2 = bx(pf, F(0., .72), vec2(.40, .030), .02, 0.), d = bx(pf, F(.83, .22), vec2(.085, .10), .03, .35), h = bx(pf, F(.73, .74), vec2(.165, .062), .03, .16);
    blk = max(blk, nose*max(max(g, g2), max(d, h))); gl = nose*max(g, g2)*mesh; hl = nose*max(bx(pf, F(.73, .86), vec2(.155, .010), .008, .16), bx(pf, F(.91, .68), vec2(.011, .055), .008, 0.)); hl += nose*.55*max(bx(pf, F(.62, .72), vec2(.034, .024), .01, 0.), bx(pf, F(.77, .75), vec2(.034, .024), .01, 0.));
    float t = bx(pf, R(.80, .62), vec2(.115, .095), .035, -.12), w = bx(pf, R(0., .70), vec2(.62, .030), .01, 0.); blk = max(blk, rear*max(max(t, w), max(bx(pf, R(0., .12), vec2(.62, .10), .04, 0.), bx(pf, R(.88, .24), vec2(.03, .07), .02, 0.)))); tl = rear*max(max(bx(pf, R(.80, .86), vec2(.10, .012), .01, -.12), bx(pf, R(.93, .60), vec2(.013, .085), .01, 0.)), max(bx(pf, R(.80, .40), vec2(.10, .012), .01, -.12), bx(pf, R(0., .70), vec2(.58, .007), .005, 0.)*.7));
    blk = max(blk, up*max(bx(dz, vec2(.34, uPl.x + .30), vec2(.12, .055), .02, -.3), bx(dz, vec2(.34, uPl.x + .43), vec2(.10, .018), .01, -.3)));
  } else if (uLook < 1.5) {
    float g = bx(pf, F(0., .36), vec2(.36, .125), .10, 0.), d = bx(pf, F(.86, .22), vec2(.075, .065), .03, .5), h = bx(pf, F(.80, .80), vec2(.135, .040), .025, .34); blk = max(blk, nose*max(g, max(d, h))); gl = nose*g*slat; chrome = nose*aa(abs(sdB(pf - F(0., .36), vec2(.36, .125), .10, 0.)) - .007); hl = nose*max(bx(pf, F(.80, .92), vec2(.125, .008), .006, .34), .8*max(bx(pf, F(.72, .74), vec2(.030, .016), .01, .34), bx(pf, F(.88, .83), vec2(.030, .016), .01, .34)));
    float t = bx(pf, R(0., .70), vec2(.70, .030), .02, 0.), u = bx(pf, R(.90, .60), vec2(.028, .055), .015, 0.); blk = max(blk, rear*max(max(t, u), bx(pf, R(0., .12), vec2(.66, .10), .05, 0.))); tl = rear*max(bx(pf, R(0., .70), vec2(.69, .009), .006, 0.), bx(pf, R(.92, .56), vec2(.009, .058), .006, 0.));
    blk = max(blk, up*max(bx(dz, vec2(.30, uPl.x + .62), vec2(.035, .20), .02, 0.), bx(dz, vec2(.37, uPl.x + .62), vec2(.014, .17), .01, 0.))); blk = max(blk, sd*bx(vO.zy, vec2(uPl.z - uPl.w - .20, .52), vec2(.075, .085), .02, -.25)); chrome = max(chrome, sd*bx(vO.zy, vec2(uPl.z - uPl.w - .20, .52), vec2(.075, .006), .004, -.25));
  } else if (uLook < 2.5) {
    float g = bx(pf, F(.60, .24), vec2(.20, .080), .03, .42), h = bx(pf, F(.80, .84), vec2(.15, .034), .02, .30); blk = max(blk, nose*max(max(g, h), bx(pf, F(0., .10), vec2(.20, .035), .02, 0.))); gl = nose*g*mesh; hl = nose*max(bx(pf, F(.80, .92), vec2(.145, .010), .006, .30), max(bx(pf, F(.95, .60), vec2(.010, .060), .006, .0), bx(pf, F(.80, .66), vec2(.055, .008), .006, -.5)));
    float p = bx(pf, R(0., .60), vec2(.82, .125), .06, 0.); blk = max(blk, rear*max(p, bx(pf, R(0., .05), vec2(.70, .10), .04, 0.))); gl = max(gl, rear*p*mesh); tl = rear*max(bx(pf, R(.58, .78), vec2(.30, .011), .008, .10), max(bx(pf, R(.88, .56), vec2(.075, .009), .006, -.75), bx(pf, R(.58, .66), vec2(.16, .007), .005, .10)*.6)); gl *= 1. - min(tl, 1.);
    float sl = smoothstep(.35, .5, abs(fract(vO.z*8.5) - .5)); blk = max(blk, up*bx(dz, vec2(0., uPl.y - .72), vec2(.34, .50), .06, 0.)*mix(.55, 1., sl)); blk = max(blk, up*bx(dz, vec2(.30, uPl.x + .42), vec2(.15, .075), .03, .35)); blk = max(blk, sd*bx(vO.zy, vec2(-uPl.z + uPl.w + .34, .56), vec2(.21, .115), .05, -.42));
  } else {
    float h = bx(pf, F(0., .74), vec2(.88, .085), .035, 0.), g = bx(pf, F(0., .18), vec2(.50, .075), .03, 0.); blk = max(blk, nose*max(max(h, g), bx(pf, F(.86, .20), vec2(.06, .07), .02, 0.))); gl = nose*max(g, h*step(ax, uDim.y*.52))*mesh; hl = nose*max(max(rg(pf, F(.86, .74), .046, .060), rg(pf, F(.66, .74), .046, .060)), .5*max(aa(length(pf - F(.86, .74)) - .026), aa(length(pf - F(.66, .74)) - .026)));
    float t = bx(pf, R(0., .70), vec2(.88, .085), .03, 0.); blk = max(blk, rear*max(t, bx(pf, R(0., .10), vec2(.66, .095), .04, 0.))); float seg = st(fract((ax/uDim.z - .30)/.215), .10, .90)*st(ax/uDim.z, .30, .945); tl = rear*seg*bx(pf, R(0., .70), vec2(.88, .055), .01, 0.)*(.45 + .55*st(vO.y, uFace.z + ro.y*.70 - .012, uFace.z + ro.y*.70 + .06));
    float sc = bx(dz, vec2(0., uPl.x + .72), vec2(.25, .30), .05, 0.); blk = max(blk, up*sc*mix(.7, 1., smoothstep(.3, .5, abs(fract(vO.z*11.) - .5)))); blk = max(blk, up*bx(dz, vec2(.52, uPl.x + .62), vec2(.045, .16), .02, 0.)); blk = max(blk, sd*bx(vO.zy, vec2(uPl.z - uPl.w - .19, .60), vec2(.05, .07), .01, -.2));
  }
  // Smoked tail panel with a polished upper edge and a recessed centre badge.
  float trimY = uLook < .5 ? .66 : uLook < 1.5 ? .70 : uLook < 2.5 ? .63 : .70;
  vec2 lens = R(0., trimY);
  float surround = rear*bx(pf, lens, vec2(ro.x*.96, ro.y*.155), .065, -.018);
  blk = max(blk, surround*.94);
  chrome = max(chrome, rear*bx(pf, lens + vec2(0., ro.y*.16), vec2(ro.x*.84, .005), .004, -.018)*.42);
  float emblem = abs(uLook - 2.) < .5 ? 0. : rear*bx(pf, lens, vec2(.062, .031), .018, 0.);
  tl *= 1. - emblem;
  chrome = max(chrome, emblem*st(pf.y - lens.y - ax*.38, -.022, -.009));
  /* panel gaps: doors, bonnet, boot, and a fuel flap on one side */
  line = sd*step(uDoor.w, vO.y)*max(st(vO.z, uDoor.x - .005, uDoor.x + .005), st(vO.z, uDoor.y - .005, uDoor.y + .005)); line = max(line, sd*st(vO.y, uDoor.w - .005, uDoor.w + .005)*st(vO.z, uDoor.x, uDoor.y));
  line = max(line, up*st(ax - .06*(uDim.x - vO.z), uDim.y*.68, uDim.y*.68 + .010)*step(uPl.x - .1, vO.z)); line = max(line, up*st(vO.z, uDim.x - .335, uDim.x - .325)*step(ax, uDim.y*.70)); line = max(line, step(vO.x, 0.)*sd*rg(vO.zy, vec2(-uPl.z - .02, uDoor.z + .02), .060, .068));
  float hd = sd*bx(vO.zy, vec2(uDoor.x + .16, uDoor.z - .055), vec2(.075, .010), .008, 0.);
  blk = max(blk, st(vO.y, -1., uDim.w + .035)); blk = clamp(blk, 0., 1.); pc *= 1. - .82*line; pc = mix(pc, vec3(.02), hd*.8); vec3 bc = mix(vec3(.012, .012, .015), vec3(.085, .085, .095), clamp(gl, 0., 1.)); pc = mix(pc*.82, bc, blk); pc = mix(pc, vec3(.75, .76, .8), clamp(chrome, 0., 1.)); pc *= 1. - .8*min(1., hl + tl);
  /* wear: long scratches first, then paint worn to primer and bare metal where cars get hit, then soot and one dead lamp */
  float bare = 0., rough = 0.; if (uWear > .004) {
    vec2 sp = (abs(on.y) > .6 ? vO.xz : sd > .5 ? vO.zy : vO.xy) + uSeed*vec2(3.7, 1.9); vec4 a = nz(sp*.31), b = nz(sp.yx*vec2(.09, .9) + .37), c = nz(sp*.85 + .11);
    float ends = smoothstep(.55, 1., abs(vO.z)/uDim.x), low = smoothstep(.85, .25, vO.y), hot = clamp(ends*.8 + sd*(.35 + .4*low) + .12, 0., 1.), w = uWear*(.35 + .75*hot);
    float line2 = smoothstep(.022, .0, abs(b.r - .5) - .010*w)*smoothstep(.62 - w*.5, .72 - w*.5, a.g), m = a.r*.78 + c.g*.22;
    float chip = smoothstep(.70 - w*.30, .73 - w*.30, m), core = smoothstep(.76 - w*.30, .79 - w*.30, m); bare = max(core, line2*.7)*(1. - blk); rough = max(chip, line2)*(1. - blk);
    pc = mix(pc, vec3(.21, .20, .19), rough); pc = mix(pc, vec3(.52, .52, .54), bare*.85);
    float soot = smoothstep(.45, 1.1, uWear + ends*.25 + (c.a - .5)*.5)*smoothstep(-.2, .9, vO.z/uDim.x + (a.b - .5)); pc *= 1. - .78*soot; pc = mix(pc, vec3(.17, .12, .08), .55*uWear*low*smoothstep(.35, .7, c.r)); rough = max(rough, max(soot, uWear*.35));
    float dead = step(.38, uWear)*step(0., vO.x*(fract(uSeed*7.) > .5 ? 1. : -1.)); hl *= 1. - dead*.97; tl *= 1. - step(.62, uWear)*step(vO.x*(fract(uSeed*7.) > .5 ? 1. : -1.), 0.)*.95;
  }
  diffuseColor.rgb = pc*mix(.5, 1., smoothstep(.12, .42, vO.y));`;
/* Dents push the skin in, most at the corners, and a hard enough life buckles the bonnet. */
const PAINT_VERT = `vO = position; vON = normal; if (uWear > .004) {
    float e = smoothstep(.5, 1., abs(position.z)/uDim.x), low = smoothstep(uDim.w + .06, uDim.w + .2, position.y); vec3 c = sin(position*vec3(5.3, 8.1, 4.7) + uSeed*vec3(9., 5., 7.));
    float in1 = max(c.x*c.y + c.z*.6, 0.)*low; transformed -= normalize(vec3(position.x, position.y*.25, position.z*.5) + 1e-4)*in1*uWear*(.022 + .13*e); transformed.y += c.y*c.z*uWear*.045*e*low;
    float buckle = exp(-pow((position.z - uPl.x - .52)/.20, 2.))*smoothstep(uFace.y - .02, uFace.y + .05, position.y)*smoothstep(.35, .85, uWear); transformed.y += .15*buckle*(1. - .35*abs(position.x)); }`;
/* Cracks spread from two hits, front and back. */
const GLASS_CRACK = `if (uWear > .2) { vec2 p = vO.xy - vec2((fract(uSeed*5.) - .5)*.6, uRoof - .2); float r = length(p), w = max(.0035, fwidth(r)*.55), g = (atan(p.y, p.x)/6.2832 + .5)*13. + .025*sin(r*9. + uSeed*20.), id = floor(g), h1 = fract(sin(id*12.99 + uSeed*78.)*43758.5), side = abs(fract(g) - .5);
    float ray = smoothstep(w*1.6, w*.4, (.5 - side)*r*.483)*step(.03, r)*(1. - smoothstep(.16 + .30*h1, .22 + .42*h1, r)), q = r*(1. + .3*(side - .25)) + h1*.05, web = smoothstep(w*1.4, w*.3, abs(fract(q/.15) - .5)*.15)*step(.45, h1), k = max(ray, web*.75)*smoothstep(uWear*1.1, uWear*.5, r)*smoothstep(.12, .3, abs(normalize(vON).z));
    k = max(k, smoothstep(.035, .012, r)*.8); totalEmissiveRadiance += (uHorizon*.35 + .03)*k; }`;
export class CarView extends THREE.Group {
  constructor(spec, livery, night) {
    super(); this.spec = spec; const b = this.body = buildBody(spec), c = livery.c.map(x => new THREE.Color(x)), [d0, d1] = spec.door; this.shell = new THREE.Group(); this.add(this.shell);
    const D = b.dims; this.uniforms = { uC1: { value: c[0] }, uC2: { value: c[1] }, uC3: { value: c[2] }, uPat: { value: livery.pat }, tNum: { value: numberTexture(livery.num) }, uDoor: { value: new THREE.Vector4(d0, d1, D.belt - 0.04, spec.sill + 0.13) }, uLook: { value: spec.look }, uDim: { value: new THREE.Vector4(...D.dim) }, uFace: { value: new THREE.Vector4(...D.face) }, uPl: { value: new THREE.Vector4(...D.plan) }, uHead: { value: new THREE.Color('#fff0d8').multiplyScalar(night ? 9 : 3.4) }, uTail: { value: new THREE.Color(1, 0.05, 0.03) }, uWear: { value: 0 }, uSeed: { value: Math.random() }, uRoof: { value: spec.roofY } }; this.deadSide = this.uniforms.uSeed.value * 7 % 1 > 0.5 ? 1 : -1; this.wear = 0; this.fallen = PARTS.map(() => 0);
    const paintMat = this.paintMat = atmos(new THREE.MeshPhysicalMaterial({ roughness: 0.27, metalness: 0.39, clearcoat: 1, clearcoatRoughness: 0.105, envMapIntensity: 1.7 }), {
      key: 'paint', uniforms: this.uniforms, vPars: 'varying vec3 vO; varying vec3 vON; uniform float uWear, uSeed; uniform vec4 uDim, uPl, uFace;', vMain: PAINT_VERT, fPars: PAINT_PARS, fColor: PAINT_COLOR,
      fRough: 'float gloss = smoothstep(uDim.w + .05, uDim.w + .15, vO.y); roughnessFactor = mix(.9, mix(mix(roughnessFactor, .55, blk), .7 - .25*bare, rough), gloss);', fLights: 'material.clearcoat *= gloss*(1. - rough);',
      fNormal: 'if (uWear > .004) { vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, facet, clamp(uWear*1.5, 0., .9))); nonPerturbedNormal = normal; }', fEmissive: 'totalEmissiveRadiance += uHead*hl + uTail*tl;',
    });
    const glassMat = this.glassMat = atmos(new THREE.MeshStandardMaterial({ color: '#0a0d13', roughness: 0.05, metalness: 0.1, envMapIntensity: 1.2 }), { key: 'glass', uniforms: this.uniforms, vPars: 'varying vec3 vO; varying vec3 vON;', vMain: 'vO = position; vON = normal;', fPars: 'varying vec3 vO; varying vec3 vON; uniform float uWear, uSeed, uRoof;',
      fEmissive: GLASS_CRACK + '{ vec3 V = normalize(vWPos - cameraPosition), N = inverseTransformDirection(normal, viewMatrix), R = reflect(V, N); float fr = .035 + .6*pow(1. - clamp(-dot(V, N), 0., 1.), 3.); vec3 sk = mix(uHorizon, uMid, smoothstep(0., .35, R.y)); sk = mix(sk, uZenith, smoothstep(.3, .95, R.y)); sk = mix(uHorizon*.12, sk, smoothstep(-.03, .03, R.y)); totalEmissiveRadiance += sk*fr*(1. - uMoon*.6); }' });
    trimMat ||= atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.55 }), { key: 'trim' });
    // Its own view of the shared trim, so each car can lose its own parts. Handed back in `dispose`.
    const trim = this.trim = b.spare.pop() || (() => { const g = new THREE.BufferGeometry(); for (const k in b.trim.attributes) g.setAttribute(k, b.trim.attributes[k]); g.boundingSphere = b.trim.boundingSphere; return g; })(); trim.setDrawRange(0, b.whole);
    for (const [g, m] of [[b.paint, paintMat], [b.glass, glassMat], [trim, trimMat]]) { const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; this.shell.add(x); }
    /* exhaust flames: two crossed cones of light per side, driven by the boost level */
    flameGeo ||= (() => { const g = new THREE.CylinderGeometry(1, 0.35, 1, 14, 8, true); g.rotateX(Math.PI / 2); g.translate(0, 0, -0.5); return g; })();
    this.fl = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uK: { value: new THREE.Vector2(0, Math.random() * 9) }, uTime: U.uTime }; this.flameMat = new THREE.ShaderMaterial({ uniforms: this.fl, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      vertexShader: 'uniform vec2 uK; uniform float uTime; varying float z; varying vec3 N, E, X; void main(){ z = -position.z; X = normalize(normalMatrix*vec3(0., 0., 1.)); float w = sin(uTime*71. + uK.y + z*9.)*.10 + sin(uTime*43. + z*15.)*.08; vec3 p = position; p.xy *= mix(1., .16, pow(z, .8))*(1. + w*z); p.z *= 1. + w*.8; vec4 e = modelViewMatrix*vec4(p, 1.); E = -normalize(e.xyz); N = normalize(normalMatrix*vec3(normal.xy, 0.)); gl_Position = projectionMatrix*e; }',
      fragmentShader: 'uniform vec3 uA, uB; uniform vec2 uK; varying float z; varying vec3 N, E, X; void main(){ vec3 e = normalize(E), q = e - X*dot(e, X); float l = length(q), f = mix(.55, pow(abs(dot(normalize(N), q/max(l, 1e-4))), 1.6), smoothstep(.05, .45, l)), a = f*pow(1. - z, 1.3)*smoothstep(0., .04, z); float dia = .75 + .45*sin(z*34.)*(1. - z); vec3 c = mix(uA, uB, smoothstep(0., .22, z)); gl_FragColor = vec4(c*a*dia*uK.x, 0.); }' });
    this.flames = [-1, 1].map(s => { const m = new THREE.Mesh(flameGeo, this.flameMat); m.position.set(b.exhaust[0] * s, b.exhaust[1], b.exhaust[2]); m.renderOrder = 19; m.visible = false; m.frustumCulled = false; this.shell.add(m); return m; });
    const bl = this.blob = new THREE.Mesh(new THREE.PlaneGeometry(spec.hw * 2 + 0.9, spec.L + 1).rotateX(-Math.PI / 2), groundShadow()); bl.position.y = 0.035; this.add(bl);
    if (night) {
      beamMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; void main(){ float z = v.y, w = mix(.16, 1., z), x = (v.x*2. - 1.)/w; float a = exp(-x*x*3.4)*smoothstep(0., .10, z)*pow(1. - z, 1.7)*smoothstep(1., .9, abs(v.x*2. - 1.)); gl_FragColor = vec4(vec3(1., .88, .66)*a*.2, 0.); }' });
      if (night === 'dark') this.add(this.cones = beams(spec));
      const bm = this.beam = new THREE.Mesh(new THREE.PlaneGeometry(13, 30, 1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.16, spec.L / 2 + 15), beamMat); this.add(bm);
    }
  }
  setLivery(l) { ['uC1', 'uC2', 'uC3'].forEach((k, i) => this.uniforms[k].value.set(l.c[i])); this.uniforms.uPat.value = l.pat; this.uniforms.tNum.value = numberTexture(l.num); }
  /** Show how battered the car is. `health` is 0 to 100 and `fast` 0 to 1. `drop(part)` hears about each part that falls off. */
  damage(health, fast, time, drop) {
    const wear = 1 - health / 100, u = this.uniforms; if (wear === 0 && this.wear === 0) return; u.uWear.value = wear > this.wear && this.wear > 0 ? this.wear + (wear - this.wear) * 0.35 : wear; this.wear = u.uWear.value; if (Math.abs(this.wear - wear) < 0.003) this.wear = u.uWear.value = wear;
    let end = this.body.whole; const P = this.body.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i], was = this.fallen[i], now = health <= p.gone ? 2 : health <= p.loose ? 1 : 0; if (now) end = p.start;
      if (now !== was) { this.fallen[i] = now; if (now === 2) drop?.(p); if (now === 1 && !this.rattle?.[i]) { const m = new THREE.Mesh(p.geo, trimMat); m.position.copy(p.pivot).negate(); m.castShadow = m.receiveShadow = true; m.layers.mask = this.shell.children[0].layers.mask; const g = new THREE.Group(); g.position.copy(p.pivot); g.add(m); this.shell.add(g); (this.rattle ||= [])[i] = g; } if (this.rattle?.[i]) this.rattle[i].visible = now === 1; }
      if (now === 1) { const s = p.shake * (0.15 + fast), k = clamp((p.loose - health) / (p.loose - p.gone)) * 0.6 + 0.4; this.rattle[i].rotation.set(p.hang[0] * k + Math.sin(time * 41 + i) * s, p.hang[1] * k, p.hang[2] * k + Math.sin(time * 53 + i * 2) * s); }
    }
    this.trim.setDrawRange(0, end);
  }
  brake(on, night) { this.uniforms.uTail.value.setRGB(on ? 13 : night ? 4 : 2.2, on ? 0.5 : 0.09, on ? 0.3 : 0.06); }
  /** k is 0 to 1 and lets the flame grow and die instead of popping. */
  flame(k, col) { const on = k > 0.02; if (on) { this.fl.uA.value.setRGB(...col.core).multiplyScalar(0.3); this.fl.uB.value.setRGB(...col.edge).multiplyScalar(0.34); this.fl.uK.value.x = k; } for (const m of this.flames) { m.visible = on; if (on) { const r = Math.min(this.body.pipeR, 0.085) * (1 + col.size * 0.35); m.scale.set(r, r, (0.45 + col.size * 1.15) * k); } } }
  dispose() { this.paintMat.dispose(); this.glassMat.dispose(); this.flameMat.dispose(); this.blob.geometry.dispose(); this.beam?.geometry.dispose(); if (this.trim) this.body.spare.push(this.trim); this.trim = null; }
}

/** Parts that have come off, tumbling down the road behind the car. */
export class Debris {
  constructor(n = 10) { this.group = new THREE.Group(); this.list = Array.from({ length: n }, () => { const g = new THREE.Group(), m = new THREE.Mesh(); m.castShadow = true; g.add(m); g.visible = false; this.group.add(g); return { g, m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, r: {} }; }); this.i = 0; }
  drop(view, p, car) {
    const d = this.list[this.i = (this.i + 1) % this.list.length], side = Math.sign(p.pivot.x) || (Math.random() < 0.5 ? -1 : 1); d.m.geometry = p.geo; d.m.material = trimMat; d.m.position.copy(p.pivot).negate(); view.shell.localToWorld(d.g.position.copy(p.pivot)); d.g.quaternion.copy(view.quaternion); d.g.visible = true; d.t = 0; d.f = car.f; d.road = car.road;
    d.v.set(Math.sin(car.dir) * car.v * 0.6 + Math.cos(car.yaw) * side * 3, 3.2 + Math.random() * 2, Math.cos(car.dir) * car.v * 0.6 - Math.sin(car.yaw) * side * 3); d.w.set(4 + Math.random() * 7, Math.random() * 6 - 3, Math.random() * 10 - 5);
  }
  update(dt) {
    for (const d of this.list) {
      if (!d.g.visible) continue; if ((d.t += dt) > 6) { d.g.visible = false; continue; }
      const p = d.g.position; d.v.y -= 20 * dt; p.addScaledVector(d.v, dt); d.g.rotateX(d.w.x * dt); d.g.rotateZ(d.w.z * dt); d.road.locate(p.x, p.z, d.f, d.r, 6); d.f = d.r.f; const y = d.r.y0 + d.r.lat * d.r.slope + 0.12;
      if (p.y < y) { p.y = y; d.v.y = d.v.y < -1.5 ? -d.v.y * 0.38 : 0; const k = Math.exp(-(d.v.y ? 3 : 5) * Math.min(dt * 6, 0.12)); d.v.x *= k; d.v.z *= k; d.w.multiplyScalar(k); }
    }
  }
  clear() { for (const d of this.list) d.g.visible = false; }
}
