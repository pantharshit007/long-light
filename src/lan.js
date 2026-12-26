import { Vector3 } from 'three';
import qrcode from 'qrcode-generator';
import { CARS, LIVERIES } from './car.js';
import { ALL_COURSES as COURSES, courseById } from './courses.js';
import { motion, state } from './net.js';
import { setStartLights } from './road.js';
import { $, store, fmtTime } from './ui.js';
import { stage } from './stage.js';
import { clamp, lerp } from './util.js';
import { SOUNDS } from './sounds.js';
import { pack } from '../server/pack.js';
import { describe, makeDay, otherSky, today } from './day.js';

function label(tag, text) {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}
function choices(selector, options, select) {
  return options.map((text, i) => {
    const button = label('button', text);
    button.onclick = () => select(i);
    $(selector).append(button);
    return button;
  });
}
function mark(buttons, n) { buttons.forEach((b, i) => b.setAttribute('aria-pressed', i === n)); }

export class Lan {
  constructor(game, settings) {
    this.game = game;
    this.settings = settings;
    this.point = new Vector3();
    $('#hostGuide').hidden = __LAN_HOST__;
    $('#lanForm').hidden = !__LAN_HOST__;
    if (!__LAN_HOST__) {
      $('#downloadHost').onclick = async () => {
        const filename = 'long-light.cjs';
        try {
          const files = await Promise.all(SOUNDS.map(name => fetch('sound/' + name).then(async r => r.ok && [name, new Uint8Array(await r.arrayBuffer())]).catch(() => {}))); // without them that host uses the plain sounds
          const data = new Blob(pack(__HOST_DOWNLOAD__, Object.fromEntries(files.filter(Boolean))), { type: 'application/octet-stream' });
          const lost = files.filter(f => !f).length; this.error(lost ? `Saved without ${lost === SOUNDS.length ? 'its' : lost + ' of its'} recorded sounds. Download it from the website to get them all.` : '');
          if (game.files) return await game.files.save({ filename, data });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(data);
          a.download = filename;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch { this.error('Download blocked. Open the standalone game in a browser to save the host.'); }
      };
      return;
    }
    $('#driver').value = store.get('driver', '');
    $('#roomCode').value = new URLSearchParams(location.search).get('room')?.slice(0, 4) || '';
    $('#roomCode').oninput = () => {
      $('#connect').textContent = $('#roomCode').value.trim() ? 'Join room' : 'Create room';
    };
    $('#roomCode').oninput();
    $('#lanForm').onsubmit = e => { e.preventDefault(); this.connect(); };
    this.routes = choices('#routes', COURSES.map(c => c.word), i => this.setup({ course: COURSES[i].id }));
    this.laps = choices('#laps', ['1 lap', '2 laps', '3 laps'], i => this.setup({ laps: i + 1 }));
    this.days = choices('#roomDay', ['Classic', 'Today', 'New weather'], i => this.setup({ seed: [() => 0, () => today(), () => { const c = courseById(this.room.course); return otherSky(c, makeDay(this.room.seed, c).sky); }][i]() }));
    this.flow = choices('#roomTraffic', ['No traffic', 'Light traffic', 'Busy traffic'], traffic => this.setup({ traffic }));
    this.cars = choices('#garage', CARS.map(c => c.name), car => this.send('car', { car }));
    this.paints = choices('#colours', LIVERIES.map(() => ''), paint => this.send('car', { car: this.me.car, paint }));
    this.paints.forEach((b, i) => {
      b.title = LIVERIES[i].name;
      b.setAttribute('aria-label', b.title);
      LIVERIES[i].c.forEach((v, j) => b.style.setProperty('--' + 'abc'[j], v));
    });
    $('#ready').onclick = () => { this.game.fill(); this.send(this.host ? 'start' : 'ready'); };
    $('#network').onclick = () => { this.addresses.push(this.addresses.shift()); this.invite(); };
  }
  setup(change) { const { course, laps, seed, traffic } = this.room; this.send('setup', { course, laps, seed, traffic, ...change }); }
  error(text) { $('#lanError').textContent = text; }
  open() {
    this.game.ui.show('lan');
    $('#room').hidden = true;
    $('#lanIntro').hidden = false;
    $('#connect').disabled = false;
    $('#lan .back').textContent = 'Back';
    this.error('');
  }
  connect() {
    const name = $('#driver').value.trim(), code = $('#roomCode').value.trim().toUpperCase();
    if (!name) return this.error('Enter a driver name.');
    if (code && code.length !== 4) return this.error('Room codes are four characters long.');
    this.error('');
    store.set('driver', name);
    $('#connect').disabled = true;
    const ws = this.socket = new WebSocket('ws://' + location.host + '/race');
    ws.onopen = () => {
      const { car, paint, help, traffic } = this.settings;
      this.send(code ? 'join' : 'create', { name, code, car, paint, help, traffic });
    };
    ws.onmessage = e => { if (ws === this.socket) this.receive(JSON.parse(e.data)); };
    ws.onclose = () => {
      if (ws !== this.socket) return;
      this.leave();
      this.open();
      this.error('Lost the host. Check the Wi-Fi and make sure the host is still running.');
    };
  }
  send(type, data = {}) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type, ...data }));
  }
  leave() {
    const ws = this.socket;
    this.socket = null;
    ws?.close();
    this.room = this.racing = this.pending = null;
    document.body.classList.remove('inRoom'); stage.sync();
    $('#pause h2').textContent = 'Paused';
    $('#drivers').replaceChildren();
    const g = this.game;
    if (!g.loading && g.mode !== 'menu') g.attract();
    g.toTitle();
  }
  invite() {
    const url = 'http://' + this.addresses[0] + ':' + this.port + '/?room=' + this.room.code;
    $('#inviteLink').href = $('#inviteLink').textContent = url;
    $('#network').hidden = this.addresses.length < 2;
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    $('#qr').innerHTML = qr.createSvgTag({ scalable: true, alt: 'Scan to join room' });
  }
  backToRoom() {
    this.game.ui.show('lan');
    this.drawRoom();
  }
  drawRoom() {
    const { course, laps, seed, players, code, traffic } = this.room;
    this.me = players.find(p => p.id === this.id);
    this.host = players[0] === this.me;
    $('#lanIntro').hidden = true;
    $('#room').hidden = false;
    $('#lan .back').textContent = 'Leave room';
    $('#code').textContent = code;
    $('#route').textContent = courseById(course).name + ' · ' + laps + (laps === 1 ? ' lap' : ' laps') + (seed ? ' · ' + describe(makeDay(seed, courseById(course))) : '') + ['', ' · light traffic', ' · busy traffic'][traffic];
    $('#routes').hidden = $('#laps').hidden = $('#roomDay').hidden = $('#roomTraffic').hidden = !this.host;
    mark(this.days, seed === 0 ? 0 : seed === today() ? 1 : 2);
    mark(this.routes, COURSES.indexOf(courseById(course)));
    mark(this.laps, laps - 1);
    mark(this.flow, traffic);
    mark(this.cars, this.me.car);
    mark(this.paints, this.me.paint);
    this.paints.forEach((b, i) => { b.hidden = i !== this.me.paint && this.game.locked(i); b.disabled = players.some(o => o !== this.me && o.paint === i); });
    $('#gridTitle').textContent = 'Starting grid  ' + players.length + '/8';
    $('#grid').replaceChildren(...players.map((p, i) => {
      const li = document.createElement('li'), paint = document.createElement('i');
      li.classList.toggle('you', p === this.me);
      paint.style.background = LIVERIES[p.paint].c[0];
      li.append(paint, label('b', p.name + (p === this.me ? ' (you)' : '')), label('span', CARS[p.car].name),
        label('strong', i === 0 ? 'Host' : p.ready ? 'Ready' : 'Waiting'));
      if (i && !p.ready) li.lastElementChild.classList.add('waiting');
      return li;
    }));
    const alone = players.length < 2, waiting = players.slice(1).some(p => !p.ready);
    $('#ready').textContent = this.host ? 'Start race' : this.me.ready ? 'Cancel ready' : 'Ready up';
    $('#ready').disabled = this.host && (alone || waiting);
    $('#wait').textContent = alone ? 'Invite a friend to start.' : this.host && waiting ? 'Waiting for drivers to ready up.' :
      this.me.ready ? 'Waiting for the host to start.' : '';
  }
  receive(m) {
    const g = this.game;
    switch (m.type) {
      case 'error':
        if (!this.room) { const ws = this.socket; this.socket = null; ws.close(); $('#connect').disabled = false; }
        this.error(m.text);
        break;
      case 'joined':
        this.id = m.id;
        this.port = m.port;
        this.addresses = m.addresses.length ? m.addresses : [location.hostname];
        const local = this.addresses.indexOf(location.hostname);
        if (local > 0) this.addresses.unshift(...this.addresses.splice(local, 1));
        document.body.classList.add('inRoom'); stage.sync();
        break;
      case 'room': {
        const first = !this.room;
        this.room = m;
        if (first) this.invite();
        if (this.pending) {
          this.pending = null;
          this.racing = false;
          if (!g.loading) g.attract();
          g.ui.show('lan');
        }
        this.error('');
        this.drawRoom();
        break;
      }
      case 'load': this.prepare(); break;
      case 'frame':
        this.pending = null;
        if (!this.frame) g.ui.count('');
        this.prev = this.frame || m;
        this.frame = m;
        this.arrived = performance.now();
        m.cars.forEach((data, i) => g.cars[i].events.push(...data.events));
        break;
      case 'results': {
        this.pending = this.racing = false;
        const winner = m.rows[0].done != null && m.rows[0].id === this.id;
        g.audio.chime(winner);
        $('#drivers').replaceChildren();
        g.attract();
        g.ui.results(m.walkover ? 'Rivals left' : winner ? 'You win' : 'Race over', courseById(this.room.course).name + ' · Room ' + this.room.code,
          m.rows.map((p, i) => ({ me: p.id === this.id, cells: [p.done == null ? '–' : i + 1, p.name, p.done == null ? 'DNF' : fmtTime(p.done)] })),
          'Back to room', false);
        g.ui.show('results');
        break;
      }
    }
  }
  async prepare() {
    const g = this.game, token = this.pending = {};
    $('#ready').disabled = true;
    $('#wait').textContent = 'Loading the course…';
    const { course, seed } = this.room; await g.load(course, makeDay(seed, courseById(course)));
    if (this.pending !== token) { g.attract(); return; }
    this.frame = this.prev = null;
    g.kind = 'lan';
    g.tour = null;
    g.startRace(this.room.players); g.ui.brief('', ''); // the room has already shown the day
    this.sent = null;
    this.racing = true;
    g.phase = 'count';
    g.introCam = false;
    g.ui.hud(true);
    g.ui.toast('Waiting for drivers', 90000);
    this.send('loaded');
  }
  menu() {
    const g = this.game;
    if (g.ui.screen !== 'none') return;
    $('#pause h2').textContent = 'Race in progress'; $('#pMission').textContent = '';
    g.input.playing = false;
    g.ui.show('pause');
    this.send('input');
  }
  tick(dt) {
    const g = this.game, m = this.frame;
    if (!m) return;
    const now = performance.now();
    const input = g.input.playing ? g.input.read({}) : {};
    const encoded = JSON.stringify(input);
    if (input.brakeTap || input.boostPresses || this.sent !== encoded || now - this.sentAt > 150) {
      this.send('input', input);
      this.sent = encoded;
      this.sentAt = now;
    }
    const n = clamp(4 + Math.floor(m.time), 0, 4);
    if (n !== g.lastCount) {
      g.lastCount = n;
      setStartLights(n);
      g.ui.count(n === 4 ? 'Go' : 4 - n);
      g.audio.beep(n === 4);
      if (n === 4) g.audio.play(g.world.course.id, 1);
    }
    g.live = m.time >= 0;
    g.phase = g.live ? 'race' : 'count';
    const u = clamp((now - this.arrived) / 1000 / Math.max(1 / 60, m.time - this.prev.time));
    g.raceT = Math.max(0, lerp(this.prev.time, m.time, u)); g.world.track.surface.age(g.raceT); g.world.hazards.time = lerp(this.prev.time, m.time, u); // the host swings the logs by the same clock
    const list = g.world.pickups.list;
    m.broken.forEach((gone, i) => g.world.hazards.items[i].gone = +gone);
    m.gone.forEach((v, i) => list[i].gone = v);
    if (m.traffic) g.world.track.traffic?.apply(this.prev.traffic, m.traffic, u);
    g.cars.forEach((c, i) => {
      const a = this.prev.cars[i], b = m.cars[i];
      for (const k of motion) c[k] = lerp(a[k], b[k], u);
      if (!b.stuntRoll) c.stuntRoll = 0;
      if (!b.tumble) c.tumble = 0;
      for (const k of state) c[k] = b[k];
      c.left = b.left;
      c.input.brake = b.brake;
      c.input.throttle = b.throttle;
      c.boosting = c.level > 0;
      c.road.sample(c.progress, c.r, c.x, c.z);
      c.f = c.r.f;
      for (const [name, v] of c.events) {
        if (name === 'can') g.collect(c, list[v]);
        if (name === 'hit' && c === g.me) g.carBump(v);
      }
      if (!c.left) g.effects(c, i, dt);
      c.events.length = 0;
    });
    g.others(dt);
    g.order = [...g.cars].sort((a, b) => (a.done ?? Infinity) - (b.done ?? Infinity) || a.left - b.left || b.progress - a.progress);
    g.pos = g.order.indexOf(g.me) + 1;
    const lap = clamp(Math.floor(g.me.progress / g.world.track.N) + 1, 1, this.room.laps);
    if (lap > g.lapNo) g.ui.toast(lap === this.room.laps ? 'Final lap' : 'Lap ' + lap);
    g.lapNo = lap;
    if (g.me.done != null && g.input.playing) {
      g.input.playing = false;
      g.ui.toast(g.pos === 1 ? 'First across the line' : 'Finished', 2200);
    }
    if (g.me.done != null || m.remaining <= 30) {
      const msg = g.me.done != null ? 'Waiting · ' + Math.ceil(m.remaining) + ' s' : 'Finish in ' + Math.ceil(m.remaining) + ' s';
      g.finishNote = msg;
    }
  }
  /** Hold a health bar over a car, up to `reach` metres away. */
  place(tag, c, reach) {
    const g = this.game, p = this.point.set(c.x, c.y + 2.35, c.z), distance = p.distanceTo(g.camera.position);
    p.project(g.camera);
    tag.hidden = c === g.me || c.left || !!c.out || c.done != null || distance > reach || p.z > 1 || p.z < -1 || Math.abs(p.x) > 1;
    if (!tag.hidden) tag.style.transform = `translate(${(p.x + 1) * stage.w / 2}px,${(1 - p.y) * stage.h / 2}px) translate(-50%,-100%)`;
  }
}
