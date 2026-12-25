import { clamp, lerp, smooth, wrapPi } from './util.js';

// Match the main road's sample indices at both ends. Equal steps on the shorter
// road represent equal fractions of the section, including for the lap counter.
export function buildRoute(track, spec, index) {
  const start = track.u.findIndex(u => u >= spec.from), end = track.u.findIndex(u => u >= spec.to);
  const lat = spec.side * (track.W - 2.7), a = track.pos(start, lat, {}), b = track.pos(end, 0, {});
  const n = end - start, handle = Math.hypot(a.px - b.px, a.pz - b.pz) * 0.32;
  const p = [], lengths = [0];
  for (let i = 0; i <= n; i++) {
    const u = i / n, v = 1 - u;
    const point = (x, y, tx, ty) => lerp(x, y, smooth(0, 1, u)) + 3 * u * v * handle * (v * tx - u * ty);
    const x = point(a.px, b.px, a.tx, b.tx), z = point(a.pz, b.pz, a.tz, b.tz);
    if (i) lengths.push(lengths[i - 1] + Math.hypot(x - p[i - 1].x, z - p[i - 1].z));
    p.push({ x, z });
  }
  const ds = lengths[n] / n, lip = start + Math.ceil(29 / ds);
  // Inherit road sampling and retain a little of the original road at each end
  // for steering lookahead. Each fork owns its geometry and speed limits.
  const r = Object.assign(Object.create(track), spec, { id: index + 1, start, end, lip, lat, ds, W: 5.5, edge: 6 });
  for (const key of ['x','z','y','tx','tz','rx','rz','yaw','line','vmax','grade','slope','k']) r[key] = track[key].slice();
  for (let i = start, j = 1; i <= end; i++) {
    const s = (i - start) * ds, u = (i - start) / n;
    while (j < n && lengths[j] < s) j++;
    const f = (s - lengths[j - 1]) / (lengths[j] - lengths[j - 1]);
    r.x[i] = lerp(p[j - 1].x, p[j].x, f);
    r.z[i] = lerp(p[j - 1].z, p[j].z, f);
    const crest = Math.sin(Math.PI * u) ** 2;
    const lift = (5.2 + 2 * u) * clamp(s / 29) + (spec.rise - 5.2) * crest;
    r.y[i] = lerp(a.py, b.py, smooth(0, 1, u)) + lift;
    r.line[i] = 0;
    r.slope[i] = 0;

    if (i > start) {
      const dx = r.x[i] - r.x[i - 1], dz = r.z[i] - r.z[i - 1];
      r.yaw[i] = Math.atan2(dx, dz);
      r.tx[i] = r.rz[i] = Math.sin(r.yaw[i]);
      r.tz[i] = Math.cos(r.yaw[i]);
      r.rx[i] = -r.tz[i];
    }
  }
  for (let i = end; i >= start; i--) {
    const lo = Math.max(start, i - 3), hi = Math.min(end, i + 3);
    r.k[i] = -wrapPi(r.yaw[hi] - r.yaw[lo]) / ((hi - lo) * ds);
    r.grade[i] = (r.y[hi] - r.y[lo]) / ((hi - lo) * ds);
    r.vmax[i] = Math.min(95, Math.sqrt(27 / Math.max(0.0001, Math.abs(r.k[i]))), Math.sqrt(r.vmax[i + 1] ** 2 + 52 * ds));
  }
  return r;
}

export const TRAIL = { W: 3.9, edge: 5.4 };
const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** A dirt side road: out through a gap in the barrier, the long way round and back. It shares the main road's sample
    indices like an upper road does, so laps and gaps between cars need no special care. `pts` are [x, z, y]. */
export function buildTrail(track, spec, index) {
  const start = track.u.findIndex(u => u >= spec.from), end = track.u.findIndex(u => u >= spec.to), n = end - start, lat = spec.side * (track.W - 3.4);
  const a = track.pos(start, lat, {}), b = track.pos(end, lat, {}), LEAD = 26, near = [], K = 24;
  // Set off and come back along the road's own direction.
  const P = [[a.px - a.tx * LEAD, a.pz - a.tz * LEAD, a.py], [a.px, a.pz, a.py], [a.px + a.tx * LEAD, a.pz + a.tz * LEAD, a.py], ...spec.pts,
    [b.px - b.tx * LEAD, b.pz - b.tz * LEAD, b.py], [b.px, b.pz, b.py], [b.px + b.tx * LEAD, b.pz + b.tz * LEAD, b.py]];
  let fine = []; for (let i = 1; i < P.length - 2; i++) for (let j = 0; j < K; j++) fine.push([0, 1, 2].map(k => spline(P[i - 1][k], P[i][k], P[i + 1][k], P[i + 2][k], j / K))); fine.push(P.at(-2).slice());
  for (let pass = 0; pass < 90; pass++) { const src = fine; fine = src.map((p, i) => i && i < src.length - 1 ? p.map((v, k) => (src[i - 1][k] + 2 * v + src[i + 1][k]) / 4) : p); }
  const cum = [0]; for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const length = cum.at(-1), ds = length / n, r = Object.assign(Object.create(track), spec, { id: index + 1, trail: true, start, end, lip: start, lat, ds, length, ...TRAIL });
  for (const key of ['x','z','y','tx','tz','rx','rz','yaw','line','vmax','grade','slope','k']) r[key] = track[key].slice();
  for (let i = start, j = 1; i <= end; i++) { const s = (i - start) * ds; while (j < fine.length - 1 && cum[j] < s) j++; const f = clamp((s - cum[j - 1]) / (cum[j] - cum[j - 1])); r.x[i] = lerp(fine[j - 1][0], fine[j][0], f); r.z[i] = lerp(fine[j - 1][1], fine[j][1], f); r.y[i] = lerp(fine[j - 1][2], fine[j][2], f); }
  for (let i = start; i <= end; i++) {
    const p = Math.max(start, i - 1), q = Math.min(end, i + 1), yaw = r.yaw[i] = Math.atan2(r.x[q] - r.x[p], r.z[q] - r.z[p]); r.tx[i] = r.rz[i] = Math.sin(yaw); r.tz[i] = Math.cos(yaw); r.rx[i] = -r.tz[i]; r.line[i] = 0;
  }
  /* Where it meets the main road the two share one surface: the same bank and height, a touch lower so the tarmac shows. */
  for (let i = start, hint; i <= end; i++) {
    const s = Math.min(i - start, end - i) * ds, m = track.locate(r.x[i], r.z[i], i - start < n / 2 ? hint ?? start : i === Math.ceil(start + n / 2) ? null : hint, {}, 12); hint = m.f; near[i] = m;
    const w = s < 110 ? smooth(track.edge + 24, track.edge + 2, Math.abs(m.lat)) : 0; r.y[i] = lerp(r.y[i], m.y - 0.14, w);
    r.slope[i] = w * (m.slope * (m.rx * r.rx[i] + m.rz * r.rz[i]) + m.grade * (m.tx * r.rx[i] + m.tz * r.rz[i]));
  }
  for (let i = end; i >= start; i--) {
    const lo = Math.max(start, i - 3), hi = Math.min(end, i + 3); r.k[i] = -wrapPi(r.yaw[hi] - r.yaw[lo]) / ((hi - lo) * ds); r.grade[i] = (r.y[hi] - r.y[lo]) / ((hi - lo) * ds);
    r.vmax[i] = Math.min(95, Math.sqrt(22 / Math.max(0.0001, Math.abs(r.k[i]))), Math.sqrt(r.vmax[i + 1] ** 2 + 44 * ds));
  }
  r.near = near; r.edgeAt = f => TRAIL.edge + 4.6 * smooth(52, 12, Math.min(f - start, end - f) * ds); /* the mouths flare out */ return r;
}

/** Openings in the main road's barrier: for each side, which side road is there at each sample and where along it. */
export function findGaps(track) {
  const gaps = { [-1]: new Map(), 1: new Map() };
  for (const r of track.routes) if (r.trail) for (const [from, step] of [[r.start, 1], [r.end, -1]]) {
    let lo, hi; // the first and last sample of the barrier line that this end of the side road covers
    for (let i = from; Math.abs(i - from) * r.ds < 110; i += step) { const e = r.edgeAt(i); for (let l = -e; l <= e; l += 0.6) { const m = track.locate(r.x[i] + r.rx[i] * l, r.z[i] + r.rz[i] * l, r.near[i].f, {}, 8); if (Math.abs(m.lat * r.side - track.edge) < 0.7) { if (!lo || m.f < lo[0]) lo = [m.f, i]; if (!hi || m.f > hi[0]) hi = [m.f, i]; } } }
    if (lo) for (let k = Math.ceil(lo[0]); k <= hi[0]; k++) gaps[r.side].set(k, [r, Math.round(lerp(lo[1], hi[1], (k - lo[0]) / (hi[0] - lo[0])))]);
  }
  return gaps;
}
