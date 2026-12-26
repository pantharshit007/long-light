import * as THREE from 'three';
import { lerp, clamp, smooth } from './util.js';
import { Skin, sheet, cut, hem, ribbon, fold, skinOf, sdBox, sdPoly, finish, join, weld, lit, DARK, PIT, LAMP } from './skin.js';
import { buildCar } from './car-body.js';
import { wheelShape } from './car-wheels.js';

/* The other people's cars, at two levels of detail: about six thousand triangles for one that passes you and under two
   thousand for the rest. Paint is left white and marked, so one mesh serves every colour. Same kit as the race cars. */
const GLASS = { c: '#0b0f15', r: 0.05, open: 1 }, PAINT = {}, BOX = { c: '#c6c2b6', r: 0.45 }, METAL = { c: '#9b9da2', r: 0.35, m: 0.8 }, none = { body: () => () => 0, top: () => () => 0, cabin: () => () => 0, blank: () => () => 0, number: () => 1 };

/** A tall body: a rounded outline at each height. A level is [y, half width, tail z, nose z]. */
function tub(levels, { crown = 0.04, rc = 0.12, front = 0.1, rf = 0.2, n = 4 }, near) {
  const m = near ? [8, 10, 9] : [4, 4, 4], S = []; for (const [k, c] of m.entries()) for (let i = 0; i < c; i++) S.push(k + i / c); S.push(3);
  const turn = (s, cr, r) => { const t = s * Math.PI / 2, a = Math.sin(t) ** (2 / n); return [a, cr * a * a + r * (1 - Math.max(0, Math.cos(t)) ** (2 / n))]; };
  if (near) levels = levels.flatMap((l, i) => { const u = levels[i + 1], n = u ? Math.ceil((u[0] - l[0]) / 0.13) : 1; return Array.from({ length: n }, (_, k) => l.map((v, j) => (k ? lerp(v, u[j], k / n) : v))); }); // windows need corners to be cut from
  const rows = levels.map(([y, w, z0, z1], k) => S.map(s => { const [a, o] = turn(s < 1 ? s : 1, crown, rc), [b, q] = turn(s > 2 ? 3 - s : 1, front, rf); return [(s < 1 ? a : s > 2 ? b : 1) * w, y, s < 1 ? z0 + o : s > 2 ? z1 - q : lerp(z0 + o, z1 - q, s - 1), s, k]; }));
  const top = rows.at(-1); return sheet([...rows, top.map(p => [p[0] * 0.5, p[1] + 0.012, p[2], p[3], 9]), top.map(p => [0, p[1] + 0.016, p[2], p[3], 9])], true, 0);
}
/** Collects the pieces of one body, with the cuts applied to whichever skin is in hand. */
function shop(near) {
  const list = [], put = (s, o) => list.push([s, o]), both = (s, o) => put(s.both(), o);
  const solid = (w, h, l, x, y, z, o, two = true, rx = 0) => { const g = new THREE.BoxGeometry(w, h, l); if (rx) g.rotateX(rx); g.translate(x, y, z); two ? both(skinOf(g), o) : put(skinOf(g), o); };
  const press = (skin, f, depth, o) => { const r = cut(skin, f); if (!r.in.tris) return skin; both(r.in.moved(near ? depth : 0), o); if (near && depth > 0.003) both(hem(r.edge, fold(depth, 0.004)), o === GLASS ? DARK : o); return r.out; };
  const line = (skin, f) => { if (near) both(ribbon(skin, f, 0.0055), PIT); return skin; };
  const wheels = (hw, zs, r) => { list.wheels = { hw, zs, r }; };
  const arch = (skin, zs, r, x0, x1) => { const f = p => (p[0] < x0 - 0.3 ? 1 : Math.min(...zs.map(z => Math.hypot(p[2] - z, p[1] - r) - r - 0.05))), q = cut(skin, f); if (near) both(hem(q.edge, fold(0.05, 0.006)), PAINT); const n = near ? 12 : 6; for (const w of zs) { const ring = Array.from({ length: n + 1 }, (_, i) => { const a = -0.3 + (Math.PI + 0.6) * i / n; return [w + Math.cos(a) * (r + 0.06), r + Math.sin(a) * (r + 0.06)]; }); both(sheet([ring.map(([z, y]) => [x1 - 0.01, y, z]), ring.map(([z, y]) => [x1 - 0.36, y, z])], true), PIT); both(sheet([ring.map(([z, y]) => [x1 - 0.36, y, z]), ring.map(() => [x1 - 0.36, r, w])], true), PIT); } return q.out; };
  return { list, put, both, solid, press, line, wheels, arch };
}
const flank = f => p => (p[3] > 0.6 ? f(p[2], p[1]) : 1), ahead = f => p => (p[5] > 0.25 && p[6] > 2 ? f(p[0], p[1]) : 1), behind = f => p => (p[6] < 1 && p[5] < -0.2 ? f(p[0], p[1]) : 1);

const BUILD = {
  van(o, near) {
    const zs = [1.52, -1.5], R = 0.35; let b = tub([[0.27, 0.90, -2.30, 2.26], [0.33, 0.955, -2.37, 2.36], [0.52, 0.972, -2.385, 2.395], [0.80, 0.972, -2.39, 2.40], [0.83, 0.978, -2.39, 2.395], [0.95, 0.976, -2.39, 2.36], [1.05, 0.972, -2.385, 2.24], [1.12, 0.968, -2.385, 2.06], [1.18, 0.965, -2.38, 1.98], [1.5, 0.948, -2.37, 1.70], [1.86, 0.918, -2.355, 1.37], [1.98, 0.892, -2.34, 1.22], [2.05, 0.84, -2.30, 1.06], [2.085, 0.74, -2.22, 0.86]], {}, near);
    b = o.arch(b, zs, R, 0.9, 0.965);
    b = o.press(b, ahead((x, y) => sdBox(x, y - 1.535, 0.915 - (y - 1.2) * 0.07 - 0.04, 0.345, 0.07)), 0.006, GLASS); b = o.press(b, flank(sdPoly([[1.72, 1.20], [1.18, 1.84], [0.52, 1.84], [0.52, 1.24]], 0.05)), 0.006, GLASS);
    if (near) b = o.press(b, behind((x, y) => sdBox(x - 0.41, y - 1.55, 0.30, 0.25, 0.05)), 0.006, GLASS); else o.solid(0.60, 0.50, 0.03, 0.41, 1.55, -2.36, GLASS); b = o.press(b, behind((x, y) => sdBox(x - 0.875, y - 1.02, 0.055, 0.27, 0.02)), 0.01, { c: '#4a0709', r: 0.15 });
    b = o.press(b, ahead(sdPoly([[-0.9, 0.46], [-0.9, 0.80], [0.52, 0.80], [0.46, 0.46]], 0.03)), 0.03, PIT); b = o.press(b, ahead(sdPoly([[0.56, 0.76], [0.58, 0.90], [0.84, 1.06], [0.95, 1.03], [0.93, 0.78]], 0.03)), 0.012, { c: '#7c838c', r: 0.12, m: 0.6 }); b = o.press(b, p => (p[1] < 0.45 ? p[1] - 0.44 : 1), 0, DARK);
    b = o.line(b, behind((x, y) => x - 0.006)); b = o.line(b, behind((x, y) => sdBox(x, y - 1.25, 0.80, 0.72, 0.05))); b = o.line(b, flank(sdPoly([[1.86, 0.52], [1.74, 1.16], [1.10, 1.92], [0.44, 1.92], [0.44, 0.50]], 0.05))); b = o.line(b, flank(sdPoly([[0.42, 0.50], [0.42, 1.92], [-0.76, 1.92], [-0.76, 0.50]], 0.05)));
    o.both(b, PAINT); o.solid(0.03, 0.10, 2.3, 0.972, 0.70, 0.02, DARK); o.solid(0.02, 0.03, 1.4, 0.978, 1.26, -1.45, DARK); o.solid(0.13, 0.27, 0.10, 1.05, 1.38, 1.52, DARK); o.solid(0.10, 0.05, 0.05, 0.98, 1.28, 1.55, DARK); o.solid(1.90, 0.17, 0.10, 0, 0.40, -2.37, DARK, false); o.solid(0.46, 0.11, 0.02, 0, 0.62, -2.40, { c: '#dcd9cf', r: 0.5 }, false); o.solid(0.02, 0.10, 0.03, 0.06, 1.10, -2.40, DARK, true);
    o.solid(0.18, 0.085, 0.02, 0.72, 0.875, 2.335, lit(LAMP.head)); o.solid(0.075, 0.22, 0.02, 0.875, 1.12, -2.352, lit(LAMP.tail)); o.solid(1.7, 0.1, 4.2, 0, 0.30, 0, PIT, false); o.wheels(0.97, zs, R);
  },
  truck(o, near) {
    const R = 0.45; let b = tub([[0.42, 1.00, 1.30, 3.02], [0.48, 1.035, 1.28, 3.08], [0.80, 1.045, 1.28, 3.10], [0.86, 1.045, 1.28, 3.085], [1.24, 1.045, 1.28, 3.075], [1.30, 1.04, 1.28, 3.06], [1.9, 1.02, 1.28, 2.97], [2.18, 1.0, 1.29, 2.90], [2.30, 0.96, 1.31, 2.82], [2.36, 0.86, 1.36, 2.70]], { rc: 0.06, front: 0.10, rf: 0.18 }, near);
    b = o.arch(b, [2.2], R, 0.95, 1.035);
    b = o.press(b, ahead((x, y) => sdBox(x, y - 1.74, 0.90, 0.37, 0.07)), 0.006, GLASS); b = o.press(b, flank(sdPoly([[2.70, 1.36], [2.62, 2.08], [1.86, 2.08], [1.86, 1.42]], 0.05)), 0.006, GLASS);
    b = o.press(b, ahead((x, y) => sdBox(x, y - 1.05, 0.72, 0.15, 0.03)), 0.03, PIT); b = o.press(b, ahead((x, y) => sdBox(x, y - 0.61, 1.2, 0.11, 0.02)), 0.004, DARK); b = o.line(b, flank(sdPoly([[2.86, 1.0], [2.74, 2.16], [1.72, 2.16], [1.72, 0.96]], 0.05)));
    o.both(b, PAINT); if (near) for (let i = 0; i < 4; i++) o.solid(1.36, 0.022, 0.02, 0, 0.95 + i * 0.066, 3.055, METAL, false);
    let v = tub([[0.86, 1.055, -3.06, 1.14], [0.90, 1.075, -3.08, 1.16], [2.66, 1.075, -3.08, 1.16], [2.72, 1.06, -3.065, 1.15], [2.75, 1.02, -3.03, 1.12]], { crown: 0.0, rc: 0.035, front: 0.0, rf: 0.035, n: 5 }, near);
    v = o.line(v, behind((x, y) => sdBox(x, y - 1.80, 0.97, 0.84, 0.03))); if (near) for (let y = 1.2; y < 2.6; y += 0.24) v = o.line(v, behind((x, q) => (Math.abs(x) < 0.97 ? q - y : 1))); o.both(v, BOX);
    o.both(sheet([[[1.077, 1.08, -2.9], [1.077, 1.08, 1.0]], [[1.077, 1.42, -2.9], [1.077, 1.42, 1.0]]], true), PAINT);
    for (const y of [0.90, 2.70]) o.solid(0.02, 0.05, 4.2, 1.08, y, -0.96, METAL); for (const y of [0.90, 2.70]) o.solid(2.12, 0.05, 0.02, 0, y, -3.085, METAL, false); if (near) { for (const z of [-2.2, -1.36, -0.52, 0.32]) o.solid(0.012, 1.76, 0.03, 1.08, 1.8, z, METAL); for (const x of [0.06, 0.92]) o.solid(0.025, 1.7, 0.025, x, 1.8, -3.10, METAL); }
    o.solid(1.0, 0.22, 4.5, 0, 0.68, -0.9, PIT, false); o.solid(0.34, 0.40, 0.95, 0.82, 0.58, 0.45, { c: '#8b8e94', r: 0.4, m: 0.7 }); o.solid(2.06, 0.13, 0.08, 0, 0.56, -3.02, DARK, false); o.solid(0.06, 0.30, 0.16, 0.99, 0.68, -0.95, DARK); o.both(sheet([[[1.06, 0.42, -0.98], [1.06, 0.42, -0.2]], [[1.06, 0.80, -0.98], [1.06, 0.80, -0.2]]], true), METAL);
    { const p = [[1.42, 2.36], [2.44, 2.36], [2.05, 2.62], [1.42, 2.80]], s = new Skin(), V = ([z, y], x, n) => [x, y, z, ...n, 0, 0]; for (const [i, j] of [[1, 2], [2, 3]]) { const d = [p[j][0] - p[i][0], p[j][1] - p[i][1]], l = Math.hypot(...d), n = [0, -d[0] / l, d[1] / l]; s.tri(V(p[i], 0, n), V(p[i], 0.90, n), V(p[j], 0.90, n)); s.tri(V(p[i], 0, n), V(p[j], 0.90, n), V(p[j], 0, n)); } const n = [1, 0, 0]; s.tri(V(p[0], 0.9, n), V(p[2], 0.9, n), V(p[1], 0.9, n)); s.tri(V(p[0], 0.9, n), V(p[3], 0.9, n), V(p[2], 0.9, n)); o.both(s, PAINT); }
    o.solid(0.13, 0.42, 0.12, 1.15, 1.72, 2.72, DARK); o.solid(0.14, 0.03, 0.03, 1.06, 1.90, 2.72, DARK); o.solid(0.25, 0.10, 0.02, 0.83, 0.82, 3.045, lit(LAMP.head)); o.solid(0.26, 0.075, 0.02, 0.84, 0.68, -3.07, lit(LAMP.tail)); if (near) for (const x of [0.12, 0.98]) o.solid(0.09, 0.025, 0.02, x, 2.71, -3.10, lit(LAMP.tail)); if (near) for (const x of [0.2, 0.8]) o.solid(0.10, 0.03, 0.02, x, 2.33, 2.80, lit(LAMP.amber));
    o.wheels(1.05, [2.2, -1.7, -2.5], R);
  },
};
const HATCH = { id: 'hatch', look: 0, L: 3.9, hw: 0.88, wb: 2.42, R: 0.315, sill: 0.2, roofY: 1.48, cowl: 1.0, rf: 0.30, rr: -1.50 };
/** Light does not reach far under a van or into its arches. */
const shade = H => (x, y, z, a, b) => clamp(smooth(-0.1, 0.55, y) * (0.72 + 0.28 * b) + 0.25 * Math.max(0, b)) * lerp(1, 0.96, y / H);

const kept = new Map();
/** The mesh of one kind of vehicle, `far` or near. Built once. */
export function trafficShape(id, far) {
  const k = id + (far ? 1 : 0); if (kept.has(k)) return kept.get(k); const pieces = []; let wheels;
  if (id === 'hatch') { const b = buildCar(HATCH, far ? 2 : 1, none); pieces.push(b.P, b.G, b.T); wheels = { hw: 0.87, zs: [1.21, -1.21], r: HATCH.R }; }
  else { const o = shop(!far); BUILD[id](o, !far); wheels = o.list.wheels; pieces.push(finish(o.list, shade(id === 'van' ? 2.1 : 2.75), () => () => 0)); }
  const w = wheelShape(0, true).toNonIndexed(), one = (x, z) => { const g = w.clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, wheels.r, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, x > 0 ? 0 : Math.PI, 0)), new THREE.Vector3(1, 1, 1).multiplyScalar(wheels.r))); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
  for (const z of wheels.zs) for (const s of [-1, 1]) pieces.push(one(s * (wheels.hw - 0.11), z));
  const g = weld(join(pieces)); kept.set(k, g); return g;
}
