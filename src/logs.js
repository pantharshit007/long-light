import { clamp, mod, rng } from './util.js';

/* Swinging logs, the jungle's own obstacle. Each hangs on two long ropes from a beam high over the road and swings from one
   side to the other. Where a log is depends only on the clock, so every driver, the LAN host and the picture agree, and
   there is always more open road beside it than it takes up. Sizes are in metres and seconds. */
export const LOG = { half: 1.9, radius: 0.46, rope: 19, low: 0.34, period: 5.2, count: 5 };

/** How far across the road the middle of the log is at `time`. */
export const logAt = (p, time) => p.reach * Math.sin(time * Math.PI * 2 / LOG.period + p.phase);
/** The underside of a log above the road when its middle is `x` across: lowest in the middle, higher at the ends of its swing. */
export const logHeight = x => LOG.low + LOG.rope - Math.sqrt(LOG.rope * LOG.rope - x * x);

/** Hang them over the straighter parts, clear of everything else a driver has to deal with. */
export function layLogs(t, items, pickups) {
  const r = rng(t.course.seed * 17 + 3 + Math.round((t.course.phase || 0) * 1000)), N = t.N, out = [], near = (a, b) => Math.abs(mod(a - b + N / 2, N) - N / 2) * t.ds;
  const jumps = (t.course.jumps || []).map(([u]) => t.u.findIndex(x => x >= u));
  const free = f => {
    if (f * t.ds < 150 || (N - f) * t.ds < 130 || pickups.some(p => !p.route && near(p.f, f) < 26) || items.some(p => near(p.f, f) < (p.kind === 'ramp' ? 105 : 40)) || jumps.some(j => near(j, f) < 80)) return false;
    if (t.routes.some(o => near(o.start, f) < (o.trail ? 60 : 130) || near(o.end, f) < (o.trail ? 60 : 110))) return false;
    for (let j = -30; j <= 12; j++) { const i = mod(f + j, N); if (t.gallery[i] || t.bridge[i]) return false; }
    return true;
  };
  const bend = f => { let k = 0; for (let j = -36; j <= 14; j += 2) k = Math.max(k, Math.abs(t.k[mod(f + j, N)])); return k; };
  const spots = []; for (let f = 0; f < N; f += 3) if (free(f)) { const k = bend(f); if (k < 0.0125) spots.push([f, k * 60 + r() * 0.35]); }
  spots.sort((a, b) => a[1] - b[1]);
  for (const apart of [420, 300, 210]) for (const [f] of spots) if (out.length < LOG.count && !out.some(p => near(p.f, f) < apart)) {
    const p = t.pos(f, 0, {}); out.push({ kind: 'log', f, lat: 0, gone: 0, reach: t.W - 0.3, phase: r() * Math.PI * 2, kick: null, met: new Map(), x: p.px, y: p.py, z: p.pz, yaw: p.yaw, grade: p.grade, slope: p.slope });
  }
  return out.sort((a, b) => a.f - b.f);
}
/** How far a log is knocked along the road, as an angle. Only for show, and no more than about a metre, so the log
    stays where the next car would hit it. */
export const logKick = (p, time) => { const s = p.kick ? time - p.kick.t : 9; return s < 0 || s > 6 ? 0 : p.kick.push * 0.05 * Math.sin(Math.min(1, s * 9) * s * 2.6) * Math.exp(-s * 0.9) * clamp(s * 12); };
