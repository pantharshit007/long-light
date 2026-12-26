import { kick, knocked, shunt, thrown } from './physics.js';
import { RAMP_HALF_WIDTH, RAMP_LENGTH } from './hazards.js';
import { clamp, lerp, mod, rng, smooth, wrapPi } from './util.js';

/* Oncoming traffic. Ordinary people driving the other way round in the left-hand lane, on their own side of the line.
   Rules only: nothing here draws, so the LAN host runs the same code. Where everyone starts depends only on the road and
   the day, and they all keep the same pace, so a time trial meets the same cars in the same places every run.
   Busy roads also have pairs: one car close behind another, or two side by side while one creeps past the other. Both fit
   in the oncoming half, and they go in single file wherever the lane bends round something. */
export const KINDS = [
  { id: 'hatch', hw: 0.88, L: 3.9, H: 1.48, mass: 1 },
  { id: 'van', hw: 0.98, L: 4.8, H: 2.1, mass: 1.5 },
  { id: 'truck', hw: 1.08, L: 6.2, H: 2.75, mass: 2.4 },
];
export const COLOURS = 6;
/** By the setting: off, light, busy. Metres of road per car, or per pair. */
export const SPACING = [0, 400, 230];
const CRUISE = 15, SLOW = 14, WRECK = 52, FIRST = 260, LAST = 190, WRECK_TIME = 6, NEAR = 1.1, HEARD = 125, MOVE = 1.1;
/** On a busy road every five places hold these, in any order. */
const HAND = ['beside', 'behind', '', '', ''];

export class Traffic {
  /** With `sirens` they hear the chase coming, slow down and move to the side, close enough for the driver to watch it. */
  constructor(track, hazards, level = 1, sirens = false) {
    this.track = track; this.stop = null; this.sirens = sirens; const r = rng(track.course.seed * 53 + 11), N = track.N, room = track.length - FIRST - LAST, n = Math.max(2, Math.round(room / SPACING[level]));
    this.hazards = hazards; this.lane = this.#lane(hazards.items); this.free = this.#free(); this.time = 0;
    this.list = Array.from({ length: n }, (_, id) => {
      const k = r(), kind = KINDS[k < 0.55 ? 0 : k < 0.85 ? 1 : 2], start = mod((FIRST + (id + 0.5 + (r() - 0.5) * 0.5) * room / n) / track.ds, N);
      return { id, kind, colour: (id + Math.floor(r() * 2) * 3) % COLOURS, start, side: 0, r: {}, bumped: new Map() }; // who hit it last, and when
    });
    if (level > 1) this.#pair(rng(track.course.seed * 71 + 29));
    this.reset();
  }
  /** Give some of the cars company. The second car of a pair follows its `lead`, and `side` is how far each keeps off the middle of the lane. */
  #pair(r) {
    const W = this.track.W; let hand = [];
    for (const a of [...this.list]) {
      if (!hand.length) { hand = [...HAND]; for (let i = hand.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [hand[i], hand[j]] = [hand[j], hand[i]]; } }
      const how = hand.pop(), kind = KINDS[r() < 0.7 ? 0 : 1], colour = Math.floor(r() * COLOURS), phase = r() * 6.28; if (!how) continue;
      const b = { id: this.list.length, kind, colour: colour === a.colour ? (colour + 1) % COLOURS : colour, side: 0, r: {}, bumped: new Map(), lead: a, mate: a, phase, beside: how === 'beside' && a.kind.id !== 'truck' }; a.mate = b;
      if (b.beside) { a.side = Math.min(0, 1.1 + a.kind.hw - W / 2); b.side = a.side + a.kind.hw + kind.hw + 1.2; }
      b.start = mod(a.start + this.apart(b) / this.track.ds, this.track.N); this.list.push(b);
    }
  }
  /** How many metres the second car of a pair wants to be behind the first right now. They are never quite at the same pace. */
  apart(b) {
    const t = this.time, file = (b.kind.L + b.lead.kind.L) / 2; if (!b.beside) return file + 5 + 3 * Math.sin(t * 0.42 + b.phase);
    return lerp(file + 6, 5 * Math.sin(t * 0.3 + b.phase), smooth(80, 170, this.free[Math.floor(mod(b.lead.p ?? b.lead.start, this.track.N))]));
  }
  /** For each sample, how many metres it is to the nearest place where the lane bends round something. */
  #free() {
    const { N, W, ds } = this.track, a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = Math.abs(this.lane[i] + W * 0.5) < 0.05 ? 999 : 0;
    for (let i = 0; i < 2 * N; i++) a[i % N] = Math.min(a[i % N], a[mod(i - 1, N)] + ds); for (let i = 2 * N; i > 0; i--) a[i % N] = Math.min(a[i % N], a[(i + 1) % N] + ds); return a;
  }
  /** The middle of the oncoming lane, bent around anything that stands in it. */
  #lane(items) {
    const t = this.track, N = t.N, base = -t.W * 0.5, a = new Float32Array(N).fill(base), pad = 1.45;
    for (const p of items) {
      if (p.kind === 'log') continue; // they wait for a gap in its swing instead
      const ramp = p.kind === 'ramp', half = ramp ? RAMP_HALF_WIDTH : 0.55, need = p.lat + half + pad; if (p.lat - half - pad > base || need < base) continue;
      const from = Math.round((ramp ? RAMP_LENGTH + 34 : 34) / t.ds), to = Math.round(34 / t.ds);
      for (let o = -from; o <= to; o++) { const i = mod(Math.round(p.f) + o, N); a[i] = Math.max(a[i], Math.min(need, t.W - 1.7)); }
    }
    const R = Math.round(14 / t.ds); for (let pass = 0; pass < 2; pass++) { const s = a.slice(); for (let i = 0; i < N; i++) { let q = 0; for (let j = -R; j <= R; j++) q += s[mod(i + j, N)]; a[i] = q / (2 * R + 1); } }
    return a;
  }
  /** How far off the middle of the lane a car is at `p`: its own place in a pair, or on its way over for the sirens. That is at most
      until its wheels are just inside the white line, and not where the lane bends round something. */
  aside(v, lane, p = v.p, over = v.over) {
    if (!v.side && !over) return 0; const W = this.track.W, g = mod(p, this.track.N), i = Math.floor(g) % this.track.N, own = v.side && v.side * smooth(15, 60, lerp(this.free[i], this.free[(i + 1) % this.track.N], g - Math.floor(g))); if (!over) return own;
    const a = v.beside ? v.lead : v, way = Math.min(0, 0.8 + a.kind.hw - W * 0.5) + (v.beside ? a.kind.hw + v.kind.hw + 0.5 : 0); return lerp(own, way * clamp(1 - Math.abs(lane + W * 0.5) / 0.5), smooth(0, 1, over));
  }
  laneAt(f) { const N = this.track.N, g = mod(f, N), i = Math.floor(g) % N; return lerp(this.lane[i], this.lane[(i + 1) % N], g - Math.floor(g)); }
  reset() { this.time = 0; for (const v of this.list) { v.home = v.start; this.place(v, v.start); } this.stop = null; }
  /** Put everyone where they would be by now if they had been driving since the start, for a road that gets its traffic
      during a race. Anyone who would turn up in front of a racer, or on top of another car, starts further on. */
  join(time, me, cars) {
    this.time = time; const { N, ds } = this.track, step = 20 / ds;
    // On a crowded road rivals make do with less room. The player never does.
    const room = (p, tight) => cars.every(c => { const d = this.gap(p, c.f), [back, front] = c === me ? [-60, 260] : tight ? [-20, 110] : [-30, 190]; return c.out || d < back || d > front; });
    const alone = (v, p) => this.list.every(o => o === v || o.mate === v || !o.set || Math.abs(this.gap(p, o.p)) > 40);
    for (const v of this.list) v.set = false;
    for (const v of this.list) { // a pair's first car comes before its second in the list
      const first = v.lead ? v.lead.p + this.apart(v) / ds : v.start - CRUISE * time / ds, find = ok => { for (let k = 0; k * step < N; k++) { const p = mod(first + k * step, N); if (ok(p)) return p; } return null; };
      const p = find(p => room(p) && alone(v, p)) ?? find(p => room(p, true) && alone(v, p)) ?? find(p => room(p, true)) ?? mod(me.f + N / 2, N); v.home = p; this.place(v, p); v.set = true;
    }
  }
  place(v, p) { Object.assign(v, { p, v: CRUISE, tossed: false, t: 0, tumble: 0, flip: 0, roll: 0, pitch: 0, over: 0, heard: 0 }); v.bumped.clear(); this.pose(v); }
  pose(v) {
    const t = this.track, q = v.r, lane = this.laneAt(v.p), on = this.laneAt(v.p + 1), lat = v.lat = lane + this.aside(v, lane); t.sample(v.p, q); q.lat = lat; q.y = q.y0 + lat * q.slope; v.f = q.f;
    v.x = q.x + q.rx * lat; v.z = q.z + q.rz * lat; v.y = q.y + 0.05; v.yaw = q.yaw + Math.PI - Math.atan((on + this.aside(v, on, v.p + 1) - lat) / t.ds); v.pitch = Math.atan(q.grade); v.roll = Math.atan(q.slope);
  }
  /** Metres from sample `b` forward to sample `a` along the race direction, the short way round. */
  gap(a, b) { const N = this.track.N; return (mod(a - b + N / 2, N) - N / 2) * this.track.ds; }
  /** Where a driver should aim instead of `lat`, if something is coming the other way. */
  clear(c, lat) {
    if (c.route) return lat; const speed = Math.max(8, c.v), inside = clamp(-this.track.k[Math.round(mod(c.f, this.track.N)) % this.track.N] * (5 + speed * 0.42) ** 2 * 0.25, 0, this.sirens ? 3 : 1); // aiming at a point ahead cuts the inside of a left-hand bend
    for (const v of this.list) {
      if (v.tossed) { // a wreck lies still: go round it on the roomier side
        const d = this.gap(v.f, c.f), at = v.r.lat; if (d > 0 && d < 12 + speed * 1.6 && Math.abs(lat - at) < 3) lat = at + (at > 0 ? -3 : 3); continue;
      }
      const d = this.gap(v.p, c.f), reach = 14 + (speed + v.v) * 2.1; if (d < -6 || d > reach) continue;
      const meet = c.f + Math.max(0, d) * speed / (speed + v.v) / this.track.ds, lane = this.laneAt(meet), at = lane + this.aside(v, lane, meet, this.sirens ? 1 : 0), room = v.kind.hw + c.spec.hw + 2.1 + inside; /* they swing wide of the lane they aim for */ if (lat < at + room) lat = Math.min(at + room, Math.max(lat, this.track.W - 2.6));
    }
    return lat;
  }
  /** One physics step. `cars` are the racers on the road; with `harmless` nobody can be hit any more. */
  step(cars, dt, harmless = false) {
    const t = this.track, list = this.list; this.time += dt;
    for (const v of list) {
      v.home = mod(v.home - CRUISE * dt / t.ds, t.N);
      if (v.tossed) {
        thrown(v, t, dt); v.t += dt; if (!harmless) for (const c of cars) this.touch(v, c, dt); if (v.mate && !v.mate.tossed) this.pile(v, v.mate);
        // Back on its way once the wreck has been left behind and nobody is there to see it appear.
        if (v.t < WRECK_TIME) continue; const m = v.mate && !v.mate.tossed && v.mate, at = m ? mod(m.p + this.apart(v.lead ? v : m) * (v.lead ? 1 : -1) / t.ds, t.N) : v.home; // beside its mate if that one drove on
        if (cars.every(c => c.out || (Math.abs(this.gap(at, c.f)) > 230 && Math.abs(this.gap(v.f, c.f)) > 60)) && list.every(o => o === v || o === m || o.tossed || Math.abs(this.gap(at, o.p)) > 40)) this.place(v, at);
        continue;
      }
      let want = CRUISE; const a = v.lead, back = a && !a.tossed ? this.gap(v.p, a.p) : null, paired = back != null && back > -60 && back < 120;
      if (paired) want = Math.max(0, a.v + clamp((back - this.apart(v)) * 0.9, -4, 4)); if (this.sirens) { const near = cars.some(c => { const d = this.gap(v.p, c.f); return d > -25 && d < HEARD; }); v.heard = near ? v.heard + dt : 0; v.over = clamp(v.over + (near ? dt : -dt) / MOVE); want = Math.min(want, CRUISE + 4 - 9 * v.over, paired ? 99 : CRUISE - 9 * v.over); } const wait = d => { want = Math.min(want, Math.sqrt(Math.max(0, d) * 18)); };
      for (const o of list) if (o !== v && !(o === v.mate && !o.tossed)) { const d = this.gap(v.p, o.tossed ? o.f : o.p); if (d > 0 && d < 40 && Math.abs((o.tossed ? o.r.lat : o.lat) - v.lat) < 2.4) wait(d - (v.kind.L + o.kind.L) / 2 - 3); }
      for (const p of this.hazards.logs) { // hold back from a swinging log until there is time to get past it
        const d = this.gap(v.p, p.f) - v.kind.L / 2, reach = v.kind.L + 1.4; if (d < 0.6 || d > 46) continue;
        const run = Math.sqrt(v.v * v.v + 10 * d), eta = (Math.min(run, CRUISE) - v.v) / 5 + Math.max(0, d - (Math.min(run, CRUISE) ** 2 - v.v ** 2) / 10) / CRUISE;
        if (this.hazards.blocked(p, this.laneAt(p.f), v.kind.hw, eta - 0.25, eta + reach / Math.max(5, Math.min(run, CRUISE)) + 0.25)) wait(d - 4.5);
      }
      if (this.stop != null) { const d = this.gap(v.p, this.stop); if (d > 0 && d < 90) wait(d - 45); }
      for (const c of cars) { // they pull up for a car that is standing in their lane, not for one coming at them
        if (c.out || c.route || Math.abs(c.r.lat - v.lat) > v.kind.hw + c.spec.hw + 0.4) continue; const d = this.gap(v.p, c.f); if (d > 0 && d < 40 && c.v * Math.cos(c.dir - c.r.yaw) < 8) wait(d - v.kind.L / 2 - c.spec.L / 2 - 2.5);
      }
      v.v += clamp(want - v.v, -17 * dt, 5 * dt); if (v.v < 0.05 && want < 0.3) v.v = 0; v.p = mod(v.p - v.v * dt / t.ds, t.N); const lane = this.laneAt(v.p); this.pose(v);
      if (v.over > 0 && v.over < 1) v.yaw += Math.atan((this.aside(v, lane) - this.aside(v, lane, v.p, clamp(v.over - (v.heard ? dt : -dt) / MOVE))) / dt / Math.max(6, v.v)); // it steers there, it does not slide
      if (!harmless) for (const c of cars) if (!v.tossed) this.touch(v, c, dt);
    }
  }
  /** A wreck thrown into the car it was driving with takes that one along. */
  pile(v, m) {
    const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), dx = v.x - m.x, dz = v.z - m.z, lon = dx * fx + dz * fz, lat = -dx * fz + dz * fx; if (Math.abs(lon) > (v.kind.L + m.kind.L) * 0.48 || Math.abs(lat) > v.kind.hw + m.kind.hw || Math.abs(v.y - m.y) > 1.2) return;
    const vx = fx * m.v, vz = fz * m.v, d = Math.hypot(dx, dz) || 1, hard = ((vx - v.kx) * dx + (vz - v.kz) * dz) / d; if (hard < 5) return; const k = Math.min(1.2, v.kind.mass / m.kind.mass) * 0.5;
    Object.assign(m, { tossed: true, t: 0, v: 0, kx: vx + (v.kx - vx) * k, kz: vz + (v.kz - vz) * k, vy: 0.8 + hard * 0.05, whirl: Math.sign(lat || 1) * hard * 0.06, tumble: 0, flip: 0 }); v.kx += (vx - v.kx) * k * 0.6; v.kz += (vz - v.kz) * k * 0.6;
  }
  touch(v, c, dt) {
    if (c.repair > 0 || c.out || c.done != null || c.route) return; const dx = c.x - v.x, dz = c.z - v.z; if (dx * dx + dz * dz > 90) { if (c.brush === v) c.brush = null; return; }
    const K = v.kind; if (v.tossed) { knocked(c, shunt(c, v, K.hw, K.L, K.mass)); return; }
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lon = dx * fx + dz * fz, lat = -dx * fz + dz * fx, turn = c.yaw - v.yaw, cs = Math.abs(Math.cos(turn)), sn = Math.abs(Math.sin(turn));
    const vx = Math.sin(c.dir) * c.v + c.kx, vz = Math.cos(c.dir) * c.v + c.kz, rel = vx * fx + vz * fz - v.v, side = Math.abs(lat) - K.hw - c.spec.hw * cs - c.spec.L * 0.5 * sn, end = Math.abs(lon) - K.L / 2 - c.spec.L * 0.49 * cs - c.spec.hw * sn;
    if (Math.abs(c.y - v.y) > K.H) return; // jumped clean over it
    const closing = -rel * Math.sign(lon || 1), was = lon - rel * dt;
    if (side > 0 || end > 0) { if (side > 0 && side < NEAR && was > 0 && lon <= 0 && -rel > 32 && c.v > 24 && !c.offroad && !c.shield) { if (c.brush !== v) { c.boost = Math.min(1, c.boost + 0.1); c.events.push(['near', v.id]); } } return; }
    c.brush = v; // touched on this pass, so it is no near miss
    // How hard they meet decides everything: `force` is 1 where a square hit, nose to nose, leaves nothing of either car. A truck gets there sooner.
    const force = Math.max(0, closing) * (0.85 + 0.15 * K.mass) / WRECK, square = side < -0.4, m = K.mass, s = Math.sign(lat || 1);
    if (square && lon > 0 && force >= 1 && !c.shield) {
      const k = clamp(closing / 85, 0.35, 1);
      c.crash(vx * 0.24 / m ** 0.5 - fz * s * 5 * k, vz * 0.24 / m ** 0.5 + fx * s * 5 * k, 4.5 + 4 * k, s); if (c.police) c.by = c.shoved > 0 ? 'ram' : 'self';
      Object.assign(v, { tossed: true, t: 0, v: 0, kx: vx * 0.5 / m + fz * s * 4 * k, kz: vz * 0.5 / m - fx * s * 4 * k, vy: (4 + 5 * k) / m ** 0.4, whirl: s * (1.5 + 3 * k) / m, tumble: 0, flip: s * Math.PI * (K.mass > 2 ? 0.5 : v.id % 2 ? 1 : 2) });
      c.events.push(['headon', v.id, k]); return;
    }
    let cost = 0; const again = this.time - (v.bumped.get(c) ?? -9) < 0.8; // the same knock, still going on
    if (end > side && (square || lon < 0 || closing <= SLOW)) { // nose or tail: both bounce off, and a good hit knocks the other car out of its lane
      const e = Math.sign(lon || 1), out = -end + 0.02; c.x += fx * e * out; c.z += fz * e * out;
      if (closing > 0) {
        const j = closing * 1.2 / (0.8 + 1 / m), after = v.v - e * j / m; kick(c, fx * e * j * 0.8, fz * e * j * 0.8); if (closing > 5) cost = (e > 0 ? 70 : 40) * force ** 2;
        if (closing > 18) Object.assign(v, { tossed: true, t: 0, v: 0, kx: fx * after + fz * s * closing * 0.12, kz: fz * after - fx * s * closing * 0.12, vy: 0.8 + closing * 0.04, whirl: s * closing * 0.05 / m, tumble: 0, flip: 0 }); else v.v = Math.max(0, after);
      }
    } else { // along the side: pushed apart
      const out = -side + 0.02, sx = -fz * s, sz = fx * s; c.x += sx * out; c.z += sz * out; const into = -(vx * sx + vz * sz); if (into > 0) { c.kx += sx * (into * 1.2 + 1); c.kz += sz * (into * 1.2 + 1); } if (closing > SLOW) { cost = 22 * clamp(closing / 70); if (!again) c.v *= 0.95; }
    }
    if (again) return; v.bumped.set(c, this.time); if (cost >= 1 && !c.shield) c.scraped(cost); c.events.push(['hit', 0.25 + clamp(force) * 0.7], ['scuff', v.id, 0.3 + clamp(force) * 0.7, Math.round(cost)]);
  }
  /** The LAN host sends this, and the players' screens read it back. */
  frame() { const r = (x, k = 100) => Math.round(x * k) / k; return this.list.map(v => v.tossed ? [r(v.x), r(v.y), r(v.z), r(v.yaw, 1000), r(v.tumble, 1000), r(v.roll, 1000)] : [r(v.p), r(v.v)]); }
  apply(a, b, u) {
    this.list.forEach((v, i) => {
      const q = b[i], p = a[i]?.length === q.length ? a[i] : q; v.tossed = q.length > 2;
      if (v.tossed) { [v.x, v.y, v.z, v.yaw, v.tumble, v.roll] = q.map((x, j) => lerp(p[j], x, u)); v.pitch = 0; return; }
      const N = this.track.N; v.p = mod(p[0] + (mod(q[0] - p[0] + N / 2, N) - N / 2) * u, N); v.v = q[1]; v.tumble = 0; this.pose(v);
    });
  }
}
