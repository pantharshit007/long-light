import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';
import { arrested } from './people.js';
import { reflective } from './mirror.js';

/* End scenes: the cameras that take over once a race or a chase is decided, and the arrest itself.
   Every camera stays above the road and gives up a shot as soon as something could stand in front of it. */
const V = () => new THREE.Vector3(), q = {}, at = V();

/** Move a camera position to the nearest spot over the car's own road. */
export function overRoad(p, car, lift = 0.7) {
  const t = car.road; t.locate(p.x, p.z, car.f, q, 16); const lim = t.edgeAt(q.f) - 0.7, lat = clamp(q.lat, -lim, lim);
  if (lat !== q.lat) { p.x -= q.rx * (q.lat - lat); p.z -= q.rz * (q.lat - lat); } p.y = Math.max(p.y, q.y0 + lat * q.slope + lift); return p;
}
/** Can the camera see the car? Trees and houses only ever stand off the road, so low lines that leave it do not count as clear. */
export function clearView(p, x, y, z, terrain, edge) {
  for (let i = 1; i < 14; i++) { const u = i / 14, px = lerp(p.x, x, u), pz = lerp(p.z, z, u), over = lerp(p.y, y, u) - terrain.at(px, pz); if (over < 0.25 || (over < 13 && terrain.roadDist(px, pz) > edge + 1.4)) return false; }
  return true;
}

/** Four shots that follow a car and cut every few seconds. */
export class Film {
  constructor(first = 0) { this.n = first - 1; this.shot = null; }
  cut(world, car) {
    const k = ++this.n % 4, sd = this.n % 2 ? 1 : -1, s = this.shot = { k, sd, t: 0, len: [6.5, 7, 6, 7][k], check: 0 };
    if (world.track.gallery[Math.round(car.f) % world.track.N]) { s.k = 0; return s; }
    if (k === 1 || k === 3) { // a fixed camera on the verge that pans with the car
      if (car.route) { s.k = 0; return s; } const t = world.track;
      for (const ahead of [85, 62, 45]) for (const side of [sd, -sd]) { const p = t.pos(car.f + ahead / t.ds, side * (t.edge - 0.8), {}), c = V().set(p.px, p.py + (k === 1 ? 1.5 : 5.2), p.pz); if (clearView(c, car.x, car.y + 0.8, car.z, world.terrain, t.edge)) { s.p = c; return s; } }
      s.k = 2;
    }
    return s;
  }
  /** Writes the camera position and target, and returns the field of view. */
  frame(world, car, dt, cp, ct) {
    let s = this.shot, jump = false; if (s) { s.t += dt; if (s.p && (s.check -= dt) < 0) { s.check = 0.2; const gone = s.p.distanceTo(at.set(car.x, car.y, car.z)); if ((gone > 150 && s.t > 2) || !clearView(s.p, car.x, car.y + 0.8, car.z, world.terrain, world.track.edge)) s.t = 99; } }
    // A shot can start in the open and reach a covered section mid-take.
    if (s && s.k !== 0 && world.track.gallery[Math.round(car.f) % world.track.N]) {
      s.k = 0; s.p = null; s.t = 0; jump = true;
    }
    if (!s || s.t > s.len) { s = this.cut(world, car); jump = true; }
    const a = car.yaw, fx = Math.sin(a), fz = Math.cos(a); ct.set(car.x, car.y + 0.75, car.z); let fov = 48;
    if (s.p) { cp.copy(s.p); fov = clamp(1050 / Math.max(14, cp.distanceTo(ct)), 15, 56); }
    else if (s.k === 0) { const b = a + s.sd * (0.62 + s.t * 0.09); cp.set(car.x + Math.sin(b) * 7.6, car.y + 1.25 + s.t * 0.05, car.z + Math.cos(b) * 7.6); overRoad(cp, car); }
    else { const h = 7.5 + s.t * 0.35; cp.set(car.x - fx * 15 + fz * s.sd * 4, car.y + h, car.z - fz * 15 - fx * s.sd * 4); overRoad(cp, car, 3); ct.x += fx * 9; ct.z += fz * 9; fov = 54; }
    return [fov, jump];
  }
}

/** Where the police pull up around you: [across, along, heading, slides in from]. Heading 0 looks at your nose. */
const RING = [[-3.7, 6.3, 2.62, 17], [3.7, 5.9, -2.62, 15], [-3.6, -6.2, 0.5, -18], [3.8, -5.8, -0.5, -16], [0.2, 11.6, 1.65, 11], [-5.6, 0.6, 1.95, 13], [0.4, -11.6, 1.5, -11]];
const NARROW = [[-1.9, 7, 2.9, 17], [2, -7, -0.18, -18], [1.7, 7.4, -2.9, 20], [-1.7, -7.6, 0.18, -21]];

/** The arrest. Physics is off: this places every car by hand, then puts people on the road. */
export class Arrest {
  constructor(game) {
    this.g = game; this.t = 0; this.a = 0; const me = game.me, road = me.road, f = me.f, wide = road.edgeAt(f) > 8.5, ring = wide ? RING : NARROW; this.group = new THREE.Group(); this.people = new THREE.Group(); this.people.visible = false; this.group.add(this.people);
    const base = this.base = road.pos(f, 0, {}), place = (c, lat, along, yaw) => { const p = road.pos(f + along / road.ds, lat, {}); Object.assign(c, { x: p.px, z: p.pz, y: p.py + (road.trail ? 0.02 : 0.05), f: p.f, dir: p.yaw + yaw, yaw: p.yaw + yaw, route: me.route }); road.locate(c.x, c.z, c.f, c.r); const d = c.yaw - p.yaw; c.pitch = -(p.grade * Math.cos(d) - p.slope * Math.sin(d)); c.roll = -(p.slope * Math.cos(d) + p.grade * Math.sin(d)); };
    this.place = place; const calm = c => Object.assign(c, { v: 0, vy: 0, kx: 0, kz: 0, slip: 0, steer: 0, squat: 0, out: 0, repair: 0, tossed: false, tumble: 0, flip: 0, whirl: 0, stuntRoll: 0, grounded: true, air: 0, drifting: 0, boosting: false, level: 0, wheelspin: 0, scrape: 0, shield: 0, offroad: false, pendingImpact: null });
    calm(me); place(me, 0, 0, 0.12); Object.assign(me.input, { throttle: 0, brake: 1, steer: 0, boost: false });
    const cops = game.cars.filter(c => c !== me).sort((a, b) => b.health - a.health); this.cops = cops.slice(0, ring.length).map((c, i) => { calm(c); c.health = Math.max(c.health, 62); c.input.brake = 1; return { c, at: ring[i] }; }); for (const c of cops.slice(ring.length)) c.out = 1;
    const cast = [], put = (pose, lat, along, yaw, suit) => { const p = road.pos(f + along / road.ds, lat, {}); cast.push({ pose, suit, x: p.px, y: p.py + 0.035, z: p.pz, yaw: p.yaw + yaw }); }, look = (lat, along) => Math.atan2(-(1.75 - lat) * 1, 0.4 - along); // turn to face the driver
    put('caught', 1.95, 0.5, 0, me.livery?.c[0] || '#c8352b'); const men = wide ? [[2.3, 4, 'aim'], [-1.4, 3.6, 'crouch'], [4.6, 0.7, 'ready'], [2.6, -3.4, 'aim'], [-4.4, 3.4, 'radio']] : [[2.6, 4.2, 'aim'], [2.6, -3.8, 'crouch'], [-1.6, 4, 'radio']];
    for (const [lat, along, pose] of men) put(pose, lat, along, look(lat, along)); this.people.add(arrested(cast)); this.wide = wide; reflective(this.group); game.scene.add(this.group); this.step(0);
  }
  step(dt) {
    this.t += dt; const u = this.t;
    this.cops.forEach(({ c, at: [lat, along, yaw, from] }, i) => { const e = clamp((u - i * 0.07) / 1.05), k = 1 - (1 - e) ** 3, left = (1 - k) * from; this.place(c, lat * lerp(0.82, 1, k), along + left, yaw * lerp(0.25, 1, smooth(0.25, 1, k)) + (Math.abs(yaw) > 2 ? Math.sign(yaw) * (1 - smooth(0.25, 1, k)) * 2.2 : 0)); c.squat = 0; c.spin += Math.abs(left) * dt * 2; c.pitch += (1 - e) * (e > 0.05 ? 0.035 : 0); });
    this.people.visible = u > 1.5;
  }
  /** First low and wide as they slide in, then a slow walk around the scene, always inside the barriers. */
  frame(dt, cp, ct, side) {
    const first = this.t < 1.5, jump = this.first !== first; this.first = first; const { g, base } = this, me = g.me, road = me.road, fx = base.tx, fz = base.tz, rx = base.rx, rz = base.rz, W = road.edgeAt(me.f) - 1;
    if (first) { const u = this.t / 1.5, lat = W * 0.86, along = 9.5 - u * 1.4; cp.set(me.x + rx * lat + fx * along, me.y + 1.5 + u * 0.3, me.z + rz * lat + fz * along); ct.set(me.x, me.y + 0.7, me.z); overRoad(cp, me); return [58, jump]; }
    this.a += dt * 0.085; const a = 0.62 + Math.sin(this.a) * 0.5, R = 12.5; cp.set(me.x + rx * Math.sin(a) * Math.min(R, W * 1.05) + fx * Math.cos(a) * R, me.y + 3.4 + Math.sin(this.a * 0.7) * 0.5, me.z + rz * Math.sin(a) * Math.min(R, W * 1.05) + fz * Math.cos(a) * R); overRoad(cp, me, 2.8);
    ct.set(me.x + rx * 0.9, me.y + 0.9, me.z + rz * 0.9); if (side) { const dx = ct.x - cp.x, dz = ct.z - cp.z, L = Math.hypot(dx, dz); ct.x += dz / L * side; ct.z -= dx / L * side; } return [48, jump];
  }
  dispose() { this.g.scene.remove(this.group); this.group.traverse(o => { o.geometry?.dispose(); if (o.material) o.material.dispose(); }); }
}
