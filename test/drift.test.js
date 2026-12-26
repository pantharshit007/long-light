import test from 'node:test';
import assert from 'node:assert/strict';
import { Race, STEP } from '../server/race.js';
import { Racer } from '../src/physics.js';
import { CARS } from '../src/car.js';
import { ALL_COURSES, courseById } from '../src/courses.js';
import { reversed } from '../src/day.js';
import { Track } from '../src/track.js';
import { Hazards } from '../src/hazards.js';
import { snapshot } from '../src/net.js';

const road = new Track(courseById('dusk'));
const bend = road.k.findIndex((k, i) => i > 100 && k < -0.009);
function start(at = bend) {
  const c = new Racer(CARS[0], road);
  c.reset(at, 0);
  c.v = 48;
  c.input.throttle = 1;
  return c;
}
function drive(c, seconds, input) {
  Object.assign(c.input, input);
  for (let i = 0; i < Math.round(seconds / STEP); i++) c.step(STEP, true);
}
test('a short tap can lead the wheel, and a neutral thumb can regrip', () => {
  const c = start();
  drive(c, 0.08, { brakeTap: true });
  drive(c, 0.7, { steer: -1 });
  assert.equal(c.drifting, -1);
  assert.ok(c.slip < -0.5 && c.driftDistance > 28 && c.boost > 0.5);
  drive(c, 0.22, { steer: 0 });
  drive(c, 0.2, { steer: -0.5 });
  assert.equal(c.events.filter(e => e[0] === 'drift').length, 1);
  drive(c, 0.6, { steer: 0 });
  assert.equal(c.drifting, 0);
  assert.ok(Math.abs(c.slip) < 0.1 && c.surge > 0);
  assert.deepEqual(c.events.filter(e => e[0] === 'driftEnd'), [['driftEnd', c.driftDistance, c.driftTime]]);
});
test('an expired tap, straight braking and reversing cannot start a slide', () => {
  const c = start(0);
  drive(c, 0.24, { brakeTap: true });
  drive(c, 0.1, { steer: 1 });
  drive(c, 1.8, { steer: 0, brake: 1, drift: true });
  assert.ok(c.v < 0);
  drive(c, 0.1, { steer: 1 });
  assert.equal(c.driftDistance, 0);
  assert.equal(c.drifting, 0);
});
test('countersteer catches a slide, holding the pedal links it into the next turn', () => {
  for (const held of [true, false]) {
    const c = start();
    drive(c, 0.55, { brakeTap: true, steer: -1 });
    drive(c, 0.4, { steer: 1, drift: held, brake: +held });
    assert.equal(c.drifting, +held);
    assert.equal(c.surge > 0, !held);
    if (held) assert.ok(c.slip > 0 && c.driftTime > 0.9);
  }
});
test('straight roads cannot hold a tap drift indefinitely', () => {
  const c = start(0);
  drive(c, 1.1, { brakeTap: true, steer: 1 });
  assert.equal(c.drifting, 0);
});
test('a wall, loss of contact or recovery cancels the exit reward', () => {
  for (const cause of ['wall', 'air', 'recover']) {
    const c = start();
    drive(c, 0.65, { steer: -1, brakeTap: true });
    assert.ok(c.driftDistance > 20);
    if (cause === 'wall') { c.kx = -80 * c.r.rx; c.kz = -80 * c.r.rz; }
    if (cause === 'air') c.grounded = false;
    if (cause === 'recover') c.recover();
    drive(c, 0.55, { steer: 0 });
    assert.equal(c.drifting, 0);
    assert.equal(c.surge, 0);
    assert.ok(!c.events.some(e => e[0] === 'driftEnd'));
  }
});
test('LAN preserves a tap across packets and reports the same distance on a boost exit', () => {
  const race = new Race({ course: 'dusk', laps: 1, players: [{ id: 1, car: 0, help: true }] });
  race.time = 0;
  const c = race.cars[0];
  c.reset(bend, 0);
  c.v = 48;
  race.input(1, { brakeTap: true });
  race.input(1, { throttle: 1, steer: -1 });
  for (let i = 0; i < 65; i++) race.step();
  const mid = snapshot(c);
  assert.equal(mid.drifting, -1);
  assert.ok(mid.driftDistance > 20);
  race.input(1, { throttle: 1, boostPresses: 1 });
  race.step();
  const end = snapshot(c);
  assert.equal(end.drifting, 0);
  assert.equal(end.driftDistance, mid.driftDistance);
  assert.ok(end.surge > 0 && end.level === 1);
});
test('both tunnel approaches stay clear of ramps, forks and jumps in either direction', () => {
  for (const course of ALL_COURSES.filter(c => c.tunnel)) {
    for (const layout of [course, reversed(course)]) {
      const t = new Track(layout);
      const start = t.gallery.indexOf(1), end = t.gallery.lastIndexOf(1);
      assert.ok(start > 0 && (end - start) * t.ds > 100);
      for (const r of t.routes) assert.ok(r.end < start || r.start > end);
      for (const [u] of layout.jumps) assert.ok(u < t.u[start] || u > t.u[end]);
      for (const p of new Hazards(t).items) if (p.kind === 'ramp') assert.ok(p.f + 55 < start || p.f > end);
    }
  }
});
