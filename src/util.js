import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
export const mod = (a, n) => ((a % n) + n) % n;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Seeded 2D gradient noise, roughly -1..1. `period` makes it tile. */
export function makeNoise(seed) {
  const r = rng(seed), p = new Uint8Array(512), gx = new Float32Array(256), gz = new Float32Array(256);
  const perm = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  for (let i = 0; i < 256; i++) { const a = r() * TAU; gx[i] = Math.cos(a); gz[i] = Math.sin(a); }
  const n = (x, z, period = 256) => {
    const xf = Math.floor(x), zf = Math.floor(z), fx = x - xf, fz = z - zf;
    const x0 = mod(xf, period) & 255, z0 = mod(zf, period) & 255;
    const x1 = mod(xf + 1, period) & 255, z1 = mod(zf + 1, period) & 255;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    const g = (h, a, b) => gx[h] * a + gz[h] * b;
    const a = g(p[p[x0] + z0], fx, fz), b = g(p[p[x1] + z0], fx - 1, fz);
    const c = g(p[p[x0] + z1], fx, fz - 1), d = g(p[p[x1] + z1], fx - 1, fz - 1);
    return 1.5 * (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v);
  };
  n.fbm = (x, z, oct = 4, gain = 0.5) => {
    let s = 0, a = 1, t = 0;
    for (let i = 0; i < oct; i++) { s += a * n(x, z); t += a; a *= gain; x = x * 2.03 + 17.1; z = z * 2.03 - 9.7; }
    return s / t;
  };
  n.ridge = (x, z, oct = 5) => {
    let s = 0, a = 0.5, w = 1;
    for (let i = 0; i < oct; i++) {
      let v = 1 - Math.abs(n(x, z)); v *= v; v *= w; w = clamp(v * 1.8);
      s += v * a; a *= 0.5; x = x * 2.07 + 5.3; z = z * 2.07 + 1.9;
    }
    return s;
  };
  return n;
}

/* ---------- geometry helpers: every prop is a merged, vertex-coloured mesh ---------- */
const _c = new THREE.Color();
export function paint(geo, color, fn) {
  if (geo.index) geo = geo.toNonIndexed();
  const n = geo.attributes.position.count, col = new Float32Array(n * 3), P = geo.attributes.position;
  _c.set(color);
  for (let i = 0; i < n; i++) {
    let k = 1; if (fn) k = fn(P.getX(i), P.getY(i), P.getZ(i), i);
    if (typeof k === 'number') { col[i * 3] = _c.r * k; col[i * 3 + 1] = _c.g * k; col[i * 3 + 2] = _c.b * k; }
    else { col[i * 3] = k.r; col[i * 3 + 1] = k.g; col[i * 3 + 2] = k.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!geo.attributes.uv) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) geo.deleteAttribute(k);
  return geo;
}
export const merge = list => { const g = mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x)), false); g.computeBoundingSphere(); return g; };
export const box = (w, h, d, c, x = 0, y = 0, z = 0, ry = 0) => {
  const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return paint(g, c);
};
export const cyl = (r0, r1, h, seg, c, x = 0, y = 0, z = 0) => {
  const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return paint(g, c);
};
/** Flat-sided gable roof prism. */
export function gable(w, h, d, c, x, y, z, ry = 0) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.translate(0, 0, -d / 2);
  if (ry) g.rotateY(ry); g.translate(x, y, z); g.computeVertexNormals(); return paint(g, c);
}
export function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Saves to the browser when allowed. Some hosts sandbox the page; then progress lasts until the tab closes. */
const memory = new Map();
export const store = {
  volatile: (() => { try { localStorage.setItem('longlight.probe', '1'); localStorage.removeItem('longlight.probe'); return false; } catch { return true; } })(),
  get(k, d) { if (memory.has(k)) return JSON.parse(memory.get(k)); try { const v = localStorage.getItem('longlight.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { const s = JSON.stringify(v); try { localStorage.setItem('longlight.' + k, s); memory.delete(k); } catch { memory.set(k, s); } },
};
export const fmtTime = t => {
  if (t == null || !isFinite(t)) return '–:––.––';
  const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${(Math.floor(s * 100) / 100).toFixed(2)}`;
};
