import { layPickups } from './charges.js';
import { LOG, layLogs, logAt, logHeight } from './logs.js';
import { smooth, clamp, lerp, mod, wrapPi } from './util.js';

// The placement sample is the takeoff lip. The deck runs up to it from behind.
export const RAMP_LENGTH = 9, RAMP_HALF_WIDTH = 2.15, BANK_SLOPE = 0.48;
export const rampRise = (bank, lat) => 1.16 - bank * clamp(lat, -RAMP_HALF_WIDTH, RAMP_HALF_WIDTH) * BANK_SLOPE;

function layout(t) {
  const pickups = layPickups(t, t.course.seed), items = [];
  const count = Math.round(t.length / 360);
  for (const road of t.routes) {
    if (road.trail) continue;
    const f = road.start, lat = road.lat, p = t.pos(f, lat, {});
    items.push({ kind: 'ramp', route: road.id, bank: road.roll ? -road.side : 0, f, lat, gone: 0,
      x: p.px, y: p.py, z: p.pz, yaw: p.yaw, grade: p.grade, slope: p.slope });
  }
  let rampCount = 0;
  const swinging = t.course.hazard === 'log'; // the jungle hangs logs over the road instead of standing barrels on it
  for (let i = 0; i < count; i++) {
    const ramp = i % 3 === 0; if (!ramp && swinging) continue;
    const center = ((i + 0.65 + (t.course.phase || 0)) * t.N / count) % t.N;
    let best, score = Infinity;
    for (let f = Math.round(center) - 65; f <= center + 65; f += 2) {
      if (f < 70 || f + 65 >= t.N || pickups.some(p => Math.abs(f - p.f) * t.ds < (ramp ? 105 : 46))) continue;
      if (t.trails.some(r => Math.abs(r.start + 12 - f) * t.ds < 40 || Math.abs(r.end - 12 - f) * t.ds < 40)) continue;
      if (t.routes.some(r => !r.trail && (Math.abs(r.start - f) * t.ds < 140 || Math.abs(r.end - f) * t.ds < 100))) continue;
      const lat = (t.line[f] > 0 ? -1 : 1) * (t.W - (ramp ? 2.3 : 1));
      let cost = Math.abs(f - center) * 0.000025;
      for (let j = f - 10; j <= f + (ramp ? 55 : 10); j++) {
        if (t.gallery[j] || Math.abs(t.line[j] - lat) < (ramp ? 3.3 : 2.4)) { cost = Infinity; break; }
        cost += Math.abs(t.k[j]) * 0.02 + Math.abs(t.grade[j] - t.grade[f]) * 0.003;
      }
      if (cost < score) { score = cost; best = { f, lat }; }
    }
    if (!best) continue;
    const p = t.pos(best.f, best.lat, {});
    // Alternate actual placements, since some candidate sites have no safe approach.
    // Raise the outer edge of each banked ramp so the roll turns toward the road.
    const bank = ramp && rampCount++ % 2 === 1 ? -Math.sign(best.lat) : 0;
    items.push({ ...best, bank, kind: ramp ? 'ramp' : 'barrel', gone: 0, x: p.px, y: p.py, z: p.pz, yaw: p.yaw, grade: p.grade, slope: p.slope });
  }
  if (swinging) items.push(...layLogs(t, items, pickups));
  return items;
}

const inactive = c => c.repair > 0 || c.shield > 0 || c.out || c.done != null;

export class Hazards {
  constructor(track) {
    this.track = track;
    this.items = layout(track);
    this.logs = this.items.filter(p => p.kind === 'log');
    this.flights = new Map();
    this.time = 0; // the logs swing by this clock, so everyone who shares it sees them in the same place
    track.hazards = this;
  }
  reset() {
    this.time = 0;
    for (const p of this.items) p.gone = 0;
    for (const p of this.logs) { p.kick = null; p.met.clear(); }
    for (const c of this.flights.keys()) c.stuntRoll = 0;
    this.flights.clear();
  }
  rideRamp(c, p, gap) {
    const before = (p.f - c.prevF) * this.track.ds;
    if (before < 0 || Math.min(gap, before) > RAMP_LENGTH || before - gap > this.track.length / 2) return;
    // Interpolate at the lip, so a fast car cutting across a corner still gets
    // the jump if a wheel was on the deck when it crossed.
    const crossed = gap <= 0 && before > gap;
    const lat = (crossed ? lerp(c.prevLat, c.r.lat, before / (before - gap)) : c.r.lat) - p.lat;
    const angle = c.yaw - c.r.yaw;
    const reach = c.spec.hw * Math.abs(Math.cos(angle)) + c.spec.wb * 0.5 * Math.abs(Math.sin(angle));
    if (gap > RAMP_LENGTH || Math.abs(lat) > RAMP_HALF_WIDTH + reach) {
      // Carry the height off the side instead of snapping back to the asphalt.
      if (c.grounded && before <= RAMP_LENGTH && Math.abs(c.prevLat - p.lat) <= RAMP_HALF_WIDTH + reach && c.prevY > c.y + 0.08) {
        c.y = c.prevY;
        c.grounded = false;
        c.vy = c.air = 0;
      }
      return;
    }
    const u = clamp(1 - gap / RAMP_LENGTH), rise = rampRise(p.bank, lat);
    const deck = c.r.y + 0.06 + u * rise;
    // A crest can lift the wheels just before the ramp. Catch them as soon
    // as the deck reaches them, while leaving higher flights untouched.
    if (!c.grounded) {
      if (c.y > deck || this.flights.has(c)) return;
      c.grounded = true;
      c.vy = c.air = 0;
    }
    c.y = deck;
    c.pitch = -Math.atan(c.r.grade + rise / RAMP_LENGTH * smooth(0, 0.22, u));
    c.roll = Math.atan(p.bank * BANK_SLOPE * u - c.r.slope);
    if (!crossed) return;

    const fast = c.v >= 24 && Math.cos(c.dir - p.yaw) >= 0.85;
    if (fast && p.route) {
      c.route = p.route;
      c.road.sample(c.f, c.r, c.x, c.z);
      c.vy = Math.max(20.5, 4 + c.v * 0.20);
      c.events.push(['route', c.route]);
    } else {
      // A slow approach still rides over the lip, but stays on the lower road.
      c.vy = p.grade * c.v + (fast ? clamp(10 + c.v * 0.07, 12, 16) : Math.max(0, c.v) * rise / RAMP_LENGTH);
    }
    c.grounded = false;
    c.air = c.stuntRoll = 0;
    if (fast) this.flights.set(c, { bank: p.bank, yaw: c.r.yaw });
  }
  /** Metres from sample `b` forward to sample `a`, the short way round. */
  gap(a, b) { const N = this.track.N; return (mod(a - b + N / 2, N) - N / 2) * this.track.ds; }
  /** Where a driver should aim instead of `lat` so that no log is there when they arrive. */
  clear(c, lat) {
    if (c.route || !this.logs.length) return lat;
    const v = Math.max(12, c.v), W = this.track.W - 1.3, room = LOG.half + c.spec.hw + 1.1;
    for (const p of this.logs) {
      const d = this.gap(p.f, c.f); if (d < -3 || d > 12 + v * 2.2) continue;
      const at = logAt(p, this.time + Math.max(0, d) / v); if (Math.abs(lat - at) > room) continue;
      const sides = [at - room, at + room].filter(x => Math.abs(x) <= W), from = lerp(lat, c.r.lat, 0.5);
      lat = sides.length ? sides.sort((a, b) => Math.abs(a - from) - Math.abs(b - from))[0] : -Math.sign(at) * W;
    }
    return lat;
  }
  /** Would a car `hw` wide that keeps to `lat` have to pass a log between `from` and `to` seconds from now? */
  blocked(p, lat, hw, from, to) {
    for (let s = from; s <= to; s += 0.12) if (Math.abs(logAt(p, this.time + s) - lat) < LOG.half + hw + 0.7) return true;
    return false;
  }
  /** One car against one log. The log has a real height, so it can also swing over a car or be jumped. */
  swing(c, p, i) {
    const last = p.met.get(c), gap = this.gap(p.f, c.f), reach = c.spec.L / 2 + LOG.radius;
    if (Math.abs(gap) > 14) { if (last && this.time - last.t > 1) p.met.delete(c); return; }
    const x = logAt(p, this.time), low = p.y + x * p.slope + logHeight(x), off = c.r.lat - x, over = LOG.half + c.spec.hw - Math.abs(off);
    const high = low - (c.y + c.spec.roofY), level = high < 0 && c.y < low + LOG.radius * 2, m = last || { t: -9, near: 9, gap };
    if (Math.abs(gap) < reach) m.near = Math.min(m.near, level ? -over : Math.max(-over, high));
    if (Math.abs(gap) < reach && over > 0 && level && Math.abs(c.v) > 2 && this.time - m.t > 0.9) {
      const v = (logAt(p, this.time + 0.02) - logAt(p, this.time - 0.02)) / 0.04, side = Math.sign(off) || 1, nose = m.gap > reach - 0.8 || m.gap < 0.8 - reach, square = clamp(over / 1.1);
      const push = nose ? v * 0.7 + side * 4 * (1 - square) : side * Math.max(5, v * side * 1.25 + 3), hard = Math.abs(c.v);
      m.t = this.time; m.near = -1;
      if (nose) c.v *= lerp(0.86, 0.58, square);
      c.kx += c.r.rx * push; c.kz += c.r.rz * push; if (c.drifting) c.endDrift(false);
      p.kick = { t: this.time, push: (nose ? 1 : 0.25) * clamp(hard / 60, 0.2, 1) * Math.sign(c.v || 1) };
      const k = nose ? clamp((hard - 22) / 55) * lerp(0.7, 1, square) : clamp(Math.abs(v) / 14);
      c.events.push(['log', i, clamp(k, 0.25, 1), p.kick.push]); c.recordImpact(k, 'Log');
    }
    // All of the car is past it without a touch, and not by much. A hit leaves `near` below zero until then.
    if (m.gap > -reach && gap <= -reach && c.v > 24 && m.near > 0 && m.near < 1.3 && !inactive(c)) { c.boost = Math.min(1, c.boost + 0.08); c.events.push(['ducked', i, high > 0 && over > 0]); }
    if (gap < -reach) m.near = 9;
    m.gap = gap; p.met.set(c, m);
  }
  step(cars, dt) {
    this.time += dt;
    // Drop onto the main road at the far lip. The two roads share progress,
    // so switching surfaces never advances the lap counter.
    for (const c of cars) {
      if (!c.route || c.out || c.repair) continue;
      const road = c.road;
      if (road.trail) { if (c.f >= road.end || c.f < road.start) { c.route = 0; c.track.locate(c.x, c.z, c.f, c.r); } continue; }
      if (c.f >= road.end || c.f < road.start || (c.f < road.lip && c.v < 0)) {
        c.route = 0;
        c.track.locate(c.x, c.z, c.f, c.r);
        c.grounded = false;
        c.air = c.stuntRoll = 0;
        c.vy = c.r.grade * c.v;
        this.flights.set(c, { yaw: c.r.yaw, bank: 0, landing: true });
      }
    }
    for (const [c, flight] of this.flights) {
      if (inactive(c) || c.grounded) {
        if (flight.bank && !inactive(c) && c.air > 0.65) {
          c.boost = Math.min(1, c.boost + 0.25);
          c.events.push(['stunt']);
        }
        c.stuntRoll = 0;
        this.flights.delete(c);
      } else {
        // Let the ramp carry the car around the bend. Keep air steering available
        // and ease back toward the road centre when the driver lets go.
        c.dir += wrapPi(c.r.yaw - flight.yaw);
        flight.yaw = c.r.yaw;
        const aim = c.r.yaw + Math.atan2(c.r.lat, Math.max(30, c.v * 0.85));
        let guide = 1 - Math.abs(c.steer);
        if (flight.landing && c.help && !c.ai) {
          // Full steering used to disable all assistance, carrying a drift
          // into the barrier before the tyres could grip the main road.
          const edge = c.track.edgeAt(c.f) - c.spec.hw;
          const projected = c.r.lat + Math.sin(c.r.yaw - c.dir) * c.v * 0.7;
          if (projected * c.steer > 0) guide = Math.max(guide, smooth(edge - 3, edge, Math.abs(projected)));
        }
        c.dir += wrapPi(aim - c.dir) * (1 - Math.exp(-4 * dt)) * guide;
        if (!flight.bank) continue;
        // Estimate time to the road so the wheels come back down even on rising ground.
        const gap = c.route && c.f < c.road.lip;
        const v = gap ? c.vy : c.vy - c.r.grade * c.v;
        const floor = gap ? c.road.y[c.road.lip] : c.r.y;
        const remaining = (v + Math.sqrt(Math.max(0, v * v + 48 * (c.y - floor)))) / 24;
        c.stuntRoll = flight.bank * Math.PI * 2 * smooth(0.04, 0.88, c.air / Math.max(dt, c.air + remaining));
      }
    }
    for (const [i, p] of this.items.entries()) {
      if (p.kind === 'log') { for (const c of cars) if (!inactive(c) && !c.route) this.swing(c, p, i); continue; }
      p.gone = Math.max(0, p.gone - dt);
      if (p.gone) continue;
      let hit, nearest = Infinity;
      for (const c of cars) {
        if (inactive(c) || c.route) continue;
        const gap = (p.f - c.f) * this.track.ds, offset = Math.abs(p.lat - c.r.lat);
        if (p.kind === 'ramp') {
          this.rideRamp(c, p, gap);
        } else if (c.grounded && Math.abs(gap) < c.spec.L / 2 + 0.48 && offset < c.spec.hw + 0.48 && Math.abs(c.v) > 2) {
          const d = gap * gap + offset * offset;
          if (d < nearest) { nearest = d; hit = c; }
        }
      }
      if (hit) {
        p.gone = 12;
        const severity = clamp((Math.abs(hit.v) - 30) / 65);
        hit.endDrift(false);
        hit.v *= 0.84;
        hit.events.push(['smash', i]);
        hit.recordImpact(severity, 'Barrel');
      }
    }
  }
}
