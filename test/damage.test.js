import test from 'node:test';
import assert from 'node:assert/strict';
import { Racer, collide } from '../src/physics.js';
import { CARS } from '../src/car.js';
import { Track } from '../src/track.js';
import { courseById } from '../src/courses.js';
import { elimination } from '../src/race.js';

const track = new Track(courseById('sol')), dt = 1 / 120;
const car = () => new Racer(CARS[0], track);
const advance = (c, n) => { for (let i = 0; i < n; i++) c.step(dt, true); };

test('light rubs do no damage and one collision only costs its strongest hit', () => {
  const c = car();
  c.damage(0.1);
  assert.equal(c.health, 100);
  c.damage(0.5);
  const light = c.health;
  assert.ok(light < 100);
  c.damage(1);
  for (let i = 0; i < 30; i++) { c.damage(0.8); advance(c, 1); }
  assert.ok(c.health < light);
  assert.equal(c.health, 64);
  advance(c, 30);
  c.damage(1);
  assert.equal(c.health, 28);
});

test('hard wall contacts and rear impacts cost health, repairing cars are intangible', () => {
  const a = car(), b = car();
  a.reset(0, track.edge - a.spec.hw - 0.06);
  a.v = 50;
  a.dir -= 0.8;
  advance(a, 1);
  assert.ok(a.health < 100);
  a.reset(0, 0);
  b.reset(2 / track.ds, 0);
  a.v = 50;
  b.v = 10;
  b.health = 5;
  collide([a, b], () => {});
  assert.ok(a.health < 100);
  assert.equal(b.repair, 3);
  a.reset(b.f, 0);
  a.v = 60;
  collide([a, b], () => assert.fail('hit a repairing car'));
  assert.equal(a.health, 100);
});

test('repair freezes progress for three seconds, clears boost and protects the restart', () => {
  const c = car();
  c.reset(20, 6);
  c.v = 40;
  c.input.throttle = 1;
  c.input.boost = true;
  advance(c, 1);
  assert.ok(c.boosting);
  c.health = 5;
  c.damage(0.9);
  const start = [c.progress, c.x, c.z, c.boost];
  c.recover();
  c.input.boostPresses = 2;
  advance(c, 359);
  assert.equal(c.health, 0);
  assert.equal(c.v, 0);
  assert.deepEqual([c.progress, c.x, c.z, c.boost], start);
  advance(c, 1);
  assert.equal(c.health, 100);
  assert.equal(c.repair, 0);
  assert.equal(c.progress, start[0]);
  assert.ok(Math.abs(c.r.lat) <= 3.01);
  c.damage(1);
  assert.equal(c.health, 100);
  advance(c, 181);
  assert.equal(c.level, 0);
  c.damage(1);
  assert.equal(c.health, 64);
});

test('elimination ranks across the lap line and removes exactly one car per cut', () => {
  const cars = [car(), car(), car()];
  cars.forEach((c, i) => { c.progress = track.N + i - 1; });
  assert.equal(elimination(cars, 19.99).cut, undefined);
  const result = elimination(cars, 20);
  assert.equal(result.cut, cars[0]);
  assert.equal(cars[0].out, 3);
  assert.equal(result.next, 40);
  assert.equal(elimination(cars, 20.1).cut, undefined);
  cars[1].progress += 2;
  assert.deepEqual(elimination(cars, 40).active, [cars[1]]);
  assert.equal(cars[2].out, 2);
});
