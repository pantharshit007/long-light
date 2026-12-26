import * as THREE from 'three';
import { clamp, lerp } from './util.js';

/* What is painted on a car, drawn once into a picture instead of worked out again for every pixel of every frame.
   The skin is unfolded into flat views: both sides, the top, the tail and the nose, plus a close-up of each door for the number.
   Everything is drawn in metres on the car, so a stripe that runs over an edge meets itself on the other side. */
const SIZE = 1024, LOW = 0.1, TALL = 1.2, HALF = 1.06, ZOOM = 0.52, FAR = 0.025;

/** The views of one car: which part of the picture each fills, and where a point on the skin lands in it. */
export function unfold(F) {
  const { c, h, d } = F, k = SIZE / (c.L + 0.1), bar = Math.ceil(TALL * k), top = Math.ceil(HALF * k), z0 = -h - 0.05, door = d.number, V = [
    { id: 'left', at: [0, 0], size: [SIZE, bar], k, o: [z0, LOW], p: (x, y, z) => [z, y] }, { id: 'right', at: [0, bar], size: [SIZE, bar], k, o: [z0, LOW], p: (x, y, z) => [z, y] },
    { id: 'top', at: [0, bar * 2], size: [SIZE, top], k, o: [z0, 0], p: (x, y, z) => [z, Math.abs(x)] },
    { id: 'tail', at: [0, bar * 2 + top], size: [top, SIZE - bar * 2 - top - 52], k, o: [0, LOW], p: (x, y) => [Math.abs(x), y] }, { id: 'nose', at: [top, bar * 2 + top], size: [top, SIZE - bar * 2 - top - 52], k, o: [0, LOW], p: (x, y) => [Math.abs(x), y] },
  ], zs = Math.min(SIZE - bar * 2 - top - 52, (SIZE - top * 2) >> 1);
  for (const [i, id] of ['left', 'right'].entries()) V.push({ id, zoom: true, at: [top * 2 + i * zs, bar * 2 + top], size: [zs, zs], k: zs / ZOOM, o: [door[0] - ZOOM / 2, door[1] - ZOOM / 2], p: (x, y, z) => [z, y] });
  const uv = v => (x, y, z, i) => { const p = v.p(x, y, z); return i ? 1 - (v.at[1] + clamp(v.size[1] - (p[1] - v.o[1]) * v.k, 0.6, v.size[1] - 0.6)) / SIZE : (v.at[0] + clamp((p[0] - v.o[0]) * v.k, 0.6, v.size[0] - 0.6)) / SIZE; }, U = V.map(uv);
  return { V, z0,
    /** A square on the door that gets the close-up. */
    number: p => (p[6] > 1 && p[6] < 2 ? Math.max(Math.abs(p[2] - door[0]), Math.abs(p[1] - door[1])) - ZOOM / 2 + 0.01 : 1),
    zoom: (v, i) => (v[i] > 0 ? U[5] : U[6]), blank: () => () => 0, plate: true,
    /* a whole panel keeps to its own view, so no stripe is cut to ribbons where the metal turns */
    top: () => U[2], body: (v, i) => { let x = 0, z = 0, X = 0; for (let j = i; j < i + 24; j += 8) { x += v[j + 3]; z += v[j + 5]; X += v[j]; } return Math.abs(z) > Math.abs(x) ? (z < 0 ? U[3] : U[4]) : X > 0 ? U[0] : U[1]; },
    cabin: (v, i) => { let x = 0, X = 0; for (let j = i; j < i + 24; j += 8) { x += v[j + 3]; X += v[j]; } return Math.abs(x) < 1.7 ? U[2] : X > 0 ? U[0] : U[1]; } };
}
/** Run `draw(ctx, view)` over every view, with the pen working in metres. */
function pages(A, ctx, draw) {
  for (const v of A.V) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.beginPath(); ctx.rect(...v.at, ...v.size); ctx.clip(); ctx.setTransform(v.k, 0, 0, -v.k, v.at[0] - v.o[0] * v.k, v.at[1] + v.size[1] + v.o[1] * v.k); draw(ctx, v); ctx.restore(); }
}
const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = SIZE; return c; };
const texture = (c, o) => Object.assign(new THREE.CanvasTexture(c), { anisotropy: 8, ...o });
const poly = (g, pts, close = true) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); if (close) g.closePath(); };
const along = (a, b, fn, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const z = lerp(a, b, i / n); return [z, fn(z)]; });

/** Where the panels meet, as the distance to the nearest gap: it stays sharp however close you get. */
export function gaps(F, A) {
  const { c, d, h, wz, sill, edge, wide } = F, cv = canvas(), g = cv.getContext('2d'), Ra = c.R + 0.045, [d0, d1] = d.doors, ln = d.rows, bump = z => lerp(sill(z), edge(z), ln[4][0][0]);
  g.fillStyle = '#fff'; g.fillRect(0, 0, SIZE, SIZE); g.lineCap = g.lineJoin = 'round';
  const lines = v => {
    if (v.id === 'left' || v.id === 'right') {
      const y0 = z => sill(z) + 0.075, top = z => edge(z) + 0.05, L = [[[d1 + 0.05, top(d1)], [d1 + 0.03, 0.62], [d1 - 0.01, y0(d1) + 0.06], [d1 - 0.07, y0(d1)], ...along(d1 - 0.12, d0 + 0.10, y0, 8), [d0 + 0.05, y0(d0) + 0.04], [d0 + 0.015, y0(d0) + 0.16], [d0 - 0.015, 0.62], [d0 - 0.01, top(d0)]]];
      L.push([[-wz - Ra - 0.005, bump(-wz - Ra)], [-h - 0.1, bump(-h + 0.3) + 0.02]], [[wz + Ra + 0.005, bump(wz + Ra) + 0.02], [h + 0.1, bump(h - 0.3) + 0.06]], along(d1 + 0.05, h, z => edge(z) - 0.012, 16));
      if (v.id === 'right') { const z = -wz - 0.05, y = Math.max(edge(z) - 0.13, c.R + Ra + 0.08); L.push(Array.from({ length: 25 }, (_, i) => [z + Math.cos(i / 24 * 6.2832) * 0.068, y + Math.sin(i / 24 * 6.2832) * 0.06])); } return L;
    }
    if (v.id === 'top') { const hood = along(c.cowl + 0.0, h - 0.24, z => wide(z) * lerp(0.80, 0.70, clamp((z - c.cowl) / (h - c.cowl))), 12); return [[...hood, [h - 0.20, wide(h) * 0.62], [h - 0.17, 0.3], [h - 0.16, 0]], ...(d.boot ? [[[d.boot, 0], [d.boot, 0.60], [d.boot - 0.06, 0.66], [-h, 0.67]]] : [])]; }
    if (v.id === 'tail') return d.lid ? [[[0.67, 1.2], [0.67, d.lid + 0.05], [0.63, d.lid], [0, d.lid]]] : []; return [[[0, ln[9][2][0] + 0.02], [wide(h) * 0.62, ln[9][2][0] + 0.02]]];
  };
  pages(A, g, (g, v) => { const L = lines(v); for (let i = 10; i >= 0; i--) { g.lineWidth = Math.max(2 * FAR * i / 10, 1.1 / v.k); const s = Math.round(i / 10 * 255); g.strokeStyle = `rgb(${s},${s},${s})`; for (const l of L) { poly(g, l, false); g.stroke(); } } });
  return texture(cv, { format: THREE.RedFormat, colorSpace: THREE.NoColorSpace });
}

const font = '"Archivo", sans-serif';
function number(g, v, x, y, size, text, fill, slant = 0) { // reads the right way round on both sides
  g.save(); g.translate(x, y); g.scale(v.id === 'left' ? -1 : 1, -1); if (slant) g.transform(1, 0, -slant, 1, 0, 0); g.scale(size / 100, size / 100); g.font = `800 100px ${font}`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = fill; g.fillText(text, 0, 35.5); g.restore();
}
/** The colours of one car. `P` holds what the five patterns share: each says what goes on the sides, the top and the two ends. */
export function livery(F, A, l) {
  const { c, d, h, wz, sill, edge, wide } = F, cv = canvas(), g = cv.getContext('2d'), [c1, c2, c3] = l.c, [nx, ny] = d.number, crease = z => lerp(sill(z), edge(z), d.rows[6][0][0]), fill = (col, pts) => { g.fillStyle = col; poly(g, pts); g.fill(); }, rect = (col, x0, y0, x1, y1) => { g.fillStyle = col; g.fillRect(x0, y0, x1 - x0, y1 - y0); };
  const band = (col, a, b, lo, hi) => fill(col, [...along(a, b, lo), ...along(a, b, hi).reverse()]), ink = c3, tailY = d.rows[6][1][0], noseY = d.rows[6][2][0];
  const disc = v => { g.fillStyle = '#f4efe4'; g.beginPath(); g.arc(nx, ny, 0.205, 0, 7); g.fill(); g.lineWidth = 0.012; g.strokeStyle = '#101014'; g.beginPath(); g.arc(nx, ny, 0.188, 0, 7); g.stroke(); number(g, v, nx, ny, 0.27, l.num, '#101014'); };
  const rise = z => crease(Math.max(-h + 0.25, Math.min(h - 0.25, z))) - 0.03 + 0.10 * clamp((-z - 0.2) / 2) ** 1.5 - 0.05 * clamp(z / 2); // the line that divides the two-tone
  const low3 = tailY - 0.05;
  const PAT = [
    { side(v) { band(c2, d.doors[0] - 0.6, d.doors[1] + 0.9, z => sill(z) + 0.085, z => sill(z) + 0.125); band(c2, d.doors[0] - 0.6, d.doors[1] + 0.9, z => sill(z) + 0.142, z => sill(z) + 0.15); disc(v); },
      top() { rect(c2, -9, 0.026, 9, 0.185); }, end() { rect(c2, 0.026, 0, 0.185, 2); } },
    { side(v) { const y = rise; band(c3, -h - 1, h + 1, () => 0, y); band(c2, -h - 1, h + 1, y, z => y(z) + 0.034); band(c2, -h - 1, h + 1, z => y(z) + 0.052, z => y(z) + 0.061); number(g, v, nx, ny, 0.40, l.num, c2, 0.14); },
      top() { rect(c2, -9, 0.33, 9, 0.44); rect(c2, -9, 0.46, 9, 0.472); }, end(v) { const y = rise(v.id === 'tail' ? -h + 0.25 : h - 0.25); rect(c3, -1, 0, 2, y); rect(c2, -1, y, 2, y + 0.022); rect(c2, 0.33, y, 0.44, 2); rect(c2, 0.46, y, 0.472, 2); } },
    { side(v) { const s = (col, z, w) => fill(col, [[z, 0], [z + w, 0], [z + w - 0.62, 1.4], [z - 0.62, 1.4]]); s(c2, -0.72, 0.46); s(c3, -0.20, 0.13); s(c3, -0.02, 0.045); fill(c2, [[h - 0.62, 0], [h - 0.30, 1.4], [h + 1, 1.4], [h + 1, 0]]); number(g, v, nx + 0.02, ny, 0.38, l.num, c2, 0.2); },
      top() { const s = (col, z, w) => rect(col, z - 0.62, 0, z + w - 0.62, 2); s(c2, -0.42, 0.40); s(c3, 0.04, 0.11); s(c3, 0.20, 0.04); fill(c2, [[h + 1, 0.0], [h + 1, 2], [h - 0.44, 2], [h - 0.44, 0.86], [c.cowl + 0.45, 0.0]]); g.lineWidth = 0.03; g.strokeStyle = c3; poly(g, [[h - 0.52, 2], [h - 0.52, 0.86], [c.cowl + 0.35, 0.0]], false); g.stroke(); }, end(v) { if (v.id === 'nose') rect(c2, -1, 0, 2, 2); else rect(c2, -1, 0, 2, d.rows[4][1][0]); } },
    { side(v) { fill(c2, [[-h - 1, 1.4], [-h - 1, low3], [-h + 0.3, low3], [d.doors[0] - 0.35, crease(-wz) + 0.02], [d.doors[0] + 0.55, edge(d.doors[0]) + 0.01], [d.doors[0] + 0.55, 1.4]]); fill(c3, [[-h - 1, low3], [-h + 0.3, low3], [d.doors[0] - 0.35, crease(-wz) + 0.02], [d.doors[0] + 0.55, edge(d.doors[0]) + 0.01], [d.doors[0] + 0.48, edge(d.doors[0]) + 0.01], [d.doors[0] - 0.36, crease(-wz) - 0.01], [-h + 0.3, low3 - 0.03], [-h - 1, low3 - 0.03]]); band(c2, -h, h, () => 0, z => sill(z) + 0.11); number(g, v, nx + 0.04, ny - 0.02, 0.36, l.num, c3, 0.14); },
      top() { fill(c2, [[c.cowl - 1.0, 0], [c.cowl - 1.0, 2], [-h - 1, 2], [-h - 1, 0]]); fill(c2, [[c.cowl - 1, 0], [c.cowl - 1, 0.64], [h - 0.5, 0.34], [h + 1, 0.22], [h + 1, 0]]); g.lineWidth = 0.02; g.strokeStyle = c3; poly(g, [[c.cowl - 1, 0.675], [h - 0.5, 0.37], [h + 1, 0.25]], false); g.stroke(); }, end(v) { if (v.id === 'tail') { rect(c2, -1, low3, 2, 2); rect(c3, -1, low3 - 0.03, 2, low3); } else { rect(c2, -1, 0, 0.27, 2); rect(c3, 0.27, 0, 0.29, 2); } } },
    { side(v) { const [a, b] = d.doors; fill(c2, [[a - 0.02, 0], [a - 0.05, 1.4], [b + 0.08, 1.4], [b + 0.02, 0]]); band(c2, a - 0.05, h, z => edge(z) + 0.02, () => 1.4); for (const [p, q] of [[-h - 1, a - 0.04], [b + 0.05, h + 1]]) band(c3, p, q, z => crease(z) - 0.055, z => crease(z) - 0.012); band(c1, a - 0.05, b + 0.08, () => 0, z => sill(z) + 0.10); g.save(); number(g, v, (a + b) / 2, ny + 0.03, 0.235, l.num, '#15171f'); g.restore(); },
      top() { rect(c2, c.cowl, 0, c.rr - 0.05, 2); }, end() { rect(c3, -1, tailY - 0.05, 2, tailY - 0.015); } },
  ][l.pat], Ra2 = c.R + 0.045;
  g.fillStyle = c1; g.fillRect(0, 0, SIZE, SIZE);
  pages(A, g, (g, v) => { rect(c1, -9, -9, 9, 9); (v.id === 'top' ? PAT.top : v.id === 'tail' || v.id === 'nose' ? PAT.end : PAT.side)(v); });
  g.fillStyle = '#e9e7df'; g.fillRect(0, SIZE - 52, 220, 52); g.strokeStyle = '#22242c'; g.lineWidth = 2; g.strokeRect(3, SIZE - 49, 214, 46); g.fillStyle = '#1b1d25'; g.font = `800 36px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(l.plate || `LL ${String(l.num).padStart(2, '0')} ${c.id.slice(0, 3).toUpperCase()}`, 110, SIZE - 24, 200);
  return texture(cv, { colorSpace: THREE.SRGBColorSpace });
}
