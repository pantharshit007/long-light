import { layPickups } from './charges.js';
import { smooth, clamp, lerp, wrapPi } from './util.js';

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
  for (let i = 0; i < count; i++) {
    const ramp = i % 3 === 0, center = ((i + 0.65 + (t.course.phase || 0)) * t.N / count) % t.N;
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
  return items;
}

const inactive = c => c.repair > 0 || c.shield > 0 || c.out || c.done != null;

export class Hazards {
  constructor(track) {
    this.track = track;
    this.items = layout(track);
    this.flights = new Map();
  }
  reset() {
    for (const p of this.items) p.gone = 0;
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
  step(cars, dt) {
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
        this.flights.set(c, { yaw: c.r.yaw, bank: 0 });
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
        c.dir += wrapPi(aim - c.dir) * (1 - Math.exp(-4 * dt)) * (1 - Math.abs(c.steer));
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
        hit.v *= 0.84;
        hit.events.push(['smash', i]);
        hit.recordImpact(severity, 'Barrel');
      }
    }
  }
}
