import * as THREE from 'three';
import { lerp, TAU } from './util.js';
import { Skin, sheet, skinOf, finish, weld, RUBBER, DARK, PIT } from './skin.js';

/* Wheels in units of the tyre's radius, lying on the x axis with the outside at +x. One design per car, and one simple set for far off. */
const HALF = 0.345, RIM = 0.77;
const lathe = (prof, n, flip) => sheet(prof.map(([r, x]) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return [x, Math.cos(a) * r, Math.sin(a) * r]; })), flip);
/** One spoke: a bar that follows [radius, depth, width, thickness] and leans round the wheel by `twist`. */
const spoke = (line, a0, twist = 0) => sheet(line.map(([r, x, w, t], i) => { const a = a0 + twist * (r - line[0][0]), C = Math.cos(a), S = Math.sin(a); return [[-w, -t], [-w, -t * 0.25], [-w * 0.62, 0], [w * 0.62, 0], [w, -t * 0.25], [w, -t]].map(([s, d]) => [x + d, C * r - S * s, S * r + C * s]); }), true);
const STYLES = [
  { n: 10, face: { c: '#e9e6dc', r: 0.35, m: 0.1 }, edge: { c: '#e9e6dc', r: 0.35, m: 0.1 }, line: [[0.1, 0.20, 0.05, 0.12], [0.3, 0.215, 0.036, 0.10], [0.55, 0.25, 0.030, 0.08], [0.765, 0.285, 0.036, 0.08]], twist: 0 },
  { n: 5, face: { c: '#c9ccd3', r: 0.22, m: 1 }, edge: { c: '#e4e6ea', r: 0.15, m: 1 }, fork: 0.20, line: [[0.09, 0.16, 0.06, 0.12], [0.3, 0.19, 0.036, 0.09], [0.55, 0.235, 0.028, 0.07], [0.765, 0.29, 0.030, 0.07]], twist: 0 },
  { n: 7, face: { c: '#3c3f47', r: 0.28, m: 1 }, edge: { c: '#8d919b', r: 0.2, m: 1 }, fork: 0.10, line: [[0.1, 0.14, 0.05, 0.12], [0.3, 0.17, 0.028, 0.09], [0.55, 0.225, 0.022, 0.07], [0.765, 0.285, 0.026, 0.07]], twist: 0.35 },
  { n: 5, face: { c: '#5b5e66', r: 0.25, m: 1 }, edge: { c: '#d5d8de', r: 0.14, m: 1 }, line: [[0.1, 0.10, 0.12, 0.14], [0.3, 0.115, 0.092, 0.12], [0.55, 0.15, 0.088, 0.10], [0.765, 0.21, 0.125, 0.10]], twist: 0 },
];
/** Shade by depth: the further into the wheel, the less light gets there. */
const open = (x, y, z) => { const r = Math.hypot(y, z); return r > RIM + 0.02 ? 0.95 - 0.35 * Math.max(0, -x) : Math.min(1, Math.max(0.12, 0.25 + (x + 0.1) * 2.6)); };

export function wheelShape(style, far) {
  const list = [], put = (s, o) => list.push([s, o]);
  if (far) { put(lathe([[RIM, HALF * 0.95], [0.93, HALF], [1, HALF * 0.7], [1, -HALF * 0.7], [0.9, -HALF]], 18, true), RUBBER); put(lathe([[0, 0.12], [0.3, 0.13], [RIM, 0.10]], 10, true), PIT); for (let i = 0; i < 5; i++) put(spoke([[0.05, 0.2, 0.10, 0.05], [RIM, 0.27, 0.085, 0.05]], i * TAU / 5), { c: '#74777f', r: 0.32, m: 0.8 }); return weld(finish(list, open)); }
  const S = STYLES[style], n = 40;
  put(lathe([[0.755, HALF * 0.80], [0.79, HALF * 0.93], [0.86, HALF * 1.0], [0.925, HALF * 0.985], [0.965, HALF * 0.92], [0.99, HALF * 0.80], [1, HALF * 0.62], [1, HALF * 0.34], [0.978, HALF * 0.31], [0.978, HALF * 0.23], [1.002, HALF * 0.20], [1.002, -HALF * 0.20], [0.978, -HALF * 0.23], [0.978, -HALF * 0.31], [1, -HALF * 0.34], [0.99, -HALF * 0.80], [0.93, -HALF * 0.985], [0.76, -HALF * 0.9]], n, true), RUBBER);
  put(lathe([[0.905, HALF * 1.0], [0.900, HALF * 1.018], [0.888, HALF * 1.018], [0.883, HALF * 1.0]], n), { c: '#17171a', r: 0.7 });
  { const s = new Skin(); for (const [from, w] of [[0.15, [1, 0.8, 1, 0.5, 1, 1]], [0.15 + Math.PI, [1, 1, 0.6, 1, 0.9]]]) { let a = from; for (const k of w) { const b = a + 0.062 * k, P = (r, t) => [HALF * 1.022, Math.cos(t) * r, Math.sin(t) * r, 1, 0, 0, 0, 0]; s.tri(P(0.812, a), P(0.866, a), P(0.866, b)); s.tri(P(0.812, a), P(0.866, b), P(0.812, b)); a = b + 0.026; } } put(s, { c: '#8a8c90', r: 0.8 }); } // the maker's name
  put(lathe([[RIM - 0.012, HALF * 0.80], [RIM + 0.004, HALF * 0.90], [RIM - 0.012, HALF * 0.93], [RIM - 0.03, HALF * 0.86], [RIM - 0.045, HALF * 0.6]], n), S.edge); put(lathe([[RIM - 0.045, HALF * 0.6], [RIM - 0.075, HALF * 0.2], [RIM - 0.08, -HALF * 0.9]], 24), { c: '#1c1d21', r: 0.45, m: 0.6 });
  put(lathe([[0, -0.16], [RIM - 0.06, -0.16]].reverse(), 20), PIT);
  put(lathe([[0.565, -0.065], [0.565, 0.0], [0.30, 0.0], [0.28, 0.05], [0.0, 0.055]], 28), { c: '#6d7078', r: 0.35, m: 0.9 }); put(lathe([[0.50, 0.002], [0.47, 0.003], [0.44, 0.002]], 28), { c: '#3d3f45', r: 0.5, m: 0.8 });
  for (let i = 0; i < S.n; i++) for (const o of S.fork ? [-1, 1] : [0]) { const a = i / S.n * TAU, line = S.fork ? S.line.map(([r, x, w, t]) => [r, x, w, t]) : S.line; put(spoke(line, a + o * 0.06, S.fork ? o * S.fork * 0.8 + S.twist * 0 : 0), S.face); }
  const hub = S.line[0][1]; put(lathe([[0.15, hub - 0.10], [0.145, hub + 0.005], [0.125, hub + 0.022], [0.075, hub + 0.024]], 18), S.face); put(lathe([[0.075, hub + 0.02], [0.065, hub + 0.05], [0, hub + 0.052]], 14), style === 2 ? { c: '#b3201a', r: 0.3, m: 0.4 } : DARK);
  if (style !== 2) for (let i = 0; i < 5; i++) { const a = (i + 0.5) / 5 * TAU, g = new THREE.CylinderGeometry(0.016, 0.016, 0.03, 6); g.rotateZ(Math.PI / 2); g.translate(hub + 0.022, Math.cos(a) * 0.11, Math.sin(a) * 0.11); put(skinOf(g), { c: '#24262b', r: 0.4, m: 0.9 }); }
  return weld(finish(list, open));
}

const near = [], simple = [];
/** Every wheel on the road, drawn in one go per design. Cars far away carry fixed wheels in their own mesh instead. */
export class WheelSet {
  constructor(n, material) {
    this.mesh = new THREE.Group(); const make = g => { const m = new THREE.InstancedMesh(g, material, n * 4); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.receiveShadow = true; m.frustumCulled = false; this.mesh.add(m); return m; };
    this.near = STYLES.map((_, i) => make(near[i] ||= wheelShape(i))); this.far = make(simple[0] ||= wheelShape(0, true));
    this.a = new THREE.Matrix4(); this.b = new THREE.Matrix4(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.q = new THREE.Quaternion(); this.p = new THREE.Vector3(); this.s = new THREE.Vector3();
  }
  /** Start a new frame: every car that is drawn calls `set` after this. */
  begin() { for (const m of this.mesh.children) m.count = 0; }
  /** `bent` is 0 to 1: the front left wheel leans and wobbles. */
  set(slot, view, spec, steer, spin, susp, bent = 0) {
    if (view.level === 2) return; const m = view.level ? this.far : this.near[spec.look];
    for (let i = 0; i < 4; i++) { const side = i & 1 ? 1 : -1, front = i < 2; this.e.set(spin * (side > 0 ? 1 : -1), (front ? -steer : 0) + (side > 0 ? 0 : Math.PI) + (bent && i === 1 ? bent * (0.1 + 0.05 * Math.sin(spin)) : 0), bent && i === 1 ? bent * (0.16 + 0.05 * Math.cos(spin)) : bent && i === 2 ? -bent * 0.09 : 0); this.p.set(side * (spec.hw - TRACK), spec.R + (susp ? susp[i] : 0), (front ? 1 : -1) * spec.wb / 2); this.a.compose(this.p, this.q.setFromEuler(this.e), this.s.setScalar(spec.R)); this.b.multiplyMatrices(view.matrixWorld, this.a); m.setMatrixAt(m.count++, this.b); }
    m.instanceMatrix.needsUpdate = true;
  }
}
/** How far the middle of a wheel sits inside the widest point of the car. */
export const TRACK = 0.10;
