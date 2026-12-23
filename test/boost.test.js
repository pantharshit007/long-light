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

test('holding consumes fuel and release saves the remaining charge', () => {
  const c = car();
  assert.equal(c.boost, 0.5);
  c.input.boost = true;
  for (let i = 0; i < 60; i++) c.step(dt, true);
  assert.ok(Math.abs(c.boost - 0.415) < 0.0001);
  assert.equal(c.level, 1);
  c.input.boost = false;
  const remaining = c.boost;
  for (let i = 0; i < 60; i++) {
    c.step(dt, true);
    assert.equal(c.boosting, false);
    assert.equal(c.boost, remaining);
  }
  c.input.boost = true;
  c.step(dt, true);
  assert.equal(c.level, 1);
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
    assert.equal(c.level, 0);
    assert.deepEqual(c.mark, mark);
    c.light(true, true, 0, dt);
    assert.equal(c.level, 2);
    c.light(false, true, 0, dt);
    assert.equal(c.level, 0);
    assert.equal(c.mark, null);
  }
});

test('sub-frame taps can prime a blast but cannot power an unheld car', () => {
  const c = car();
  c.boost = 1;
  c.input.boostPresses = 1;
  c.step(dt, true);
  assert.equal(c.level, 0);
  assert.equal(c.boost, 1);
  c.input.boost = true;
  c.step(dt, true);
  assert.equal(c.level, 4);
  c.input.boost = false;
  c.step(dt, true);
  assert.equal(c.boosting, false);
});
