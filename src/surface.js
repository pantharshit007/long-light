import { clamp, lerp, mod, rng, smooth } from './util.js';

/* What lies on the road today. Every sample of the main road carries one patch: its centre line, half width and how
   strongly it applies there. The same three numbers drive the tyres, the rivals and the picture. */
export const KINDS = {
  rain: { grip: 0.7, drag: 0, reward: 1.7, id: 1 },
  frost: { grip: 0.56, drag: 0, reward: 1.5, id: 2 },
  sand: { grip: 0.84, drag: 0.13, reward: 1, id: 3 },
};
const SOFT = 0.9; // metres of fade at the edge of a patch

export class Surface {
  constructor(track, day) {
    this.track = track; this.kind = KINDS[day?.sky] || null; this.scale = 1;
    const N = track.N; this.mid = new Float32Array(N); this.half = new Float32Array(N); this.amt = new Float32Array(N); this.patches = [];
    if (!this.kind) return;
    const r = rng(day.seed * 13 + 5), free = f => !track.gallery[f] && !track.bridge[f] && f > 24 && f < N - 45 &&
      !track.routes.some(o => !o.trail && f > o.start - 75 && f < o.start + 12) && !this.patches.some(p => Math.abs(p.f - f) * track.ds < 130);
    /* Rain and frost gather in bends, sand on the straights between them. */
    const spots = []; let k0 = 0;
    for (let i = 0; i < N; i += 3) { const k = Math.abs(track.k[i]); spots.push([i, k]); k0 = Math.max(k0, k); }
    const bend = day.sky !== 'sand', wind = r() < 0.5 ? -1 : 1, want = day.sky === 'rain' ? 7 : day.sky === 'frost' ? 6 : 6;
    spots.forEach(s => { s[2] = (bend ? Math.min(s[1], 0.02) * 32 : 1 - s[1] * 40) + r() * (day.sky === 'frost' ? 0.35 : 0.7); });
    spots.sort((a, b) => b[2] - a[2]);
    for (const [f] of spots) {
      if (this.patches.length >= want) break;
      if (!free(f)) continue;
      const len = (day.sky === 'sand' ? lerp(55, 95, r()) : day.sky === 'frost' ? lerp(26, 40, r()) : lerp(24, 46, r())) / track.ds / 2;
      const onLine = r() < 0.6, W = track.W;
      let mid, half;
      if (day.sky === 'sand') { half = lerp(0.42, 0.62, r()) * W; mid = wind * (W + 0.6 - half); }
      else if (day.sky === 'frost') { half = lerp(3.4, 4.6, r()); mid = clamp(track.line[f], -W + 2.6, W - 2.6); }
      else { half = lerp(2.1, 3.3, r()); mid = clamp(onLine ? track.line[f] : -track.line[f] + (r() - 0.5) * 3, -W + 2, W - 2); }
      this.patches.push({ f, len, mid, half });
      for (let o = -Math.ceil(len); o <= len; o++) {
        const i = mod(f + o, N), a = smooth(1, 0.72, Math.abs(o) / len); if (a <= this.amt[i]) continue;
        this.amt[i] = a; this.half[i] = half * lerp(0.7, 1, a);
        this.mid[i] = day.sky === 'rain' ? clamp(mid + (track.line[i] - track.line[f]) * 0.6, -W + 1.6, W - 1.6) : mid;
      }
    }
    this.patches.sort((a, b) => a.f - b.f);
  }
  /** How much of a patch is under this point, 0 to 1. */
  at(f, lat) {
    if (!this.kind) return 0;
    const i = mod(Math.round(f), this.track.N), a = this.amt[i]; if (!a) return 0;
    const half = this.half[i] * this.scale;
    return a * smooth(half + SOFT * 0.5, half - SOFT * 0.5, Math.abs(lat - this.mid[i])) * clamp(this.scale * 4);
  }
  /** Grip left at a point: 1 is a dry road. */
  grip(f, lat) { const k = this.at(f, lat); return k ? 1 - (1 - this.kind.grip) * k : 1; }
  /** Which patch this is, or -1 on clear road. */
  patch(f) { const t = this.track; return this.patches.findIndex(p => Math.abs(mod(f - p.f + t.N / 2, t.N) - t.N / 2) <= p.len); }
  /** Ice melts as the race goes on. Everything else stays as it fell. */
  age(time) { this.scale = this.kind?.id === 2 ? clamp(1 - Math.max(0, time) / 260, 0.35, 1) : 1; }
  /** The fastest a driver can go now and still slow down in time for every patch they can see. `feel` is how
      much they trust the tyres: above 1 is brave. On ice the steering into the bend starts early enough to carry
      more speed than the grip alone suggests. */
  limit(c, feel) {
    const t = this.track, reach = Math.max(20, c.v * c.v / 45); let v2 = 1e6;
    for (let d = 0; d <= reach; d += 6) {
      const i = mod(Math.round(c.f + d / t.ds), t.N); if (this.amt[i] < 0.1) continue;
      const g = Math.min(1, feel * Math.min(this.grip(i, t.line[i]), d < 25 ? this.grip(i, c.r.lat) : 1)); if (g > 0.99) continue;
      v2 = Math.min(v2, 27 * (this.kind.id === 2 ? lerp(g, 1, 0.35) : g) / Math.max(1e-4, Math.abs(t.lineK[i])) + 44 * d);
    }
    return Math.sqrt(v2);
  }
}
