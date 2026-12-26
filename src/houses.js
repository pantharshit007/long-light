import { TAU, lerp } from './util.js';
import { K, tone } from './arch.js';

/* Buildings, drawn into a Kit in its current frame: the front looks along +z and y = 0 is the ground at the door. */
const { PLASTER, TILE, RUBBLE, WOOD, TIN, GLASS, LIT, CONCRETE, SNOW, THATCH, METAL, GLOW, OLD, LOG, PAINT, SHOJI } = K;
const DEEP = -5; // how far walls go into a slope

/** One wall in the plane z = 0. `rows` are floors of openings: { y, h, list: [[x, w, look], ...] }. A look has kind, frame, panes [across, up], shutters, sill, head, door. */
export function wall(k, w, y0, h, kind, color, rows = [], { deep = 0.2, sides = 1 } = {}) {
  const X = w / 2, put = (x0, x1, a, b) => x1 - x0 > 0.01 && b - a > 0.01 && k.face([[x0, a, 0], [x1, a, 0], [x1, b, 0], [x0, b, 0]], kind, color, x0 + 9, a); let y = y0;
  for (const r of rows) {
    put(-X, X, y, r.y); let x = -X; y = r.y + r.h;
    for (const [cx, ow, o] of r.list) {
      const a = cx - ow / 2, b = cx + ow / 2, lo = r.y, hi = y, z = -(o.deep ?? deep), side = tone(o.reveal ?? color, 0.8); put(x, a, lo, hi); x = b;
      k.near(() => { k.face([[a, lo, 0], [a, lo, z], [a, hi, z], [a, hi, 0]], kind, side, 0, lo).face([[b, lo, z], [b, lo, 0], [b, hi, 0], [b, hi, z]], kind, side, 0, lo).face([[a, hi, z], [b, hi, z], [b, hi, 0], [a, hi, 0]], kind, side, 0, 2).face([[a, lo, 0], [b, lo, 0], [b, lo, z], [a, lo, z]], kind, side, 0, 2); });
      const [nu, nv] = o.panes ?? [2, 3]; if (o.kind != null) k.face([[a, lo, z], [b, lo, z], [b, hi, z], [a, hi, z]], o.kind, o.frame ?? '#d8d2c4', 0, 0, o.flat ? 1 : nu / ow, o.flat ? 1 : nv / r.h);
      if (o.sill) k.near(() => k.box(cx, lo - 0.09, 0.05, ow + 0.24, 0.09, 0.26, o.sill[0], o.sill[1], { skip: '' }));
      if (o.head) k.near(() => k.box(cx, hi, 0.02, ow + 0.3, 0.2, 0.1, o.head[0], o.head[1], { skip: '' }));
      if (o.shutters) for (const s of [-1, 1]) k.box(cx + s * (ow * 0.75 + 0.03), lo - 0.02, 0.04, ow * 0.5, r.h + 0.04, 0.05, WOOD, o.shutters, { skip: 'b' });
    }
    put(x, X, r.y, y);
  }
  put(-X, X, y, y0 + h); return k;
}
/** Four walls round a room. `rows` gives the openings for each side: front, right, back, left. */
export function room(k, w, d, h, kind, color, rows = [], o = {}) { [[0, 0, d / 2, w], [1, w / 2, 0, d], [2, 0, -d / 2, w], [3, -w / 2, 0, d]].forEach(([i, x, z, len]) => k.at(x, 0, z, i * Math.PI / 2, () => wall(k, len, o.y0 ?? DEEP, h - (o.y0 ?? DEEP), kind, color, rows[i] || [], o))); return k; }

const ridge = (k, a, b, r, kind, c) => k.rod(a, b, r, 6, kind, c);
/** A pitched roof with its ridge along x, standing on walls `h` high. Slabs have real thickness and the gables are filled. */
export function gableRoof(k, w, d, h, rise, { kind = TILE, color, over = 0.45, end = 0.35, thick = 0.16, wall: W, under = '#5b4433', cap = true, low = 1 } = {}) {
  const X = w / 2 + end, m = rise / (d / 2), Z = d / 2 + over, ye = h - over * m, yr = h + rise, t = thick;
  for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => {
    k.face([[-X, ye + t, Z], [X, ye + t, Z], [X, yr + t, 0], [-X, yr + t, 0]], kind, color); k.face([[X, ye, Z], [-X, ye, Z], [-X, yr, 0], [X, yr, 0]], WOOD, under);
    k.face([[-X, ye, Z], [X, ye, Z], [X, ye + t, Z], [-X, ye + t, Z]], kind === TILE ? PAINT : kind, tone(color, 0.62)); k.face([[X, ye, Z], [X, yr, 0], [X, yr + t, 0], [X, ye + t, Z]], kind === TILE ? PAINT : kind, tone(color, 0.7)); k.face([[-X, yr, 0], [-X, ye, Z], [-X, ye + t, Z], [-X, yr + t, 0]], kind === TILE ? PAINT : kind, tone(color, 0.7));
    if (kind === TILE) k.near(() => { for (let x = -X + 0.115; x < X; x += 0.23) k.rod([x, ye + t * 0.55, Z - 0.1], [x, ye + t * 0.4, Z + 0.06], 0.085, 5, PAINT, tone(color, 0.75 + 0.35 * Math.abs(Math.sin(x * 37)))); });
  });
  if (W) for (const s of [1, -1]) k.at(s * w / 2, 0, 0, s * Math.PI / 2, () => k.face([[-d / 2, h, 0], [d / 2, h, 0], [0, yr, 0]], W[0], W[1], 9, h));
  if (cap) ridge(k, [-X, yr + t, 0], [X, yr + t, 0], 0.12, kind === TILE ? PAINT : kind, tone(color, 0.82)); return k;
}
/** Four slopes meeting in a ridge, or in a point when the room is square. */
export function hipRoof(k, w, d, h, rise, { kind = TILE, color, over = 0.5, thick = 0.16, under = '#5b4433' } = {}) {
  const X = w / 2 + over, Z = d / 2 + over, R = Math.max(0, X - Z), y = h, t = thick, a = [[-X, Z], [X, Z], [X, -Z], [-X, -Z]], A = [-R, y + t + rise, 0], B = [R, y + t + rise, 0], edge = kind === TILE ? PAINT : kind;
  const p = (i, u) => [a[i][0], y + u, a[i][1]]; k.face([p(0, t), p(1, t), B, A], kind, color).face([p(2, t), p(3, t), A, B], kind, color); k.face([p(1, t), p(2, t), B], kind, color).face([p(3, t), p(0, t), A], kind, color);
  for (let i = 0; i < 4; i++) k.face([p(i, 0), p((i + 1) % 4, 0), p((i + 1) % 4, t), p(i, t)], edge, tone(color, 0.6)); k.face([p(3, 0), p(2, 0), p(1, 0), p(0, 0)], WOOD, under);
  k.near(() => { [[p(0, t), A], [p(1, t), B], [p(2, t), B], [p(3, t), A]].forEach(q => ridge(k, ...q, 0.1, edge, tone(color, 0.8))); if (R > 0.1) ridge(k, A, B, 0.12, edge, tone(color, 0.8)); if (kind === TILE) for (const [len, z, ry] of [[X, Z, 0], [Z, X, 1], [X, Z, 2], [Z, X, 3]]) k.at(0, 0, 0, ry * Math.PI / 2, () => { for (let x = -len + 0.115; x < len; x += 0.23) k.rod([x, y + t * 0.6, z - 0.1], [x, y + t * 0.45, z + 0.06], 0.085, 5, PAINT, tone(color, 0.75 + 0.35 * Math.abs(Math.sin(x * 37)))); }); }); return k;
}
/** A roof whose slopes sag and whose corners lift, as over temples. `flat` is the share of the width left as a ridge. */
export function sweptRoof(k, w, d, h, rise, { kind = TILE, color = '#4b4e56', over = 1.4, lift = 0.6, top = 0, thick = 0.22, under = '#6e2a20', nu = 8, nv = 5, ridgeX = 0 } = {}) {
  const X = w / 2 + over, Z = d / 2 + over;
  for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => {
    const [L, D, tl, td] = s % 2 ? [Z, X, top, ridgeX || top] : [X, Z, ridgeX || top, top], up = (e, v) => lift * Math.abs(e) ** 5 * (1 - v) ** 2, at = dy => (i, j) => { const v = j / nv, e = i / nu * 2 - 1, half = lerp(L, tl, v), y = h - over * 0.32 + dy + (rise + over * 0.32) * (v * 0.62 + 0.38 * v * v) + up(e, v); return [e * half, y, lerp(D, td, v), e * half + 30, v * Math.hypot(D - td, rise)]; };
    k.sheet(nu, nv, at(thick), kind, color); const lo = at(0), hi = at(thick); for (let i = 0; i < nu; i++) k.face([lo(i, 0), lo(i + 1, 0), hi(i + 1, 0), hi(i, 0)].map(p => p.slice(0, 3)), PAINT, tone(color, 0.55)); k.sheet(nu, 1, (i, j) => { const p = lo(nu - i, 0); return [j ? p[0] * 0.72 : p[0], p[1] + j * 0.18, j ? p[2] - over * 0.9 : p[2], p[0], j * over]; }, WOOD, under);
    k.near(() => { let p = hi(nu, 0); for (let j = 1; j <= nv; j++) { const q = hi(nu, j); k.rod(p.slice(0, 3), q.slice(0, 3), 0.13, 5, PAINT, tone(color, 0.8)); p = q; } });
  });
  return k;
}
const chimney = (k, x, z, y, h, kind, c, cap = '#a8492c') => k.box(x, y, z, 0.62, h, 0.62, kind, c, { skip: 'bt' }).box(x, y + h, z, 0.82, 0.12, 0.82, PAINT, tone(c, 0.8), { skip: '' }).near(() => { for (const s of [-1, 1]) k.box(x + s * 0.2, y + h + 0.12, z, 0.2, 0.24, 0.5, PAINT, cap); });

/* ---------- the Mediterranean ---------- */
const WASH = ['#e9d3a8', '#dcb27c', '#d8a07a', '#efe0c0', '#c98e68', '#e6c79a', '#d9bb8e'], SHUT = ['#3c5c55', '#4c6244', '#35506b', '#6b4a35', '#5d7068'], CLAY = ['#a96a4a', '#9c5f42', '#b17c5a'];
export function villa(k, r, { w = 7 + r() * 3, d = 6 + r() * 1.5, floors = 2 + (r() < 0.35 ? 1 : 0), stone = r() < 0.45, hip = r() < 0.35, wing = r() < 0.5 } = {}) {
  const pick = a => a[Math.floor(r() * a.length)], F = 2.8, h = floors * F + 0.35, c = stone ? pick(['#c8ab80', '#bd9c72', '#d0b790']) : pick(WASH), kind = stone ? RUBBLE : PLASTER, shut = pick(SHUT), clay = pick(CLAY), trim = [PAINT, '#d9c7a5'], n = w > 8.4 ? 4 : 3;
  const win = () => { const lit = r() < 0.32; return { kind: lit ? LIT : GLASS, frame: '#cfc3ab', panes: [2, 3], shutters: r() < 0.82 ? shut : null, sill: trim, head: stone ? [PAINT, '#c9b48e'] : null }; }, door = { kind: WOOD, frame: shut, flat: true, deep: 0.3, head: trim };
  const side = (len, front) => { const m = front ? n : Math.max(2, n - 1), out = []; for (let f = 0; f < floors; f++) { const tall = f === 0 ? 1.35 : f === floors - 1 && floors > 2 ? 1.1 : 1.45, y = 0.35 + f * F + (f ? 0.75 : 0.85); if (front && f === 0) { const di = Math.floor(r() * m), list = [], y0 = 0.12; for (let i = 0; i < m; i++) if (i === di) list.push([(i + 0.5) / m * len - len / 2, 1.15, door]); out.push({ y: y0, h: 2.2, list }); continue; } const list = []; for (let i = 0; i < m; i++) if (r() < 0.86) list.push([(i + 0.5) / m * len - len / 2, 0.95, win()]); out.push({ y, h: tall, list }); } return out; };
  room(k, w, d, h, kind, c, [side(w, true), side(d), side(w), side(d)]); k.box(0, DEEP, 0, w + 0.24, 0.32 - DEEP, d + 0.24, RUBBLE, '#a8906c', { v0: DEEP });
  k.near(() => k.box(0, h - 0.16, 0, w + 0.22, 0.16, d + 0.22, PAINT, tone(c, 0.92), { skip: 't' }));
  hip ? hipRoof(k, w, d, h, d * 0.24, { color: clay }) : gableRoof(k, w, d, h, d * 0.23, { color: clay, wall: [kind, c] }); chimney(k, w * 0.28 * (r() < 0.5 ? 1 : -1), -d * 0.12, h, d * 0.24 + 0.75, kind, tone(c, 0.95));
  if (floors > 1 && r() < 0.55) { const y = F + 0.3, bx = (r() - 0.5) * w * 0.4; k.box(bx, y, d / 2 + 0.5, 2.5, 0.14, 1, CONCRETE, '#cdb893', { skip: '' }).near(() => { k.box(bx, y + 1.02, d / 2 + 0.97, 2.5, 0.05, 0.05, METAL, '#26262a', { skip: '' }); for (let i = 0; i <= 12; i++) k.box(bx - 1.22 + i * 0.203, y + 0.12, d / 2 + 0.97, 0.025, 0.92, 0.025, PAINT, '#26262a', { skip: 'bt' }); for (const s of [-1, 1]) k.box(bx + s * 0.9, y - 0.35, d / 2 + 0.3, 0.12, 0.36, 0.55, PAINT, '#cdb893', { skip: 't' }); }); }
  if (wing) { const ww = w * 0.55, wd = 3.6, s = r() < 0.5 ? 1 : -1, wh = 3.1; k.at(s * (w / 2 + ww / 2 - 0.02), 0, (r() - 0.5) * (d - wd), 0, () => { room(k, ww, wd, wh, kind, c, [[{ y: 0.95, h: 1.2, list: [[0, 0.95, win()]] }]]); gableRoof(k, ww, wd, wh, wd * 0.22, { color: clay, wall: [kind, c] }); }); }
  return Math.hypot(w, d) / 2 + (wing ? 3 : 1);
}
/** The church: a nave, and a tower with an open belfry. */
export function church(k, { c = '#dcc193', clay = CLAY[0] } = {}) {
  const st = '#c9ae83'; k.at(-5.8, 0, 0, 0, () => {
    room(k, 5, 5, 17, RUBBLE, c, [[{ y: 5, h: 1.5, list: [[0, 0.6, { kind: GLASS, panes: [1, 2] }]] }, { y: 11.5, h: 1.6, list: [[0, 1.6, { kind: PAINT, frame: '#efe6d2', flat: true, deep: 0.08 }]] }], [{ y: 8, h: 1.5, list: [[0, 0.6, { kind: GLASS, panes: [1, 2] }]] }]]); for (const [y, o] of [[9.6, 0.24], [16.6, 0.5], [21.6, 0.55]]) k.box(0, y, 0, 5 + o, 0.34, 5 + o, PAINT, '#d8c39b', { b: 0.1, skip: '' });
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * 1.95, 16.9, z * 1.95, 1, 4.7, 1, RUBBLE, c, { skip: 'bt' }); // the belfry: four corners, an arch between each pair, and a bell
    for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => { const n = 8, R = 1.45; for (let i = 0; i < n; i++) { const a = Math.PI * (1 - i / n), b = Math.PI * (1 - (i + 1) / n), p = q => [Math.cos(q) * R, 20 + Math.sin(q) * R]; const [ax, ay] = p(a), [bx, by] = p(b); k.over(p => [p[0], p[1]], () => k.face([[ax, ay, 2.45], [bx, by, 2.45], [bx, 21.6, 2.45], [ax, 21.6, 2.45]], RUBBLE, c)).face([[ax, ay, 1.5], [bx, by, 1.5], [bx, by, 2.45], [ax, ay, 2.45]], PAINT, st); } k.box(0, 16.9, 2.1, 2.9, 0.8, 0.25, RUBBLE, c); });
    k.lathe(0, 18.6, 0, [[0.78, 0], [0.6, 0.24], [0.5, 0.75], [0.36, 1.02], [0, 1.1]], 12, METAL, '#8a6a34'); hipRoof(k, 5, 5, 21.9, 2.6, { color: clay, over: 0.5 }); k.rod([0, 24.6, 0], [0, 26, 0], 0.05, 5, METAL, '#3a3632').box(0, 25.4, 0, 0.7, 0.08, 0.08, METAL, '#3a3632', { skip: '' });
  });
  const tall = { kind: LIT, frame: '#6b5a44', panes: [2, 4], sill: [PAINT, st] }; room(k, 6.8, 13, 7.4, PLASTER, '#ead6ae', [[{ y: 0.1, h: 3, list: [[0, 1.7, { kind: WOOD, frame: '#5a3b26', flat: true, deep: 0.4, head: [PAINT, st] }]] }, { y: 4.9, h: 1.5, list: [[0, 1.5, { kind: LIT, frame: '#6b5a44', panes: [3, 3] }]] }], [{ y: 3.3, h: 2.6, list: [-4, 0, 4].map(x => [x, 1, tall]) }], [], [{ y: 3.3, h: 2.6, list: [-4, 0, 4].map(x => [x, 1, tall]) }]]);
  k.at(0, 0, 0, Math.PI / 2, () => gableRoof(k, 13, 6.8, 7.4, 1.8, { color: clay, wall: [PLASTER, '#ead6ae'] })); return 12;
}
export function lighthouse(k, { body = '#ece4d4', band = '#a83a2a' } = {}) {
  k.box(0, -5, 0, 9, 5.6, 9, RUBBLE, '#b39c78', { b: 0.3, v0: -5 }); const R = y => 2.75 - y * 0.065; for (const [a, b, c] of [[0.6, 7, body], [7, 11, band], [11, 15.4, body]]) k.lathe(0, 0, 0, [[R(a), a], [R(b), b]], 24, PLASTER, c);
  k.box(0, 0.6, 2.6, 1.1, 2.2, 0.5, WOOD, '#3f4e55'); for (const [y, a] of [[4.6, 0.4], [9, 2.2], [12.6, 4]]) k.at(0, y, 0, a, () => k.box(0, 0, R(y) - 0.06, 0.6, 1, 0.14, GLASS, '#d9d2c2', { skip: '' }));
  k.lathe(0, 15.4, 0, [[1.75, 0], [2.6, 0.55], [2.6, 0.8], [1.3, 0.8]], 24, CONCRETE, '#cfc6b4').lathe(0, 16.2, 0, [[1.36, 0], [1.36, 0.75]], 16, PAINT, band).lathe(0, 16.95, 0, [[1.3, 0], [1.3, 1.7]], 12, GLASS, '#2c2c2e').lathe(0, 17, 0, [[0.4, 0], [0.55, 0.8], [0.4, 1.6]], 10, GLOW, [1, 0.68, 0.32]).lathe(0, 18.6, 0, [[1.62, 0], [1.6, 0.12], [0.9, 0.85], [0.2, 1.15], [0.2, 1.4], [0, 1.6]], 20, METAL, band);
  k.near(() => { for (let i = 0; i < 20; i++) { const a = i * TAU / 20; k.rod([Math.sin(a) * 2.5, 16.2, Math.cos(a) * 2.5], [Math.sin(a) * 2.5, 17.2, Math.cos(a) * 2.5], 0.03, 4, METAL, '#3a3a3c'); } for (const y of [16.7, 17.2]) k.lathe(0, y, 0, [[2.53, 0], [2.53, 0.05], [2.47, 0.05]], 20, METAL, '#3a3a3c'); });
  k.at(6.2, 0, -1, 0.2, () => { room(k, 6, 5, 3, PLASTER, body, [[{ y: 0.9, h: 1.2, list: [[-1.8, 0.9, { kind: LIT, panes: [2, 2], shutters: '#6d3a2a' }], [1.6, 0.9, { kind: GLASS, panes: [2, 2], shutters: '#6d3a2a' }]] }]]); gableRoof(k, 6, 5, 3, 1.2, { color: CLAY[1], wall: [PLASTER, body] }); }); return 10;
}
/** Coral-coast houses: pastel boards on short legs, a deep porch and a tin roof. */
export function conch(k, r) {
  const pick = a => a[Math.floor(r() * a.length)], w = 7.5 + r() * 2.5, d = 6.2, c = pick(['#e8b7a4', '#a9cfc8', '#efd79a', '#b9c9e2', '#e9e4d6', '#d9a9b4', '#bcd6ae']), trim = '#f0ece0', shut = pick(['#2f7a7a', '#3d6a8e', '#b3563f', '#e9e4d6']), F = 0.9, h = F + (r() < 0.4 ? 5.9 : 3.2), roof = pick(['#b9c0c2', '#a8b4b6', '#a85848']);
  const win = () => ({ kind: r() < 0.12 ? LIT : GLASS, frame: trim, panes: [2, 3], shutters: shut, sill: [PAINT, trim], deep: 0.08 }), up = h > 5 ? [{ y: F + 3.5, h: 1.45, list: [-1, 0, 1].map(i => [i * w * 0.3, 0.95, win()]) }] : [], at = [-1, 1].map(i => [i * w * 0.3, 0.95, win()]);
  room(k, w, d, h, WOOD, c, [[{ y: F + 0.05, h: 2.15, list: [[0, 1.05, { kind: WOOD, frame: shut, flat: true, deep: 0.1 }]] }, ...up], [{ y: F + 0.85, h: 1.4, list: [-1, 1].map(i => [i * 1.6, 0.95, win()]) }, ...up.map(q => ({ ...q, list: [-1, 1].map(i => [i * 1.6, 0.95, win()]) }))], [{ y: F + 0.85, h: 1.4, list: at }], [{ y: F + 0.85, h: 1.4, list: at.map(([x, a, o]) => [x * 0.6, a, o]) }]], { y0: F });
  k.near(() => { for (const x of [-w * 0.3, w * 0.3]) k.box(x, F + 0.85, d / 2 + 0.03, 0.95, 1.4, 0.05, GLASS, trim, { skip: '' }); for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) k.box(x * w / 2, F, z * d / 2, 0.16, h - F, 0.16, PAINT, trim, { skip: 'bt' }); });
  k.box(0, F - 0.22, 1.1, w + 0.1, 0.22, d + 2.2, WOOD, trim, { skip: '' }); for (const x of [-1, 0, 1]) for (const z of [-0.45, 0.45, 0.8]) k.box(x * w * 0.45, DEEP, z * d, 0.42, F - 0.2 - DEEP, 0.42, CONCRETE, '#d8d2c2', { v0: DEEP, skip: 'bt' });
  const P = d / 2 + 2.1; for (let i = 0; i <= 4; i++) k.box((i / 4 - 0.5) * (w - 0.2), F, P - 0.1, 0.13, 2.6, 0.13, PAINT, trim, { skip: 'bt' }); k.face([[-w / 2 - 0.3, F + 2.55, P + 0.3], [w / 2 + 0.3, F + 2.55, P + 0.3], [w / 2 + 0.3, F + 3.2, d / 2], [-w / 2 - 0.3, F + 3.2, d / 2]], TIN, roof).face([[-w / 2 - 0.3, F + 2.45, P + 0.3], [w / 2 + 0.3, F + 2.45, P + 0.3], [w / 2 + 0.3, F + 2.55, P + 0.3], [-w / 2 - 0.3, F + 2.55, P + 0.3]], PAINT, trim);
  k.near(() => { for (const s of [-1, 1]) { const a = s < 0 ? -w / 2 : 0.7, n = Math.round((w / 2 - 0.7) / 0.16); k.box(a + (w / 2 - 0.7) / 2, F + 0.85, P - 0.1, w / 2 - 0.7, 0.07, 0.07, PAINT, trim, { skip: '' }); for (let i = 0; i < n; i++) k.box(a + (i + 0.5) * 0.16, F, P - 0.1, 0.045, 0.86, 0.045, PAINT, trim, { skip: 'bt' }); } for (let i = 0; i < 4; i++) k.box(0, F - 0.22 * (i + 1) - 0.05, P + 0.15 + i * 0.28, 1.5, 0.1, 0.3, WOOD, trim, { skip: '' }); });
  gableRoof(k, w, d, h, 2.1, { kind: TIN, color: roof, wall: [WOOD, c], over: 0.4, thick: 0.1, under: trim }); return 7;
}

/* ---------- Japan ---------- */
const VERM = '#b23a22', DARK = '#33291f', KAWARA = '#50545c';
export function farmhouse(k, r, { lit = 0.5, thatch = r() < 0.55 } = {}) {
  const w = 9.5 + r() * 2.5, d = 6.4, h = 2.9, paper = () => ({ kind: r() < lit ? SHOJI : GLASS, frame: '#3f3024', panes: [4, 5], deep: 0.1 }), front = []; for (let i = 0; i < 5; i++) front.push([(i - 2) * w * 0.185, w * 0.16, paper()]);
  k.box(0, DEEP, 0.5, w + 1.2, 0.35 - DEEP, d + 2.4, RUBBLE, '#7f7b70', { v0: DEEP }); room(k, w, d, h, PLASTER, '#d9cbb0', [[{ y: 0.6, h: 1.9, list: front }], [{ y: 1.3, h: 1, list: [[0.6, 1.6, paper()]] }], [], [{ y: 1.3, h: 1, list: [[-0.6, 1.6, paper()]] }]], { y0: 0.3 });
  for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => { const [L, D] = s % 2 ? [d, w] : [w, d]; k.box(0, 0.3, D / 2 + 0.03, L, 0.3, 0.05, WOOD, DARK, { skip: '' }); k.near(() => { for (let i = 0; i <= 5; i++) k.box((i / 5 - 0.5) * L, 0.3, D / 2 + 0.03, 0.15, h - 0.3, 0.07, WOOD, DARK, { skip: 'bt' }); k.box(0, 2.5, D / 2 + 0.03, L, 0.14, 0.07, WOOD, DARK, { skip: '' }); }); });
  k.box(0, 0.42, d / 2 + 0.75, w, 0.1, 1.3, WOOD, '#7a5b3e', { skip: '' }); for (let i = 0; i <= 4; i++) k.box((i / 4 - 0.5) * (w - 0.3), 0.35, d / 2 + 1.3, 0.14, 2.45, 0.14, WOOD, DARK, { skip: 'bt' });
  if (thatch) { sweptRoof(k, w, d + 1, h + 0.1, 4.6, { kind: THATCH, color: '#7b6a4c', over: 0.95, lift: 0, thick: 0.62, ridgeX: w * 0.33, top: 0.12, under: '#5b4a34' }); k.at(0, h + 5, 0, 0, () => { k.box(0, -0.12, 0, w * 0.72, 0.42, 0.7, THATCH, '#5e523c', { b: 0.12 }); k.near(() => { for (let i = -2; i <= 2; i++) k.box(i * w * 0.15, -0.35, 0, 0.16, 0.85, 1.05, WOOD, DARK, { b: 0.05 }); }); }); }
  else { sweptRoof(k, w, d + 1, h, 2.6, { color: KAWARA, over: 1, lift: 0.18, ridgeX: w * 0.36, top: 0.1, under: DARK }); k.box(0, h + 2.55, 0, w * 0.76, 0.5, 0.34, PAINT, KAWARA, { b: 0.08 }).near(() => { for (const s of [-1, 1]) k.box(s * w * 0.38, h + 2.6, 0, 0.16, 0.85, 0.5, PAINT, tone(KAWARA, 0.8), { b: 0.05 }); }); }
  return 9;
}
export function pagoda(k, tiers = 5) {
  k.box(0, -5, 0, 10.5, 5.7, 10.5, RUBBLE, '#7f7b72', { b: 0.15, v0: -5 }).box(0, 0.7, 0, 9, 0.5, 9, OLD, '#8d8a80', { b: 0.08 }); for (let i = 0; i < 6; i++) k.box(0, 0.05 + i * 0.19, 5.9 - i * 0.24, 2.6, 0.19, 0.3, OLD, '#9a968a');
  for (let i = 0; i < tiers; i++) k.at(0, 1.2 + i * 4.1, 0, 0, () => { const s = 6 * (1 - i * 0.105), y = i ? 0.55 : 0, H = 2.75, q = { kind: SHOJI, frame: '#4a2219', panes: [4, 4], deep: 0.12 }, dr = { kind: WOOD, frame: '#6a2417', flat: true, deep: 0.12 }, f = [{ y: y + 0.35, h: 1.55, list: [[-s * 0.32, s * 0.2, q], [0, s * 0.26, dr], [s * 0.32, s * 0.2, q]] }];
    room(k, s, s, H, PLASTER, '#e6d8c0', [f, f, f, f], { y0: -0.6 }); for (let e = 0; e < 4; e++) k.at(0, 0, 0, e * Math.PI / 2, () => { for (const x of [-0.5, -0.17, 0.17, 0.5]) k.box(x * s, y - 0.4, s / 2, 0.24, H + 0.3, 0.24, PAINT, VERM, { skip: 'bt' }); for (const yy of [y + 0.12, 2.1]) k.box(0, yy, s / 2, s + 0.2, 0.2, 0.16, PAINT, VERM, { skip: '' }); k.near(() => { for (const x of [-0.5, -0.17, 0.17, 0.5]) for (const [q1, w1, o] of [[2.3, 0.5, 0.22], [2.52, 0.95, 0.4]]) k.box(x * s, q1, s / 2 + o / 2, w1, 0.2, o + 0.24, PAINT, tone(VERM, 0.8), { skip: '' }); }); if (i) k.box(0, y - 0.1, s / 2 + 0.32, s + 1.1, 0.12, 0.7, WOOD, VERM, { skip: '' }).near(() => { k.box(0, y + 0.62, s / 2 + 0.62, s + 1.2, 0.07, 0.07, PAINT, VERM, { skip: '' }); for (let u = -4; u <= 4; u++) k.box(u * (s + 1.1) / 8, y, s / 2 + 0.62, 0.06, 0.64, 0.06, PAINT, VERM, { skip: 'bt' }); }); });
    sweptRoof(k, s, s, H + 0.1, i === tiers - 1 ? 2.6 : 1.7, { color: KAWARA, over: 1.9 - i * 0.12, lift: 0.55, top: i === tiers - 1 ? 0.12 : s * 0.42, nu: 8, nv: 4 }); });
  const y = 1.2 + tiers * 4.1 + 1.2; k.rod([0, y, 0], [0, y + 6, 0], 0.09, 6, METAL, '#8c7440'); k.box(0, y, 0, 0.8, 0.5, 0.8, METAL, '#6f6340', { b: 0.08 }); for (let i = 0; i < 9; i++) k.lathe(0, y + 1 + i * 0.4, 0, [[0.1, 0], [0.52 - i * 0.03, 0.05], [0.52 - i * 0.03, 0.12], [0.1, 0.17]], 10, METAL, '#8c7440'); return 11;
}
export function shrine(k) {
  k.box(0, DEEP, 0.6, 8.6, 1.1 - DEEP, 8.4, RUBBLE, '#77756a', { v0: DEEP, b: 0.1 }); for (let i = 0; i < 6; i++) k.box(0, i * 0.185, 6.2 - i * 0.27, 2.6, 0.185, 0.36, OLD, '#8b887c'); const q = { kind: SHOJI, frame: '#53281c', panes: [4, 5], deep: 0.1 }, f = [{ y: 1.6, h: 1.8, list: [-1, 0, 1].map(i => [i * 1.75, 1.4, q]) }];
  room(k, 5.6, 4.6, 4.1, PLASTER, '#e3d6bd', [f, [], [], []], { y0: 1 }); for (const x of [-2.8, -0.93, 0.93, 2.8]) for (const z of [2.3, -2.3, 3.7]) if (z !== 3.7 || Math.abs(x) > 1) k.box(x, 1.1, z, 0.24, 3.1, 0.24, PAINT, VERM, { skip: 'bt', b: 0.03 }); for (const z of [2.35, 3.7]) k.box(0, 3.75, z, 6.4, 0.24, 0.2, PAINT, VERM, { skip: '' });
  sweptRoof(k, 5.6, 6.4, 4.1, 3, { color: KAWARA, over: 1.3, lift: 0.5, ridgeX: 2.1, top: 0.1 }); k.box(0, 7, 0, 4.7, 0.5, 0.4, PAINT, KAWARA, { b: 0.08 }).near(() => { for (const s of [-1, 1]) k.rod([s * 2.2, 7.1, 0.5], [s * 2.6, 8.4, -0.5], 0.07, 5, PAINT, VERM).rod([s * 2.2, 7.1, -0.5], [s * 2.6, 8.4, 0.5], 0.07, 5, PAINT, VERM); k.rod([-1.4, 3.3, 3.8], [1.4, 3.3, 3.8], 0.12, 7, THATCH, '#c9b47c'); }); return 8;
}
export function torii(k, w, h = 6.9) { // w is half the way through
  for (const s of [-1, 1]) k.at(s * w, 0, 0, 0, () => { k.lathe(0, -2.5, 0, [[0.74, 0], [0.74, 2.9], [0.6, 3.05], [0.5, 3.05]], 14, PAINT, '#2b2624'); }).rod([s * w, 0.4, 0], [s * (w - 0.28), h + 2, 0], 0.5, 16, PAINT, VERM, 0.42).near(() => { k.lathe(s * (w - 0.03), 0.55, 0, [[0.53, 0], [0.53, 0.16], [0.49, 0.2]], 14, METAL, '#39322a'); k.box(s * (w - 0.25), h - 0.02, 0, 1.25, 0.14, 0.42, PAINT, tone(VERM, 0.6), { skip: '' }); });
  k.box(0, h - 0.6, 0, 2 * w + 2.6, 0.62, 0.42, PAINT, VERM, { b: 0.04, skip: '' }).box(0, h, 0, 0.62, 1.5, 0.3, PAINT, VERM).box(0, h + 0.1, 0.24, 0.9, 1.25, 0.1, PAINT, '#26201d', { skip: '' });
  const beam = (y, hh, dd, len, c, kind) => { const n = 14, X = i => (i / n - 0.5) * len, Y = i => y + ((i / n - 0.5) * 2) ** 4 * 0.75 + ((i / n - 0.5) * 2) ** 2 * 0.2, z = dd / 2; for (let i = 0; i < n; i++) { const a = X(i), b = X(i + 1), p = Y(i), q = Y(i + 1); for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => { const [A, B, P, Q] = s > 0 ? [a, b, p, q] : [-b, -a, q, p]; k.face([[A, P, z], [B, Q, z], [B, Q + hh, z], [A, P + hh, z]], kind, c); }); k.face([[a, p + hh, z], [b, q + hh, z], [b, q + hh, -z], [a, p + hh, -z]], kind, c).face([[a, p, -z], [b, q, -z], [b, q, z], [a, p, z]], kind, tone(c, 0.8)); } for (const s of [0, n]) k.face([[X(s), Y(s), s ? z : -z], [X(s), Y(s), s ? -z : z], [X(s), Y(s) + hh, s ? -z : z], [X(s), Y(s) + hh, s ? z : -z]], kind, c); };
  beam(h + 1.45, 0.5, 0.62, 2 * w + 4.2, VERM, PAINT); beam(h + 1.95, 0.24, 0.95, 2 * w + 5, '#26201d', PAINT); beam(h + 2.19, 0.14, 1.35, 2 * w + 5.5, '#3c3a3a', PAINT); return k;
}
export function stoneLantern(k) {
  const g = '#8e8b82'; k.lathe(0, -0.5, 0, [[0.42, 0], [0.42, 0.6], [0.3, 0.72], [0.15, 0.78]], 6, OLD, g).lathe(0, 0.26, 0, [[0.15, 0], [0.13, 0.35], [0.17, 0.4], [0.13, 0.46], [0.15, 0.8]], 8, OLD, g).lathe(0, 1.06, 0, [[0.15, 0], [0.38, 0.14], [0.38, 0.22], [0.2, 0.22]], 6, OLD, g).lathe(0, 1.28, 0, [[0.23, 0], [0.23, 0.36]], 4, SHOJI, '#5a5750', { turn: Math.PI / 4 }).lathe(0, 1.64, 0, [[0.18, 0], [0.62, -0.03], [0.6, 0.06], [0.28, 0.24], [0.1, 0.32], [0.14, 0.4], [0.13, 0.5], [0, 0.62]], 6, OLD, tone(g, 0.9)); return k;
}

/* ---------- the desert ---------- */
export function pueblo(k, r, { n = 6 } = {}) {
  const c0 = ['#a5825f', '#977252', '#b0906c', '#9f7b58'], block = (x, y, z, w, h, d, c, y0) => k.at(x, y, z, 0, () => {
    const open = len => [{ y: 0.95, h: 0.95, list: [-1, 1].filter(() => r() < 0.6).map(s => [s * len * 0.24, 0.72, { kind: GLASS, frame: '#3f7f86', panes: [2, 2], deep: 0.36, head: [WOOD, '#5b4030'] }]) }], door = [{ y: 0.05, h: 1.95, list: [[(r() - 0.5) * w * 0.3, 0.95, { kind: WOOD, frame: '#3f7a80', flat: true, deep: 0.36, head: [WOOD, '#5b4030'] }]] }];
    room(k, w, d, h, PLASTER, c, [r() < 0.65 ? door : open(w), open(d), open(w), open(d)], { y0 }); k.at(0, h - 0.02, 0, 0, () => { for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => { const [L, D] = s % 2 ? [d, w] : [w, d]; k.box(0, 0, D / 2 - 0.17, L, 0.42, 0.34, PLASTER, c, { b: 0.11, v0: 3 }); }); k.face([[-w / 2, 0.05, d / 2], [w / 2, 0.05, d / 2], [w / 2, 0.05, -d / 2], [-w / 2, 0.05, -d / 2]], PLASTER, tone(c, 0.85), 0, 3); });
    k.near(() => { for (let x = -w / 2 + 0.6; x < w / 2; x += 0.95) k.rod([x, h - 0.45, d / 2 - 0.1], [x, h - 0.45, d / 2 + 0.5], 0.085, 6, WOOD, '#5f432e'); });
  });
  const tiers = [[0, 0, 0, 9, 3.3, 6.5], [7.4, 0, 0.8, 6.5, 2.9, 5.6], [-7, 0, 1, 6, 3, 5.4], [-1.2, 3.35, -0.8, 6, 2.8, 4.7], [5.8, 2.95, -0.3, 4, 2.6, 4], [-1.6, 6.2, -1, 3.6, 2.5, 3.6]]; tiers.slice(0, n).forEach(([x, y, z, w, h, d], i) => block(x, y, z, w, h, d, c0[i % 4], y ? 0 : DEEP));
  k.near(() => { const ladder = (x, y, z, L) => { for (const s of [-0.24, 0.24]) k.rod([x + s, y, z + L * 0.3], [x + s, y + L, z], 0.045, 5, WOOD, '#7a5a3e'); for (let i = 1; i < L * 3; i++) k.rod([x - 0.24, y + i / 3, z + (L - i / 3) * 0.3], [x + 0.24, y + i / 3, z + (L - i / 3) * 0.3], 0.03, 4, WOOD, '#7a5a3e'); }; ladder(2.6, 0, 3.3, 4.3); if (n > 3) ladder(0.6, 3.35, 1.6, 3.7); for (const [x, z] of [[-3.4, 4], [4.6, 4.3], [9.5, 4.5]]) k.lathe(x, 0, z, [[0.2, 0], [0.36, 0.25], [0.34, 0.5], [0.2, 0.66], [0.25, 0.72]], 9, PAINT, '#9a5534'); }); return 13;
}
/** A roadside filling station from the fifties: office, workshop, canopy, pumps and a sign on a pole. */
export function station(k) {
  const cream = '#ddd2ba', red = '#a63c28', big = { kind: GLASS, frame: '#c9c4b6', panes: [3, 2], sill: [PAINT, red] }, bay = { kind: WOOD, frame: '#8d9a98', flat: true, deep: 0.25 };
  k.box(0, DEEP, 4, 24, 0.12 - DEEP, 20, CONCRETE, '#a49884'); room(k, 15, 7, 4, PLASTER, cream, [[{ y: 0.15, h: 2.9, list: [[-5, 3, bay], [-1.4, 3, bay], [2.3, 1.05, { kind: GLASS, frame: red, panes: [1, 2] }], [5.2, 3.6, big]] }], [{ y: 1, h: 1.4, list: [[1, 2.4, big]] }]], { y0: 0 }); k.box(0, 3.55, 0, 15.25, 0.28, 7.25, PAINT, red, { skip: '' }).box(0, 4, 0, 15.3, 0.55, 7.3, PAINT, cream, { b: 0.06 });
  k.box(3.2, 4.15, 8.6, 9.5, 0.55, 8.2, PAINT, cream, { b: 0.08, skip: '' }).box(3.2, 4.32, 8.6, 9.6, 0.16, 8.3, PAINT, red, { skip: '' }); for (const x of [0, 6.4]) { k.lathe(x, 0.1, 10.6, [[0.13, 0], [0.13, 4.1]], 10, METAL, '#c4c0b4'); }
  k.box(3.2, 0.12, 9.6, 6.4, 0.18, 1.3, CONCRETE, '#c0b8a6', { b: 0.05 }); for (const x of [1.9, 4.5]) { k.box(x, 0.3, 9.6, 0.75, 1.45, 0.5, PAINT, red, { b: 0.07 }).lathe(x, 1.75, 9.6, [[0.1, 0], [0.12, 0.08], [0.3, 0.28], [0.3, 0.42], [0.12, 0.62], [0, 0.66]], 12, PAINT, '#ece6d6').box(x, 1.05, 9.86, 0.5, 0.42, 0.02, GLASS, '#d9d4c6', { skip: '' }); }
  k.at(-9.6, 0, 11.6, 0.35, () => { k.lathe(0, -2, 0, [[0.14, 0], [0.11, 9.4]], 8, METAL, '#8b8a84').box(0, 5.4, 0, 3.4, 2.1, 0.34, PAINT, red, { b: 0.1, skip: '' }); for (const s of [-1, 1]) k.box(0, 6.15, s * 0.18, 2.7, 0.62, 0.04, PAINT, '#efe6d0', { skip: '' }); k.box(0, 4.5, 0, 2.2, 0.72, 0.26, PAINT, '#e8dfc9', { b: 0.05, skip: '' }).box(1.3, 7.6, 0, 0.5, 1.1, 0.2, PAINT, '#d8a23a', { b: 0.06 }); });
  k.near(() => { for (let i = 0; i < 5; i++) k.lathe(-8.4, 0.12 + i * 0.22, 2.6, [[0.2, 0.02], [0.36, 0], [0.4, 0.11], [0.36, 0.22], [0.2, 0.2]], 12, PAINT, '#1c1a19'); for (let i = 0; i < 3; i++) k.lathe(-7.3 + i * 0.02, 0.12, 3.4 + i * 0.75, [[0.29, 0], [0.29, 0.86], [0, 0.88]], 12, METAL, ['#4a6a72', '#8a3c2a', '#6c6a62'][i]); }); return 15;
}
export function barn(k, { c = '#7d4030', roof = '#8c8f8f', kind = WOOD, lean = 0 } = {}) {
  k.at(0, 0, 0, 0, () => { const w = 9, d = 12, h = 4.4, br = [2.7, 6.6], door = [{ y: 0, h: 3.2, list: [[0, 3.2, { kind: WOOD, frame: tone(c, 0.62), flat: true, deep: 0.12 }]] }]; room(k, w, d, h, kind, c, [door, [{ y: 1.6, h: 0.9, list: [-3.4, 0, 3.4].map(x => [x, 0.9, { kind: GLASS, panes: [2, 2], deep: 0.08 }]) }], [], [{ y: 1.6, h: 0.9, list: [-3.4, 0, 3.4].map(x => [x, 0.9, { kind: GLASS, panes: [2, 2], deep: 0.08 }]) }]]);
    for (const s of [1, -1]) k.at(0, 0, s * d / 2, s > 0 ? 0 : Math.PI, () => k.face([[-w / 2, h, 0], [w / 2, h, 0], [br[0], br[1], 0], [0, 8, 0], [-br[0], br[1], 0]], kind, c, 9, h).box(0, 5, 0.03, 1.5, 1.5, 0.06, WOOD, tone(c, 0.6), { skip: '' }).near(() => { for (const q of [-1.65, 1.65]) k.box(q, 0, 0.05, 0.16, 3.3, 0.1, PAINT, '#d8d0be'); k.box(0, 3.2, 0.05, 3.5, 0.16, 0.1, PAINT, '#d8d0be', { skip: '' }); }));
    const line = [[w / 2 + 0.4, h - 0.35], [br[0], br[1]], [0, 8.05]], D = d / 2 + 0.4; for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? Math.PI / 2 : -Math.PI / 2, () => { for (let i = 0; i < 2; i++) { const [a, y] = line[i], [b, z] = line[i + 1]; for (const o of [0.12, 0]) k.face([[-D, y + o, a], [D, y + o, a], [D, z + o, b], [-D, z + o, b]], o ? TIN : WOOD, o ? roof : '#4a3a2c'); k.face([[-D, y, a], [-D, y + 0.12, a], [-D, z + 0.12, b], [-D, z, b]], PAINT, '#d0c8b6').face([[D, y, a], [D, z, b], [D, z + 0.12, b], [D, y + 0.12, a]], PAINT, '#d0c8b6'); } }); }, 1, 0, lean); return 9;
}
export function windpump(k) {
  const H = 10, w = 1.35; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.rod([x * w, -2, z * w], [x * 0.18, H, z * 0.18], 0.06, 4, METAL, '#8f8f8a'); k.near(() => { for (let i = 0; i < 4; i++) { const a = 1 - i * 0.22, b = 1 - (i + 1) * 0.22, y = i * 2.4, yy = y + 2.4, q = v => w * v; for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => k.rod([-q(a), y, q(a)], [q(b), yy, q(b)], 0.025, 3, METAL, '#8f8f8a').rod([-q(b), yy, q(b)], [q(b), yy, q(b)], 0.03, 3, METAL, '#8f8f8a')); } });
  k.at(0, H + 0.3, 0.5, 0, () => { for (let i = 0; i < 16; i++) k.at(0, 0, 0, 0, () => k.face([[-0.12, 0.45, 0.06], [0.12, 0.45, -0.06], [0.26, 1.55, -0.1], [-0.26, 1.55, 0.1]], METAL, '#a9a8a2'), 1, 0, i * TAU / 16); }).box(0, H + 0.1, 0, 0.3, 0.35, 0.9, METAL, '#77756e', { skip: '' }).box(0, H - 0.1, -1.7, 0.03, 0.9, 1.1, METAL, '#a4452e', { skip: '' }).rod([0, H + 0.3, 0], [0, H + 0.3, -1.6], 0.03, 4, METAL, '#77756e'); k.lathe(3.6, -1, 0, [[1.7, 0], [1.7, 1.7], [1.6, 1.7], [1.6, 1.45], [0, 1.45]], 18, TIN, '#8f9390'); return 6;
}
export function waterTower(k) {
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.rod([x * 2.3, -2, z * 2.3], [x * 1.75, 9, z * 1.75], 0.16, 6, WOOD, '#6a4d38'); for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => { for (const [y, a] of [[1, 2.2], [5, 2]]) { k.box(0, y, a, a * 2, 0.16, 0.12, WOOD, '#5e4434', { skip: '' }); k.near(() => k.rod([-a, y, a], [a - 0.15, y + 4, a - 0.15], 0.04, 4, METAL, '#4d4038').rod([a, y, a], [0.15 - a, y + 4, a - 0.15], 0.04, 4, METAL, '#4d4038')); } });
  k.box(0, 9, 0, 5.2, 0.24, 5.2, WOOD, '#6a4d38', { skip: '' }).lathe(0, 9.24, 0, [[2.45, 0], [2.35, 4.1]], 24, WOOD, '#8f5a40').lathe(0, 13.3, 0, [[2.75, 0], [2.75, 0.08], [0.2, 1.35], [0, 1.4]], 20, TIN, '#8d8a84').near(() => { for (let i = 0; i < 6; i++) k.lathe(0, 9.5 + i * 0.68, 0, [[2.5 - i * 0.017, 0], [2.5 - i * 0.017, 0.07]], 24, METAL, '#3b3734'); k.rod([2.75, 0, 0], [2.6, 13.4, 0], 0.03, 3, METAL, '#55504a').rod([2.75, 0, 0.45], [2.6, 13.4, 0.45], 0.03, 3, METAL, '#55504a'); for (let y = 0.4; y < 13; y += 0.4) k.rod([2.74 - y * 0.011, y, 0], [2.74 - y * 0.011, y, 0.45], 0.02, 3, METAL, '#55504a'); }); return 4;
}
export function motel(k, r) {
  const c = '#d9c3a0', n = 6, w = n * 4.2; const row = []; for (let i = 0; i < n; i++) { const x = (i - n / 2 + 0.5) * 4.2; row.push([x - 1.1, 0.95, { kind: WOOD, frame: ['#2f7078', '#b5552f'][i % 2], flat: true, deep: 0.12 }], [x + 0.6, 1.6, { kind: r() < 0.25 ? LIT : GLASS, frame: '#d8d2c2', panes: [2, 1], deep: 0.12 }]); }
  k.box(0, DEEP, 1.5, w + 1, 0.16 - DEEP, 10, CONCRETE, '#ab9d86'); room(k, w, 5.6, 3.1, PLASTER, c, [[{ y: 0.16, h: 2.15, list: row }]], { y0: 0 }); k.box(0, 3.1, 1, w + 1.2, 0.3, 8.4, PAINT, '#b5552f', { b: 0.05, skip: '' }).box(0, 3.4, 1, w + 0.9, 0.05, 8.1, CONCRETE, '#b7ab98'); for (let i = 0; i <= n; i++) k.lathe((i - n / 2) * 4.15, 0.1, 4.8, [[0.06, 0], [0.06, 3]], 6, METAL, '#e0dacb');
  k.at(w / 2 + 4, 0, 7, 0.6, () => { k.box(-0.9, -2, 0, 0.3, 10, 0.3, PAINT, '#2f7078', { skip: 'b' }).box(0.9, -2, 0, 0.3, 8, 0.3, PAINT, '#2f7078', { skip: 'b' }).box(0, 4.2, 0, 4.4, 1.7, 0.36, PAINT, '#b5552f', { b: 0.08, skip: '' }).box(0, 2.9, 0, 3.4, 0.9, 0.28, PAINT, '#efe3c6', { b: 0.05, skip: '' }).box(-0.4, 6.2, 0, 2.6, 1.2, 0.3, PAINT, '#e1a83c', { b: 0.1, skip: '' }); }); return 17;
}

/* ---------- snow country ---------- */
export function cabin(k, r) {
  const w = 8 + r() * 1.5, d = 6.4, h = 3.3, c = ['#6b4630', '#5c3c2b', '#7a553a'][Math.floor(r() * 3)], win = lit => ({ kind: lit ? LIT : GLASS, frame: '#b9a68a', panes: [2, 2], deep: 0.14, shutters: r() < 0.6 ? '#54302a' : null, head: [WOOD, '#8a6a4c'] }), rise = 3.4;
  k.box(0, DEEP, 0, w + 0.3, 0.55 - DEEP, d + 0.3, RUBBLE, '#6f7276', { v0: DEEP }); room(k, w, d, h, LOG, c, [[{ y: 0.55, h: 2, list: [[-w * 0.05, 1, { kind: WOOD, frame: '#4a2f22', flat: true, deep: 0.16, head: [WOOD, '#8a6a4c'] }]] }], [{ y: 1.3, h: 1.15, list: [-1.5, 1.5].map(x => [x, 1.05, win(true)]) }], [{ y: 1.3, h: 1.15, list: [-2.4, 2.4].map(x => [x, 1.05, win(r() < 0.6)]) }], [{ y: 1.3, h: 1.15, list: [[0, 1.05, win(true)]] }]], { y0: 0.5 });
  for (const x of [-w * 0.33, w * 0.3]) k.box(x, 1.3, d / 2 + 0.02, 1.25, 1.2, 0.08, LIT, '#b9a68a', { skip: '' }); k.near(() => { for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let y = 0.68; y < h; y += 0.27) k.rod([x * (w / 2 - 0.1), y, z * d / 2], [x * (w / 2 + 0.34), y, z * d / 2], 0.12, 6, LOG, c).rod([x * w / 2, y, z * (d / 2 - 0.1)], [x * w / 2, y, z * (d / 2 + 0.34)], 0.12, 6, LOG, c); });
  gableRoof(k, w, d, h, rise, { kind: WOOD, color: '#4b372b', over: 0.8, end: 0.7, wall: [WOOD, tone(c, 0.9)] }); for (const s of [1, -1]) k.at(s * (w / 2 + 0.01), 0, 0, s * Math.PI / 2, () => k.box(0, h + 0.9, 0.02, 1.05, 1.05, 0.06, LIT, '#b9a68a', { skip: '' }));
  const X = w / 2 + 0.72, m = rise / (d / 2), Z = d / 2 + 0.95, th = 0.55, prof = [[Z, -0.02], [Z + 0.1, 0.14], [Z + 0.05, 0.34], [Z - 0.25, th], [0.5, th * 0.92], [0, th * 0.55]]; // the snow lies thick, rolls over the eaves and is blown thin on the ridge
  for (const s of [1, -1]) k.at(0, 0, 0, s > 0 ? 0 : Math.PI, () => { k.sheet(10, 5, (i, j) => { const x = (i / 10 - 0.5) * 2 * X, [z, y] = prof[j], b = Math.sin(x * 1.7 + s) * 0.07 + Math.sin(x * 4.1) * 0.03; return [x, h + rise - Math.min(z, Z) * m + 0.16 + y * (1 + b * 2), z + b * (j > 0 && j < 4 ? 1 : 0), x, j]; }, SNOW, '#dfe9f5'); for (const e of [-1, 1]) k.face((e > 0 ? prof : [...prof].reverse()).map(([z, y]) => [e * X, h + rise - Math.min(z, Z) * m + 0.16 + y, z]).concat(e > 0 ? [[X, h + rise, 0]] : []), SNOW, '#d3dfee'); });
  k.box(w * 0.27, h, -0.9, 0.95, rise + 1.5, 0.95, RUBBLE, '#74767a', { skip: 'b' }).box(w * 0.27, h + rise + 1.5, -0.9, 1.1, 0.3, 1.1, SNOW, '#e4edf8', { b: 0.12 }); k.box(-w * 0.05, 0.3, d / 2 + 0.95, 3.6, 0.2, 1.8, WOOD, '#5a4231', { skip: '' }); for (const x of [-1.6, 1.6]) k.box(-w * 0.05 + x, 0.4, d / 2 + 1.65, 0.18, 2.3, 0.18, WOOD, '#5a4231', { skip: 'bt' }); k.face([[-w * 0.05 - 2, 2.62, d / 2 + 2], [-w * 0.05 + 2, 2.62, d / 2 + 2], [-w * 0.05 + 2, 3.3, d / 2], [-w * 0.05 - 2, 3.3, d / 2]], SNOW, '#dfe9f5').face([[-w * 0.05 - 2, 2.45, d / 2 + 2], [-w * 0.05 + 2, 2.45, d / 2 + 2], [-w * 0.05 + 2, 2.62, d / 2 + 2], [-w * 0.05 - 2, 2.62, d / 2 + 2]], SNOW, '#dfe9f5');
  k.near(() => { for (let j = 0; j < 4; j++) for (let i = 0; i < 9 - j; i++) k.at(w / 2 + 0.62, 0.35 + j * 0.24, -1.6 + (i + j * 0.5) * 0.27, Math.PI / 2, () => k.lathe(0, 0, 0, [[0.13, 0], [0.13, 0.7], [0, 0.7]], 6, WOOD, '#8a6848'), 1, 0, Math.PI / 2); }); return 8;
}

/* ---------- the fen ---------- */
export function cottage(k, r, lit) {
  const w = 8.4, d = 5.2, h = 2.9, c = '#9b968a', win = on => ({ kind: on ? LIT : GLASS, frame: '#8d877a', panes: [2, 2], sill: [PAINT, '#77736a'], head: [PAINT, '#77736a'], deep: 0.28 });
  room(k, w, d, h, RUBBLE, c, [[{ y: 0.05, h: 1.95, list: [[0.2, 0.95, { kind: WOOD, frame: '#3a4238', flat: true, deep: 0.28, head: [PAINT, '#77736a'] }]] }], [], [{ y: 0.95, h: 0.95, list: [[-1.5, 0.85, win(false)]] }]]); for (const [x, on] of [[-2.4, false], [2.6, lit]]) k.box(x, 1, d / 2 + 0.01, 0.95, 0.95, 0.06, on ? LIT : GLASS, '#8d877a', { skip: '' }).near(() => k.box(x, 0.9, d / 2 + 0.05, 1.2, 0.1, 0.22, PAINT, '#77736a', { skip: '' }));
  gableRoof(k, w, d, h, 2.5, { color: '#3d3f45', over: 0.3, end: 0.15, wall: [RUBBLE, c] }); for (const s of [-1, 1]) k.box(s * (w / 2 - 0.45), h, 0, 0.8, 3.5, 0.9, RUBBLE, c, { skip: 'b' }).lathe(s * (w / 2 - 0.45), h + 3.5, 0, [[0.16, 0], [0.13, 0.45]], 8, PAINT, '#6b4636'); return 7;
}
