import { clamp, damp, mod, wrapPi } from './util.js';
import { Driver } from './physics.js';

/* Police chase. One car runs, the police hunt it. Lose them for long enough and you are away; get boxed in or
   wreck the car and you are busted. Rules only: nothing here draws, so it can run without a browser. */
export const PATROLS = 4, BLOCKERS = 3, HEATS = 5;
/** By difficulty: cornering nerve, grip and pace of the police, how hard they close a gap, seconds out of reach to
    get away, how much a hit costs you, seconds held still before you are caught, and how far off their pace they drop,
    for how long, after you shake them. */
export const POLICE = [
  { skill: 1.02, grip: 1.36, base: 1, catchUp: 0.16, away: 7, frail: 1.1, hold: 3.4, shaken: 0.66, scramble: 13 },
  { skill: 1.06, grip: 1.5, base: 1.03, catchUp: 0.2, away: 8, frail: 1.5, hold: 2.8, shaken: 0.7, scramble: 12 },
  { skill: 1.09, grip: 1.6, base: 1.05, catchUp: 0.23, away: 9, frail: 1.9, hold: 2.4, shaken: 0.74, scramble: 11 },
  { skill: 1.12, grip: 1.7, base: 1.07, catchUp: 0.26, away: 10, frail: 2.3, hold: 2, shaken: 0.77, scramble: 10 },
];
const UNITS = [2, 3, 3, 4, 4], BLOCK_EVERY = [99, 24, 20, 17, 14]; // both by heat level
const HEAT_TIME = 26, REACH = 110, LOST = 230, GRACE = 35, COP_FRAIL = 5, SPREAD = 13;
export const CRIMES = {
  dawn: 'taking the shrine bell for a joyride', noon: 'robbing the Redwall gold train', dusk: 'driving off in the mayor’s car',
  night: 'emptying the Vetr Pass vault', sol: 'racing across the salt flats', haku: 'stealing the ferry’s brass horn', keys: 'leaving the casino with all the chips',
};
const spot = {};

/** A pursuit driver. Follows the road like a rival until it is close, then works on the car it is chasing. */
export class Cop extends Driver {
  constructor(id, set, r) { super(set.skill, r); this.id = id; this.set = set; this.side = id % 2 ? 1 : -1; this.nextHit = 2 + r() * 3; this.hitT = 0; this.r = r; this.laps = 99; }
  hunt(c, me, mates, dt, chase) {
    const set = this.set, gap = c.dist - me.dist, along = me.v * Math.cos(me.dir - me.r.yaw);
    // Further back means faster, through bends as well as on straights, until you shake them off.
    const push = set.catchUp * clamp((-gap - 25) / 90) + chase.heat * 0.006, k = chase.shaken > 0 ? set.shaken : 1;
    c.pace = gap > 40 ? 0.9 : (set.base + push) * k; c.grip = set.grip * (1 + push) ** 2;
    this.drive(c, mates, dt, (1 + push) * k, null); const I = c.input; I.boost = false;
    const block = chase.ahead(c); if (block && block.gap < 95) this.aimAt(c, block.lat);
    if (gap > 45) { const v = Math.max(16, along - 14); if (c.v > v) { I.throttle = 0; I.brake = clamp((c.v - v) / 14); } return; }
    if (gap < -45 || c.route !== me.route || !me.grounded || !c.grounded) return;
    // Close in. Odd and even units take a side each; the third waits behind; the fourth goes past and brakes.
    const boxed = along < 13, role = this.id === 3 || (boxed && this.id === 1) ? 'front' : this.id === 2 ? 'back' : 'side';
    this.nextHit -= dt; if (this.nextHit < 0 && this.hitT <= 0) { this.hitT = 0.85; this.nextHit = 2.4 + this.r() * 3.4 - chase.heat * 0.25; } this.hitT -= dt;
    const hit = this.hitT > 0 && !boxed;
    const [want, off] = role === 'front' ? [boxed ? 5.4 : 11, 0] : role === 'back' ? [hit ? 1 : -8, 0] : [boxed ? -0.6 : -1.6, hit ? 0.2 : 2.7];
    if (role !== 'front' || gap > 3) this.aimAt(c, me.r.lat + this.side * off + (role === 'back' || Math.abs(gap) > 7 ? 0 : (c.r.lat - me.r.lat) * this.side < 0 ? this.side * 1.2 : 0));
    else this.aimAt(c, me.r.lat + this.side * 3.1);
    // The fourth unit brakes in front of you, which costs it dearly if you do not lift.
    const v = role === 'front' && gap > 8 && !boxed ? along - 11 : along + clamp((want - gap) * 1.5, -16, 16) + (hit && role === 'back' ? 6 : 0);
    c.pace = Math.max(c.pace, 1.12);
    if (c.v < v) { I.throttle = 1; if (I.brake < 0.5) I.brake = 0; } else { I.throttle = 0; I.brake = c.v > 1 ? clamp((c.v - v) / 9) : 0; }
  }
  aimAt(c, lat) {
    const t = c.road; t.sample(c.f + (4 + Math.max(0, c.v) * 0.32) / t.ds, spot); lat = clamp(lat, -t.edge + 1.3, t.edge - 1.3);
    c.input.steer = clamp(-wrapPi(Math.atan2(spot.x + spot.rx * lat - c.x, spot.z + spot.rz * lat - c.z) - c.dir) * 5, -1, 1);
  }
}

export class Chase {
  /** `patrols` need a Cop each as `ai`; `blockers` are parked cars and are moved here, not by their own physics. */
  constructor({ track, me, patrols, blockers, hazards, skill, r }) {
    Object.assign(this, { track, me, patrols, blockers, hazards, r, set: POLICE[skill] });
    this.time = this.heatT = this.bounty = this.away = this.bust = this.wrecked = this.smashed = this.dodged = 0; this.heat = 1; this.over = null; this.cool = false; this.near = 60; this.news = [];
    this.callT = 4; this.shaken = 0; this.path = 0; this.blockT = 12; this.block = null;
    me.rough = true; me.frail = this.set.frail;
    for (const c of [...patrols, ...blockers]) { c.out = 1; c.rough = true; c.frail = COP_FRAIL; }
    for (let i = 0; i < UNITS[0]; i++) this.send(patrols[i], -62 - i * SPREAD, 0);
  }
  /** Every car that moves under its own power right now. */
  get moving() { return [this.me, ...this.patrols.filter(c => !c.out)]; }
  get active() { return this.patrols.filter(c => !c.out && !c.repair); }
  tell(type, text) { this.news.push({ type, text }); }
  /** Bring a unit onto the road `gap` metres from the runner. */
  send(c, gap, v) {
    c.reset(this.me.progress + gap / this.track.ds, c.ai.side * 2.4); c.v = v; c.health = 100; c.boost = 0; c.downT = 0;
    c.route = 0; c.ai.off = 0; c.ai.nextHit = 2 + this.r() * 2;
  }
  /** Before physics: the police decide what to do. */
  drive(dt) {
    const on = this.active;
    for (const c of this.patrols) {
      if (c.out) continue;
      if (this.over) { c.pace = 1; c.ai.drive(c, on, dt, 0.9, null); c.input.boost = false; if (this.over === 'busted' && Math.abs(c.dist - this.me.dist) < 40) { c.ai.aimAt(c, this.me.r.lat + c.ai.side * 4.6); c.input.throttle = 0; c.input.brake = c.v > 1 ? 0.8 : 0; } } else if (!c.repair) c.ai.hunt(c, this.me, on, dt, this);
    }
  }
  /** Two cars touched. `k` is how hard, 0 to 1. The one that drove into the other comes off better. */
  touch(a, b, k) {
    const nx = b.x - a.x, nz = b.z - a.z, L = Math.hypot(nx, nz) || 1, into = (c, s) => ((Math.sin(c.dir) * c.v + c.kx) * nx + (Math.cos(c.dir) * c.v + c.kz) * nz) / L * s, aHit = into(a, 1) > into(b, -1);
    a.recordImpact(k * (aHit ? 0.75 : 1), 'Police'); b.recordImpact(k * (aHit ? 1 : 0.75), 'Police');
    // Being tapped on a rear corner unsettles the car a little.
    const c = a === this.me ? b : a; if (c.dist < this.me.dist) this.me.dir += Math.sign(this.me.r.lat - c.r.lat || 1) * -0.035 * k;
  }
  /** Each physics step: parked cars, and anyone who drives into them. */
  step(h) {
    for (const b of this.blockers) {
      if (b.out) continue;
      if (b.loose) { // knocked away: slide, spin and settle on the road
        b.vy -= 24 * h; b.x += b.kx * h; b.z += b.kz * h; b.y += b.vy * h; const e = Math.exp(-(b.y > b.r.y + 0.2 ? 0.3 : 1.7) * h); b.kx *= e; b.kz *= e; b.whirl *= e; b.yaw += b.whirl * h;
        this.track.locate(b.x, b.z, b.f, b.r, 5); b.f = b.r.f; const lim = this.track.edge - 1.6; if (Math.abs(b.r.lat) > lim) { const o = b.r.lat - Math.sign(b.r.lat) * lim; b.x -= b.r.rx * o; b.z -= b.r.rz * o; const n = b.kx * b.r.rx + b.kz * b.r.rz; b.kx -= 1.4 * n * b.r.rx; b.kz -= 1.4 * n * b.r.rz; b.r.lat -= o; }
        const y = b.r.y0 + b.r.lat * b.r.slope + 0.04; if (b.y < y) { b.y = y; b.vy = b.vy < -4 ? -b.vy * 0.25 : 0; } b.roll = damp(b.roll, 0, 3, h); continue;
      }
      for (const c of this.moving) {
        if (c.ghosted || c.route || Math.abs(c.y - b.y) > 1.5 || (c.x - b.x) ** 2 + (c.z - b.z) ** 2 > 36) continue;
        const cs = Math.sin(c.yaw), cc = Math.cos(c.yaw), bs = Math.sin(b.yaw), bc = Math.cos(b.yaw); let deep = 0, end = 0;
        for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const u = i * (c.spec.L / 2 - c.spec.hw), w = j * (b.spec.L / 2 - b.spec.hw), d = c.spec.hw + b.spec.hw - Math.hypot(c.x + cs * u - b.x - bs * w, c.z + cc * u - b.z - bc * w); if (d > deep) { deep = d; end = j; } }
        if (!deep || Math.abs(c.v) < 3) { if (deep) c.v = Math.min(c.v, 0.5); continue; }
        // Clipping an end spins the car out of the way. The middle is a wall.
        const k = clamp(Math.abs(c.v) / 60) * (end ? 0.62 : 1), side = Math.sign(c.r.lat - b.r.lat) || 1; b.loose = true; b.health = 0; b.repair = 3; b.kx = Math.sin(c.dir) * c.v * 0.62 - b.r.rx * side * 5; b.kz = Math.cos(c.dir) * c.v * 0.62 - b.r.rz * side * 5; b.vy = 2.5 + k * 3; b.whirl = (end || side) * (2 + k * 5); b.roll = 0.25 * side;
        c.v *= end ? 0.8 : 0.58; c.recordImpact(k * 1.15, 'Roadblock'); c.resolveImpact(); b.events.push(['wreck']);
        if (c === this.me) { this.smashed++; this.block && (this.block.hit = true); this.earn(250); this.tell('smash', 'Roadblock smashed'); }
      }
    }
  }
  shake() { this.shaken = this.set.scramble; }
  earn(n) { this.bounty += n * this.heat; }
  /** The nearest standing roadblock in front of a car. */
  ahead(c) { const b = this.block; if (!b || b.hit) return null; const gap = (b.p - c.progress) * this.track.ds; return gap > 0 && gap < 260 ? { gap, lat: b.lat } : null; }
  /** Park cars across a straight bit of road in front, with one gap. */
  setBlock() {
    const t = this.track, me = this.me, n = this.heat > 3 ? 3 : 2, L = 5.2;
    const clear = i => { for (let j = -16; j <= 10; j++) if (Math.abs(t.k[mod(i + j, t.N)]) > 0.006 || t.gallery[mod(i + j, t.N)]) return false; const far = f => Math.abs(mod(f - i + t.N / 2, t.N) - t.N / 2) * t.ds; return !t.routes.some(r => far(r.start) < 90 || far(r.end) < 90) && !this.hazards.items.some(p => far(p.f) < 32); };
    for (let d = 300; d < 520; d += 14) {
      const p = Math.round(me.progress + d / t.ds), i = mod(p, t.N); if (!clear(i)) continue;
      const w = t.edge - 0.3, side = this.r() < 0.5 ? -1 : 1, lats = n === 3 && t.edge * 2 > 3 * L + 5.4 ? [w - L / 2, w - L * 1.5, w - L * 2.5] : [w - L / 2, w - L * 1.5], lat = side * (lats.at(-1) - L / 2 - w) / 2;
      this.blockers.forEach((b, j) => { if (j >= lats.length) { b.out = 1; return; } b.reset(p, side * lats[j]); b.yaw += Math.PI / 2 * (j % 2 ? -1 : 1) + (this.r() - 0.5) * 0.3; b.dir = b.yaw; b.loose = false; b.v = b.whirl = 0; b.pitch = Math.sin(b.yaw - b.r.yaw) * b.r.slope; b.roll = -Math.sin(b.yaw - b.r.yaw) * b.r.grade; });
      this.block = { p, lat, hit: false }; this.tell('block', `Roadblock ahead. Gap on the ${lat > 0 ? 'right' : 'left'}`); return true;
    }
    return false;
  }
  /** After physics, once a frame: heat, backup, escape and arrest. */
  tick(dt) {
    const me = this.me, set = this.set, t = this.track; if (this.over) { for (const c of this.patrols) if (c.repair) c.repair = 3; if (me.repair) me.repair = 3; for (const b of this.blockers) if (b.loose) b.repair = 3; return; }
    this.time += dt; const along = me.v * Math.cos(me.dir - me.r.yaw);
    for (const c of this.patrols) {
      if (c.out) continue; const gap = c.dist - me.dist;
      if (c.repair) { // out of the chase: it stays where it stopped until it is well behind
        if (!c.downT) { this.wrecked++; this.earn(500); this.heatT += 5; this.tell('down', `Police car wrecked  +${500 * this.heat}`); this.callT = Math.max(this.callT, 5); }
        c.repair = 3; c.downT += dt; if (c.downT > 3 && Math.abs(gap) > 95) c.out = 1;
      } else if (gap < -LOST || gap > LOST || (along < -4 && gap > 70)) c.out = 1; // someone else picks it up from here
    }
    for (const b of this.blockers) { if (b.loose) b.repair = 3; if (!b.out && (b.progress - me.progress) * t.ds < -70) b.out = 1; }
    const on = this.active; this.near = on.length ? Math.min(...on.map(c => Math.abs(c.dist - me.dist))) : Infinity;
    /* a dodged roadblock or an upper road leaves them scrambling for a while */
    this.shaken = Math.max(0, this.shaken - dt); if (me.route && !this.path) { this.shake(); this.tell('shake', 'They missed the ramp'); } this.path = me.route;
    /* out of reach */
    const lost = this.near > REACH && this.time > GRACE && along > 5; if (lost && !this.cool) this.tell('cool', 'They have lost you. Keep going'); if (!lost && this.cool && this.away > 0.25) this.tell('spotted', 'Spotted again'); this.cool = lost;
    this.away = clamp(this.away + (lost ? dt / set.away : -dt / 2.5)); if (this.away >= 1) return this.end('away');
    /* held still */
    const held = this.time > 5 && Math.abs(me.v) < 9 && this.near < 13; this.bust = clamp(this.bust + (held ? dt / set.hold : -dt / 1.6)); if (this.bust >= 1 || me.repair) return this.end('busted');
    if (!lost) {
      this.bounty += dt * 45 * this.heat; this.heatT += dt; const heat = Math.min(HEATS, 1 + Math.floor(this.heatT / HEAT_TIME)); if (heat > this.heat) { this.heat = heat; this.callT = Math.min(this.callT, 1); this.tell('heat', `Heat ${heat}. ${['', '', 'Backup is coming', 'Roadblocks up ahead', 'Every unit called in', 'They want you off the road'][heat]}`); }
      if (!this.shaken) this.callT -= dt; const wanted = UNITS[this.heat - 1], spare = this.patrols.find(c => c.out);
      if (this.callT <= 0 && spare && this.patrols.filter(c => !c.out && !c.repair).length < wanted) { // from behind, and later from in front as well
        const front = this.heat > 2 && along > 25 && this.r() < 0.35; this.callT = 4.5 - this.heat * 0.4; this.send(spare, front ? 205 : -112 - this.r() * 12, front ? 28 : Math.max(24, along * 0.95));
      }
      this.blockT -= dt; if (this.blockT <= 0 && this.heat > 1 && along > 24 && !me.route && this.blockers.every(b => b.out)) this.blockT = this.setBlock() ? BLOCK_EVERY[this.heat - 1] : 1.5;
    }
    const b = this.block; if (b && me.progress > b.p + 3) { if (!b.hit && !me.route) { this.dodged++; this.shake(); this.earn(300); this.tell('dodge', `Through the gap  +${300 * this.heat}`); } this.block = null; }
  }
  end(how) { this.over = how; if (how === 'away') this.away = 1; else this.bust = 1; this.tell(how, how === 'away' ? 'You got away' : 'Busted'); }
}
