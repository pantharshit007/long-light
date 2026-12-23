import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_COURSES, COURSES, courseById } from '../src/courses.js';
import { Driver, PACE, Racer } from '../src/physics.js';
import { Track } from '../src/track.js';
import { CARS } from '../src/car.js';

test('extra circuits are selectable without changing the four-stop tour', () => {
  assert.deepEqual(COURSES.map(c => c.id), ['dawn', 'noon', 'dusk', 'night']);
  assert.equal(ALL_COURSES.length, 6);
  for (const c of ALL_COURSES) assert.equal(courseById(c.id), c);
});

for (const course of ALL_COURSES.slice(COURSES.length)) test(course.name, () => {
  assert.ok(COURSES.includes(courseById(course.base)));
  const t = new Track(course);
  assert.ok(Math.max(...t.k.map(Math.abs)) < 0.027);
  assert.ok(Math.max(...t.grade.map(Math.abs)) < 0.17);
  // Non-adjacent stretches must have room for both shoulders and barriers.
  const gap = Math.ceil(50 / t.ds);
  for (let i = 0; i < t.N; i += 4) {
    for (let j = i + gap; j <= Math.min(t.N - 1, i + t.N - gap); j += 4) {
      assert.ok((t.x[i] - t.x[j]) ** 2 + (t.z[i] - t.z[j]) ** 2 > (2 * t.edge + 10) ** 2);
    }
  }
  const car = new Racer(CARS[1], t, { ai: new Driver(0.93, () => 0.5), grip: PACE[1].grip });
  for (let frame = 0; frame < 7200 && car.progress < t.N; frame++) {
    car.ai.drive(car, [car], 1 / 60, 1, []);
    for (let i = 0; i < 2; i++) car.step(1 / 120, true, PACE[1].power);
  }
  assert.ok(car.progress >= t.N);
  assert.equal(car.events.filter(e => e[0] === 'wall').length, 0);
});
