import test from 'node:test';
import assert from 'node:assert/strict';
import { Hazards } from '../src/hazards.js';
import { Racer } from '../src/physics.js';
import { Track } from '../src/track.js';
import { ALL_COURSES as COURSES } from '../src/courses.js';
import { CARS } from '../src/car.js';
import { layPickups } from '../src/charges.js';

const track = new Track(COURSES[0]), dt = 1 / 120;
function approach(p, offset = 0) {
  const c = new Racer(CARS[0], track);
  c.reset(p.f, p.lat + offset);
  c.v = 55;
  c.boost = 0;
  return c;
}

test('every course has repeatable hazards clear of pickups and the racing line', () => {
  for (const course of COURSES) {
    const t = new Track(course), h = new Hazards(t), pickups = layPickups(t, course.seed);
    assert.deepEqual(h.items, new Hazards(t).items);
    for (const kind of ['ramp', 'barrel']) assert.ok(h.items.some(p => p.kind === kind));
    for (const p of h.items) {
      assert.ok(Math.abs(t.line[p.f] - p.lat) > 2);
      assert.ok(pickups.every(q => Math.abs(p.f - q.f) * t.ds > 40));
      if (p.kind !== 'ramp') continue;
      for (const speed of [38, 55, 72]) {
        const c = new Racer(CARS[0], t);
        c.reset(p.f, p.lat);
        c.v = speed;
        c.input.throttle = 1;
        h.step([c], dt);
        for (let i = 0; i < 250 && !c.grounded; i++) {
          c.step(dt, true);
          h.step([c], dt);
        }
        assert.ok(c.events.some(([name]) => name === 'stunt'));
        assert.ok(c.health === 100 && Math.abs(c.r.lat) < t.W);
      }
    }
  }
});

test('a ramp spins the car and awards boost once on touchdown', () => {
  const h = new Hazards(track), p = h.items.find(p => p.kind === 'ramp'), c = approach(p);
  h.step([c], dt);
  assert.equal(c.grounded, false);
  let roll = 0;
  for (let i = 0; i < 240; i++) {
    c.step(dt, true);
    h.step([c], dt);
    roll = Math.max(roll, Math.abs(c.stuntRoll));
  }
  assert.ok(roll > 6);
  assert.equal(c.stuntRoll, 0);
  assert.ok(c.boost >= 0.25);
  assert.equal(c.events.filter(([name]) => name === 'stunt').length, 1);
});

test('nearest unprotected driver breaks the barrel once until respawn', () => {
  const h = new Hazards(track), p = h.items.find(p => p.kind === 'barrel');
  const cars = [approach(p), approach(p, 1), approach(p, 0.3)];
  cars[0].shield = 1;
  let severity;
  cars[2].damage = x => { severity = x; };
  h.step(cars, dt);
  h.step(cars, dt);
  assert.ok(severity > 0 && severity <= 1);
  assert.deepEqual(cars.map(c => c.v), [55, 55, 55 * 0.84]);
  assert.deepEqual(cars[2].events, [['smash', h.items.indexOf(p)]]);
  h.step([], 12);
  assert.equal(p.gone, 0);
});
