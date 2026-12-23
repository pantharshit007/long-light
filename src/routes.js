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
