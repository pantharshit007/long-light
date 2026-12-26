import * as THREE from 'three';
import { box, clamp, lerp, merge, paint, smooth } from './util.js';
import { propMat } from './road.js';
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

/* ---------- people ---------- */
const limb = (r, h, c, x, y, z, rx = 0, rz = 0) => { const g = new THREE.CapsuleGeometry(r, h, 3, 8).translate(0, -h / 2, 0); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); return paint(g.translate(x, y, z), c); };
/** A simple standing figure, 1.8 m tall, facing +z. `pose` moves the arms: aim, up or idle. */
function person({ top, legs, skin = '#b98262', hat, pose }) {
  const torso = new THREE.CapsuleGeometry(0.21, 0.36, 4, 10).scale(1.08, 1, 0.72).translate(0, 1.2, 0), head = new THREE.SphereGeometry(0.125, 12, 10).scale(0.92, 1.12, 1).translate(0, 1.66, 0);
  const g = [paint(torso, top), paint(head, skin), box(0.4, 0.09, 0.3, '#15151a', 0, 0.96, 0), limb(0.085, 0.62, legs, -0.12, 0.88, 0, 0, -0.07), limb(0.085, 0.62, legs, 0.12, 0.88, 0, 0, 0.07), box(0.13, 0.1, 0.28, '#101014', -0.17, 0.06, 0.05), box(0.13, 0.1, 0.28, '#101014', 0.17, 0.06, 0.05)];
  if (pose === 'aim') g.push(limb(0.06, 0.5, top, -0.25, 1.42, 0.02, -1.5, 0.36), limb(0.06, 0.5, top, 0.25, 1.42, 0.02, -1.5, -0.36), box(0.05, 0.12, 0.2, '#18181c', 0, 1.44, 0.62));
  else if (pose === 'up') g.push(limb(0.06, 0.26, top, -0.27, 1.42, 0, 0, -1.75), limb(0.06, 0.26, top, 0.27, 1.42, 0, 0, 1.75), limb(0.052, 0.27, top, -0.53, 1.49, 0, 0, 3.0), limb(0.052, 0.27, top, 0.53, 1.49, 0, 0, -3.0), paint(new THREE.SphereGeometry(0.06, 8, 6).translate(-0.57, 1.82, 0), skin), paint(new THREE.SphereGeometry(0.06, 8, 6).translate(0.57, 1.82, 0), skin));
  else g.push(limb(0.06, 0.5, top, -0.27, 1.42, 0, 0.1, -0.16), limb(0.06, 0.5, top, 0.27, 1.42, 0, -0.35, 0.16));
  if (hat === 'cap') g.push(paint(new THREE.CylinderGeometry(0.17, 0.13, 0.09, 14).translate(0, 1.79, 0), '#10131d'), box(0.2, 0.025, 0.12, '#08090d', 0, 1.755, 0.14), box(0.05, 0.05, 0.02, '#e9c65a', 0, 1.8, 0.155), box(0.07, 0.07, 0.02, '#e9c65a', 0.09, 1.34, 0.165));
  if (hat === 'helmet') g.push(paint(new THREE.SphereGeometry(0.17, 14, 12).translate(0, 1.68, 0), '#f3efe6'), box(0.25, 0.09, 0.1, '#1a2230', 0, 1.68, 0.12));
  return merge(g);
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
    const paint0 = me.livery?.c[0] || '#c8352b', mat = propMat(), put = (o, lat, along, yaw) => { const p = road.pos(f + along / road.ds, lat, {}), m = new THREE.Mesh(person(o), mat); m.position.set(p.px, p.py, p.pz); m.rotation.y = p.yaw + yaw; m.castShadow = m.receiveShadow = true; this.people.add(m); };
    const cop = pose => ({ top: '#1c2742', legs: '#141a2b', hat: 'cap', pose }), look = (lat, along) => Math.atan2(-(1.75 - lat) * 1, 0.4 - along); // turn to face the driver
    put({ top: paint0, legs: paint0, hat: 'helmet', pose: 'up' }, 1.95, 0.5, 0); const men = wide ? [[2.3, 4, 'aim'], [-1.4, 3.6, 'aim'], [4.6, 0.7, 'idle'], [2.6, -3.4, 'aim'], [-4.4, 3.4, 'idle']] : [[2.6, 4.2, 'aim'], [2.6, -3.8, 'aim'], [-1.6, 4, 'idle']];
    for (const [lat, along, pose] of men) put(cop(pose), lat, along, look(lat, along)); this.wide = wide; reflective(this.group); game.scene.add(this.group); this.step(0);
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
