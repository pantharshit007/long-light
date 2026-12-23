import test from 'node:test';
import assert from 'node:assert/strict';
import { Racer } from '../src/physics.js';
import { CARS } from '../src/car.js';
import { COURSES } from '../src/courses.js';
import { Track } from '../src/track.js';

const track = new Track(COURSES[2]), dt = 1 / 120;
function car() {
  const c = new Racer(CARS[1], track);
  c.v = 40;
  return c;
}

test('one tap burns until braking, and holding cannot trigger a second press', () => {
  const c = car();
  assert.equal(c.boost, 0.5);
  c.input.boost = true;
  for (let i = 0; i < 60; i++) c.step(dt, true);
  assert.ok(Math.abs(c.boost - 0.415) < 0.0001);
  assert.equal(c.level, 1);
  c.input.boost = false;
  for (let i = 0; i < 60; i++) c.step(dt, true);
  assert.ok(Math.abs(c.boost - 0.33) < 0.0001);
  assert.equal(c.level, 1);
  c.input.brake = 1;
  const remaining = c.boost;
  c.step(dt, true);
  assert.equal(c.level, 0);
  assert.equal(c.boost, remaining);
});

test('perfect boost uses the same whole quarter as the visible target', () => {
  for (const [start, mark] of [[0.25, null], [0.35, [0, 0.25]], [0.5, [0, 0.25]], [0.68, [0.25, 0.5]], [1, [0.5, 0.75]]]) {
    const c = car();
    c.boost = start;
    c.light(true, true, 0, dt);
    assert.deepEqual(c.mark, mark);
    if (!mark) continue;
    c.boost = mark[1] + 0.001;
    assert.equal(c.perfect, false);
    c.boost = mark[1];
    assert.equal(c.perfect, true);
    c.light(false, true, 0, dt);
    assert.equal(c.level, 1);
    assert.deepEqual(c.mark, mark);
    c.light(true, true, 0, dt);
    assert.equal(c.level, 2);
    c.light(false, true, 0, dt);
    assert.equal(c.level, 2);
    assert.equal(c.mark, null);
  }
});

test('sub-frame taps start boost and can trigger a full blast', () => {
  const c = car();
  c.boost = 1;
  c.input.boostPresses = 1;
  c.step(dt, true);
  assert.equal(c.level, 1);
  assert.ok(c.boost < 1);
  c.input.boost = true;
  c.step(dt, true);
  assert.equal(c.level, 4);
  c.input.boost = false;
  c.step(dt, true);
  assert.equal(c.boosting, true);
  c.boost = 0.001;
  c.step(dt, true);
  c.step(dt, true);
  assert.equal(c.boosting, false);
  assert.equal(c.boost, 0);
});

test('a second tap well after release activates perfect boost in the target block', () => {
  const c = car();
  c.input.boostPresses = 1;
  for (let i = 0; i < 180; i++) c.step(dt, true);
  assert.equal(c.perfect, true);
  c.input.boostPresses = 1;
  c.step(dt, true);
  assert.equal(c.level, 2);
});
