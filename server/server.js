import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { WebSocketServer, WebSocket } from 'ws';
import { Race, STEP } from './race.js';
import { CARS, LIVERIES } from '../src/car.js';
import { courseById } from '../src/courses.js';
import { validSeed } from '../src/day.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('');
const index = (i, list) => Number.isInteger(i) && list[i] ? i : 0;
export const addresses = () => Object.values(networkInterfaces()).flat()
  .filter(n => n.family === 'IPv4' && !n.internal).map(n => n.address);

/** `sounds` holds the recordings by file name, see pack.js. */
export function createHost(html, sounds = {}) {
  const rooms = new Map();
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0], name = path.startsWith('/sound/') && path.slice(7);
    if (req.method === 'GET' && name && Object.hasOwn(sounds, name)) {
      res.writeHead(200, { 'Content-Type': name.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg', 'Content-Length': sounds[name].length, 'Cache-Control': 'max-age=600' });
      return res.end(sounds[name]);
    }
    if (req.method !== 'GET' || path !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
  });
  const sockets = new WebSocketServer({ server, path: '/race', maxPayload: 1024,
    verifyClient: ({ origin, req }) => origin === 'http://' + req.headers.host });
  let nextId = 1;
  function send(p, data) {
    if (p.socket.readyState === WebSocket.OPEN) p.socket.send(JSON.stringify(data));
  }
  function broadcast(room, data) { for (const p of room.players) send(p, data); }
  function lobby(room) {
    room.phase = 'lobby';
    room.race = null;
    broadcast(room, { type: 'room', code: room.code, course: room.course, laps: room.laps, seed: room.seed, traffic: room.traffic,
      players: room.players.map(({ id, name, car, paint, ready }) => ({ id, name, car, paint, ready })) });
  }
  function reset(room, text) {
    for (const p of room.players) p.ready = false;
    lobby(room);
    if (text) broadcast(room, { type: 'error', text });
  }
  function finish(room) {
    broadcast(room, { type: 'results', walkover: room.players.length === 1 && !room.race.over, rows: room.race.results() });
    reset(room);
  }
  function remove(p) {
    const room = p.room;
    if (!room) return;
    p.room = null;
    room.players.splice(room.players.indexOf(p), 1);
    if (!room.players.length) { rooms.delete(room.code); return; }
    if (room.phase === 'loading') return reset(room, 'A driver left during loading. Ready up again.');
    if (room.phase === 'running') {
      room.race.cars.find(c => c.id === p.id).left = true;
      if (room.players.length < 2 || room.race.over) finish(room);
    } else lobby(room);
  }
  function message(p, m) {
    const error = text => send(p, { type: 'error', text });
    if (!p.room) {
      if (!['create', 'join'].includes(m.type)) return;
      const name = typeof m.name === 'string' && m.name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 14);
      if (!name) return error('Enter a driver name.');
      let room;
      if (m.type === 'create') {
        let key;
        do { key = code(); } while (rooms.has(key));
        room = { code: key, players: [], course: 'dusk', laps: 1, seed: 0, traffic: index(m.traffic ?? 1, [1, 1, 1]), phase: 'lobby' };
        rooms.set(key, room);
      } else {
        room = rooms.get(m.code);
        if (!room) return error('Room not found. Check the code and host address.');
        if (room.phase !== 'lobby') return error('That race has started. Join after the finish.');
        if (room.players.length >= 8) return error('All eight grid spots are taken.');
        if (room.players.some(o => o.name.toLowerCase() === name.toLowerCase())) return error('That name is taken. Pick another.');
      }
      let paint = index(m.paint, LIVERIES);
      if (room.players.some(o => o.paint === paint)) paint = LIVERIES.findIndex((l, i) => !l.suns && !room.players.some(o => o.paint === i)); // eight paints are open to all, one per grid spot
      Object.assign(p, { room, name, ready: false, car: index(m.car, CARS), paint, help: m.help !== false });
      room.players.push(p);
      send(p, { type: 'joined', id: p.id, addresses: addresses(), port: server.address().port });
      return lobby(room);
    }
    const room = p.room, host = room.players[0] === p;
    if (room.phase === 'running') {
      if (m.type === 'input' || m.type === 'recover') room.race.input(p.id, m);
      return;
    }
    if (room.phase === 'loading') {
      if (m.type !== 'loaded') return;
      p.loaded = true;
      if (room.players.every(o => o.loaded)) {
        room.phase = 'running';
        room.clock = performance.now();
        room.steps = 0;
        broadcast(room, room.race.frame());
      }
      return;
    }
    if (m.type === 'setup' && host && courseById(m.course) && [1, 2, 3].includes(m.laps) && validSeed(m.seed ?? 0) && [0, 1, 2].includes(m.traffic ?? 0)) {
      Object.assign(room, { course: m.course, laps: m.laps, seed: m.seed ?? 0, traffic: m.traffic ?? 0 });
      return reset(room);
    }
    if (m.type === 'car') {
      p.car = index(m.car, CARS);
      if (Number.isInteger(m.paint) && LIVERIES[m.paint] && !room.players.some(o => o.paint === m.paint)) p.paint = m.paint;
      p.ready = false;
    } else if (m.type === 'ready' && !host) p.ready = !p.ready;
    else if (m.type === 'start' && host) {
      if (room.players.length < 2 || !room.players.slice(1).every(o => o.ready)) return error('Wait for everyone to ready up.');
      room.phase = 'loading';
      for (const o of room.players) o.loaded = false;
      room.race = new Race(room);
      room.expires = performance.now() + 90000;
      return broadcast(room, { type: 'load' });
    } else return;
    lobby(room);
  }
  sockets.on('connection', socket => {
    const p = { id: nextId++, socket };
    socket.on('error', () => socket.terminate());
    socket.on('close', () => remove(p));
    socket.on('pong', () => { socket.waiting = false; });
    socket.on('message', (raw, binary) => {
      if (binary) return;
      let m;
      try { m = JSON.parse(raw.toString()); } catch { return; }
      if (m && typeof m === 'object') message(p, m);
    });
  });
  const heartbeat = setInterval(() => {
    for (const s of sockets.clients) {
      if (s.waiting) s.terminate();
      else { s.waiting = true; s.ping(); }
    }
  }, 5000);
  const loop = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      if (room.phase === 'loading' && now > room.expires) reset(room, 'Loading timed out. Ready up to try again.');
      if (room.phase !== 'running') continue;
      room.clock = Math.max(room.clock, now - 250);
      let update = false;
      while (room.clock + STEP * 1000 <= now && !room.race.over) {
        room.clock += STEP * 1000;
        room.race.step();
        if (++room.steps % 4 === 0) update = true;
      }
      if (update || room.race.over) broadcast(room, room.race.frame());
      if (room.race.over) finish(room);
    }
  }, 8);
  server.on('close', () => { clearInterval(heartbeat); clearInterval(loop); sockets.close(); });
  return server;
}
