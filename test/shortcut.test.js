import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { STEP } from '../server/race.js';
import { bodyRoll, chaseHeight, dashboardView } from '../src/camera.js';
import { CARS } from '../src/car.js';
import { courseById } from '../src/courses.js';
import { Hazards } from '../src/hazards.js';
import { Racer } from '../src/physics.js';
import { Track } from '../src/track.js';

const track = new Track(courseById('dusk'));
const falco = CARS.find(c => c.id === 'falco');

test('chase camera stays with the car through a boosted jump at mobile frame rates', () => {
  for (const fps of [20, 30, 60]) {
    const dt = 1 / fps;
    let height = null;
    for (let i = 0; i <= fps * 2; i++) {
      const t = i * dt, y = Math.max(0, 24 * t - 12 * t * t);
      height = chaseHeight(height, { y, grounded: y === 0 }, dt);
      assert.ok(Math.abs(height - y) < 0.7);
    }
  }
});

test('dashboard stays forward of the roof and level through a barrel roll', () => {
  const c = new Racer(falco, track);
  c.yaw = 0;
  const eye = new Vector3(), focus = new Vector3();
  dashboardView(c, false, eye, focus);
  assert.ok(eye.z > c.z + falco.rf && eye.y > c.y + falco.roofY);
  assert.ok(focus.z > eye.z);
  c.stuntRoll = Math.PI;
  assert.equal(bodyRoll(c, true), 0);
  assert.equal(bodyRoll(c, false), Math.PI);
  const rolled = new Vector3(), target = new Vector3();
  dashboardView(c, false, rolled, target);
  assert.deepEqual(rolled, eye);
  assert.deepEqual(target, focus);
});

test('holding a drift over a shortcut exit leaves room to land with steering help', () => {
  for (const road of track.routes.filter(r => !r.trail)) for (const side of [-1, 1]) {
    const hazards = new Hazards(track), c = new Racer(falco, track);
    const p = road.pos(road.end - 1, side * 3, {});
    c.route = road.id;
    Object.assign(c, { x: p.px, y: p.py, z: p.pz, f: p.f, v: 68, steer: side,
      dir: p.yaw - side * 0.1, yaw: p.yaw - side * 0.55, slip: side * 0.45, drifting: side });
    road.locate(c.x, c.z, c.f, c.r);
    Object.assign(c.input, { throttle: 1, steer: side, drift: true });
    for (let i = 0; i < 120; i++) {
      c.step(STEP, true);
      hazards.step([c], STEP);
      if (!c.route && c.grounded) break;
    }
    assert.equal(c.route, 0);
    assert.ok(c.grounded && c.air > 0.5);
    assert.ok(!c.events.some(([event]) => event === 'wall'), road.name);
    assert.ok(Math.abs(c.r.lat) + falco.hw < track.edge - 1, road.name);
  }
});
