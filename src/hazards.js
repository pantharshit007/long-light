import { layPickups } from './charges.js';
import { smooth, clamp, wrapPi } from './util.js';

function layout(t) {
  const pickups = layPickups(t, t.course.seed), items = [];
  const count = Math.round(t.length / 360);
  for (const road of t.routes) {
    const f = road.start, lat = road.lat, p = t.pos(f, lat, {});
    items.push({ kind: 'ramp', route: road.id, bank: road.roll ? -road.side : 0, f, lat, gone: 0,
      x: p.px, y: p.py, z: p.pz, yaw: p.yaw, grade: p.grade, slope: p.slope });
  }
  let rampCount = 0;
  for (let i = 0; i < count; i++) {
    const ramp = i % 3 === 0, center = (i + 0.65) * t.N / count;
    let best, score = Infinity;
    for (let f = Math.round(center) - 65; f <= center + 65; f += 2) {
      if (f < 70 || f + 65 >= t.N || pickups.some(p => Math.abs(f - p.f) * t.ds < (ramp ? 105 : 46))) continue;
      if (t.routes.some(r => Math.abs(r.start - f) * t.ds < 140 || Math.abs(r.end - f) * t.ds < 100)) continue;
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
  step(cars, dt) {
    // Drop onto the main road at the far lip. The two roads share progress,
    // so switching surfaces never advances the lap counter.
    for (const c of cars) {
      if (!c.route || c.out || c.repair) continue;
      const road = c.road;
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
        if (inactive(c) || c.route || !c.grounded) continue;
        const gap = (p.f - c.f) * this.track.ds, offset = Math.abs(p.lat - c.r.lat);
        if (p.kind === 'ramp') {
          if (gap < -2 || gap > 0 || offset > 2 || c.v < 24 || Math.cos(c.dir - p.yaw) < 0.85) continue;
          if (p.route) {
            c.route = p.route;
            c.road.sample(c.f, c.r, c.x, c.z);
            c.vy = Math.max(20.5, 4 + c.v * 0.20);
            c.events.push(['route', c.route]);
          } else c.vy = p.grade * c.v + clamp(10 + c.v * 0.07, 12, 16);
          c.grounded = false;
          c.air = c.stuntRoll = 0;
          this.flights.set(c, { bank: p.bank, yaw: c.r.yaw });
        } else if (Math.abs(gap) < c.spec.L / 2 + 0.48 && offset < c.spec.hw + 0.48 && Math.abs(c.v) > 2) {
          const d = gap * gap + offset * offset;
          if (d < nearest) { nearest = d; hit = c; }
        }
      }
      if (hit) {
        p.gone = 12;
        const severity = clamp((Math.abs(hit.v) - 30) / 65);
        hit.v *= 0.84;
        hit.events.push(['smash', i]);
        if (severity) hit.damage(severity);
      }
    }
  }
}
