import { Hazards } from '../src/hazards.js';
import { Traffic } from '../src/traffic.js';
import { Track } from '../src/track.js';
import { courseById } from '../src/courses.js';
import { Surface } from '../src/surface.js';
import { courseFor, makeDay } from '../src/day.js';
import { CARS } from '../src/car.js';
import { Racer, collide, slipstream } from '../src/physics.js';
import { createPickups, collectPickups } from '../src/charges.js';
import { cleanPasses, launch } from '../src/race.js';
import { snapshot } from '../src/net.js';
import { clamp } from '../src/util.js';

const tracks = new Map(); // geometry only, shared between rooms. What lies on the road belongs to each race.
function trackFor(id, day) {
  const course = courseFor(courseById(id), day), key = id + (day.reverse ? '|r' : '|f');
  if (!tracks.has(key)) tracks.set(key, new Track({ ...course, day: null }));
  const track = Object.assign(Object.create(tracks.get(key)), { course });
  track.surface = new Surface(track, day);
  return track;
}
const number = n => Number.isFinite(n) ? n : 0;
export const STEP = 1 / 120;

// Only inputs cross from clients to the host. All cars run on the same clock.
export class Race {
  constructor({ course, laps, players, seed = 0, traffic = 0 }) {
    const track = this.track = trackFor(course, makeDay(seed, courseById(course)));
    this.hazards = new Hazards(track);
    this.traffic = track.traffic = traffic ? new Traffic(track, this.hazards, traffic) : null;
    this.pickups = createPickups(track, track.course.seed);
    this.finish = laps * track.N;
    this.time = -3.8;
    this.deadline = 300 * laps;
    this.cars = players.map(({ id, name, car, help }, i) => {
      const c = new Racer(CARS[car], track, { name });
      c.id = id;
      c.help = help;
      c.reset(-(9 + Math.floor(i / 2) * 9) / track.ds, (i % 2 ? 1 : -1) * track.W * 0.42);
      c.lastInput = this.time;
      return c;
    });
  }
  input(id, data) {
    const c = this.cars.find(c => c.id === id);
    if (!c || c.done != null) return;
    const input = c.input;
    if (data.type === 'recover') {
      if (this.time >= 0 && this.time >= (c.nextRecovery || 0)) { c.recover(); c.nextRecovery = this.time + 1; }
      return;
    }
    c.lastInput = this.time;
    if (this.time < 0 && input.throttle <= 0.5 && data.throttle > 0.5) c.revT = this.time;
    input.throttle = clamp(number(data.throttle));
    input.brake = clamp(number(data.brake));
    input.steer = clamp(number(data.steer), -1, 1);
    if (this.time >= 0 && data.brakeTap === true) input.brakeTap = true;
    input.drift = data.drift === true;
    input.direct = data.direct === true;
    const down = data.boost === true;
    const presses = data.boostPresses === 2 ? 2 : data.boostPresses === 1 || (down && !input.boost) ? 1 : 0;
    if (this.time >= 0) input.boostPresses = Math.min(2, (input.boostPresses || 0) + presses);
    input.boost = down;
  }
  step() {
    const prev = this.time;
    this.time += STEP;
    if (this.time < 0) return;
    this.track.surface.age(this.time);
    // Coast beyond the finish, out of contact with cars still racing. A wreck that slid over the line is repaired first.
    for (const c of this.cars) if (c.done != null && (c.v > 0 || c.repair > 0)) c.step(STEP, false);
    const active = this.cars.filter(c => c.done == null && !c.left);
    for (const c of active) {
      c.was = c.progress;
      if (this.time - c.lastInput > 0.6) {
        c.level = 0;
        Object.assign(c.input, { throttle: 0, brake: 0, steer: 0, drift: false, brakeTap: false, boost: false, boostPresses: 0 });
      }
      if (prev < 0 && c.revT >= -0.5 && c.input.throttle > 0.5) launch(c);
      c.step(STEP, true);
    }
    this.hazards.step(active, STEP);
    collide(active, (a, b, k) => {
      a.passLock = b.passLock = 1;
      for (const c of [a, b]) c.events.push(['hit', k]);
    });
    this.traffic?.step(active, STEP);
    slipstream(active, STEP);
    cleanPasses(active, STEP);
    for (const p of this.pickups) p.gone = Math.max(0, p.gone - STEP);
    collectPickups(this.pickups, active, (c, p) => c.events.push(['can', p.id]));
    for (const c of active) {
      if (c.progress < this.finish) continue;
      // How far into this step the car crossed. A sliding wreck has no speed of its own, so go by the ground it covered.
      c.done = this.time - STEP * Math.min(1, (c.progress - this.finish) / Math.max(1e-6, c.progress - c.was));
      this.deadline = Math.min(this.deadline, this.time + 30);
    }
  }
  get over() {
    return this.time >= this.deadline || this.cars.every(c => c.done != null || c.left);
  }
  frame() {
    return { type: 'frame', time: this.time, remaining: this.deadline - this.time,
      cars: this.cars.map(c => ({ ...snapshot(c), left: !!c.left })),
      broken: this.hazards.items.map(p => p.gone > 0),
      gone: this.pickups.map(p => Math.ceil(p.gone * 10) / 10), traffic: this.traffic?.frame() };
  }
  results() {
    return [...this.cars].sort((a, b) => (a.done ?? Infinity) - (b.done ?? Infinity) || b.progress - a.progress)
      .map(({ id, name, done }) => ({ id, name, done }));
  }
}
