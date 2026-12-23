import test from 'node:test';
import assert from 'node:assert/strict';
import { Driver, PACE, Racer } from '../src/physics.js';
import { Track } from '../src/track.js';
import { COURSES } from '../src/courses.js';
import { CARS } from '../src/car.js';
import { createPickups, collectPickups } from '../src/charges.js';

function rival(t) {
  return new Racer(CARS[1], t, { ai: new Driver(0.93, () => 0.5), grip: PACE[1].grip });
}

function lap(t, seek) {
  const c = rival(t), dt = 1 / 60;
  const list = createPickups(t, t.course.seed);
  let frames = 0, hits = 0;
  while (c.progress < t.N && frames++ < 12000) {
    c.ai.drive(c, [c], dt, 1, seek ? list : []);
    for (let i = 0; i < 2; i++) {
      c.step(dt / 2, true, PACE[1].power);
      collectPickups(list, [c], () => hits++);
    }
  }
  assert.ok(c.progress >= t.N);
  return { hits, time: frames / 60, walls: c.events.filter(e => e[0] === 'wall').length,
    levels: c.events.filter(e => e[0] === 'boost').map(e => e[1]).join('') };
}

for (const course of COURSES) test(course.name, () => {
  const t = new Track(course);
  const base = lap(t, false), seek = lap(t, true);
  assert.ok(seek.hits >= base.hits && seek.hits > 0);
  assert.ok(seek.time <= base.time * 1.02);
  assert.ok(seek.walls <= base.walls);
  assert.match(seek.levels, /12/);
});

test('ignore blocked, depleted or unreachable pickups and stay on line in bends', () => {
  const t = new Track(COURSES[0]), c = rival(t);
  c.v = 50;
  const f = t.vmax.findIndex((v, i) => v > 80 && Math.abs(t.k[i]) < 0.002);
  c.f = f - 50 / t.ds;
  const p = { f, lat: 4, gone: 0 };
  const lane = (cars, bend = 0) => c.ai.pickupLane(c, cars, [p], 0, bend);
  assert.ok(lane([c]) > 0);
  assert.equal(lane([c], 0.02), 0);
  assert.equal(lane([c, { f: c.f, v: 50, r: { lat: 3 } }]), 0);
  p.gone = 10;
  assert.equal(lane([c]), 0);
  p.gone = 0;
  c.f = f - 1;
  assert.equal(lane([c]), 0);
});

test('rivals cannot recharge by waiting and need a fresh tap for blast', () => {
  const c = rival(new Track(COURSES[0]));
  c.boost = 0;
  for (let i = 0; i < 120; i++) c.ai.drive(c, [c], 1 / 60, 1, []);
  assert.equal(c.boost, 0);
  c.v = 40;
  c.boost = 1;
  for (const pressed of [true, true]) c.light(pressed, true, 0, 1 / 60);
  assert.equal(c.level, 1);
  c.light(false, true, 0, 1 / 60);
  c.light(true, true, 0, 1 / 60);
  assert.equal(c.level, 4);
  c.light(false, true, 1, 1 / 60);
  c.light(true, true, 1, 1 / 60);
  assert.equal(c.level, 0);
});

test('releasing drift and tapping boost converts a good slide into a clean exit', () => {
  const c = new Racer(CARS[1], new Track(COURSES[2]));
  Object.assign(c, { v: 44, drifting: 1, driftTime: 1.2, driftScore: 84, slip: 0.45 });
  c.input.boost = true;
  c.step(1 / 120, true);
  assert.equal(c.drifting, 0);
  assert.equal(c.level, 1);
  assert.ok(c.surge > 0 && c.v > 44);
  assert.ok(c.events.some(e => e[0] === 'driftEnd'));
  c.input.boost = false;
  c.input.brake = 1;
  c.step(1 / 120, true);
  assert.equal(c.level, 0);
  c.input.boost = true;
  c.step(1 / 120, true);
  assert.equal(c.level, 0);
});
