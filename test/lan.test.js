import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { createHost } from '../server/server.js';
import { Race } from '../server/race.js';
import { collectPickups, SMALL } from '../src/charges.js';
import { cleanPasses } from '../src/race.js';

const makeRace = () => new Race({ course: 'dusk', laps: 1,
  players: [{ id: 1, name: 'Mira', car: 0 }, { id: 2, name: 'Max', car: 2 }] });

test('pickups are contested, wrap the timing line and skip full tanks', () => {
  const race = makeRace(), [a, b] = race.cars;
  const p = { ...race.pickups[0], f: 0, lat: 0, big: false, y: race.track.y[0] };
  a.reset(-1, 0); b.reset(-0.4, 0);
  const taken = [];
  for (let i = 0; i < 2; i++) collectPickups([p], [a, b], c => taken.push(c.id));
  assert.deepEqual(taken, [2]);
  assert.equal(b.boost, 0.5 + SMALL);
  assert.equal(p.gone, 1.5);
  p.gone = 0; p.big = true; b.boost = 1;
  collectPickups([p], [a, b], c => taken.push(c.id));
  assert.deepEqual(taken, [2, 1]);
  assert.equal(a.boost, 1);
});

test('clean passes earn one bonus, a collision locks it out', () => {
  const { cars } = makeRace(), [a, b] = cars;
  a.reset(10, -1.5); b.reset(11, 1.5);
  a.v = 50; b.v = 35;
  a.progress = 12;
  cleanPasses(cars, 1 / 60);
  assert.equal(a.boost, 0.66);
  b.v = 65; b.progress = 13; b.hit = 0.4;
  cleanPasses(cars, 1 / 60);
  assert.equal(b.boost, 0.5);
});

test('server handles launch timing, tap buffering, finishing and the cutoff', () => {
  const race = makeRace(), [a, b] = race.cars;
  while (race.time < -0.3) race.step();
  race.input(1, { throttle: 1, x: 9999, done: 0 });
  race.input(2, { throttle: 100, steer: -10 });
  assert.equal(b.input.steer, -1);
  while (race.time < 0.2) race.step();
  assert.ok(a.v > 2 && a.launch > 0);
  assert.equal(a.done, undefined);
  a.boost = 1;
  for (const boost of [true, false, true]) race.input(1, { throttle: 1, boost });
  for (let i = 0; i < 4; i++) race.step();
  assert.equal(a.level, 4);
  a.reset(race.finish - 0.02, 0);
  a.v = 60;
  race.step();
  assert.ok(a.done > 0 && !race.over);
  assert.equal(race.results()[0].id, 1);
  while (race.time <= 31) race.step();
  assert.equal(race.over, true);
  assert.equal(race.results()[1].done, undefined);
});

test('two sockets join, ready, load, see the same race, leave and rematch', { timeout: 12000 }, async t => {
  const server = createHost('game');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  const clients = [];
  t.after(() => { for (const s of clients) s.terminate(); server.close(); });
  async function client() {
    const ws = new WebSocket('ws://' + host + '/race', { origin: 'http://' + host });
    clients.push(ws);
    const messages = [];
    ws.on('message', data => messages.push(JSON.parse(data)));
    await once(ws, 'open');
    return {
      send(type, data) { ws.send(JSON.stringify({ type, ...data })); },
      async read(type) {
        while (!messages.some(m => m.type === type)) await once(ws, 'message');
        return messages.splice(0, messages.findIndex(m => m.type === type) + 1).at(-1);
      },
      close() { ws.close(); },
    };
  }
  const a = await client(), b = await client();
  a.send('create', { name: 'Mira' });
  const { code } = await a.read('room');
  b.send('join', { name: 'Max', code });
  const room = await a.read('room');
  assert.equal(room.players.length, 2);
  assert.notEqual(...room.players.map(p => p.paint));
  b.send('setup', { course: 'night', laps: 3 });
  a.send('start');
  assert.match((await a.read('error')).text, /ready/);
  b.send('ready');
  assert.equal((await a.read('room')).course, 'dusk');
  a.send('start');
  await Promise.all([a.read('load'), b.read('load')]);
  a.send('loaded'); b.send('loaded');
  assert.deepEqual(await a.read('frame'), await b.read('frame'));
  b.close();
  await a.read('results');
  assert.equal((await a.read('room')).players.length, 1);
  const c = await client();
  c.send('join', { name: 'Nova', code });
  await a.read('room');
  c.send('ready');
  await a.read('room');
  a.send('start');
  await Promise.all([a.read('load'), c.read('load')]);
  a.close();
  assert.equal((await c.read('room')).players[0].name, 'Nova');
});

test('LAN preserves boost on release and expires stale input', () => {
  const race = makeRace(), [c] = race.cars;
  race.time = 1;
  c.v = 40;
  race.input(c.id, { boost: true });
  for (let i = 0; i < 12; i++) race.step();
  assert.equal(c.level, 1);
  const remaining = c.boost;
  race.input(c.id, { boost: false });
  race.step();
  assert.equal(c.level, 1);
  assert.ok(c.boost < remaining);
  race.input(c.id, { boost: true });
  race.step();
  assert.equal(c.level, 3);
  for (let i = 0; i < 80; i++) race.step();
  assert.equal(c.boosting, false);
});

test('host owns the repair clock, ignores manual recovery and shares barrel state', () => {
  const race = makeRace(), [c] = race.cars;
  race.time = 1;
  const p = race.hazards.items.find(i => i.kind === 'barrel');
  c.reset(p.f, p.lat);
  c.v = 70;
  c.health = 1;
  race.step();
  const frame = race.frame();
  assert.equal(frame.cars[0].repair, 3);
  assert.equal(frame.cars[0].health, 0);
  assert.ok(frame.broken[race.hazards.items.indexOf(p)]);
  race.input(c.id, { type: 'recover' });
  for (let i = 0; i < 359; i++) race.step();
  assert.equal(c.v, 0);
  assert.equal(c.health, 0);
  race.step();
  assert.equal(c.health, 100);
  assert.ok(c.shield > 0 && race.time >= 4);
});
