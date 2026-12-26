import * as THREE from 'three';
import { lerp, TAU } from './util.js';
import { Skin, sheet, hem, skinOf, sdBox, sdPoly, DARK, GLOSS, RUBBER, CARBON, ALU, CHROME, PIT, LAMP } from './skin.js';

/* The parts that give each car its own face: lamps, grilles, vents, pipes and wings. Shapes on the tail and nose are laid
   out in metres round the corner (u, from the middle) and up (y). `E` collects where the flames and light trails start. */

const MESH = { c: '#2a2b30', r: 0.45, m: 0.4 };
/** A honeycomb of thin bars standing in an opening, laid out round the corner like everything else. */
const hexes = (o, f, size, style, u1, y0, y1, sink, nose) => {
  const s = new Skin(), H = size * Math.sqrt(3) / 2, at = (u, y) => { const q = o.path(Math.abs(u), Math.abs(u), y, 1, sink, nose)[0], k = u < 0 ? -1 : 1; return { p: [q.p[0] * k, q.p[1], q.p[2]], n: [q.n[0] * k, 0, q.n[2]] }; };
  const seg = (a, b) => { if (f(Math.abs(a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > -0.004) return; const A = at(...a), B = at(...b), d = B.p.map((v, i) => v - A.p[i]), n = A.n, l = Math.hypot(...d) / (size * 0.075), w = [n[1] * d[2] - n[2] * d[1], n[2] * d[0] - n[0] * d[2], n[0] * d[1] - n[1] * d[0]].map(v => v / l), c = (p, k) => [p[0] + w[0] * k, p[1] + w[1] * k, p[2] + w[2] * k, ...n, 0, 0]; s.tri(c(A.p, -1), c(B.p, -1), c(B.p, 1)); s.tri(c(A.p, -1), c(B.p, 1), c(A.p, 1)); };
  for (let j = 0, y = y0; y < y1 + H; j++, y += H) for (let u = -u1 + (j & 1 ? size * 0.75 : 0); u < u1 + size; u += size * 1.5) { const p = [0, 1, 2, 3].map(k => [u + Math.cos(k * Math.PI / 3) * size / 2, y + Math.sin(k * Math.PI / 3) * size / 2]); seg(p[0], p[1]); seg(p[1], p[2]); seg(p[2], p[3]); }
  o.put(s, style);
};
/** Slats across an opening, following the skin. */
const slats = (o, u, ys, h, sink, style, nose) => { for (const y of ys) o.put(o.bar(o.span(o.path(0, u(y), y, o.N(8), sink, nose)), h, 0.012), style); };
const pipe = (o, x, y, z, r, len, style = CHROME, sx = 1, two = true) => {
  const n = o.full ? 14 : 8, ring = (rr, zz) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return [x + Math.cos(a) * rr * sx, y + Math.sin(a) * rr, zz]; }), put = two ? o.both : o.put;
  put(sheet([ring(r * 0.94, z + len), ring(r, z + 0.02), ring(r, z + 0.004), ring(r * 0.965, z), ring(r * 0.87, z + 0.006), ring(r * 0.85, z + 0.03)], true), style); put(sheet([ring(r * 0.85, z + 0.03), ring(r * 0.82, z + len * 0.8), ring(0, z + len * 0.8)], true), PIT);
};
/** A wing section swept across the car: `span` wide, `chord` deep, drooping and narrowing towards the tips. */
const foil = (o, span, chord, th, y, z, tilt, droop, style, sweep = 0) => {
  const pr = o.full ? [[0.5, 0], [0.42, 0.35], [0.2, 0.62], [-0.1, 0.55], [-0.4, 0.2], [-0.5, 0.06], [-0.5, -0.04], [-0.3, -0.12], [0, -0.32], [0.3, -0.36], [0.45, -0.2], [0.5, 0]] : [[0.5, 0], [0.1, 0.6], [-0.5, 0.05], [0, -0.32], [0.5, 0]], n = o.full ? 10 : 6, C = Math.cos(tilt), S = Math.sin(tilt);
  const rows = Array.from({ length: n + 1 }, (_, i) => { const u = i / n * 2 - 1, k = chord * (1 - 0.14 * u ** 4); return pr.map(([a, b]) => { const cz = a * k, cy = b * th; return [u * span / 2, y + cy * C + cz * S * -1 - droop * u * u, z + cy * S + cz * C + sweep * u * u]; }); });
  const s = sheet(rows, true); for (const [r, d] of [[rows[0], -1], [rows[n], 1]]) for (let i = 1; i < r.length - 1; i++) { const q = [r[0], r[i], r[i + 1]].map(p => [...p, d, 0, 0, 0, 0]); d < 0 ? s.tri(q[0], q[1], q[2]) : s.tri(q[0], q[2], q[1]); } o.put(s, style);
};
const mirrors = (o, y, z, out, style = GLOSS) => { for (const sd of [-1, 1]) o.part(sd < 0 ? 'mirrorR' : 'mirrorL', () => {
  const g = new THREE.SphereGeometry(1, o.full ? 10 : 7, o.full ? 7 : 5), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), v = P.getY(i), w = P.getZ(i), sq = t => Math.sign(t) * Math.abs(t) ** 0.72; P.setXYZ(i, sq(x) * 0.092, sq(v) * 0.050 * (1 - 0.18 * x * sd), (w < -0.35 ? -0.35 : w) * 0.095); } g.computeVertexNormals(); g.rotateY(-sd * 0.16); g.translate(sd * out, y, z); o.put(skinOf(g), style);
  if (o.full) { const m = new THREE.PlaneGeometry(0.135, 0.062); m.rotateY(Math.PI - sd * 0.16); m.translate(sd * out, y, z - 0.036); o.put(skinOf(m), { c: '#9aa3ad', r: 0.04, m: 1 }); }
  const a = new THREE.BoxGeometry(0.15, 0.018, 0.05); a.rotateZ(sd * 0.32); a.translate(sd * (out - 0.115), y - 0.058, z + 0.012); o.put(skinOf(a), DARK); }); };
/** Splitter under the nose, skirts along the sill and upright fins under the tail. */
const aero = (o, { lip = 0.03, skirt = 0.03, fins = [], wide = 0.5, rise = 0.05, inset = 0.16 }) => {
  const { at, both, part, full, h, wz, Ra, c } = o, blade = (list, out, y, th, st) => { const lay = (e, yy) => list.map(s => { const p = at(s, 1), n = Math.hypot(p[0], p[2] - Math.sign(p[2]) * (h - 0.9)) || 1, sd = s > 1 && s < 2, dx = sd ? 1 : p[0] / n, dz = sd ? 0 : (p[2] - Math.sign(p[2]) * (h - 0.9)) / n; return [Math.max(0, p[0] + dx * e), yy ?? p[1], p[2] + dz * e]; }); both(sheet([lay(-0.12, y), lay(out - 0.006, y), lay(out, y + 0.005), lay(out, y + th - 0.005), lay(out - 0.006, y + th), lay(-0.05, y + th + 0.004)], true), st); };
  const ls = Array.from({ length: full ? 13 : 7 }, (_, i, n = full ? 12 : 6) => 2.0 + i / n), z0 = at(1, 1)[2], z1 = at(2, 1)[2], sOf = z => 1 + (z - z0) / (z1 - z0);
  part('lip', () => { blade(ls, lip, o.c.sill - 0.035, 0.02, CARBON); });
  const k = full ? 6 : 3, a = sOf(-wz + Ra + 0.03), b = sOf(wz - Ra - 0.03); blade(Array.from({ length: k + 1 }, (_, i) => lerp(a, b, i / k)), skirt, o.c.sill - 0.03, 0.035, CARBON);
  /* The diffuser: a dark tray under the tail that ends in a straight blade above the road, with upright vanes standing in the gap. */
  const w = wide, zt = -h + inset, top = at(0, 1)[1] + rise, low = 0.20, wall = { ...PIT, open: 0.5 }, plate = (x, z0, z1, y0, y1, d = 0.007) => { const s = new Skin(), P = (a, y, z, n) => [x + a * d, y, z, ...n, 0, 0], quad = (a, b, e, f) => { s.tri(a, b, e); s.tri(a, e, f); }; for (const k of [-1, 1]) { const n = [k, 0, 0], q = [P(k, y0, z0, n), P(k, y1, z0, n), P(k, y1, z1, n), P(k, y0, z1, n)]; k > 0 ? quad(...q) : quad(q[3], q[2], q[1], q[0]); } const b = [0, 0, -1]; quad(P(-1, y0, z0, b), P(-1, y1, z0, b), P(1, y1, z0, b), P(1, y0, z0, b)); return s; };
  const ramp = [[zt + 0.02, top], [zt + 0.10, lerp(top, low, 0.55)], [zt + 0.42, low + 0.01]]; both(sheet([ramp.map(([z, y]) => [0, y, z]), ramp.map(([z, y]) => [w + 0.03, y, z])]), wall);
  for (const x of [...fins, w]) { const s = plate(x, zt, zt + 0.34, low + 0.012, top); x ? both(s, CARBON) : o.put(s, CARBON); }
  { const n = full ? 6 : 3, sect = [[0.36, 0.006], [0.02, 0], [0, 0.006], [0, 0.016], [0.03, 0.020], [0.36, 0.018]], X = Array.from({ length: n + 1 }, (_, i) => i / n * (w + 0.012)); both(sheet(X.map(x => sect.map(([dz, dy]) => [x, low + dy + 0.02 * (x / w) ** 6, zt - 0.015 + dz + 0.05 * (x / w) ** 4])), true), { ...CARBON, open: 0.5 }); }
};

export const DETAILS = {
  /* Kite: a rally hatch. Upright tail, lamps that bite into the corners with a bar between them, a wing on the roof. */
  kite(o) {
    const { press, path, span, led, tail, front, full, h, box3, part, c, N, E, pressTop } = o;
    const T = sdPoly([[-0.2, 0.858], [-0.2, 0.80], [0.44, 0.785], [0.52, 0.70], [0.80, 0.70], [1.09, 0.80], [1.10, 0.845], [0.5, 0.885]], 0.016); press(tail(T), 0.035, GLOSS);
    led(span(path(0, 0.46, t => 0.834 + 0.012 * t, N(8), 0.026)), 0.010, LAMP.tail, 0.012); led(path(0.47, 1.05, t => lerp(0.853, 0.833, t), N(14), 0.03), 0.013, LAMP.tail, 0.022); led(path(0.55, 0.98, t => 0.716 + 0.045 * Math.max(0, t - 0.55) * 2, N(10), 0.03), 0.013, LAMP.tail, 0.022); led([0, 1].map(t => path(lerp(0.485, 0.535, t), 0.6, lerp(0.838, 0.722, t), 1, 0.03)[0]), 0.013, LAMP.tail, 0.022);
    led(path(0.60, 0.92, 0.787, N(8), 0.032), 0.040, LAMP.stop, 0.014);
    press(tail((u, y) => sdBox(u, y - 0.655, 0.27, 0.062, 0.014)), 0.028, DARK, { skin: true }); o.plate(0.655, 0.028);
    const B = sdPoly([[-0.3, 0.10], [-0.3, 0.525], [0.42, 0.525], [0.60, 0.51], [0.98, 0.48], [1.20, 0.36], [1.20, 0.10]], 0.02); press(tail(B), 0.022, DARK);
    const M = (u, y) => sdBox(u, y - 0.445, 0.38, 0.042, 0.012); press(tail(M), 0.03, PIT); if (full) hexes(o, M, 0.036, MESH, 0.42, 0.40, 0.49, 0.03);
    press(tail((u, y) => sdBox(u - 0.83, y - 0.485 - (u - 0.83) * 0.12, 0.085, 0.012, 0.008)), 0.004, { c: '#5a0808', r: 0.2 });
    for (const x of [0.60]) { pipe(o, x, 0.42, o.skin(o.sAt(x), 0.42).p[2] - 0.022, 0.046, 0.15, CHROME, 1.35); } E.exhaust = [0.60, 0.42, -h + 0.04]; E.pipeR = 0.06; E.tailAt = [0.80, 0.79, -h + 0.12];
    const G = sdPoly([[-0.3, 0.23], [-0.3, 0.50], [0.34, 0.50], [0.52, 0.40], [0.50, 0.23]], 0.03); press(front(G), 0.06, PIT); if (full) hexes(o, G, 0.055, MESH, 0.55, 0.24, 0.52, 0.035, true);
    press(front((u, y) => sdBox(u, y - 0.585, 0.40, 0.014, 0.01)), 0.03, PIT); press(front(sdPoly([[0.66, 0.24], [0.62, 0.40], [0.80, 0.44], [0.90, 0.30], [0.86, 0.24]], 0.02)), 0.05, PIT); led(path(0.68, 0.80, t => 0.345 + 0.02 * t, 3, 0.035, true), 0.035, LAMP.glow, 0.01);
    press(front(sdPoly([[0.46, 0.565], [0.50, 0.645], [1.0, 0.725], [1.12, 0.73], [1.0, 0.63], [0.70, 0.565]], 0.018)), 0.035, GLOSS); led(path(0.52, 1.04, t => lerp(0.635, 0.708, t), N(12), 0.028, true), 0.012, LAMP.head, 0.012); for (const u of [0.62, 0.78]) led(path(u - 0.035, u + 0.035, 0.60 + (u - 0.6) * 0.12, 3, 0.03, true), 0.042, LAMP.head, 0.012);
    pressTop(p => (p[2] > c.cowl ? Math.min(sdBox(Math.abs(p[0]) - 0.36, p[2] - 1.34, 0.115, 0.045, 0.02), 1) : 1), 0.03, PIT);
    mirrors(o, 1.015, 0.62, 0.985); aero(o, { lip: 0.035, skirt: 0.035, fins: [0, 0.13, 0.26], wide: 0.385, rise: 0.06 });
    part('wing', () => { const y = c.roofY + 0.05, z = -1.60; foil(o, 1.30, 0.40, 0.05, y, z, 0.10, 0.045, CARBON, 0.05); box3(0.016, 0.10, 0.26, 0.642, y - 0.065, z + 0.055, CARBON, 0.10); box3(0.03, 0.10, 0.20, 0.36, y - 0.05, z + 0.07, DARK); led([-0.16, 0, 0.16].map(x => ({ p: [x, y - 0.014, z - 0.212], n: [0, 0, -1] })), 0.010, LAMP.stop, 0.006); });
  },
  /* Corso: a grand tourer. One blade of light in a slot under a ducktail, a round-shouldered dark bumper below. */
  corso(o) {
    const { press, path, span, led, tail, front, full, h, part, c, N, E, both, put, bar } = o;
    press(tail(sdPoly([[0.33, 0.752], [0.42, 0.708], [0.62, 0.702], [0.94, 0.722], [1.24, 0.778], [1.22, 0.792], [0.8, 0.796], [0.36, 0.782]], 0.010)), 0.042, GLOSS);
    led(path(0.39, 1.17, t => lerp(0.764, 0.780, t ** 2), N(18), 0.032), 0.013, LAMP.tail, 0.020); led(path(0.46, 1.02, t => lerp(0.728, 0.754, t ** 1.6), N(12), 0.034), 0.017, LAMP.stop, 0.016); led(path(0.385, 0.45, t => lerp(0.762, 0.727, t), 2, 0.032), 0.013, LAMP.tail, 0.020);
    press(tail((u, y) => sdBox(u, y - 0.575 + 0.004, 0.275, 0.058, 0.012)), 0.03, DARK, { skin: true }); o.plate(0.571, 0.03);
    const B = sdPoly([[-0.3, 0.10], [-0.3, 0.465], [0.36, 0.465], [0.50, 0.515], [1.04, 0.525], [1.28, 0.44], [1.34, 0.10]], 0.03); press(tail(B), 0.020, DARK);
    press(tail((u, y) => sdBox(u - 0.90, y - 0.485, 0.075, 0.009, 0.006)), 0.006, { c: '#5a0808', r: 0.2 });
    for (const x of [0.528, 0.664]) pipe(o, x, 0.45, o.skin(o.sAt(x), 0.45).p[2] - 0.022, 0.039, 0.14, CHROME, 1.3); E.exhaust = [0.596, 0.45, -h + 0.08]; E.pipeR = 0.085; E.tailAt = [0.84, 0.76, -h + 0.13];
    const G = (u, y) => sdPoly([[-0.4, 0.22], [-0.4, 0.475], [0.30, 0.475], [0.46, 0.38], [0.40, 0.22]], 0.06)(u, y); const g = press(front(G), 0.06, PIT); if (full) both(hem(g.edge, [[-0.009, 0, -0.5, 1], [-0.005, 0.006, 0, 1], [0.002, 0.004, 0.8, 0.6], [0.004, -0.01, 1, 0]]), CHROME); slats(o, y => (y > 0.38 ? 0.40 - (y - 0.38) * 1.1 : 0.40), full ? [0.255, 0.292, 0.33, 0.367, 0.404, 0.441] : [0.3, 0.4], 0.010, 0.035, { c: '#8e929b', r: 0.25, m: 1 }, true);
    press(front(sdPoly([[0.62, 0.22], [0.62, 0.32], [0.84, 0.35], [0.88, 0.24]], 0.02)), 0.05, PIT);
    press(front(sdPoly([[0.52, 0.485], [0.56, 0.52], [0.98, 0.60], [1.20, 0.625], [1.06, 0.555], [0.80, 0.485]], 0.016)), 0.03, GLOSS); led(path(0.58, 1.12, t => lerp(0.518, 0.60, t), N(12), 0.024, true), 0.010, LAMP.head, 0.010); for (const u of [0.70, 0.83]) led(path(u - 0.03, u + 0.03, 0.502 + (u - 0.6) * 0.17, 3, 0.026, true), 0.028, LAMP.head, 0.010);
    side(o, sdPoly([[0.62, 0.50], [0.70, 0.60], [0.90, 0.60], [0.85, 0.50]], 0.015), 0.035, PIT); if (full) strake(o, 0.32, 0.86, 0.565, CHROME);
    o.pressTop(p => (p[2] > c.cowl + 0.2 ? sdBox(Math.abs(p[0]) - 0.33, p[2] - 1.18, 0.028, 0.17, 0.02) : 1), 0.025, PIT);
    mirrors(o, 0.925, 0.30, 0.985); aero(o, { lip: 0.025, skirt: 0.028, fins: [0.07, 0.24], wide: 0.42, rise: 0.09, inset: 0.20 });
    part('wing', () => { const y = t => 0.872 + 0.012 * (1 - t * t), p = Array.from({ length: N(16) + 1 }, (_, i, n = N(16)) => { const s = lerp(0, 0.93, i / n), q = o.at(s, 11); return { p: [q[0], q[1] + 0.002, q[2] + 0.03], n: [0, 0.94, -0.34] }; }); put(bar(span(p), 0.075, 0.030, 0.35), CARBON); });
  },
  /* Falco: a mid-engined wedge. An open, meshed tail with blades of light at its corners, and a wing on two posts. */
  falco(o) {
    const { press, path, span, led, tail, front, full, h, box3, part, c, N, E, both } = o;
    const T = sdPoly([[-0.3, 0.775], [-0.3, 0.565], [0.60, 0.565], [0.86, 0.60], [1.06, 0.70], [1.12, 0.785], [0.7, 0.80]], 0.03); press(tail(T), 0.07, PIT, { r: 0.008 }); if (full) hexes(o, T, 0.05, MESH, 1.12, 0.56, 0.80, 0.05);
    led(path(0.40, 1.06, t => lerp(0.752, 0.770, t), N(16), 0.045), 0.012, LAMP.tail, 0.03); led(path(0.66, 1.02, t => lerp(0.640, 0.752, t), N(10), 0.045), 0.012, LAMP.tail, 0.03); led(path(0.42, 0.72, t => 0.725 - 0.03 * t, N(8), 0.05), 0.016, LAMP.stop, 0.02);
    box3(0.36, 0.026, 0.02, 0, 0.742, -h + 0.085, CARBON, 0, 0, 0, false); for (const x of [0.105]) pipe(o, x, 0.655, -h + 0.05, 0.066, 0.2, { c: '#6b6f7a', r: 0.25, m: 1 }); E.exhaust = [0.105, 0.655, -h + 0.01]; E.pipeR = 0.066; E.tailAt = [0.86, 0.74, -h + 0.13];
    const B = sdPoly([[-0.3, 0.1], [-0.3, 0.535], [0.55, 0.535], [0.84, 0.50], [1.00, 0.44], [1.10, 0.36], [1.34, 0.32], [1.40, 0.1]], 0.02); press(tail(B), 0.05, DARK); o.plate(0.47, 0.0);
    press(tail(sdPoly([[1.02, 0.42], [1.06, 0.55], [1.12, 0.60], [1.16, 0.52], [1.12, 0.40]], 0.012)), 0.04, PIT);
    press(front(sdPoly([[0.24, 0.175], [0.30, 0.30], [0.72, 0.345], [0.90, 0.33], [0.84, 0.19]], 0.03)), 0.08, PIT, { r: 0.008 }); if (full) both(bar3(o, 0.50, 0.19, 0.335), CARBON); press(front((u, y) => sdBox(u, y - 0.205, 0.17, 0.022, 0.015)), 0.04, PIT);
    press(front(sdPoly([[0.62, 0.378], [0.68, 0.40], [1.05, 0.485], [1.25, 0.535], [1.12, 0.455], [0.86, 0.39]], 0.010)), 0.025, GLOSS); led(path(0.70, 1.18, t => lerp(0.395, 0.508, t), N(12), 0.02, true), 0.010, LAMP.head, 0.010); led(path(0.80, 0.98, t => lerp(0.397, 0.43, t), 4, 0.022, true), 0.016, LAMP.head, 0.010);
    side(o, sdPoly([[-0.86, 0.50], [-0.74, 0.70], [-0.42, 0.655], [-0.52, 0.40], [-0.70, 0.36]], 0.03), 0.11, PIT);
    o.pressTop(p => (p[2] > c.cowl ? sdBox(Math.abs(p[0]) - 0.32, p[2] - 1.62 - (Math.abs(p[0]) - 0.32) * -0.35, 0.16, 0.055, 0.02) : 1), 0.04, PIT);
    for (let i = 0; i < (full ? 5 : 3); i++) { const z = -1.02 - i * (full ? 0.17 : 0.3), y = o.deck(0, z) + 0.085 - 0.012 * i; box3(0.66 - i * 0.02, 0.012, 0.13, 0, y - 0.05, z, CARBON, 0.30, 0, 0, false); }
    mirrors(o, 0.86, 0.66, 0.985); aero(o, { lip: 0.03, skirt: 0.045, fins: [0.10, 0.30, 0.50], wide: 0.70, rise: 0.10, inset: 0.24 });
    part('wing', () => { const y = 1.13, z = -h + 0.16; foil(o, 1.78, 0.32, 0.042, y, z, 0.13, 0.03, CARBON, 0.04); box3(0.012, 0.11, 0.33, 0.892, y - 0.04, z + 0.03, CARBON); box3(0.018, 0.33, 0.14, 0.46, y - 0.155, z + 0.10, CARBON, 0.32); });
  },
  /* The everyday hatchback. */
  hatch(o) {
    const { press, path, led, tail, front, N, E, c, engrave, h } = o;
    press(tail(sdPoly([[0.60, 0.70], [0.56, 0.92], [0.98, 0.90], [1.02, 0.74], [0.90, 0.70]], 0.03)), 0.02, { c: '#3a0507', r: 0.12 }); led(path(0.64, 0.94, 0.862, N(8), 0.008), 0.022, LAMP.tail, 0.008); led(path(0.66, 0.96, 0.752, N(8), 0.008), 0.030, LAMP.tail, 0.008);
    press(tail((u, y) => sdBox(u, y - 0.70, 0.27, 0.065, 0.02)), 0.02, DARK); o.box3(0.44, 0.105, 0.01, 0, 0.70, Math.min(o.skin(0, 0.65).p[2], o.skin(0, 0.75).p[2]) + 0.004, { c: '#dcd9cf', r: 0.5 }, 0, 0, 0, false);
    press(tail(sdPoly([[-0.3, 0.1], [-0.3, 0.40], [0.95, 0.40], [1.12, 0.10]], 0.02)), 0.01, DARK);
    press(front(sdPoly([[-0.3, 0.23], [-0.3, 0.44], [0.42, 0.44], [0.52, 0.34], [0.46, 0.23]], 0.03)), 0.04, PIT); press(front((u, y) => sdBox(u, y - 0.625, 0.42, 0.028, 0.02)), 0.02, PIT);
    press(front(sdPoly([[0.46, 0.60], [0.48, 0.69], [0.98, 0.775], [1.06, 0.74], [0.92, 0.62]], 0.025)), 0.02, { c: '#7c838c', r: 0.12, m: 0.6 }); led(path(0.55, 0.80, 0.668, N(6), 0.008, true), 0.055, LAMP.head, 0.008);
    const [a, b] = [-0.32, 0.84], door = sdPoly([[a - 0.02, 0.36], [a - 0.02, 1.2], [b + 0.06, 1.2], [b, 0.36]], 0.05), back = sdPoly([[-1.02, 0.62], [-1.10, 1.2], [a - 0.02, 1.2], [a - 0.02, 0.36], [-0.80, 0.36]], 0.05), flank = f => p => (p[6] > 1 && p[6] < 2 ? f(p[2], p[1]) : 1);
    engrave(flank(door)); engrave(flank(back)); engrave(tail((u, y) => sdBox(u, y - 0.80, 0.56, 0.24, 0.05))); for (const z of [-0.22, -0.95]) o.box3(0.02, 0.022, 0.15, 0.868, 0.80, z + 0.02, DARK);
    mirrors(o, 1.06, 0.72, 0.945, { c: '#101114', r: 0.4 }); E.tailAt = [0.8, 0.8, -h]; E.exhaust = [0, 0, 0]; E.pipeR = 0.05;
  },
  /* Bruto: a muscle coupe. A full-width panel of upright lamps set deep into a square tail. */
  bruto(o) {
    const { press, path, span, led, tail, front, full, h, part, c, N, E, put, bar, box3, both } = o;
    const T = (u, y) => sdBox(u, y - 0.772, 0.90, 0.076, 0.02); const t = press(tail(T), 0.055, GLOSS, { r: 0.007 }); o.trimLine(t.edge, 0.010, { c: '#7d818a', r: 0.18, m: 1 }, 0.005);
    for (let k = 0; k < 3; k++) { const u = 0.30 + k * 0.195; led(path(u, u + 0.168, 0.772, N(5), 0.045), 0.100, LAMP.tail, 0.012); led(path(u + 0.02, u + 0.148, 0.772, N(4), 0.036), 0.060, LAMP.stop, 0.010); }
    if (full) { const g = new THREE.CylinderGeometry(0.036, 0.036, 0.012, 24); g.rotateX(Math.PI / 2); g.translate(0, 0.772, -h + 0.095); put(skinOf(g), CHROME); }
    press(tail((u, y) => sdBox(u, y - 0.50, 0.275, 0.062, 0.012)), 0.03, DARK, { skin: true }); o.plate(0.50, 0.03);
    const B = sdPoly([[-0.3, 0.1], [-0.3, 0.425], [0.36, 0.425], [0.44, 0.475], [0.94, 0.475], [1.26, 0.40], [1.30, 0.1]], 0.02); press(tail(B), 0.02, DARK); press(tail((u, y) => sdBox(u - 0.88, y - 0.515, 0.075, 0.011, 0.006)), 0.004, { c: '#5a0808', r: 0.2 });
    for (const x of [0.53, 0.70]) pipe(o, x, 0.42, o.skin(o.sAt(x), 0.42).p[2] - 0.018, 0.036, 0.14, CHROME, 1.7); E.exhaust = [0.615, 0.42, -h + 0.05]; E.pipeR = 0.085; E.tailAt = [0.66, 0.772, -h + 0.06];
    const G = (u, y) => sdBox(u, y - 0.672, 0.86, 0.072, 0.03); press(front(G), 0.07, PIT, { r: 0.007 }); if (full) hexes(o, (u, y) => sdBox(u, y - 0.672, 0.48, 0.066, 0.01), 0.045, MESH, 0.5, 0.60, 0.75, 0.04, true);
    for (const u of [0.59, 0.755]) { const q = o.skin(o.sAt(u, true), 0.672), n = full ? 22 : 10, ring = (r, dd) => Array.from({ length: n + 1 }, (_, i) => { const a = i / n * TAU; return [q.p[0] + Math.cos(a) * r, 0.672 + Math.sin(a) * r, q.p[2] - 0.05 + dd]; }); o.glass.push([sheet([ring(0.047, 0.012), ring(0.049, 0.02), ring(0.056, 0.02), ring(0.058, 0.012)], true).both(), o.lit(LAMP.head)]); o.glass.push([sheet([ring(0.0, 0.016), ring(0.026, 0.012)], true).both(), o.lit(LAMP.glow)]); both(sheet([ring(0.026, 0.012), ring(0.046, 0.006), ring(0.062, 0.03)], true), { c: '#3b3e45', r: 0.2, m: 1 }); }
    press(front(sdPoly([[-0.3, 0.24], [-0.3, 0.42], [0.62, 0.42], [0.72, 0.24]], 0.03)), 0.05, PIT); if (full) slats(o, () => 0.62, [0.30, 0.36], 0.012, 0.03, MESH, true); press(front(sdBox2(0.86, 0.33, 0.07, 0.055, 0.02)), 0.04, PIT);
    o.pressTop(p => (p[2] > c.cowl + 0.1 ? sdBox(Math.abs(p[0]) - 0.24, p[2] - 1.42, 0.10, 0.17, 0.03) : 1), 0.03, PIT); side(o, sdPoly([[0.70, 0.57], [0.73, 0.71], [0.80, 0.71], [0.77, 0.57]], 0.01), 0.03, PIT); side(o, sdPoly([[0.84, 0.57], [0.87, 0.71], [0.94, 0.71], [0.91, 0.57]], 0.01), 0.03, PIT);
    mirrors(o, 1.0, 0.24, 1.025); aero(o, { lip: 0.035, skirt: 0.02, fins: [0.10, 0.28], wide: 0.45, rise: 0.05, inset: 0.17 });
    part('wing', () => { const n = N(16), p = Array.from({ length: n + 1 }, (_, i) => { const q = o.at(lerp(0, 0.92, i / n), 11); return { p: [q[0], q[1] - 0.002, q[2] + 0.045], n: [0, 0.95, -0.30] }; }); put(bar(span(p), 0.095, 0.045, 0.2), CARBON); });
  },
};
const sdBox2 = (x, y, w, h, r) => (u, v) => sdBox(u - x, v - y, w, h, r);
const bar3 = (o, u, y0, y1) => { const s = o.sAt(u, true), a = o.skin(s, y0), b = o.skin(s, y1), g = new THREE.BoxGeometry(0.018, y1 - y0, 0.05); g.translate((a.p[0] + b.p[0]) / 2, (y0 + y1) / 2, (a.p[2] + b.p[2]) / 2 - 0.05); return skinOf(g); };
/** An opening in the flank, drawn on (z, y). */
const side = (o, f, depth, style) => o.press(p => (p[6] > 1 && p[6] < 2 ? f(p[2], p[1]) : 1), depth, style);
const strake = (o, z0, z1, y, style) => { const a = o.at(1, 6)[2], b = o.at(2, 6)[2], n = 5; o.both(o.bar(Array.from({ length: n + 1 }, (_, i) => { const q = o.skin(1 + (lerp(z0 + 0.32, z1, i / n) - a) / (b - a), y); return { p: q.p.map((v, j) => v - q.n[j] * 0.008), n: q.n }; }), 0.010, 0.012), style); };
