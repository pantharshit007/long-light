import { buildRoute, buildTrail, findGaps } from './routes.js';
import { Surface } from './surface.js';
import { clamp, lerp, mod, smooth, wrapPi } from './util.js';

const STEP = 2;
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** The road: a closed curve resampled every ~2 m, with everything the rest of the game asks of it. */
export class Track {
  constructor(course) {
    this.course = course; this.W = course.width; this.S = course.shoulder; this.edge = this.W + this.S;
    const P = course.pts, n = P.length, fine = [];
    const at = (i, k) => P[mod(i, n)][k];
    for (let i = 0; i < n; i++) for (let j = 0; j < 40; j++) {
      const t = j / 40, f = k => cr(at(i - 1, k), at(i, k), at(i + 1, k), at(i + 2, k), t);
      fine.push([f(0), f(1), f(2), i + t]);
    }
    // two light passes round off the spline's curvature spikes
    for (let pass = 0; pass < 60; pass++) {
      const src = fine.map(p => p.slice(0, 3)), m = fine.length;
      for (let i = 0; i < m; i++) for (let k = 0; k < 3; k++) fine[i][k] = (src[mod(i - 1, m)][k] + 2 * src[i][k] + src[(i + 1) % m][k]) / 4;
    }
    const cum = [0], m = fine.length;
    for (let i = 0; i < m; i++) { const a = fine[i], b = fine[(i + 1) % m]; cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const len = this.length = cum[m], N = this.N = Math.round(len / STEP); this.ds = len / N;
    for (const k of ['x', 'y', 'z', 'u', 'yaw', 'tx', 'tz', 'rx', 'rz', 'k', 'slope', 'grade', 'bridge', 'gallery', 'line', 'lineK', 'vmax']) this[k] = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++) {
      const s = i * this.ds; while (cum[j + 1] < s) j++;
      const t = (s - cum[j]) / (cum[j + 1] - cum[j]), a = fine[j], b = fine[(j + 1) % m];
      this.x[i] = lerp(a[0], b[0], t); this.z[i] = lerp(a[1], b[1], t); this.y[i] = lerp(a[2], b[2], t);
      this.u[i] = a[3];
    }
    for (const [u, h, w] of course.jumps || []) { // crests: a smooth hump in the road at control point u
      let c = 0; while (c < N - 1 && this.u[c] < u) c++;
      for (let i = 0; i < N; i++) { let d = Math.abs(i - c); d = Math.min(d, N - d) * this.ds; this.y[i] += h * Math.exp(-((d / w) ** 2)); }
    }
    for (let i = 0; i < N; i++) {
      const a = (i + N - 1) % N, b = (i + 1) % N;
      const yaw = this.yaw[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      this.tx[i] = Math.sin(yaw); this.tz[i] = Math.cos(yaw); this.rx[i] = -Math.cos(yaw); this.rz[i] = Math.sin(yaw);
      this.grade[i] = (this.y[b] - this.y[a]) / (2 * this.ds);
    }
    for (let i = 0; i < N; i++) this.k[i] = -wrapPi(this.yaw[(i + 1) % N] - this.yaw[(i + N - 1) % N]) / (2 * this.ds);
    this.#blur(this.k, 4, 3);
    for (let i = 0; i < N; i++) this.slope[i] = -clamp(this.k[i] * 5, -0.13, 0.13);
    this.#blur(this.slope, 8, 3);
    const flag = (arr, ranges) => {
      for (const [a, b] of ranges || []) for (let i = 0; i < N; i++) if (this.u[i] >= a && this.u[i] <= b) arr[i] = 1;
    };
    flag(this.bridge, course.bridges); flag(this.gallery, course.gallery);
    this.bridgeSoft = this.bridge.slice(); this.#blur(this.bridgeSoft, 3, 2);
    this.#racingLine(); this.#speeds();
    this.routes = (course.routes || []).map((spec, i) => buildRoute(this, spec, i));
    this.trails = (course.trails || []).map((spec, i) => buildTrail(this, spec, this.routes.length + i)); this.routes.push(...this.trails); this.gaps = findGaps(this);
    this.surface = new Surface(this, course.day);
  }
  #blur(a, r, passes) {
    const N = this.N;
    for (let p = 0; p < passes; p++) {
      const s = a.slice(); let sum = 0; for (let j = -r; j <= r; j++) sum += s[mod(j, N)];
      for (let i = 0; i < N; i++) { a[i] = sum / (2 * r + 1); sum += s[(i + r + 1) % N] - s[mod(i - r, N)]; }
    }
  }
  /** Relax a rubber band inside the road until it settles on a low-curvature line. */
  #racingLine() {
    const N = this.N, M = Math.floor(N / 4), off = new Float32Array(M), lim = this.W - 1.9;
    const idx = i => Math.floor(mod(i, M) * N / M);
    const px = i => { const j = idx(i); return this.x[j] + this.rx[j] * off[mod(i, M)]; };
    const pz = i => { const j = idx(i); return this.z[j] + this.rz[j] * off[mod(i, M)]; };
    for (const gap of [8, 5, 3, 2, 1]) for (let it = 0; it < 260; it++) for (let i = 0; i < M; i++) {
      const j = idx(i), mx = (px(i - gap) + px(i + gap)) / 2, mz = (pz(i - gap) + pz(i + gap)) / 2;
      const want = (mx - this.x[j]) * this.rx[j] + (mz - this.z[j]) * this.rz[j];
      off[i] = clamp(lerp(off[i], want, 0.5), -lim, lim);
    }
    for (let i = 0; i < N; i++) { const f = i * M / N, a = Math.floor(f); this.line[i] = lerp(off[a % M], off[(a + 1) % M], f - a); }
    this.#blur(this.line, 3, 2);
    for (let i = 0; i < N; i++) {
      const p = o => { const j = mod(i + o, N); return [this.x[j] + this.rx[j] * this.line[j], this.z[j] + this.rz[j] * this.line[j]]; };
      const a = p(-5), b = p(0), c = p(5);
      const y0 = Math.atan2(b[0] - a[0], b[1] - a[1]), y1 = Math.atan2(c[0] - b[0], c[1] - b[1]);
      this.lineK[i] = -wrapPi(y1 - y0) / (0.5 * (Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1])));
    }
    this.#blur(this.lineK, 3, 2);
  }
  #speeds() {
    const N = this.N, LAT = 27, BRK = 26;
    for (let i = 0; i < N; i++) this.vmax[i] = Math.min(95, Math.sqrt(LAT / Math.max(1e-4, Math.abs(this.lineK[i]))));
    // A car leaves the ground over a crest and cannot turn until it lands, so the bend after one starts at the crest.
    for (const [u] of this.course.jumps || []) {
      const c = Math.max(0, this.u.findIndex(v => v >= u)), n = Math.round(70 / this.ds); let slow = 95;
      for (let o = n; o >= 0; o--) { const i = (c + o) % N; slow = Math.min(slow, this.vmax[i]); this.vmax[i] = slow; }
    }
    for (let i = 2 * N; i >= 0; i--) { const a = i % N, b = (i + 1) % N; this.vmax[a] = Math.min(this.vmax[a], Math.sqrt(this.vmax[b] ** 2 + 2 * BRK * this.ds)); }
  }
  /** Nearest road position to (x,z), searched around `hint` (sample index). Writes into `out`. */
  locate(x, z, hint, out, range = 14) {
    const N = this.N; let best = 1e12, bi = 0;
    if (hint == null) { for (let i = 0; i < N; i += 3) { const d = (x - this.x[i]) ** 2 + (z - this.z[i]) ** 2; if (d < best) { best = d; bi = i; } } hint = bi; best = 1e12; }
    hint = Math.round(hint);
    for (let o = -range; o <= range; o++) { const i = mod(hint + o, N), d = (x - this.x[i]) ** 2 + (z - this.z[i]) ** 2; if (d < best) { best = d; bi = i; } }
    const t = clamp(((x - this.x[bi]) * this.tx[bi] + (z - this.z[bi]) * this.tz[bi]) / this.ds, -1, 1);
    return this.sample(bi + t, out, x, z);
  }
  /** Interpolated road frame at fractional index f. With x,z also gives lateral offset and road height there. */
  sample(f, out = {}, x, z) {
    const N = this.N; f = mod(f, N); const a = Math.floor(f) % N, b = (a + 1) % N, t = f - Math.floor(f), L = arr => arr[a] + (arr[b] - arr[a]) * t;
    out.f = f; out.x = L(this.x); out.z = L(this.z); out.rx = L(this.rx); out.rz = L(this.rz); out.tx = L(this.tx); out.tz = L(this.tz);
    out.yaw = Math.atan2(out.tx, out.tz); out.slope = L(this.slope); out.grade = L(this.grade); out.k = L(this.k); out.y0 = L(this.y); out.line = L(this.line); out.vmax = L(this.vmax);
    out.lat = x === undefined ? 0 : (x - out.x) * out.rx + (z - out.z) * out.rz;
    out.y = out.y0 + out.lat * out.slope;
    return out;
  }
  /** Half the width between the barriers. Side roads are wider where they join. */
  edgeAt() { return this.edge; }
  /** The side road that opens off the main road here, if any: [road, sample along it]. */
  gap(f, side) { return this.gaps[side < 0 ? -1 : 1].get(Math.round(f) % this.N); }
  pos(f, lat, out) { this.sample(f, out); out.px = out.x + out.rx * lat; out.pz = out.z + out.rz * lat; out.py = out.y0 + lat * out.slope; return out; }
}
