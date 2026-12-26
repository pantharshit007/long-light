import { clamp, lerp, damp, wrapPi, mod, smooth } from './util.js';
import { habit } from './rivals.js';

/* Arcade handling. The car has a direction of travel and a direction it is facing; grip keeps them
   together, a drift pulls them apart on purpose and turns harder than grip ever could. */
const G = 24, ahead = {}, near = {}, fork = {};
/* The player's car grips harder than a rival's: a person on arrow keys has far less finesse than the driver code. */
const PLAYER_GRIP = 1.3;
// Faster rivals carry more speed through turns. Expert keeps racing even with a big lead.
export const PACE = [
  { name: 'Easy', skill: 0.86, grip: 1.02, power: 0.95, rubber: 0.75 },
  { name: 'Normal', skill: 0.95, grip: 1.2, power: 1.025, rubber: 0.65 },
  { name: 'Hard', skill: 1.01, grip: 1.3, power: 1.07, rubber: 0.4 },
  { name: 'Expert', skill: 1.04, grip: 1.36, power: 1.1, rubber: 0 },
];
export const BLOCK = 0.25;
export const FULL_DRIFT = 105; // metres for the longest exit surge
const REPAIR_TIME = 3, CONTACT_GRACE = 1, MAX_IMPACT_DAMAGE = 8;
export const LEVELS = [{ vm: 1, acc: 1, use: 0 }, { vm: 1.15, acc: 1.45, use: 0.17 }, { vm: 1.23, acc: 1.8, use: 0.2 }, { vm: 1.24, acc: 1.9, use: 0.38 }, { vm: 1.3, acc: 2.3, use: 0.36 }];
export class Racer {
  constructor(spec, track, opts = {}) {
    this.spec = spec; this.track = track; this.ai = opts.ai || null; this.help = 1; this.grip = opts.grip || 1; this.name = opts.name || 'You'; this.livery = opts.livery;
    this.r = {}; this.input = { throttle: 0, brake: 0, steer: 0, drift: false, boost: false }; this.events = []; this.reset(0, 0);
  }
  get road() { return this.route ? this.track.routes[this.route - 1] : this.track; }
  reset(f, lat) {
    this.route = 0;
    this.input.brakeTap = false;
    const p = this.track.pos(f, lat, {}); Object.assign(this, { x: p.px, z: p.pz, y: p.py, vy: 0, dir: p.yaw, yaw: p.yaw, v: 0, kx: 0, kz: 0, steer: 0, slip: 0, drifting: 0, driftTime: 0, driftDistance: 0, driftBuffer: 0, boost: 2 * BLOCK, boosting: false, air: 0, grounded: true, offroad: false, draft: 0, hit: 0, pitch: 0, roll: 0, squat: 0, spin: 0, stuck: 0, scrape: 0, wrong: 0, wheelspin: 0, groundV: 0, launch: 0, noDrift: 0, surge: 0, loose: 0, level: 0, lit: 0, litT: 0, held: false, health: 100, repair: 0, shield: 0, impactTime: 0, impactCost: 0, stuntRoll: 0, tossed: false, whirl: 0, tumble: 0, flip: 0, dented: 0, out: 0, slick: 0 });
    this.f = p.f; this.r = this.track.locate(this.x, this.z, this.f, {}); this.progress = f; this.lap = 0; this.passLock = 0; this.lastDist = this.dist;
    this.contactTime = 0;
    this.pendingImpact = null;
    this.rememberPosition();
  }
  rememberPosition() {
    this.prevF = this.f;
    this.prevLat = this.r.lat;
    this.prevY = this.y;
  }
  get dist() { return this.progress * this.track.ds; }
  get ghosted() { return this.repair > 0 || this.shield > 0 || !!this.out; }
  // Walls and barrels are checked before car contact in each physics step.
  // Wait for the whole step before deciding whether a hit costs health.
  recordImpact(severity, source) {
    if (this.ghosted || this.done != null || this.contactTime > 0 || severity < 0.4) return;
    if (!this.pendingImpact || severity > this.pendingImpact.severity) this.pendingImpact = { severity, source };
  }
  resolveImpact() {
    const impact = this.pendingImpact;
    this.pendingImpact = null;
    if (!impact || this.contactTime > 0) return;
    // A single impact can span many substeps. Charge only its strongest impulse.
    const cost = Math.round(MAX_IMPACT_DAMAGE * (this.frail || 1) * clamp(impact.severity) ** 2);
    if (!this.impactTime) this.impactCost = 0;
    this.impactTime = 0.75;
    if (cost <= this.impactCost) return;
    const loss = Math.min(this.health, cost - this.impactCost);
    this.health -= loss;
    this.events.push(['damage', impact.source, loss]);
    this.impactCost = cost;
    if (!this.health) this.wreck();
  }
  /** Out of health. The car stops here until it is repaired. */
  wreck() {
    this.fling = [Math.sin(this.dir) * this.v + this.kx, Math.cos(this.dir) * this.v + this.kz];
    this.repair = REPAIR_TIME;
    this.y = this.r.y + 0.06;
    this.grounded = true;
    this.air = this.pitch = this.roll = this.wrong = 0;
    this.v = this.vy = this.kx = this.kz = this.stuntRoll = this.scrape = this.wheelspin = 0;
    this.level = this.launch = this.surge = this.draft = 0;
    this.boosting = false;
    this.endDrift(false);
    this.events.push(['wreck']);
  }
  /** Straight into something coming the other way: nothing is left of the car, and it goes flying. */
  crash(vx, vz, vy, side) {
    this.events.push(['damage', 'Head-on crash', this.health]); this.health = 0; this.wreck();
    Object.assign(this, { tossed: true, kx: vx, kz: vz, vy, whirl: side * -2.6, tumble: 0, flip: -side * Math.PI * 2, grounded: false });
  }
  /** A glancing blow with a set price. */
  scraped(cost) {
    this.endDrift(false);
    const loss = Math.min(this.health, Math.round(cost)); this.health -= loss; this.events.push(['damage', 'Oncoming car', loss]); if (!this.health) this.wreck();
  }
  /** Side roads. Beyond the main road's edge, in an opening, the car belongs to the side road; back inside the edge it
      belongs to the main road again. The two number their samples differently near the ends, so progress follows. */
  fork() {
    const main = this.track, r = this.r, lim = main.edge - this.spec.hw - 0.05, move = (id, q) => { this.route = id; let d = q.f - this.f; if (d > main.N / 2) d -= main.N; if (d < -main.N / 2) d += main.N; this.progress += d; this.f = q.f; Object.assign(r, q); };
    if (this.route) {
      const t = this.road, s = Math.min(this.f - t.start, t.end - this.f) * t.ds; if (!t.trail || s > 120) return;
      const n = t.near[clamp(Math.round(this.f), t.start, t.end)], q = main.locate(this.x, this.z, n.f, fork, 8); if (Math.abs(q.lat) <= lim) move(0, q); return;
    }
    if (Math.abs(r.lat) <= lim) return; const g = main.gap(r.f, r.lat); if (!g) return;
    const q = g[0].locate(this.x, this.z, g[1], fork, 12); if (Math.abs(q.lat) < g[0].edgeAt(q.f) - this.spec.hw + 0.5) { move(g[0].id, q); this.events.push(['trail', g[0].id]); }
  }
  /** Put the car back on the road without touching its race progress. */
  recover() {
    if (this.repair || this.out) return;
    if (this.route && !this.road.trail && this.f < this.road.lip) this.route = 0;
    const p = this.road.pos(this.f, clamp(this.r.lat, -3, 3), {}); Object.assign(this, { x: p.px, z: p.pz, y: p.py + 0.6, vy: 0, dir: p.yaw, yaw: p.yaw, v: 12, kx: 0, kz: 0, slip: 0, drifting: 0, driftTime: 0, driftDistance: 0, driftBuffer: 0, noDrift: 0, surge: 0, stuck: 0, grounded: false,
      air: 0, groundV: 0, steer: 0, roll: 0, pitch: 0, stuntRoll: 0, wrong: 0, tossed: false, tumble: 0, flip: 0, whirl: 0 });
    this.input.brakeTap = false;
    this.road.locate(this.x, this.z, this.f, this.r);
    this.rememberPosition();
  }
  /** A clean exit after a real slide earns a short shove; ending on a wall earns nothing. */
  endDrift(clean) {
    if (!this.drifting) return;
    this.drifting = this.driftBuffer = 0;
    if (!clean || !this.grounded || this.scrape > 0.2 || this.driftDistance < 18 || this.driftTime < 0.45 || this.hit > 0.2) return;
    this.surge = lerp(0.32, 0.82, smooth(18, FULL_DRIFT, this.driftDistance));
    this.events.push(['driftEnd', this.driftDistance, this.driftTime]);
  }
  /** A pedal tap can lead the steering input by a few frames. Only the
      combination starts a slide. Straight braking still stops and reverses. */
  driftControl(dt, live) {
    const I = this.input, tap = I.brakeTap;
    I.brakeTap = false;
    this.noDrift = Math.max(0, this.noDrift - dt);
    this.surge = Math.max(0, this.surge - dt);
    this.driftBuffer = tap && live && this.v > 13 && !this.drifting ? 0.16 : Math.max(0, this.driftBuffer - dt);
    if (this.drifting) {
      const steer = I.steer * this.drifting;
      const bend = this.r.k * this.drifting > 0.0025;
      const holding = I.drift ? Math.abs(steer) > 0.12 || bend : steer > 0.12 && (bend || this.driftTime < 0.5);
      this.loose = holding ? 0 : this.loose + dt;
      // Allow a correction or a thumb reposition. Deliberate countersteer
      // ends it sooner. Hold the pedal to link opposite bends instead.
      if (!live || this.v < 10 || !this.grounded) this.endDrift(false);
      else if (this.loose > (steer < -0.22 ? 0.13 : 0.46)) this.endDrift(!I.brake);
    } else if (live && this.grounded && !this.noDrift && this.v > 13 &&
               (I.drift || this.driftBuffer) && Math.abs(I.steer) > 0.15) {
      this.drifting = Math.sign(I.steer);
      this.loose = this.driftTime = this.driftDistance = this.driftBuffer = 0;
      this.squat = -0.05;
      this.events.push(['drift']);
    }
    return tap;
  }
  /** Steer the line of travel independently of the tail. The initial kick
      opens the angle even on a short tap. Letting go winds it back down. */
  slide(dt, grip, dirt, surface) {
    const I = this.input, t = this.road, d = this.drifting, u = this.steer * d;
    const limit = this.spec.slide * (this.offroad ? 0.7 : 1) * lerp(1, grip, 0.3) * (I.drift ? 1.15 : 1) / Math.max(this.v, 16);
    let turn = this.steer * limit;
    const error = wrapPi(this.dir - this.r.yaw);
    if (this.help && Math.abs(error) < 1) {
      const a = t.sample(this.f + this.v * 0.16 / t.ds, ahead);
      const edge = t.edgeAt(this.f) - this.spec.hw, side = Math.sign(this.r.lat);
      const open = !this.route && t.gap(this.f, side);
      const outer = open ? 0 : smooth(edge * 0.48, edge, Math.abs(this.r.lat));
      // Aim along the curve, letting the driver move across its width.
      // Ease off near a rail, without pushing away from a side road.
      const cross = this.steer * (I.drift ? 0.22 : 0.13) - side * outer * 0.17;
      turn = a.k * this.v + (error + cross) * 2.8;
    }
    this.dir -= clamp(turn, -limit, limit) * dt;
    // Scrub speed under load. A held pedal trades more speed for enough
    // steering authority to make a hairpin, even without cornering help.
    const load = Math.abs(this.r.k) * this.v / limit;
    this.v -= smooth(0.85, 1.5, load) * (I.drift ? 22 : 10) * dt;
    const kick = 1 - smooth(0.12, 0.48, this.driftTime);
    const coast = (I.drift ? 0.36 : 0.3) * (1 - smooth(0.16, 0.52, this.loose));
    const angle = u < 0 ? lerp(coast, -0.38, -u) : lerp(Math.max(coast, 0.52 * kick), I.drift ? 0.78 : 0.67, u);
    this.slip = damp(this.slip, d * angle * lerp(0.68, 1, smooth(13, 40, this.v)), u < 0 ? 8 : 10, dt);
    this.v -= this.v * (0.035 + (I.drift ? 0.21 : 0.1) * Math.abs(this.slip)) * dt;
    if (this.slip * d < -0.04 && I.drift) this.drifting = -d;
    this.driftTime += dt;
    if (Math.abs(this.slip) < 0.12) return;
    const metres = this.v * dt;
    this.driftDistance += metres;
    const gain = Math.abs(this.slip) * metres * 0.009 * (this.boosting ? 0.35 : 1);
    this.boost = Math.min(1, this.boost + gain * (dirt ? 1.3 : this.slick ? lerp(1, surface.kind.reward, this.slick) : 1));
  }
  /** Aim for the next complete block below the starting charge. */
  get mark() {
    if (this.level !== 1 || this.lit <= BLOCK) return null;
    const high = (Math.ceil(this.lit / BLOCK) - 1) * BLOCK;
    return [high - BLOCK, high];
  }
  get perfect() {
    const m = this.mark;
    return !!m && this.boost >= m[0] && this.boost <= m[1];
  }
  light(want, live, brk, dt, presses = 0) {
    // Keyboard and touch queue short taps. Gamepads and rivals supply button edges.
    const taps = Math.max(presses, want && !this.held ? 1 : 0);
    this.held = want;
    this.litT += dt;
    if (!live || this.v <= 2 || brk > 0.3 || this.boost <= 0) {
      this.level = 0;
    } else for (let i = 0; i < taps; i++) {
      if (!this.level && this.boost > 0.04) {
        this.level = 1;
        this.lit = this.boost;
        this.litT = 0;
      } else if (this.level === 1) {
        this.level = this.perfect ? 2 : this.lit >= 0.995 && this.litT < 0.45 ? 4 : 3;
      } else break;
      this.events.push(['boost', this.level]);
    }
    this.boosting = this.level > 0;
  }
  /** Cornering help: the car leans into the bend by itself, settles straight, and eases off a wall it is about to
      touch. It never does the whole job, and steering against it always wins. */
  guide(w, dt) {
    const t = this.road, a = t.sample(this.r.f + this.v * 0.2 / t.ds, near), u = this.steer, go = smooth(12, 30, this.v), off = wrapPi(this.dir - a.yaw); if (Math.abs(off) > 1) return;
    const want = a.k * this.v + clamp(off * 1.5, -0.5, 0.5) * (1 - Math.abs(u)), against = want * u < 0 ? 1 - Math.min(1, Math.abs(u) * 1.4) : 1; this.dir -= clamp(want, -w, w) * 0.55 * against * go * dt;
    const sd = Math.sign(this.r.lat); if (!this.route && (t.gap(this.r.f, sd) || t.gap(this.r.f + this.v * 0.6 / t.ds, sd))) return; /* turning off is allowed */
    const room = t.edgeAt(this.r.f) - this.spec.hw - Math.abs(this.r.lat), out = Math.sin(wrapPi(this.r.yaw - this.dir)) * sd; if (out > 0) { const eta = room / Math.max(1, out * this.v); if (eta < 0.7) this.dir += sd * w * 0.75 * (1 - eta / 0.7) * go * dt; }
  }
  step(dt, live, assist = 1) {
    const s = this.spec, I = this.input, r = this.r, on = live ? 1 : 0; let thr = I.throttle * on, brk = I.brake * on, t = this.road;
    if (this.out) return;
    this.contactTime = Math.max(0, this.contactTime - dt);
    this.impactTime = Math.max(0, this.impactTime - dt);
    this.shield = Math.max(0, this.shield - dt); this.knockT = Math.max(0, (this.knockT || 0) - dt);
    if (this.repair > 0) {
      this.held = I.boost;
      I.boostPresses = 0; I.brakeTap = false;
      this.repair -= dt;
      if (this.tossed) thrown(this, this.road, dt);
      if (this.repair < 1e-8) {
        this.repair = 0;
        this.health = 100;
        this.shield = 1.5;
        this.recover();
        this.events.push(['repaired']);
      }
      return;
    }
    /* a touch wheel is already smooth, so it skips most of the easing that on-off keys need */
    const spd = Math.abs(this.v), rate = I.direct ? 18 : this.drifting ? 13 : Math.abs(I.steer) > Math.abs(this.steer) || I.steer * this.steer < 0 ? 7.5 : 10; this.steer = damp(this.steer, I.steer, rate, dt);
    this.launch = Math.max(0, this.launch - dt);
    const brakeTap = this.driftControl(dt, live);
    if (this.drifting) { brk = 0; thr = 1; }
    else {
      if (live && brakeTap) brk = 1;
      if (brk > 0.3) thr = 0;
    }
    /* power, drag, brakes */
    const tap = I.boostPresses || (I.boost && !this.held);
    this.light(I.boost, live, brk, dt, I.boostPresses);
    I.boostPresses = 0;
    // Punch out of a slide as soon as boost catches. Give the tyres a moment to grip.
    if (tap && this.boosting && this.drifting && !I.drift) {
      this.endDrift(true);
      this.noDrift = 0.18;
    }
    if (this.boosting && brk === 0 && !thr) thr = 1;
    const B = LEVELS[this.level]; if (this.boosting) this.boost = Math.max(0, this.boost - dt * B.use);
    const off = Math.max(0, Math.abs(r.lat) - t.W + 0.4); this.offroad = off > 0.5 && this.grounded;
    let vm = s.vmax * assist * (1 + this.draft * 0.06) * B.vm * (this.surge > 0 ? 1.05 : 1), acc = s.acc * B.acc * (1 + this.draft * 0.12) * (this.launch > 0 ? 1.7 : 1) * (this.surge > 0 ? 1.5 : 1);
    // What is on the road here: water, ice or sand. Upper roads are swept clean.
    const sf = this.route || !this.grounded ? null : t.surface, slick = this.slick = sf?.kind ? sf.at(r.f, r.lat) : 0, dirt = t.trail && this.grounded, hold = dirt ? 0.88 : slick ? 1 - (1 - sf.kind.grip) * slick : 1;
    if (dirt) { vm *= 0.95; acc *= 0.96; }
    if (slick) { vm *= 1 - sf.kind.drag * slick; if (!this.boosting) acc *= lerp(1, hold, 0.5); }
    if (this.offroad) { vm *= this.boosting ? 0.86 : 0.62; acc *= 0.8; }
    if (this.grounded) {
      if (this.v < vm) this.v += thr * acc * Math.max(0.05, 1 - Math.pow(Math.max(0, this.v) / vm, 1.9)) * dt; else this.v = damp(this.v, vm, this.offroad ? 1.7 : 0.8, dt);
      if (brk > 0) { if (this.v > 0.5) this.v = Math.max(0, this.v - brk * 40 * hold * dt); else this.v = Math.max(-11, this.v - brk * 13 * dt); }
      if (!thr && !brk) this.v = damp(this.v, 0, live ? 0.22 : 0.9, dt); if (!thr && !brk && Math.abs(this.v) < 0.4) this.v = 0;
      this.v -= clamp(r.grade, -0.15, 0.15) * G * 0.32 * dt * (spd > 1 ? 1 : 0) * Math.sign(Math.cos(this.dir - r.yaw));
    }
    /* turning. steer > 0 is right, which lowers yaw */
    const fwd = this.v >= 0 ? 1 : -1, ctl = this.grounded ? 1 : 0.18;
    if (this.drifting) this.slide(dt, hold, dirt, sf);
    else {
      const lat = s.lat * hold * (this.offroad ? 0.62 : 1) * (this.ai ? this.grip : PLAYER_GRIP), low = smooth(0, 7, spd), w = Math.min(2.1, lat / Math.max(spd, 6)) * low; this.dir -= this.steer * w * fwd * dt * ctl; if (!this.ai && this.help && fwd > 0) this.guide(w, dt * ctl); this.slip = damp(this.slip, this.steer * 0.085 * smooth(10, 40, spd), this.grounded ? (this.surge ? 11 : 7.5) : 1, dt);
      if (Math.abs(this.steer) > 0.6 && spd > 48) this.v -= Math.abs(this.steer) * 2.6 * dt;
    }
    this.yaw = this.dir - this.slip; this.wheelspin = this.v < 14 && thr > 0.5 && live ? 1 - this.v / 14 : 0;
    /* move */
    this.rememberPosition();
    this.kx *= Math.exp(-4.2 * dt); this.kz *= Math.exp(-4.2 * dt); const vx = Math.sin(this.dir) * this.v + this.kx, vz = Math.cos(this.dir) * this.v + this.kz; this.x += vx * dt; this.z += vz * dt;
    const pf = this.f; t.locate(this.x, this.z, pf, r, 5); this.f = r.f; let df = r.f - pf; if (df > t.N / 2) df -= t.N; if (df < -t.N / 2) df += t.N; this.progress += df;
    if (this.track.trails.length) { this.fork(); t = this.road; }
    /* barriers */
    const lim = t.edgeAt(r.f) - s.hw - 0.05; this.scrape = damp(this.scrape, 0, 9, dt);
    if (Math.abs(r.lat) > lim) {
      const sd = Math.sign(r.lat), out = (vx * r.rx + vz * r.rz) * sd; this.x -= r.rx * (r.lat - sd * lim); this.z -= r.rz * (r.lat - sd * lim); r.lat = sd * lim;
      if (out > 0) { const along = vx * r.tx + vz * r.tz, hit = clamp(out / 26); const soft = this.ai ? 1 : 0.55; this.kx = -r.rx * sd * out * 0.22; this.kz = -r.rz * sd * out * 0.22; this.v = Math.abs(along) * (1 - 0.42 * hit * soft) * fwd * (1 - 0.35 * dt); if (Math.abs(along) > 2) { const a = along >= 0 ? r.yaw : r.yaw + Math.PI; const aim = (fwd > 0 ? a : a + Math.PI) + sd * 0.035 * 1; this.dir += wrapPi(aim - this.dir) * clamp(0.25 + dt * 6); } else this.v *= 0.5; if (out > 5) { this.hit = Math.max(this.hit, hit); this.events.push(['wall', hit, sd]); if (live) this.recordImpact(hit, 'Wall'); } if (this.drifting && out > 1) { this.endDrift(false); this.noDrift = 0.3; } this.scrape = Math.max(this.scrape, clamp(Math.abs(this.v) / 40)); }
    }
    /* height: follow the road, leave it over crests */
    const overGap = this.route && this.f < t.lip;
    const gy = r.y0 + r.lat * r.slope + (t.trail ? 0.02 : Math.abs(r.lat) < t.W ? 0.06 - 0.035 * Math.abs(r.lat) / t.W : 0.025 - (Math.abs(r.lat) - t.W) * 0.045), gv = (r.grade * Math.cos(this.dir - r.yaw) + r.slope * -Math.sin(this.dir - r.yaw)) * this.v;
    if (this.grounded) { const drop = this.groundV - G * dt; if (this.vy > 1) { this.grounded = false; this.y += this.vy * dt; this.air = 0; } else if (gv < drop - 0.0012 * this.v && this.v > 34 && this.groundV > 0.4) { this.vy = this.groundV * 1.05; this.grounded = false; this.air = 0; } else { this.y = gy; this.vy = 0; } this.groundV = gv; }
    else { this.vy -= G * dt; this.y += this.vy * dt; this.air += dt; if (!overGap && this.y <= gy) { const slam = gv - this.vy; this.y = gy; this.grounded = true; this.groundV = gv; this.vy = 0; if (this.air > 0.22) { this.squat = Math.min(0.13, slam * 0.012); this.events.push(['land', slam, this.air]); if (this.air > 0.45) this.boost = Math.min(1, this.boost + this.air * 0.12); } } }
    this.squat = damp(this.squat, 0, 7, dt); this.hit = damp(this.hit, 0, 5, dt); this.spin += this.v * dt / s.R;
    /* body attitude */
    const yr = this.yaw - r.yaw, cs = Math.cos(yr), sn = -Math.sin(yr), gp = -(r.grade * cs + r.slope * sn), gr = -(r.slope * cs - r.grade * sn), dynP = clamp((brk && this.v > 3 ? 0.03 : 0) - (thr ? 0.018 * (1 - this.v / s.vmax) + (this.boosting ? 0.022 : 0) : 0), -0.05, 0.05), dynR = -clamp(this.steer * spd * 0.0009 + this.slip * 0.055, -0.07, 0.07);
    this.pitch = damp(this.pitch, this.grounded ? gp + dynP : clamp(-this.vy * 0.006, -0.12, 0.16), this.grounded ? 12 : 3, dt); this.roll = damp(this.roll, (this.grounded ? gr : 0) + dynR, 10, dt);
    this.wrong = Math.cos(this.dir - r.yaw) * this.v < -3 ? this.wrong + dt : 0; this.stuck = live && spd < 2.5 && this.ai ? this.stuck + dt : 0; if (this.stuck > 2.5) this.recover();
  }
}

/** A wreck in the air and on the ground: it flies, tumbles, slides, bounces off the barriers and settles. */
export function thrown(b, t, h) {
  b.vy -= G * h; b.x += b.kx * h; b.z += b.kz * h; b.y += b.vy * h; const e = Math.exp(-(b.y > b.r.y + 0.2 ? 0.3 : 1.7) * h); b.kx *= e; b.kz *= e; b.whirl *= e; b.yaw += b.whirl * h;
  const was = b.f; t.locate(b.x, b.z, b.f, b.r, 5); b.f = b.r.f; if (b.progress != null) b.progress += mod(b.f - was + t.N / 2, t.N) - t.N / 2;
  const lim = t.edgeAt(b.f) - 1.6; if (Math.abs(b.r.lat) > lim) { const o = b.r.lat - Math.sign(b.r.lat) * lim; b.x -= b.r.rx * o; b.z -= b.r.rz * o; const n = b.kx * b.r.rx + b.kz * b.r.rz; b.kx -= 1.4 * n * b.r.rx; b.kz -= 1.4 * n * b.r.rz; b.r.lat -= o; }
  const y = b.r.y0 + b.r.lat * b.r.slope + 0.04; if (b.y < y) { b.y = y; b.vy = b.vy < -4 ? -b.vy * 0.25 : 0; } b.roll = damp(b.roll, 0, 3, h); b.tumble = damp(b.tumble, b.flip, 2.6, h); if (Math.abs(b.flip - b.tumble) < 0.05) b.tumble = b.flip;
}

/** Change a car's velocity by an amount on the map: what lies along its nose changes its speed, the rest slides it. */
export function kick(c, dx, dz) {
  const fx = Math.sin(c.dir), fz = Math.cos(c.dir), along = dx * fx + dz * fz, v = Math.max(c.v + along, Math.min(c.v, -6)), used = v - c.v; c.v = v; c.kx += dx - fx * along; c.kz += dz - fz * along; return used;
}
/** A car drives into a wreck `b`, `hw` half as wide and `L` long. The wreck is shoved out of the way, and the driver
    loses some speed but no health. Returns how hard they met. */
export function shunt(c, b, hw, L, mass = 1) {
  const reach = (c.spec.L + L) / 2 + 1; if (Math.abs(c.y - b.y) > 1.5 || (c.x - b.x) ** 2 + (c.z - b.z) ** 2 > reach * reach) return 0;
  const cs = Math.sin(c.yaw), cc = Math.cos(c.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw), R = c.spec.hw + hw; let deep = 0, nx = 0, nz = 0;
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const u = i * (c.spec.L / 2 - c.spec.hw), w = j * (L / 2 - hw), x = c.x + cs * u - b.x - bs * w, z = c.z + cc * u - b.z - bc * w, d = Math.hypot(x, z); if (R - d > deep) { deep = R - d; nx = d ? x / d : -cs; nz = d ? z / d : -cc; } }
  if (!deep) return 0; if (!b.tossed) Object.assign(b, { tossed: true, kx: 0, kz: 0, vy: 0, whirl: 0, tumble: 0, flip: 0 });
  c.x += nx * deep * 0.25; c.z += nz * deep * 0.25; b.x -= nx * deep * 0.75; b.z -= nz * deep * 0.75;
  const vx = Math.sin(c.dir) * c.v + c.kx, vz = Math.cos(c.dir) * c.v + c.kz, into = -((vx - b.kx) * nx + (vz - b.kz) * nz); if (into <= 0) return 0;
  const m = mass * 0.35, j = into * 1.1 / (0.8 + 1 / m), side = Math.sign((b.x - c.x) * cc - (b.z - c.z) * cs) || 1, off = into * 0.3 + 0.5; // it slides well, and always off to the side it was hit on
  kick(c, nx * j * 0.8, nz * j * 0.8); b.kx += -nx * j / m + cc * side * off; b.kz += -nz * j / m - cs * side * off; b.whirl = clamp((b.whirl || 0) + side * into * 0.05, -4, 4);
  return into;
}
/** The noise of it, once per knock. */
export const knocked = (c, hit) => { if (hit > 2 && !(c.knockT > 0)) { c.knockT = 0.5; c.events.push(['shunt', clamp(hit / 40, 0.1, 1)]); } };

/** Push overlapping cars apart along the shallow side. */
export function collide(cars, onHit) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], dx = b.x - a.x, dz = b.z - a.z;
    if ((a.repair > 0) !== (b.repair > 0)) { const [c, w] = a.repair > 0 ? [b, a] : [a, b]; if (!c.out && !w.out && !w.left && c.route === w.route) knocked(c, shunt(c, w, w.spec.hw, w.spec.L)); continue; }
    if (a.ghosted || b.ghosted || dx * dx + dz * dz > 30 || Math.abs(a.y - b.y) > 1.6) continue;
    const yaw = a.yaw + wrapPi(b.yaw - a.yaw) / 2, fx = Math.sin(yaw), fz = Math.cos(yaw), lon = dx * fx + dz * fz, lat = -dx * fz + dz * fx, w = a.spec.hw + b.spec.hw + 0.04, l = (a.spec.L + b.spec.L) / 2 * 0.98, pw = w - Math.abs(lat), pl = l - Math.abs(lon);
    if (pw <= 0 || pl <= 0) continue;
    // Even a quiet nudge can slide a car into a barrier. Protect both drivers
    // without ghosting them or disabling steering, pickups or ramp jumps.
    // Police mean to hit you, so a chase has no such protection.
    if (!a.rough || !b.rough) a.contactTime = b.contactTime = CONTACT_GRACE;
    const ma = a.ai ? 1 : 1.25, mb = b.ai ? 1 : 1.25, ka = mb / (ma + mb), kb = ma / (ma + mb);
    if (pw < pl * 0.6) { const sd = Math.sign(lat) || 1, nx = -fz * sd, nz = fx * sd, push = pw + 0.01; a.x -= nx * push * ka; a.z -= nz * push * ka; b.x += nx * push * kb; b.z += nz * push * kb; const va = (Math.sin(a.dir) * a.v + a.kx) * nx + (Math.cos(a.dir) * a.v + a.kz) * nz, vb = (Math.sin(b.dir) * b.v + b.kx) * nx + (Math.cos(b.dir) * b.v + b.kz) * nz, rel = va - vb; if (rel > 0) { const im = rel * 0.75 + 0.6; a.kx -= nx * im * ka; a.kz -= nz * im * ka; b.kx += nx * im * kb; b.kz += nz * im * kb; if (rel > 1.5) onHit(a, b, clamp(rel / 14)); } }
    else { const sd = Math.sign(lon) || 1, push = pl + 0.01; a.x -= fx * sd * push * ka; a.z -= fz * sd * push * ka; b.x += fx * sd * push * kb; b.z += fz * sd * push * kb; const [back, front] = sd > 0 ? [a, b] : [b, a], rel = back.v - front.v; if (rel > 0) { const im = rel * 0.62; back.v -= im * 0.72; front.v += im * 0.6; if (rel > 2) onHit(a, b, clamp(rel / 16)); } }
  }
  for (const c of cars) if (c.pendingImpact) c.resolveImpact();
}
export function slipstream(cars, dt) {
  for (const a of cars) { if (a.ghosted) continue; let best = 0; const fx = Math.sin(a.dir), fz = Math.cos(a.dir); if (a.v > 34) for (const b of cars) { if (a === b || b.ghosted || a.route !== b.route) continue; const dx = b.x - a.x, dz = b.z - a.z, lon = dx * fx + dz * fz, lat = Math.abs(-dx * fz + dz * fx); if (lon > 4 && lon < 34 && lat < 2.4) best = Math.max(best, smooth(34, 10, lon) * smooth(2.4, 1.2, lat)); } a.draft = damp(a.draft, best, best > a.draft ? 1.6 : 2.6, dt); if (a.draft > 0.35) a.boost = Math.min(1, a.boost + a.draft * 0.045 * dt); }
}

const q = {};
export class Driver {
  constructor(skill, r) { this.skill = skill; this.bias = (r() - 0.5) * 2.4; this.nerve = 0.95 + r() * 0.1; this.ph = r() * 9; this.off = 0; this.t = 0; this.trait = null; this.sky = 'clear'; this.laps = 3; }
  /** Aim just inside the pickup radius. Leave room to straighten before the next bend. */
  pickupLane(c, cars, pickups, lane, bend) {
    if (!pickups || c.boost > 0.94 || !c.grounded || c.offroad || c.v < 10 || Math.abs(bend) > 0.006) return lane;
    const t = c.road, reach = 30 + c.v * 1.45;
    let nearest = reach, aim = lane;
    for (const p of pickups) {
      if (p.route !== c.route || p.gone > 0 || Math.abs(p.lat) > t.W) continue;
      const d = mod(p.f - c.f, t.N) * t.ds;
      if (d >= nearest) continue;
      const offset = p.lat - c.r.lat;
      if (Math.abs(offset) > 1.9 + d * 0.095) continue;
      const i = Math.round(p.f) % t.N;
      const exit = (i + Math.round(c.v * 0.9 / t.ds)) % t.N;
      if (Math.abs(t.k[i]) > 0.006 || t.vmax[i] < c.v - 3 || t.vmax[exit] < c.v - 6) continue;
      // A car alongside or ahead can block the path even outside passing range.
      if (cars.some(o => {
        if (o === c || o.ghosted || o.route !== c.route) return false;
        const gap = (mod(o.f - c.f + t.N / 2, t.N) - t.N / 2) * t.ds;
        return gap > -6 && gap < 10 + Math.max(0, c.v - o.v) * d / c.v &&
          Math.abs(o.r.lat - (c.r.lat + offset / 2)) < Math.abs(offset) / 2 + 2.5;
      })) continue;
      nearest = d;
      aim = clamp(p.lat, -t.W + 2, t.W - 2);
    }
    return lerp(lane, aim, smooth(reach, reach * 0.58, nearest));
  }
  /** Sit on the inside of the coming bend while someone is close behind. */
  cover(c, cars, k) {
    if (Math.abs(k) < 0.004) return 0;
    for (const o of cars) { const gap = c.dist - o.dist; if (o !== c && !o.ghosted && o.route === c.route && gap > 3 && gap < 16) return Math.sign(k) * 1.5; }
    return 0;
  }
  drive(c, cars, dt, target, pickups) {
    const t = c.road, I = c.input, H = habit(this, c, this.laps); this.t += dt; const ahead = 5 + c.v * 0.42; t.sample(c.f + ahead / t.ds, q);
    /* pick a side to pass on */
    let want = 0; const fx = Math.sin(c.dir), fz = Math.cos(c.dir); let lift = 1;
    for (const o of cars) { if (o === c || (o.ghosted && !(o.repair > 0 && !o.out)) || o.route !== c.route) continue; const dx = o.x - c.x, dz = o.z - c.z, lon = dx * fx + dz * fz, lat = -dx * fz + dz * fx; if (lon > -4.5 && lon < 8 + Math.max(0, c.v - o.v) * 1.6 && Math.abs(lat) < 2.9) { const room = o.r.lat > 0 ? -1 : 1; if (lon > 3.6) { want += room * 3.4; if (lon < 9 && Math.abs(lat) < 1.6 && c.v > o.v) lift = Math.min(lift, 0.6); } else want -= Math.sign(lat || 1) * 1.8; } }
    this.off = damp(this.off, clamp(want, -4.5, 4.5), 1.8, dt); const wob = Math.sin(this.t * 0.6 + this.ph) * 0.5, cover = H?.covers ? this.cover(c, cars, q.k) : 0;
    const line = clamp(q.line * 0.92 + cover + this.bias * (1 - Math.min(1, Math.abs(q.k) * 45)) + this.off + wob, -t.W + 1.4, t.W - 1.4);
    let lane = want || Math.abs(this.off) > 0.6 ? line : this.pickupLane(c, cars, pickups, line, q.k);
    // Split the field between roads, alternating preferred forks each lap.
    if (!c.route && !want) for (const fork of t.routes) {
      if (fork.trail) continue;
      const gap = (fork.start - c.f) * t.ds;
      if (gap < 0 || gap > 190) continue;
      const take = H?.forks || (Math.floor(this.ph * 10) + fork.id + Math.floor(c.progress / t.N)) % 2 === 0;
      const aim = take ? fork.lat * 0.82 : 0;
      lane = lerp(lane, aim, smooth(190, 70, gap));
    }
    // Step around a patch on a straight when there is dry road beside it. In a bend, slow down for it instead.
    const sf = c.route ? null : c.track.surface;
    if (sf?.kind && Math.abs(q.k) < 0.007) {
      const i = Math.round(c.f + (10 + c.v * 0.7) / t.ds) % t.N, half = sf.half[i] * sf.scale + 1.6, off = lane - sf.mid[i];
      if (sf.amt[i] > 0.2 && Math.abs(off) < half) {
        const sides = [sf.mid[i] + half, sf.mid[i] - half].filter(x => Math.abs(x) < t.W - 1.2).sort((a, b) => Math.abs(a - c.r.lat) - Math.abs(b - c.r.lat));
        this.dodge = sides[0] ?? null;
      } else if (sf.amt[i] < 0.05) this.dodge = null;
    } else this.dodge = null;
    this.sway = damp(this.sway || 0, this.dodge != null ? 1 : 0, 2.2, dt); if (this.dodge != null) this.aim = this.dodge;
    if (this.sway > 0.02) lane = lerp(lane, this.aim, this.sway);
    if (c.track.hazards) lane = c.track.hazards.clear(c, lane);
    let wide = 0; if (c.track.traffic) { const free = c.track.traffic.clear(c, lane); wide = free - lane; lane = free; }
    const tx = q.x + q.rx * lane, tz = q.z + q.rz * lane, err = wrapPi(Math.atan2(tx - c.x, tz - c.z) - c.dir);
    I.steer = clamp(-err * 5.2, -1, 1); t.sample(c.f + c.v * 0.16 / t.ds, q); let cap = q.vmax * (this.skill + (H?.skill || 0)) * this.nerve * Math.sqrt(c.spec.lat * c.grip / 28) * target;
    if (sf?.kind) cap = Math.min(cap, sf.limit(c, H?.slick || 1) * this.skill * this.nerve * Math.sqrt(c.spec.lat * c.grip / 28) * target);
    if (H?.err) cap *= 1.09;
    if (wide > 0.5) { let k = 0; for (let j = 0; j < 90; j += 15) k = Math.max(k, Math.abs(t.k[mod(Math.round(c.f + j / t.ds), t.N)])); cap *= 1 - Math.min(0.2, wide * 0.045) * smooth(0.004, 0.012, k); } // off the racing line to let someone by, so the bend is tighter
    const slack = 1.2 + (H?.late || 0); I.brake = c.v > cap + slack ? clamp((c.v - cap) / 7) : 0; I.throttle = I.brake ? 0 : c.v > cap ? 0.25 : lift; I.drift = false;
    // Tap once on a straight and time a second tap for the target block.
    t.sample(c.f + (20 + c.v * 0.85) / t.ds, q);
    const clear = !I.brake && lift === 1 && c.grounded && !c.offroad &&
      c.v > 22 && c.v + 4 < cap && q.vmax > Math.max(60, c.v + 3) && Math.abs(I.steer) < 0.6 && !(H?.hoard && c.boost < 0.8);
    const shift = c.level === 1 && (c.perfect || (c.lit >= 0.995 && c.litT < 0.4 && q.vmax > 86));
    I.boost = !c.held && (c.level ? shift && !I.brake && !c.offroad : clear && c.boost > 0.2);
  }
}
/** Shadow the player loosely so races stay close: full pace when behind, a breath off when far ahead. */
export const rubber = (gap, amount) => 1 + clamp(-gap / 260, -1, 1) * 0.075 * amount;
