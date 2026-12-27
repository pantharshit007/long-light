import * as THREE from 'three';
import { COURSES, ALL_COURSES, courseById } from './courses.js';
import { U, initAtmos } from './atmos.js';
import { buildWorld } from './world.js';
import { setStartLights } from './road.js';
import { CARS, LIVERIES, CarView, Wheels, Debris } from './car.js';
import { Chase, Cop, POLICE, PATROLS, BLOCKERS, CRIMES, GRACE, REACH } from './chase.js';
import { POLICE_LIVERY, PATROL_CARS, BLOCK_CAR, addBeacon, flashBeacons } from './police.js';
import { Racer, Driver, PACE, FULL_DRIFT, collide, slipstream, rubber } from './physics.js';
import { Particles, Trails } from './fx.js';
import { Post, effects } from './post.js';
import { loadGround } from './ground.js';
import { bodyRoll, chaseHeight, dashboardView } from './camera.js';
import { Glass } from './glass.js';
import { cleanPasses, launch, elimination, CUT_INTERVAL } from './race.js';
import { Lan } from './lan.js';
import { Input } from './input.js';
import { Audio, SWING } from './audio.js';
import { logAt } from './logs.js';
import { CAMERAS, UI, $ } from './ui.js';
import { stage } from './stage.js';
import { tierFor, Pacer, Scaler } from './quality.js';
import { NAMES, fullName, lineup } from './rivals.js';
import { makeDay, courseFor, dayKey, recordKey, today, shuffle, otherSky, describe, goalText, targets, sunCount, GOALS, SKIES } from './day.js';
import { Mirror, reflective } from './mirror.js';
import { Traffic } from './traffic.js';
import { TrafficView } from './traffic-view.js';
import { Callouts } from './callouts.js';
import { Film, Arrest } from './scene.js';
import { clamp, lerp, damp, smooth, wrapPi, mod, rng, store, fmtTime, TAU } from './util.js';

const POINTS = [12, 9, 7, 5, 4, 3, 2, 1], LAPS = 3, ORD = n => n + (['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th');
const S = Object.assign({ music: 0.55, sfx: 0.8, quality: 'auto', fps: 60, units: 'kmh', help: true, shake: true, full: true, musicOn: true, voices: true, car: 0, paint: 0, skill: 1, cam: 0, traffic: 1, steer: 'wheel', sense: 0.6 }, store.get('settings', {}));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), tmp = V(), tmp2 = V();

/** One colour per boost level, used everywhere it shows: flames, light trails, the bar and the edges of the screen. */
const BOOST = [
  { core: [5, 2.6, 0.9], edge: [3.2, 0.9, 0.12], size: 0.8 },
  { core: [11, 7.5, 2.6], edge: [8, 2.7, 0.25], size: 0.8 },     // gold
  { core: [5, 11, 14], edge: [0.25, 2.6, 13], size: 1.15 },      // perfect: ice blue
  { core: [14, 6, 2], edge: [11, 0.9, 0.25], size: 1.05 },       // hard: red hot
  { core: [12, 7, 15], edge: [7.5, 0.5, 13], size: 1.5 },        // full blast: magenta violet
];

class Game {
  constructor() {
    this.canvas = $('#view'); this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false }); const r = this.renderer; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.setPixelRatio(1);
    Promise.resolve(window.claude?.use?.('downloads')).then(d => { this.files = d || null; }, () => {}); this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; initAtmos(); this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, 0.25, 6500); this.post = new Post(r, stage.touch); this.mirror = new Mirror(); this.seed = null; /* null follows the calendar */ this.audio = new Audio(); this.audio.vol.music = S.musicOn ? S.music : 0; this.audio.vol.sfx = S.sfx; this.audio.voices = S.voices; this.input = new Input(); this.ui = new UI(this.audio); this.parts = new Particles(); this.scene.add(effects(this.parts.mesh)); this.trails = Array.from({ length: 8 }, () => new Trails()); for (const t of this.trails) this.scene.add(effects(t.mesh)); this.wheels = new Wheels(9); this.scene.add(reflective(this.wheels.mesh)); this.debris = new Debris(); this.scene.add(this.debris.group);
    this.glass = new Glass(); this.ghost = this.makeGhost(); this.time = 0; this.scale = 1; this.slow = 1; this.mode = 'menu'; this.cars = []; this.views = []; this.camVel = V(); this.shake = 0; this.fov = 62; this.cp = V(0, 50, 0); this.ct = V(); this.scaler = new Scaler();
    this.input.bindTouch($('#touch')); this.input.tune(S.steer, S.sense); document.body.classList.toggle('touch', this.input.isTouch); this.lan = new Lan(this, S); this.callouts = new Callouts($('#drivers'), this.camera); this.bind(); addEventListener('resize', () => this.resize()); this.resize();
    document.addEventListener('visibilitychange', () => { if (document.hidden) { if (this.mode === 'race') this.pause(); this.audio.ctx?.suspend(); } else this.audio.ctx?.resume(); });
  }
  /** Do cars drive with their lights on here? On a road without any other light, 'dark'. */
  get lit() { const c = this.world.course; return c.dark ? 'dark' : !!c.beams; }
  get tier() { return tierFor(S.quality, this.input.isTouch, navigator.hardwareConcurrency || 8); }
  resize() { stage.measure(); const { w, h } = stage, q = this.tier, dpr = Math.min(devicePixelRatio || 1, q.ratio), cap = Math.min(1, Math.sqrt(q.cap / (w * h * dpr * dpr))); this.renderer.setSize(Math.round(w * dpr * cap), Math.round(h * dpr * cap), false); this.camera.aspect = w / h; this.pw = Math.round(w * dpr * cap); this.ph = Math.round(h * dpr * cap); this.post.effects(this.shed ? {} : q); this.post.size(this.pw, this.ph, this.scale * q.render); this.stale = true; }
  /* ---------- navigation ---------- */
  bind() {
    const ui = this.ui, I = this.input; ui.go = a => this.act(a); ui.onCourse = id => this.pickCourse(id); ui.onDay = k => this.deal(k); ui.onCar = i => { S.car = i; this.showroom(); }; ui.onPaint = i => { if (this.locked(i)) return void ($('#kBlurb').textContent = `${LIVERIES[i].name} paint opens at ${LIVERIES[i].suns} suns. You have ${sunCount(store.get('suns', {}))}.`); S.paint = i; this.showroom(); }; ui.onSkill = i => { S.skill = i; this.showroom(); };
    I.on.blur = () => { if (this.mode === 'race') this.pause(); }; const back = () => { const s = ui.screen; if (this.mode === 'race' && s === 'none') this.pause(); else if (s === 'pause') this.act('resume'); else if (s === 'settings') this.act('closeSettings'); else if (s === 'photo') this.act('endPhoto'); else if (s === 'lan') this.act('leave'); else if (s === 'course' || s === 'car') this.act('back'); };
    I.on.key = e => { this.audio.start(); const c = e.code; if (c === 'KeyM' && !e.repeat) { if (!S.music) S.music = 0.55; return this.setMusic(!S.musicOn); } if (c === 'Escape' || (c === 'KeyP' && this.mode === 'race')) return back(); if (this.mode === 'race' && ui.screen === 'none') { if (c === 'KeyC') this.nextCam(); if (c === 'KeyR' && this.live && !this.chase?.bust) this.lan.racing ? this.lan.send('recover') : this.me.recover(); return; } const d = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[c]; if (d) { e.preventDefault(); ui.nav(d); } if ((c === 'Enter' || c === 'Space') && !document.activeElement?.closest?.('button, input')) { e.preventDefault(); ui.press(); } };
    I.on.pad = k => { this.audio.start(); if (k === 'start') return back(); if (this.mode === 'race' && ui.screen === 'none') { if (k === 'view') this.nextCam(); return; } if (k === 'ok') ui.press(); else if (k === 'no') back(); else if (k !== 'view') ui.nav(k); };
    $('#pauseBtn').onclick = e => { e.currentTarget.blur(); this.pause(); }; $('#musicBtn').onclick = e => { e.currentTarget.blur(); if (!S.music) S.music = 0.55; this.setMusic(!S.musicOn); }; this.setMusic(S.musicOn, false); ui.camera(S.cam); $('#camBtn').onclick = e => { e.currentTarget.blur(); this.nextCam(); }; addEventListener('pointerdown', () => this.audio.start(), { capture: true });
    const pts = new Map(), V2 = this.canvas, held = this.held = new Set(); V2.addEventListener('pointerdown', e => pts.set(e.pointerId, e)); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => pts.delete(e.pointerId)); V2.addEventListener('contextmenu', e => { if (this.ph3) e.preventDefault(); });
    addEventListener('keydown', e => { if (this.ph3 && !e.ctrlKey && !e.metaKey && /^Key[WASDQE]$/.test(e.code)) held.add(e.code); }); addEventListener('keyup', e => held.delete(e.code)); addEventListener('blur', () => held.clear());
    addEventListener('pointermove', e => { if (!this.ph3 || !pts.has(e.pointerId)) return; const o = pts.get(e.pointerId), [x, y] = stage.at(e.clientX, e.clientY), [x0, y0] = stage.at(o.clientX, o.clientY); if (pts.size === 2) { const q = [...pts.values()].find(p => p.pointerId !== e.pointerId); this.ph3.d = clamp(this.ph3.d * Math.hypot(o.clientX - q.clientX, o.clientY - q.clientY) / Math.max(20, Math.hypot(e.clientX - q.clientX, e.clientY - q.clientY)), 1.6, 60); this.pan((x - x0) / 2, (y - y0) / 2); } else if (e.shiftKey || e.buttons & 6) this.pan(x - x0, y - y0); else { this.ph3.a -= (x - x0) * 0.006; this.ph3.e = clamp(this.ph3.e + (y - y0) * 0.004, 0.03, 1.4); } pts.set(e.pointerId, e); }); addEventListener('wheel', e => { if (this.ph3) this.ph3.d = clamp(this.ph3.d * Math.exp(e.deltaY * 0.001), 1.6, 60); }, { passive: true });
  }
  /* ---------- photo mode ---------- */
  /** Where the photo camera starts: turned `a`, tilted `e`, `d` metres away, looking at the car plus x, y, z. */
  view() { return { a: this.me.yaw + 2.5, e: 0.22, d: 7, x: 0, y: 0, z: 0 }; }
  /** Slide the photo camera sideways, along the ground and up, in metres. It stays within 60 m of the car. */
  slide(right, ahead, up) {
    const p = this.ph3, s = Math.sin(p.a), c = Math.cos(p.a); p.x += c * right - s * ahead; p.z += -s * right - c * ahead; const far = Math.hypot(p.x, p.z), k = Math.min(1, 60 / (far || 1)); p.x *= k; p.z *= k;
    p.y = clamp(p.y + up, this.world.terrain.at(this.me.x + p.x, this.me.z + p.z) - this.me.y - 0.4, 40);
  }
  /** Drag the picture itself: what is under the finger follows it. */
  pan(dx, dy) { const p = this.ph3, m = p.d * 2 * Math.tan(this.fov * Math.PI / 360) / stage.h; this.slide(-dx * m, dy * m * Math.sin(p.e), dy * m * Math.cos(p.e)); }
  fly(dt) { const k = this.held, n = (a, b) => k.has(a) - k.has(b), v = (3 + this.ph3.d * 0.7) * dt; if (k.size) this.slide(n('KeyD', 'KeyA') * v, n('KeyW', 'KeyS') * v, n('KeyE', 'KeyQ') * v * 0.6); }
  fill() { if (S.full) stage.fill(); }
  save() { store.set('settings', S); }
  /** Music only: engines, tyres and hits keep playing. */
  setMusic(on, say = true) { S.musicOn = on; this.audio.setVol('music', on ? S.music : 0); $('#musicBtn').setAttribute('aria-pressed', on); if (say && this.mode === 'race' && this.ui.screen === 'none') this.ui.toast(on ? 'Music on' : 'Music off', 900); this.save(); }
  nextCam() { S.cam = (S.cam + 1) % 3; this.ui.camera(S.cam); this.ui.toast(CAMERAS[S.cam] + ' camera', 900); this.save(); }
  async act(a) {
    const ui = this.ui; if (['tour', 'race', 'trial', 'elimination', 'chase', 'start', 'restart', 'resume'].includes(a)) this.fill();
    switch (a) {
      case 'lan': this.lan.open(); break;
      case 'leave': this.lan.leave(); break;
      case 'tour': case 'race': case 'trial': case 'elimination': case 'chase': if (this.loading) break; this.kind = a; this.tour = null; this.seed = a === 'trial' ? 0 : null; await this.visit(a === 'tour' ? 'dawn' : this.world.course.id); this.toCourse(); break;
      case 'back': if (ui.screen === 'car') { this.attract(); this.toCourse(); } else this.toTitle(); break;
      case 'toCar': ui.show('car'); this.showroom(true); break;
      case 'start': this.save(); if (this.kind === 'tour') this.tour = { i: 0, pts: Object.fromEntries(['You', ...NAMES].map(n => [n, 0])) }; this.startRace(); break;
      case 'resume': this.mode = 'race'; ui.show('none'); ui.hud(true); this.input.playing = this.me.done == null; this.audio.hush(false); break;
      case 'restart': this.startRace(); break;
      case 'again': if (this.loading) break; if (this.seed !== 0) { this.seed = otherSky(this.world.course, this.day.sky); await this.load(this.world.course.id); } this.startRace(); break;
      case 'quit': if (this.lan.room) return this.lan.leave(); this.audio.hush(true); this.attract(); this.toTitle(); break;
      case 'next': if (this.lan.room) return this.lan.backToRoom(); if (this.loading) break; if (this.tour) { this.tour.i++; await this.load(COURSES[this.tour.i].id); this.startRace(); } else { if (this.seed) this.seed = shuffle(); const i = ALL_COURSES.findIndex(c => c.id === this.world.course.id); await this.load(ALL_COURSES[(i + 1) % ALL_COURSES.length].id); this.startRace(); } break;
      case 'settings': this.prevScreen = ui.screen; ui.tab(this.mode === 'paused' && this.chase ? 'police' : 'drive'); ui.settings(S, this.mode === 'paused' && this.me.best != null && ['race', 'tour', 'trial'].includes(this.kind) ? this.mixed ? -1 : this.level : null, (k, v) => { S[k] = v; if (k === 'sfx') this.audio.setVol(k, v); if (k === 'music') this.setMusic(v > 0, false); if (k === 'voices') this.audio.voices = v; if (k === 'steer' || k === 'sense') this.input.tune(S.steer, S.sense); if (k === 'fps') this.pacer.set(v); if (k === 'full') v ? stage.fill() : stage.unfill(); if (k === 'quality') { this.scale = 1; this.shed = false; this.scaler.reset(); this.resize(); this.world.shade(this.tier); } this.save(); }); ui.show('settings'); break;
      case 'closeSettings': this.retraffic(); ui.show(this.prevScreen || 'title'); break;
      case 'photo': ui.show('photo'); this.ph3 = this.view(); break;
      case 'centre': this.ph3 = this.view(); break;
      case 'endPhoto': if (!$('#print').hidden) { $('#print').hidden = true; break; } this.ph3 = null; ui.show('pause'); break;
      case 'snap': this.wantSnap = true; break;
    }
  }
  toTitle() { const b = store.get('tour', null); this.ui.title(this.world.course, b ? `Best full day · ${b.pts} pts · ${ORD(b.pos)}` : ''); this.ui.show('title'); this.audio.play(this.world.course.id, 0); }
  toCourse() { this.ui.show('course'); const hunted = this.kind === 'chase'; const id = this.world.course.id, suns = store.get('suns', {})[id] || {}, [gold, long] = targets(id, this.day);
    this.ui.course(this.world.course, this.kind, this.world.track.length, S.units, hunted ? this.mission().join('. ') + '.' : store.get('best.' + this.recordOf(id), null)?.lap, store.get('suns', {}));
    this.ui.forecast({ on: this.seed == null ? 'today' : this.seed ? 'roll' : 'classic', sky: this.day.sky, title: describe(this.day), tip: SKIES[this.day.sky].tip, wanted: hunted ? `Wanted for ${CRIMES[id]}.` : '', goals: this.prizes(id, suns, gold, long), tour: this.kind === 'tour' });
  }
  /** Times with other cars on the road are kept apart from those on an empty one. */
  recordOf(id) { return recordKey(id, this.day) + (S.traffic ? '.traffic' + S.traffic : ''); }
  /** A distance in the player's units. */
  dist(m) { return S.units === 'mph' ? Math.round(m * 3.281 / 10) * 10 + ' ft' : Math.round(m) + ' m'; }
  /** The three steps of a getaway, in words. */
  /** What there is to win on this road in this mode. */
  prizes(id, suns, gold, long) {
    if (this.kind === 'chase') { const b = store.get('bounty', {})[id]; return [{ text: b ? 'Best bounty' : 'No getaway yet', value: b?.toLocaleString('en') }]; }
    const win = { sun: true, text: 'Win the race', won: suns.win }, lap = [{ sun: true, text: 'Beat the target lap', value: fmtTime(gold), won: suns.lap }, ...(suns.lap ? [{ text: 'Long Light lap', value: fmtTime(long) + (suns.long ? ' ✓' : '') }] : [])];
    return this.kind === 'elimination' ? [win] : this.kind === 'trial' ? lap : [win, { sun: true, text: goalText(this.day), won: suns.goal }, ...lap];
  }
  mission() { return [`Survive ${GRACE} seconds`, `Get ${this.dist(REACH)} clear of the police`, `Stay clear for ${POLICE[S.skill].away} seconds`]; }
  bestBounty(id) { const b = store.get('bounty', {})[id]; return b ? `Best bounty ${b.toLocaleString('en')}` : 'No getaway yet'; }
  /* ---------- the day, suns and goals ---------- */
  dayOf(id) { return makeDay(this.seed ?? today(), courseById(id)); }
  async visit(id) { const w = this.world; await this.load(id); if (this.world !== w) this.attract(); }
  async deal(k) { if (this.loading) return; this.seed = k === 'today' ? null : k === 'classic' ? 0 : otherSky(this.world.course, this.day.sky); await this.visit(this.world.course.id); this.toCourse(); }
  locked(i) { return (LIVERIES[i].suns || 0) > sunCount(store.get('suns', {})); }
  /** Mark one of a road's three suns. The first time, returns what to add to the message on screen. */
  award(key) {
    if (this.lan.room) return false; const all = store.get('suns', {}), id = this.world.course.id, mine = all[id] ||= {}; if (mine[key]) return false;
    const before = sunCount(all); mine[key] = 1; store.set('suns', all); const n = sunCount(all), paint = n > before && LIVERIES.find(l => l.suns === n); if (paint) this.earned = paint.name; return paint ? '. New paint: ' + paint.name : '. Sun earned';
  }
  /** Follow the goal during a race. Finishing goals are settled in `finishUp`. */
  goalTick() {
    const c = this.me, T = this.tally, key = this.day.goal; if (!T || T.done || this.chase || this.kind === 'trial' || this.kind === 'elimination') return;
    if (c.drifting) { T.drift = Math.max(T.drift, c.driftTime); if (c.slick > 0.5) { const p = Math.floor(c.progress / this.world.track.N) * 99 + this.world.track.surface.patch(c.f); if (p !== T.last) { T.last = p; T.slide++; } } }
    if (T[key] >= GOALS[key].need) this.goalDone();
  }
  goalDone() { this.tally.done = true; const fresh = this.award('goal'); if (this.phase !== 'race') return; /* the results say so */ this.ui.toast('Goal complete' + (fresh || ''), 2200, true); this.audio.chime(true); }
  goalLine() { const T = this.tally, g = GOALS[this.day.goal]; return 'Goal: ' + goalText(this.day) + (T?.done ? ' · done' : g.need > 1 && T?.[this.day.goal] >= 1 ? ` · ${Math.min(g.need, Math.floor(T[this.day.goal]))} of ${g.need}` : ''); }
  /** A phone has a small window beside the speed for how the goal stands. The words behind it show below the bar at the
      start, when the number changes, and whenever there is a turn-off to point out. */
  phoneNote(hint) {
    const now = this.goalNow(), best = this.chase ? store.get('bounty', {})[this.world.course.id] : this.best?.lap, count = now.match(/^(.*) (\d+\/\d+(?: s)?)$/);
    const short = this.chase ? (best ? best.toLocaleString('en') : 'Wanted') : count ? count[2] : now ? { 'Goal missed': 'Missed', 'Goal: no damage': 'No hits', 'Goal: top three': 'Top 3' }[now] : best ? fmtTime(best) : this.tally?.done ? 'Done' : 'No best';
    const words = this.chase ? this.bestBounty(this.world.course.id) : now || (best ? `Best lap ${fmtTime(best)}` : this.tally?.done ? 'Goal complete' : 'No best lap yet');
    if (words !== this.words) { this.words = words; this.wordsT = this.raceT; } if (!this.live || this.raceT < this.wordsT) this.wordsT = 0;
    this.ui.set('#hGoal', short); this.ui.set('#hGoal', now.startsWith('Perfect') ? 'bolt' : '', 'className'); this.ui.set('#hBest', this.finishNote || hint || (this.live && !this.chase && this.raceT - this.wordsT < 4 ? words : ''));
  }
  /** The goal in a few words, for the race display. */
  goalNow() {
    const T = this.tally, key = this.day.goal, g = GOALS[key]; if (!T || T.done || this.lan.racing || !['race', 'tour'].includes(this.kind)) return '';
    if (key === 'clean') return T.hurt ? 'Goal missed' : 'Goal: no damage'; if (key === 'podium') return 'Goal: top three';
    return `${g.hud} ${Math.min(g.need, Math.floor(T[key]))}/${g.need}${key === 'drift' ? ' s' : ''}`;
  }
  async pickCourse(id) { if (this.loading || this.world?.course.id === id) return; this.ui.sun(courseById(id).time); await this.load(id); this.attract(); this.toCourse(); }
  /** The old road is gone by the time a new one can fail, so there is nothing to go back to: say so instead of leaving the cover up. */
  async load(id, day) { try { await this.build(id, day); } catch (e) { fail('Something went wrong while building the course. Reload to try again.'); throw e; } }
  async build(id, day = this.dayOf(id)) {
    this.day = day; if (this.world?.key === dayKey(id, day)) return; this.loading = true; const c = courseFor(courseById(id), day); this.ui.theme(c); this.ui.cover(c, 0, 'Setting the sun'); this.ui.hud(false); await new Promise(r => setTimeout(r, this.world ? 420 : 30)); this.clearCars(); this.parts.clear(); this.glass.clear(this.post.u); if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    const w = this.world = await buildWorld(this.renderer, c, this.shed ? { ...this.tier, soft: 0 } : this.tier, (p, m) => this.ui.cover(c, p, m)); w.key = c.key; this.scene.add(effects(w.group)); this.scene.environment = w.env.texture; const g = c.grade, u = this.post.u; u.exposure.value = c.exposure; u.lift.value.set(g.lift).convertLinearToSRGB(); u.liftAmt.value = g.liftAmt; u.gain.value.set(g.gain).convertLinearToSRGB(); u.sat.value = g.sat; u.con.value = g.contrast; this.ui.mapPrep(w.track, c, w.terrain, w.pickups.list); this.audio.play(id, 0);
    this.camera.position.set(w.track.x[0], w.track.y[0] + 12, w.track.z[0]); w.update(0, this.camera.position, this.camVel); await this.rehearse(p => this.ui.cover(c, 0.9 + 0.1 * p, 'Warming up')); this.ui.cover(c, 1, 'Ready'); this.warm = this.tier.mobile ? 0.5 : 1.5; this.loading = false; setTimeout(() => this.ui.cover(null), 120);
  }
  /** Draw one of everything behind the loading screen, a few at a time. A graphics driver only finishes a shader when it is
      first drawn with, and on a first visit that froze the opening seconds. A car stands in for the field that comes later. */
  async rehearse(say) {
    const sample = effects(reflective(new CarView(CARS[0], LIVERIES[0], this.lit))), gl = this.renderer.getContext(), px = new Uint8Array(4), kinds = new Map(), rest = () => new Promise(r => setTimeout(r, 5)); this.scene.add(sample); say(0); await rest(); await this.renderer.compileAsync(this.scene, this.camera);
    const all = [], shown = []; this.scene.traverse(o => { shown.push([o, o.visible, o.frustumCulled]); if (o.geometry && o.material) { all.push(o); kinds.set([].concat(o.material).map(m => m.uuid) + Object.keys(o.geometry.attributes) + !!o.isInstancedMesh + o.castShadow, o); } });
    for (const [o] of shown) { o.visible = true; o.frustumCulled = false; } for (const o of all) o.visible = false; const list = [...kinds.values()];
    for (let i = 0; i < list.length; i += 6) { const few = list.slice(i, i + 6); for (const o of few) o.visible = true; this.draw(true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); /* waits for the driver */ for (const o of few) o.visible = false; say(i / list.length); await rest(); }
    for (const [o, v, f] of shown) { o.visible = v; o.frustumCulled = f; } sample.visible = false; this.cut = true; setTimeout(() => { this.scene.remove(sample); sample.dispose(); }, 0); // once the real cars have taken over its shaders
  }
  /* ---------- fields of cars ---------- */
  /** Put the oncoming traffic on the road. The LAN room has its own setting. */
  populate(level) { this.level = level; if (!level) return; const w = this.world; this.traffic = w.track.traffic = new Traffic(w.track, w.hazards, level, !!this.chase); this.flow = new TrafficView(this.traffic, !!w.course.beams || this.day.sky === 'rain' || this.day.sky === 'sand'); this.scene.add(effects(this.flow.group)); }
  clearTraffic() { if (this.flow) { this.scene.remove(this.flow.group); this.flow.dispose(); } this.flow = this.traffic = null; if (this.world) this.world.track.traffic = null; }
  /** The traffic setting was changed during a race. It counts from now on, and the lap it happened in is no record: part of it was driven on another road. */
  retraffic() {
    if (this.mode !== 'paused' || this.lan.racing || S.traffic === this.level) return; this.clearTraffic(); this.audio.traffic([], false); this.populate(S.traffic); this.traffic?.join(this.raceT, this.me, this.cars); for (const c of this.cars) c.brush = null;
    this.mixed = this.me.best != null; this.record = this.recordOf(this.world.course.id); this.best = store.get('best.' + this.record, {}); this.ghostRun = this.kind === 'trial' ? store.get('ghost.' + this.record, null) : null;
  }
  clearCars() { this.clearTraffic(); this.chase = null; this.arrest?.dispose(); this.arrest = null; this.slowT = 0; this.copBars = null;  this.debris.clear(); for (const v of this.views) { this.scene.remove(v); v.dispose(); } this.wheels.begin(); this.views = []; for (const t of this.trails) t.reset(); this.world?.pickups.reset(); this.world?.hazards.reset(); this.cars = []; this.me = null; this.ghost.visible = false; }
  field(n, withPlayer, seed) {
    this.clearCars(); const t = this.world.track, r = rng(seed), night = this.lit, liv = LIVERIES.map((_, i) => i).filter(i => !LIVERIES[i].suns && (!withPlayer || i !== S.paint)), rivals = lineup(this.day, seed, S.skill);
    for (let i = 0; i < n; i++) { const you = withPlayer && i === n - 1, spec = you ? CARS[S.car] : CARS[Math.floor(r() * 4)], livery = LIVERIES[you ? S.paint : liv[i % liv.length]], c = new Racer(spec, t, { name: you ? 'You' : rivals[i].name, livery, grip: PACE[S.skill].grip, ai: you ? null : rivals[i].ai }); if (c.ai) c.ai.laps = LAPS; c.reset(-(9 + i * 8.5) / t.ds, (i % 2 ? 1 : -1) * t.W * 0.42); const v = effects(reflective(new CarView(spec, livery, night))); this.scene.add(v); this.cars.push(c); this.views.push(v); if (you) this.me = c; }
  }
  /** You, four patrol cars and three to block the road with. Most of them wait out of sight until they are called. */
  posse(seed) {
    this.clearCars(); const t = this.world.track, r = rng(seed), night = this.lit, set = POLICE[S.skill], add = (spec, livery, opts) => { const c = new Racer(spec, t, { livery, ...opts }), v = new CarView(spec, livery, night); if (opts.police) { c.police = true; addBeacon(v); } this.scene.add(effects(reflective(v))); this.cars.push(c); this.views.push(v); return c; };
    const me = this.me = add(CARS[S.car], LIVERIES[S.paint], {}); me.reset(0, 0);
    const patrols = Array.from({ length: PATROLS }, (_, i) => add(CARS[PATROL_CARS[i]], POLICE_LIVERY, { police: true, name: 'Police', ai: new Cop(i, set, r), grip: set.grip })), blockers = Array.from({ length: BLOCKERS }, () => add(CARS[BLOCK_CAR], POLICE_LIVERY, { police: true, name: 'Police' })); for (const v of this.views.slice(-BLOCKERS)) v.beacon.scale.set(1.15, 1.25, 1.2); // easier to spot from a distance
    this.chase = new Chase({ track: t, me, patrols, blockers, hazards: this.world.hazards, skill: S.skill, r });
  }
  attract() { this.mode = 'menu'; this.glass.clear(this.post.u); this.input.playing = false; this.ui.hud(false); this.ph3 = null; this.slow = 1; this.field(6, false, 5); const t = this.world.track; this.cars.forEach((c, i) => { c.reset(t.N * 0.02 + 30 - i * 9, (i % 2 ? 1 : -1) * 2); c.v = 42; c.progress = c.f; }); this.live = true; this.film = new Film(); setStartLights(4); this.audio.hush(true); this.audio.play(this.world.course.id, 0); }
  showroom(fresh) {
    if (fresh || this.mode !== 'show') { this.mode = 'show'; this.orbit = 0.9; } this.save(); this.ui.car(S.car, S.paint, S.skill, this.kind === 'trial', i => this.locked(i), this.kind === 'chase'); this.clearCars(); const t = this.world.track; let f = 0, bs = -1; const D = U.uSunDir.value; for (let i = 0; i < t.N; i += 6) { if (t.gallery[i] || t.bridge[i]) continue; const px = t.x[i], pz = t.z[i]; let open = 0; for (const a of [0, 1.57, 3.14, 4.71]) open += clamp((t.y[i] + 6 - this.world.terrain.at(px + Math.cos(a) * 45, pz + Math.sin(a) * 45)) / 20, -1, 1); let lit = 1; for (let s = 10; s < 260; s += 10) if (this.world.terrain.at(px + D.x * s, pz + D.z * s) > t.y[i] + 1 + D.y * s) { lit = 0; break; } const v = open * 0.4 + lit * 2.4 + (Math.abs(t.k[i]) < 0.006 ? 0.8 : 0) + (i < 40 || i > t.N - 60 ? -2 : 0); if (v > bs) { bs = v; f = i; } }
    const spec = CARS[S.car], c = new Racer(spec, t, { livery: LIVERIES[S.paint] }); c.reset(f, 0); for (let i = 0; i < 90; i++) c.step(1 / 60, false); const v = effects(reflective(new CarView(spec, c.livery, this.lit))); this.scene.add(v); this.cars = [c]; this.views = [v]; this.me = c; this.live = false;
  }
  startRace(grid) {
    const w = this.world, trial = this.kind === 'trial', ui = this.ui; this.parts.clear(); this.glass.clear(this.post.u);
    if (grid) {
      this.clearCars();
      grid.forEach(({ name, car, paint, id }, i) => {
        const c = new Racer(CARS[car], w.track, { name, livery: LIVERIES[paint] });
        c.reset(-(9 + Math.floor(i / 2) * 9) / w.track.ds, (i % 2 ? 1 : -1) * w.track.W * 0.42);
        const v = effects(reflective(new CarView(c.spec, c.livery, this.lit)));
        this.scene.add(v); this.views.push(v); this.cars.push(c);
        if (id === this.lan.id) this.me = c;
      });
    } else if (this.kind === 'chase') this.posse((Date.now() & 0xffff) + 1);
    else this.field(trial ? 1 : 8, true, (Date.now() & 0xffff) + 1); this.populate(grid ? this.lan.room.traffic : S.traffic); const hunted = !!this.chase;
    // The nearest cars are named on the road and ringed on the map. Police and an empty road have nobody to name.
    $('#drivers').replaceChildren(); this.callouts.clear(); this.named = !trial && !hunted;
    this.cutAt = CUT_INTERVAL;
    ui.set('#hLap', '', 'className');
    this.input.presses = 0; this.finishNote = ''; this.order = null; this.pos = this.cars.indexOf(this.me) + 1; this.lapNo = 1; this.revT = null; this.revving = false;
    this.noteT = 0; this.gotT = 0; ui.list([]);
     if (trial) this.me.reset(-40, 0); this.mode = 'race'; this.phase = 'intro'; this.phaseT = 0; this.raceT = 0; this.live = false; this.lapStart = 0; this.laps = []; this.finished = []; this.passT = 0; this.driftHold = 0; this.lastPos = this.cars.length; this.lapDirty = false; this.slow = 1; this.ph3 = null; setStartLights(0); this.lastCount = 0; this.rec = []; this.tally = { clean: 0, drift: 0, pass: 0, perfect: 0, route: 0, slide: 0, rival: 0, hurt: 0, done: false }; this.earned = null; this.mixed = false; this.record = this.recordOf(w.course.id); this.best = store.get('best.' + this.record, {}); this.ghostRun = trial ? store.get('ghost.' + this.record, null) : null; w.track.surface.age(0);
    const line = trial || grid || this.kind === 'elimination' ? '' : hunted ? this.mission().map((x, i) => `${i + 1}  ${x}`).join('\n') : this.goalLine(); ui.pursuit(null); ui.brief(hunted ? 'Lose the police' : this.seed === 0 && !grid ? '' : describe(this.day), line); ui.show('none'); ui.hud(false); this.input.playing = true; this.audio.hush(false); this.audio.play(w.course.id, 0); this.film = new Film(); ui.count(''); this.introCam = true; this.jump = true;
  }
  pause() { if (this.lan.racing) return this.lan.menu(); if (this.mode !== 'race' || this.phase === 'finish' || this.phase === 'done') return; this.mode = 'paused'; this.input.playing = false; $('#pMission').textContent = this.chase ? 'Lose the police\n' + this.mission().map((x, i) => `${i + 1}  ${x}`).join('\n') : ''; this.ui.show('pause'); this.ui.hud(false); this.audio.hush(true); }
  /* ---------- simulation ---------- */
  sim(dt) {
    const cars = this.cars, me = this.me; if (this.mode === 'show' || this.mode === 'standings') return; const racing = this.mode === 'race';
    if (this.lan.racing) return this.lan.tick(dt);
    if (this.arrest) { this.director(dt); if (this.arrest) { this.arrest.step(dt); this.cars.forEach((c, i) => { c.events.length = 0; if (!c.out) this.smoulder(c, c.spec, c === this.me, dt); }); } return; }
    const running = this.running = racing && this.phase === 'race'; if (racing) { this.director(dt); if (this.kind !== 'trial') this.world.track.surface.age(this.raceT); } const amount = racing ? PACE[S.skill].rubber : 0, chase = racing ? this.chase : null; if (chase) chase.drive(dt);
    if (!chase) for (const c of cars) { if (c.ai && !c.out) { const gap = racing && me ? c.dist - me.dist : 0, k = racing ? rubber(gap, amount) : 0.9; c.pace = k; c.ai.drive(c, cars, dt, this.live ? k : 1, this.world.pickups.list); if (!this.live) Object.assign(c.input, { throttle: 0, boost: false }); } }
    if (racing && me && !me.ai) this.input.read(me.input); else if (chase?.over === 'away' && me.ai) me.ai.drive(me, chase.active, dt, 1, null);
    if (chase?.over === 'busted') Object.assign(me.input, { throttle: 0, brake: me.v > 1 ? 1 : 0, steer: 0, boost: false, drift: false }); if (chase && !this.live) for (const c of cars) if (c.ai) Object.assign(c.input, { throttle: 0, boost: false });
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps, moving = chase ? chase.moving : cars; for (let s = 0; s < steps; s++) { if (me) me.help = S.help ? 1 : 0; for (const c of moving) c.step(h, this.live, c.police ? clamp(c.pace || 1, 0.6, 1.3) : c.ai ? clamp(c.pace || 1, 0.93, 1.06) * (racing ? PACE[S.skill].power : 0.8) : 1);
      if (this.live) { this.world.hazards.step(moving, h); this.traffic?.step(moving, h, this.phase !== 'race'); }
      collide(moving, (a, b, k) => { if (chase && this.live) chase.touch(a, b, k); a.passLock = b.passLock = 1; if (a === me || b === me) { this.carBump(k); } const m = a === me ? b : a; this.sparks((a.x + b.x) / 2, m.y + 0.5, (a.z + b.z) / 2, a, 4 + k * 14); });
      if (chase && this.live) chase.step(h);
      if (this.live) this.world.pickups.collect(chase ? [me] : cars, (c, p) => this.collect(c, p));
    }
    slipstream(moving, dt); this.others(dt);
    if (chase) { if (this.live) this.pursue(dt); } else if (racing && this.live) { cleanPasses(cars, dt); this.progress(); }
    for (let i = 0; i < cars.length; i++) this.effects(cars[i], i, dt); if (running) this.goalTick(); /* after this frame's passes and boosts are counted, the finishing frame's too */ for (const c of cars) c.events.length = 0;
  }
  /** Police chase: pass on what the rules say, and end it when they do. */
  pursue(dt) {
    const C = this.chase, ui = this.ui, was = C.over; C.tick(dt); this.pos = 1; if (this.phase === 'race') this.teach();
    for (const { type, text } of C.news.splice(0)) {
      if (type === 'open') { ui.toast(`Now get ${this.dist(REACH)} clear`, 2600, true); this.audio.radio(); continue; }
      if (type === 'ram') { this.say(text, 1.1); this.audio.hit(0.55); this.shake = Math.max(this.shake, 0.3); }
      else if (type === 'takedown') { // the wreck you made: a breath of slow motion to watch it go over
        ui.toast(text, 1900, true); this.gotT = 0.5; this.slowT = this.calm ? 0 : 0.75; if (this.slowT) this.slow = 0.32; this.shake = Math.max(this.shake, 0.6); this.audio.hit(1); this.audio.chime(true); this.input.rumble(1, 320); const c = C.last; this.sparks(c.x, c.y + 0.7, c.z, c, 40);
      } else if (type === 'down' || type === 'smash' || type === 'dodge') { this.say(text, 1.6); this.gotT = 0.35; this.audio.chime(true); } else if (type !== 'away' && type !== 'busted') { ui.toast(text, type === 'block' ? 2600 : 2000, type === 'block' || type === 'heat'); this.audio.radio(); }
    }
    if (!C.over || was) return;
    this.endHealth = this.me.health; this.phase = 'finish'; this.phaseT = 0; this.slow = 0.35; this.input.playing = false; this.slowT = 0; ui.hud(false); ui.finale(C.over === 'away' ? 'You got away' : 'Busted', C.over === 'away' ? `Bounty ${Math.round(C.bounty).toLocaleString('en')}` : this.me.health ? 'Boxed in' : 'Wrecked', C.over); this.audio.chime(C.over === 'away'); this.film = new Film();
    if (C.over === 'away') { this.me.ai = new Driver(0.8, Math.random); this.me.input.drift = this.me.input.direct = false; }
  }
  /** The tally after a chase. A bounty only counts if you got away with it. */
  chaseUp() {
    this.phase = 'done'; const C = this.chase, id = this.world.course.id, won = C.over === 'away', n = Math.round(C.bounty), all = store.get('bounty', {}), old = all[id] || 0, best = won && n > old; if (best) { all[id] = n; store.set('bounty', all); }
    const row = (k, v, me) => ({ me, cells: ['', k, v] });
    this.ui.results(won ? 'You got away' : 'Busted', won ? `${this.world.course.name}. ${best && old ? 'Your best bounty here' : best ? 'Your first getaway here' : `Best bounty here ${old.toLocaleString('en')}`}.` : `${this.world.course.name}. ${this.me.health ? 'Boxed in' : 'Your car gave out'}, so the bounty is lost.`,
      [row(won ? 'Bounty' : 'Bounty lost', n.toLocaleString('en'), won), row('Chase', fmtTime(C.time)), row('Top heat', `${C.heat} of 5`), row('Takedowns', C.takedowns), row('Roadblocks beaten', C.dodged + C.smashed), row('Car health left', this.endHealth + '%')], 'Next road', true, this.seed !== 0, null, null, C.over); this.ui.show('results');
  }
  collect(me, p) {
    if (me === this.me) {
      this.say(p.big ? 'Boost filled' : me.boost > 0.99 ? 'Boost full' : 'Boost charged', 1.1); this.audio.can(p.big, this.canN = this.time - (this.canT ?? -9) < 1.2 ? (this.canN + 1) % 3 : 0); this.canT = this.time; this.gotT = 0.35; this.input.rumble(p.big ? 0.4 : 0.15, 90);
    }
    const col = p.big ? [9, 5, 1.2] : [1.4, 4.5, 10];
    for (let i = 0; i < (p.big ? 26 : 12); i++) { const a = Math.random() * TAU, q = 2 + Math.random() * 5; this.parts.add({ x: p.x, y: p.y + 0.9, z: p.z, vx: Math.sin(me.dir) * me.v * 0.8 + Math.cos(a) * q, vy: Math.random() * 5, vz: Math.cos(me.dir) * me.v * 0.8 + Math.sin(a) * q, s: 0.07 + Math.random() * 0.06, grow: -0.06, life: 0.3 + Math.random() * 0.35, r: col[0], g: col[1], b: col[2], a: 1, add: 1, grav: 5, drag: 1.2 }); }
  }
  /** One short line above the boost bar. */
  say(text, s) { this.note = text; this.noteT = s; }
  carBump(k) {
    // Sustained door contact can produce an impulse every physics step.
    if (this.time - (this.lastBump ?? -1) < 0.18) return;
    this.lastBump = this.time;
    this.bang(k * 0.35);
  }
  bang(k) { this.shake = Math.max(this.shake, k); this.audio.hit(k); this.input.rumble(k, 140 + k * 200); }
  director(dt) {
    const ui = this.ui, me = this.me; this.phaseT += dt;
    if (this.phase === 'intro' && this.chase && this.phaseT > 3.4) { this.phase = 'race'; this.phaseT = this.raceT = 0; this.live = this.jump = true; this.introCam = false; setStartLights(4); ui.hud(true); ui.brief('', ''); ui.count('Go'); this.audio.beep(true); this.audio.play(this.world.course.id, 1); }
    else if (this.phase === 'intro' && this.phaseT > 3.4) { this.phase = 'count'; this.phaseT = 0; this.jump = true; ui.hud(true); ui.brief('', ''); this.introCam = false; this.audio.play(this.world.course.id, 1); }
    else if (this.phase === 'count') {
      const n = Math.floor(this.phaseT / 0.95), up = me.input.throttle > 0.5;
      if (up && !this.revving) this.revT = this.phaseT;
      this.revving = up;
      if (n !== this.lastCount) {
        this.lastCount = n; setStartLights(n);
        if (n < 4) { ui.count(4 - n); this.audio.beep(false); }
        else {
          ui.count('Go'); this.audio.beep(true); this.phase = 'race'; this.phaseT = 0; this.live = true; this.raceT = 0;
          if (up && this.revT != null && this.revT >= 3.3) launch(me);
          for (const c of this.cars) if (c.ai?.trait?.launch) launch(c);
        }
      }
    }
    else if (this.phase === 'race') { if (this.slowT > 0) { this.slowT -= dt / this.slow; this.slow = this.slowT > 0 ? 0.32 : 1; } this.raceT += dt; this.audio.level = this.chase ? (this.chase.heat > 3 ? 2 : 1) : this.lapNo >= LAPS && this.kind !== 'trial' ? 2 : 1; } else if (this.phase === 'finish') { this.raceT += dt; this.slow = damp(this.slow, 1, 1.4, dt); if (this.chase?.over === 'busted' && !this.arrest && this.phaseT > 0.5) { this.arrest = new Arrest(this); this.parts.clear(); this.jump = true; this.slow = 1; if (!this.calm) ui.flash(0.55); this.audio.hit(0.5); } if (this.phaseT > (this.arrest ? 5.4 : 4.2)) this.finishUp(); } else if (this.phase === 'done') this.raceT += dt;
  }
  knockout() {
    const { active, cut, next } = elimination(this.cars, this.raceT);
    this.order = active;
    this.pos = this.me.out || active.indexOf(this.me) + 1;
    this.cutAt = next;
    if (!cut) return;
    if (!this.me.out && active.length > 1) {
      this.ui.toast(fullName(cut.name) + ' eliminated', 1300);
      this.audio.chime(true);
      return;
    }
    const win = !this.me.out; if (win) this.award('win'); const rows = [...active, ...this.cars.filter(c => c.out).sort((a, b) => a.out - b.out)];
    this.mode = 'standings';
    this.phase = 'done';
    this.live = this.input.playing = false;
    this.audio.hush(true);
    this.audio.chime(win);
    this.ui.results(win ? 'Last car standing' : ORD(this.pos) + ' place',
      this.world.course.name + ' · ' + (win ? 'All seven rivals eliminated' : 'Standings at ' + fmtTime(this.raceT)),
      rows.map((c, i) => ({ me: c === this.me, cells: [i + 1, fullName(c.name),
        c.out ? 'Out · ' + fmtTime((rows.length + 1 - c.out) * CUT_INTERVAL) : win ? 'Winner' : 'Racing'] })),
      'Next road', true, this.seed !== 0, store.get('suns', {})[this.world.course.id], this.earned && `New paint: ${this.earned}`);
    this.ui.show('results');
  }
  progress() {
    if (this.kind === 'elimination') return this.knockout();
    const N = this.world.track.N, me = this.me, trial = this.kind === 'trial', order = this.order = [...this.cars].sort((a, b) => (a.done ?? 1e9) - (b.done ?? 1e9) || b.progress - a.progress); this.pos = order.indexOf(me) + 1;
    for (const c of this.cars) { const lap = Math.floor(c.progress / N); if (lap > (c.best ?? 0) || (c.best == null && c.progress >= 0)) { const first = c.best == null; c.best = Math.max(0, lap); const sun = c === me && c.done == null && this.crossed(first, lap); // laps on autopilot after the finish do not count
      if (!trial && lap >= LAPS && c.done == null) { const at = this.wasT ?? this.raceT; /* where between the last two frames it crossed */ c.done = this.raceT - (this.raceT - at) * clamp((c.progress - LAPS * N) / Math.max(1e-6, c.progress - (c.was ?? c.progress))); if (c === me) { this.phase = 'finish'; this.phaseT = 0; this.slow = 0.35; this.finalPos = order.indexOf(me) + 1; this.ui.hud(false); this.input.playing = false; this.ui.finale(this.finalPos === 1 ? 'You win' : `${ORD(this.finalPos)} place`, sun ? 'Target lap beaten' + sun : this.world.course.name, this.finalPos === 1 ? 'away' : ''); this.audio.chime(this.finalPos < 4); this.audio.play(this.world.course.id, 1); me.ai = new Driver(0.8, Math.random); me.input.drift = me.input.direct = false; this.film = new Film(); } } } }
    for (const c of this.cars) c.was = c.progress; this.wasT = this.raceT;
    this.lapNo = clamp(Math.floor(me.progress / N) + 1, 1, trial ? 99 : LAPS); if (this.phase !== 'race') return;
    this.teach(); if (this.pos !== this.lastPos && this.raceT > 3) { if (this.pos < this.lastPos) { const o = order[this.pos], R = this.camera.matrixWorld.elements, dx = o.x - me.x, dz = o.z - me.z; this.audio.overtake((dx * R[0] + dz * R[2]) / (Math.hypot(dx, dz) || 1)); } this.lastPos = this.pos; }
    if (trial && me.best != null) { const lt = this.raceT - this.lapStart; if (this.rec.length < 1500 && lt >= this.rec.length * 0.1) this.rec.push([+me.x.toFixed(2), +me.y.toFixed(2), +me.z.toFixed(2), +wrapPi(me.yaw).toFixed(3)]); }
  }
  /** Three short hints on someone's first drive, each shown when it is useful. */
  teach() {
    if ((this.taught ??= store.get('taught4', 0)) > 2) return; const c = this.me, pad = this.input.gamepad(), touch = this.input.isTouch, say = (n, t) => { this.taught = n; store.set('taught4', n); this.ui.toast(t, 3400); };
    if (this.taught < 1 && this.raceT > 4 && Math.abs(this.world.track.k[mod(Math.round(c.f + c.v * 1.4 / this.world.track.ds), this.world.track.N)]) > 0.009) say(1, `${touch ? 'Tap the pedal' : pad ? 'Tap the left trigger' : 'Tap Down'} while steering to drift`); else if (this.taught === 1 && this.raceT > 10 && c.boost > 0.45 && !c.drifting) say(2, `${touch ? 'Tap Boost' : pad ? 'Tap X' : 'Tap Space'} to use your boost`); else if (this.taught === 2 && c.level === 1 && c.mark && c.boost > c.mark[1] + 0.12) say(3, 'Tap boost again in the striped block')
  }
  crossed(first, lap) {
    const id = this.record, mixed = this.mixed; this.mixed = false; if (first) { this.lapStart = this.raceT; this.rec = []; return; } const t = this.raceT - this.lapStart; this.lapStart = this.raceT; this.laps.push(t); const [gold, long] = targets(this.world.course.id, this.day); const sun = t <= gold && this.award('lap'), say = (s, ms) => { if (!sun) this.ui.toast(s, ms); }; if (sun) { this.ui.toast('Target lap beaten' + sun, 2600, true); this.audio.chime(true); } if (t <= long) this.award('long'); const old = this.best.lap;
    if (this.kind === 'trial' && !mixed && (!this.ghostRun || t < this.ghostRun.t)) { this.ghostRun = { t, p: this.rec, car: S.car }; store.set('ghost.' + id, this.ghostRun); }
    if (!mixed && (!old || t < old)) { this.best = { ...this.best, lap: t }; store.set('best.' + id, this.best); say(old ? `Best lap, ${(old - t).toFixed(2)} faster` : `First lap ${fmtTime(t)}`, 2200); this.audio.chime(true); } else if (lap === LAPS - 1 && this.kind !== 'trial') { say(mixed ? 'Final lap. No record for the last one: traffic changed' : 'Final lap', mixed ? 2600 : 1800); this.audio.chime(true); } else say(fmtTime(t) + (mixed ? ', no record: traffic changed' : ''), mixed ? 2600 : 1600); this.rec = []; return sun;
  }
  finishUp() {
    if (this.chase) return this.chaseUp(); this.phase = 'done'; const N = this.world.track.N, c = this.world.course, ui = this.ui; const rows = this.order.map(k => ({ k, t: k.done ?? this.raceT + (LAPS * N - k.progress) * this.world.track.ds / 52 })).sort((a, b) => a.t - b.t), win = rows[0].t, pos = this.finalPos;
    if (this.tour) rows.forEach((r, i) => { this.tour.pts[r.k.name] += POINTS[i]; }); const cells = rows.map((r, i) => ({ me: r.k === this.me, cells: [i + 1, fullName(r.k.name), i ? '+' + (r.t - win).toFixed(2) : fmtTime(r.t), ...(this.tour ? ['+' + POINTS[i]] : [])] })), best = Math.min(...this.laps);
    const T = this.tally; if (pos === 1) this.award('win');
    if (!T.done && (this.day.goal === 'clean' ? !T.hurt : this.day.goal === 'podium' && pos <= 3)) { T.done = true; this.award('goal'); }
    const suns = store.get('suns', {})[c.id], note = [this.goalLine() + (T.done ? '' : ' · missed'), this.earned && `New paint: ${this.earned}`].filter(Boolean).join('. ');
    if (this.tour && this.tour.i === 3) { const st = Object.entries(this.tour.pts).sort((a, b) => b[1] - a[1] || (a[0] === 'You' ? -1 : 1)), p = st.findIndex(x => x[0] === 'You') + 1, mine = this.tour.pts.You, old = store.get('tour', null); if (!old || mine > old.pts) store.set('tour', { pts: mine, pos: p }); ui.results(p === 1 ? 'The day is yours' : `${ORD(p)} for the day`, `You finished ${ORD(pos)} at ${c.name} and ${mine} points in all.`, st.map(([n, v], i) => ({ me: n === 'You', cells: [i + 1, fullName(n), v + (v === 1 ? ' point' : ' points')] })), null, false, false, suns, note); }
    else if (this.tour) { const st = Object.entries(this.tour.pts).sort((a, b) => b[1] - a[1]), p = st.findIndex(x => x[0] === 'You') + 1, nx = COURSES[this.tour.i + 1]; cells.forEach((r, i) => r.cells.push(this.tour.pts[rows[i].k.name] + (this.tour.pts[rows[i].k.name] === 1 ? ' point' : ' points'))); ui.results(pos === 1 ? 'First' : ORD(pos), `Best lap ${fmtTime(best)}. You are ${ORD(p)} for the day.`, cells, `On to ${nx.name}, ${nx.hour}`, false, false, suns, note); }
    else ui.results(pos === 1 ? 'You win' : ORD(pos), `Best lap ${fmtTime(best)} at ${c.name}.`, cells, 'Next road', true, this.seed !== 0, suns, note); ui.show('results');
  }
  /* ---------- particles, marks, sounds ---------- */
  sparks(x, y, z, c, n) { for (let i = 0; i < n; i++) this.parts.add({ x, y, z, vx: Math.sin(c.dir) * c.v * 0.7 + (Math.random() - 0.5) * 9, vy: 2 + Math.random() * 5, vz: Math.cos(c.dir) * c.v * 0.7 + (Math.random() - 0.5) * 9, s: 0.028, grow: -0.015, life: 0.3 + Math.random() * 0.4, r: 12, g: 6, b: 2, a: 1, add: 1, grav: 16, drag: 0.6 }); }
  effects(c, i, dt) {
    if (c.out) return;
    const s = c.spec, you = c === this.me, cam = this.camera.position, d2 = (c.x - cam.x) ** 2 + (c.z - cam.z) ** 2; for (const e of c.events) {
      if (e[0] === 'smash') {
        const p = this.world.hazards.items[e[1]];
        this.sparks(p.x, p.y + 0.6, p.z, c, 16);
        for (let j = 0; j < 14; j++) this.parts.add({
          x: p.x, y: p.y + 0.5, z: p.z, vx: Math.random() * 15 - 7.5, vy: Math.random() * 9,
          vz: Math.random() * 15 - 7.5, s: 0.22, grow: -0.15, life: 0.55, r: 1, g: 0.2, b: 0.02, a: 1, grav: 18, drag: 1 });
        if (you) this.bang(0.45);
      }
      if (e[0] === 'log') this.logHit(c, e, d2);
      if (e[0] === 'headon') { this.headOn(c, this.traffic?.list[e[1]], e[2]); if (you) this.shouted(e[1], 100); }
      if (e[0] === 'scuff') { const v = this.traffic?.list[e[1]]; if (v) this.sparks((c.x + v.x) / 2, c.y + 0.6, (c.z + v.z) / 2, c, 14); if (you) { this.bang(e[2]); this.shouted(e[1], e[3]); } }
      if (e[0] === 'shunt') { this.sparks(c.x + Math.sin(c.yaw) * c.spec.L * 0.45, c.y + 0.5, c.z + Math.cos(c.yaw) * c.spec.L * 0.45, c, 4 + e[1] * 14); if (you) this.bang(e[1] * 0.7); }
      if (e[0] === 'wreck') this.sparks(c.x, c.y + 0.6, c.z, c, 45);
      if (e[0] === 'wall') { const sd = e[2]; this.sparks(c.x + c.r.rx * sd * s.hw, c.y + 0.5, c.z + c.r.rz * sd * s.hw, c, 5 + e[1] * 22); if (you) this.bang(e[1]); } if (!you || this.mode !== 'race') continue; if (e[0] === 'repaired') { this.say('Repaired · Shield active', 1.5); this.audio.beep(true); }
      if (e[0] === 'damage' && this.running) this.tally.hurt++;
      if ((e[0] === 'pass' || e[0] === 'route') && this.running) this.tally[e[0]]++;
      if (e[0] === 'boost' && e[1] === 2 && this.running) this.tally.perfect++;
      if (e[0] === 'damage') this.say(`${e[1]}  −${e[2]}% health`, 1.2);
      if (e[0] === 'stunt') { this.say('Barrel roll  +25%', 1.4); this.audio.chime(true); this.gotT = 0.35; }
      if (e[0] === 'near') { this.say('Near miss  +10%', 1.1); this.gotT = 0.3; this.audio.pop(0.35); this.shouted(e[1], null); }
      if (e[0] === 'ducked') { this.say(`${e[2] ? 'Under the log' : 'Log dodged'}  +8%`, 1.2); this.gotT = 0.3; this.audio.pop(0.35); }
      if (e[0] === 'launch') this.ui.toast('Perfect start');
      if (e[0] === 'pass') { this.say('Clean pass  +16%', 1.1); this.gotT = 0.3; this.audio.pop(0.35); }
      if (e[0] === 'land') { this.audio.land(clamp(e[1] / 14)); this.shake = Math.max(this.shake, clamp(e[1] / 22, 0, 0.6)); if (e[2] > 0.55 && this.live) this.ui.toast(`Air ${e[2].toFixed(1)} s`, 1000); } if (e[0] === 'boost') { const l = e[1]; this.audio.boost(l); this.shake = Math.max(this.shake, [0, 0.2, 0.3, 0.34, 0.6][l]); this.input.rumble(l * 0.2, 120 + l * 60); if (l > 1) this.say(['', '', 'Perfect boost', 'Hard boost', 'Full blast'][l], 1.3); if (l === 4) this.ui.flash(0.16); } if (e[0] === 'driftEnd') { this.driftHold = 1.15; this.audio.pop(0.5); this.input.rumble(0.2, 85); this.shake = Math.max(this.shake, 0.12); } }
    if (d2 > 170 * 170) return; this.smoulder(c, s, you, dt);
    if (c.repair) {
      if (Math.random() < 18 * dt) this.parts.add({ x: c.x, y: c.y + 0.8, z: c.z, vx: Math.random() - 0.5, vy: 2, vz: 0,
        s: 0.5, grow: 1.4, life: 1.1, r: 0.1, g: 0.1, b: 0.12, a: 0.65, grav: -0.4, drag: 0.4 });
      return;
    }
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -fz, rz = fx, night = this.world.course.id === 'night', id = this.world.course.base || this.world.course.id, slide = c.grounded ? clamp(Math.abs(c.slip) * 2 - 0.25) * clamp(c.v / 14) : 0, spin = c.wheelspin, brk = c.input.brake && c.v > 12 && c.grounded ? 0.5 : 0, tq = Math.max(slide, spin * 0.7, brk * 0.5), dust = (c.offroad || (c.road.trail && c.grounded) || (this.day.sky === 'sand' && c.slick > 0.3)) && c.v > 8 && this.day.sky !== 'rain', rain = this.day.sky === 'rain' && c.grounded && !c.route, pool = rain ? this.world.track.surface.at(c.f, c.r.lat) : 0, wet = rain && c.v > 16 ? 0.25 + pool : 0, sc = U.uSunCol.value, hz = U.uHorizon.value;
    this.puddle(c, s, you, pool, d2, dt);
    for (const sd of wet ? [-1, 1] : []) if (Math.random() < wet * 46 * dt * (you ? 1 : 0.6)) { // spray off the back wheels, a sheet of it from standing water
      const k = 0.35 + Math.random() * 0.4, side = pool > 0.3 ? sd * (1 + Math.random() * 3.5) : (Math.random() - 0.5) * 1.5, L = 0.5, gray = (hz.r + hz.g + hz.b) / 3;
      this.parts.add({ x: c.x - fx * s.wb / 2 + rx * sd * s.hw, y: c.y + 0.15, z: c.z - fz * s.wb / 2 + rz * sd * s.hw, vx: Math.sin(c.dir) * c.v * k + rx * side, vy: 0.8 + pool * 2.6 * Math.random(), vz: Math.cos(c.dir) * c.v * k + rz * side, s: 0.16, grow: 1.5, life: 0.35 + Math.random() * 0.4, r: lerp(gray, hz.r, 0.3) * L + 0.12, g: lerp(gray, hz.g, 0.3) * L + 0.13, b: lerp(gray, hz.b, 0.3) * L + 0.15, a: 0.16 + pool * 0.22, drag: 1.8, grav: 3 });
    }
    for (const sd of [-1, 1]) {
      const wx = c.x - fx * s.wb / 2 + rx * sd * (s.hw - 0.12), wz = c.z - fz * s.wb / 2 + rz * sd * (s.hw - 0.12), gy = c.y + (c.r.slope * ((wx - c.x) * c.r.rx + (wz - c.z) * c.r.rz)) - c.r.grade * s.wb / 2 * Math.cos(c.yaw - c.r.yaw);
      if (c.grounded && (tq > 0.12 || night)) this.world.skids.mark(i * 4 + (sd > 0 ? 1 : 0), wx, gy + 0.075, wz, rx, rz, 0.13, night ? 0.3 : clamp(tq * 0.75), this.time);
      const rate = (tq > 0.2 ? tq * (slide ? 56 : 34) : 0) + (dust ? 26 : 0) + (night && c.v > 14 ? 11 : 0) + (id === 'noon' && c.v > 30 ? 5 : 0); if (Math.random() < rate * dt * (you ? 1 : 0.55)) { const base = night ? [0.85, 0.93, 1.05] : dust || id === 'noon' ? { dawn: [0.42, 0.36, 0.28], noon: [0.78, 0.46, 0.26], dusk: [0.68, 0.52, 0.34], jungle: [0.52, 0.26, 0.14], dark: [0.34, 0.27, 0.2] }[id] : [0.8, 0.78, 0.8], L = night ? 0.3 : 0.55; this.parts.add({ x: wx - fx * 0.4, y: gy + 0.2, z: wz - fz * 0.4, vx: Math.sin(c.dir) * c.v * 0.28 + (Math.random() - 0.5) * 2, vy: 0.7 + Math.random() * 1.4, vz: Math.cos(c.dir) * c.v * 0.28 + (Math.random() - 0.5) * 2, s: 0.3 + 0.26 * tq, grow: night || dust ? 2.4 : 2.9, life: (slide ? 0.42 : 0.7) + Math.random() * 0.5, r: base[0] * (sc.r * L + hz.r * 0.35), g: base[1] * (sc.g * L + hz.g * 0.35), b: base[2] * (sc.b * L + hz.b * 0.35), a: (dust ? 0.4 : night ? 0.26 : 0.34 + slide * 0.22) * (0.5 + tq * 0.6), drag: 2.2, grav: night ? 1.2 : -0.2 }); }
    }
    if (c.boosting && Math.random() < dt * 60) { const v = this.views[i], ex = v.body.exhaust, col = BOOST[c.level]; v.localToWorld(tmp.set(ex[0] * (Math.random() < 0.5 ? -1 : 1), ex[1], ex[2] - 0.5)); this.parts.add({ x: tmp.x, y: tmp.y, z: tmp.z, vx: Math.sin(c.dir) * c.v * 0.7 + (Math.random() - 0.5) * 3, vy: Math.random() * 1.6, vz: Math.cos(c.dir) * c.v * 0.7 + (Math.random() - 0.5) * 3, s: 0.035 + Math.random() * 0.03, grow: -0.03, life: 0.15 + Math.random() * 0.25, r: col.edge[0], g: col.edge[1], b: col.edge[2], a: 1, add: 1, drag: 1, grav: 2 }); }
    if (c.scrape > 0.3 && Math.random() < dt * 30) { const sd = Math.sign(c.r.lat); this.sparks(c.x + c.r.rx * sd * s.hw, c.y + 0.45, c.z + c.r.rz * sd * s.hw, c, 2); }
  }
  /** Standing water: a sheet of it goes up on both sides as the wheels hit it, and more for as long as they are in it. */
  puddle(c, s, you, pool, d2, dt) {
    const hard = clamp((Math.abs(c.v) - 5) / 50), k = hard * pool, into = pool > 0.35 && !c.wading && hard > 0.05; if (pool > 0.35) c.wading = true; else if (pool < 0.12) c.wading = false;
    if (you) this.wade = k; if (k < 0.03) return; const seat = you && S.cam === 2; if (seat) this.glass.spray(k, dt);
    if (into && this.mode === 'race') { const R = this.camera.matrixWorld.elements, d = you ? 0 : Math.sqrt(d2); if (d < 70) this.audio.splash(hard, you ? 0 : ((c.x - this.camera.position.x) * R[0] + (c.z - this.camera.position.z) * R[2]) / (d || 1), d); if (you) { this.shake = Math.max(this.shake, 0.1 + hard * 0.16); this.input.rumble(0.25 + hard * 0.3, 130); } if (seat) { this.glass.hit(hard); this.audio.patter(hard); } }
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), hz = U.uHorizon.value, light = (hz.r + hz.g + hz.b) * 0.3 + 0.3, vx = Math.sin(c.dir) * c.v, vz = Math.cos(c.dir) * c.v, few = you ? 1 : 0.4, ahead = seat ? 0.3 : 0; // from the driver's seat only what flies forward shows
    const wing = (sd, mist) => {
      const front = Math.random() < 0.5, at = s.wb * (front ? 0.44 : -0.44), q = 0.35 + Math.random() * 0.65, out = q * (3 + hard * 8), up = (0.35 + Math.random() * 0.65) * q * (2.6 + hard * 5.4) * (1 + ahead), keep = front ? 0.8 + ahead + Math.random() * 0.3 : 0.6 + Math.random() * 0.3, g = light * (0.85 + Math.random() * 0.5);
      const o = { x: c.x + fx * at - fz * sd * s.hw, y: c.y + 0.14, z: c.z + fz * at + fx * sd * s.hw, vx: vx * keep - fz * sd * out, vy: up, vz: vz * keep + fx * sd * out, r: lerp(g, hz.r, 0.2) * 0.94, g: lerp(g, hz.g, 0.2), b: lerp(g, hz.b, 0.2) * 1.08 }; if (!mist && Math.random() < 0.2) { o.r = light * 0.3; o.g = light * 0.21; o.b = light * 0.13; } // a little of the road's dirt comes with it
      this.parts.add(mist ? { ...o, y: o.y + 0.25, s: 0.14, grow: 0.7 + hard * 0.5, life: 0.3 + Math.random() * 0.3, a: 0.13 + hard * 0.09, drag: 1.2, grav: 5 } : { ...o, s: 0.012 + Math.random() ** 2 * 0.034, grow: 0.02, st: 1.5 + Math.random() * 4.5, rot: Math.atan2(up, sd * out), life: 0.35 + Math.random() * 0.45, a: 0.95, drag: 0.5, grav: 13 }); // drops are drawn out along their way up
    };
    for (const sd of [-1, 1]) { for (let n = Math.floor(((into ? 45 + hard * 55 : 0) + (90 + 290 * k) * dt) * few + Math.random()); n > 0; n--) wing(sd, false); for (let n = Math.floor(((into ? 3 + hard * 5 : 0) + (6 + 20 * k) * dt) * few + Math.random()); n > 0; n--) wing(sd, true); }
  }
  /** A hurt engine smokes, white at first and then black, with a lick of flame near the end. */
  smoulder(c, s, you, dt) {
    if (c.health > 55) return; const k = clamp((55 - c.health) / 55), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), nose = s.L * 0.36, side = (0.65 + Math.random() * 0.18) * s.hw, vx = Math.sin(c.dir) * c.v, vz = Math.cos(c.dir) * c.v, x = c.x + fx * nose - fz * side, z = c.z + fz * nose + fx * side, y = c.y + s.roofY * 0.62;
    for (let n = (8 + k * 38) * dt; n > Math.random(); n--) { const g = lerp(0.62, 0.07, smooth(0.15, 0.85, k)); this.parts.add({ x, y, z, vx: vx * 0.94 - fz * 1.3, vy: 2.8 + Math.random() * 1.6, vz: vz * 0.94 + fx * 1.3, s: 0.26, grow: 1.5 + k, life: 0.6 + Math.random() * 0.5, r: g, g, b: g * 1.04, a: (0.45 + k * 0.45) * (you && S.cam < 2 ? 0.85 : you ? 0.3 : 1), drag: 0.35, grav: -1.2 }); /* up and off to one side, clear of the camera behind */ }
    if (c.health < 22 && Math.random() < 26 * dt) this.parts.add({ x, y: y - 0.05, z, vx: vx * 0.97, vy: 2.2 + Math.random(), vz: vz * 0.97, s: 0.29, grow: -0.2, life: 0.24 + Math.random() * 0.16, r: 6, g: 1.9, b: 0.25, a: 0.8, add: 1, drag: 0.4 });
  }
  /** A swinging log caught someone: bark and splinters, and a deep knock. */
  logHit(c, [, i, k, push], d2) {
    const p = this.world.hazards.items[i]; if (this.lan.racing) p.kick = { t: this.world.hazards.time, push }; if (d2 > 200 * 200) return; const x = c.x + Math.sin(c.yaw) * c.spec.L * 0.3, y = c.y + 0.8, z = c.z + Math.cos(c.yaw) * c.spec.L * 0.3, vx = Math.sin(c.dir) * c.v * 0.5, vz = Math.cos(c.dir) * c.v * 0.5;
    for (let n = 0; n < 10 + k * 26; n++) { const a = Math.random() * TAU, q = 2 + Math.random() * 7, g = 0.5 + Math.random() * 0.7; this.parts.add({ x, y, z, vx: vx + Math.cos(a) * q, vy: 1.5 + Math.random() * 6, vz: vz + Math.sin(a) * q, s: 0.035 + Math.random() * 0.06, st: 1 + Math.random() * 3, grow: -0.02, life: 0.5 + Math.random() * 0.7, r: 0.42 * g, g: 0.24 * g, b: 0.11 * g, a: 1, grav: 15, drag: 0.6 }); }
    const R = this.camera.matrixWorld.elements, d = Math.sqrt(d2); this.audio.log(c === this.me ? 1 : 0.7 / (1 + d / 18), c === this.me ? 0 : ((c.x - this.camera.position.x) * R[0] + (c.z - this.camera.position.z) * R[2]) / (d || 1)); if (c === this.me && this.mode === 'race') this.bang(0.35 + k * 0.5);
  }
  /** Two cars met nose to nose. Metal, glass and dust, and a breath of slow motion if one of them was yours. */
  headOn(c, v, k) {
    if (!v) return; const x = (c.x + v.x) / 2, y = c.y + 0.7, z = (c.z + v.z) / 2, you = c === this.me, near = Math.hypot(x - this.camera.position.x, z - this.camera.position.z); if (near > 260) return; this.sparks(x, y, z, c, 50);
    for (let i = 0; i < 26; i++) { const a = Math.random() * TAU, q = 3 + Math.random() * 9; this.parts.add({ x, y, z, vx: Math.cos(a) * q, vy: 2 + Math.random() * 8, vz: Math.sin(a) * q, s: 0.05 + Math.random() * 0.07, grow: -0.03, life: 0.6 + Math.random() * 0.7, r: 0.7, g: 0.8, b: 0.9, a: 0.9, grav: 14, drag: 0.5 }); }
    for (let i = 0; i < 12; i++) this.parts.add({ x, y, z, vx: Math.random() * 8 - 4, vy: 1 + Math.random() * 3, vz: Math.random() * 8 - 4, s: 0.7, grow: 2.6, life: 0.8 + Math.random() * 0.7, r: 0.16, g: 0.15, b: 0.15, a: 0.5, drag: 1.6, grav: -0.5 });
    if (!you || this.mode !== 'race') { if (near < 160) this.audio.hit(0.5 * (1 - near / 160)); return; }
    this.shake = 1; this.audio.hit(1); this.audio.land(1); this.input.rumble(1, 420); if (!this.calm) this.ui.flash(0.4); if (!this.lan.racing && !this.calm) { this.slowT = 0.7; this.slow = 0.32; }
  }
  /** The driver you ran into has something to say about it: a "hey!" for a scrape, worse for a proper crash. A very close pass (`cost` null) gets an "oi, watch it!" now and then. */
  shouted(id, cost) { const v = this.traffic?.list[id], me = this.me, R = this.camera.matrixWorld.elements; if (!v || this.mode !== 'race' || this.phase !== 'race') return; const dx = v.x - me.x, dz = v.z - me.z; this.audio.shout(v, cost, (dx * R[0] + dz * R[2]) / (Math.hypot(dx, dz) || 1)); }
  /** Horns, the rush of air as they go by, and smoke from the wrecks. */
  others(dt) {
    const T = this.traffic, me = this.me; if (!T || !me || !this.live || this.mode !== 'race') return; const R = this.camera.matrixWorld.elements, near = [];
    for (const v of T.list) {
      const dx = v.x - me.x, dz = v.z - me.z, d = Math.hypot(dx, dz); if (d > 200) { v.honk = v.whoosh = false; v.said = 0; continue; }
      if (v.tossed) { if (Math.random() < 14 * dt) this.parts.add({ x: v.x, y: v.y + 0.9, z: v.z, vx: Math.random() - 0.5, vy: 2.2, vz: Math.random() - 0.5, s: 0.5, grow: 1.5, life: 1.2, r: 0.09, g: 0.09, b: 0.1, a: 0.6, grav: -0.4, drag: 0.4 }); continue; }
      const ahead = T.gap(v.p, me.f), across = Math.abs(me.r.lat - v.lat), way = Math.max(1, me.v + v.v) * this.slow; // the clock may be running slow, the sound card's is not
      near.push({ v, d, eta: ahead / way, across, pan: (dx * R[0] + dz * R[2]) / (d || 1), lane: me.v > 14 && across < 2.1 });
    }
    this.audio.traffic(near, this.phase === 'race' && me.v > 14 && !me.repair && !me.route);
  }
  /** Say why nothing happens when a full car stands in a canister's ring. */
  noRoom() {
    const c = this.me; if (c.boost < 1 || c.level || c.repair || c.done != null || this.phase !== 'race' || this.time < (this.fullT ?? 0) || this.noteT > 0) return;
    for (const p of this.world.pickups.list) if (!(p.gone > 0) && (p.route || 0) === c.route && (p.x - c.x) ** 2 + (p.z - c.z) ** 2 < 9 && Math.abs(p.y - c.y) < 2.6) { this.say('Boost already full', 1.4); this.fullT = this.time + 4; return; }
  }
  /** Something fell off. */
  losePart(v, part, c) { this.debris.drop(v, part, c); this.sparks(c.x, c.y + 0.4, c.z, c, 6); if (c === this.me && this.mode === 'race') { this.audio.hit(0.32); if (!c.repair) this.say({ wing: 'Rear wing gone', lip: 'Front splitter gone', mirrorL: 'Mirror gone', mirrorR: 'Other mirror gone' }[part.name], 1.2); } }
  /* ---------- ghost ---------- */
  makeGhost() { const g = new THREE.Group(); g.visible = false; this.ghostMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { c: { value: new THREE.Color('#fff') } }, vertexShader: 'varying vec3 n; varying vec3 v; void main(){ vec4 w = modelMatrix*vec4(position, 1.); n = mat3(modelMatrix)*normal; v = cameraPosition - w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying vec3 n; varying vec3 v; uniform vec3 c; void main(){ float d = length(v), f = pow(1. - abs(dot(normalize(n), v/d)), 1.6); gl_FragColor = vec4(c*(.10 + f*.75)*smoothstep(3., 11., d), 0.); }' }); this.scene.add(g); return g; }
  updateGhost() { const r = this.ghostRun, g = this.ghost, t = this.raceT - this.lapStart; if (!r || this.kind !== 'trial' || this.me?.best == null || t > r.t || !['race', 'paused'].includes(this.mode)) { g.visible = false; return; } if (g.userData.car !== r.car) { g.userData.car = r.car; g.clear(); const v = new CarView(CARS[r.car], LIVERIES[0], false); for (const k of ['paint', 'glass']) g.add(effects(new THREE.Mesh(v.body[k], this.ghostMat))); v.dispose(); } const f = t / 0.1, i = Math.floor(f), a = r.p[Math.min(i, r.p.length - 1)], b = r.p[Math.min(i + 1, r.p.length - 1)]; if (!a) return; const u = f - i; g.position.set(lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)); g.rotation.y = a[3] + wrapPi(b[3] - a[3]) * u; g.visible = true; g.x = g.position.x; g.z = g.position.z; }
  /* ---------- cameras ---------- */
  /** The film cameras: the arrest if there is one, otherwise shots that follow you, or a car near the front in the menu. */
  cine(dt) {
    const lead = this.mode === 'race' ? this.me : this.cars[Math.min(2, this.cars.length - 1)], page = this.ui.screen === 'results' && this.camera.aspect > 1; this.panel = damp(this.panel || 0, page ? 1 : 0, 3, dt);
    const [fov, jump] = this.arrest ? this.arrest.frame(dt, this.cp, this.ct, this.panel * 3) : (this.film ||= new Film()).frame(this.world, lead, dt, this.cp, this.ct); this.fov = fov; if (jump) this.jump = true;
    this.cp.y = Math.max(this.cp.y, this.world.terrain.at(this.cp.x, this.cp.z) + 0.8);
  }
  cam(dt) {
    const c = this.me, C = this.camera, T = this.world.terrain; let blur = 0, ca = 0, seat = false; const old = tmp2.copy(C.position).clone(); this.roll = 0;
    if (this.ph3) { const p = this.ph3; this.ct.set(c.x + p.x, c.y + 0.7 + p.y, c.z + p.z); this.cp.set(this.ct.x + Math.sin(p.a) * Math.cos(p.e) * p.d, this.ct.y - 0.2 + Math.sin(p.e) * p.d, this.ct.z + Math.cos(p.a) * Math.cos(p.e) * p.d); this.cp.y = Math.max(this.cp.y, T.at(this.cp.x, this.cp.z) + 0.5); this.fov = 42; }
    else if (this.mode === 'show') { this.orbit += dt * 0.16; const wide = C.aspect > 1.1, d = wide ? 6.6 : 8.6, a = c.yaw + this.orbit; this.cp.set(c.x + Math.sin(a) * d, c.y + 1.35, c.z + Math.cos(a) * d); const rx = Math.cos(a), rz = -Math.sin(a), off = wide ? -1.35 : 0; this.ct.set(c.x + rx * off, c.y + (wide ? 0.35 : -0.9), c.z + rz * off); this.fov = 42; }
    else if (this.mode === 'menu' || (this.mode === 'race' && ['finish', 'done'].includes(this.phase) && !(this.chase?.over === 'busted' && !this.arrest))) this.cine(dt);
    else if (this.introCam) { const u = smooth(0, 3.4, this.phaseT), a = c.yaw + lerp(2.2, 3.5, u), d = lerp(15, 6.5, u); this.cp.set(c.x + Math.sin(a) * d, c.y + lerp(6.5, 2.2, u), c.z + Math.cos(a) * d); this.ct.set(c.x + Math.sin(c.yaw) * lerp(14, 3, u), c.y + 1.2, c.z + Math.cos(c.yaw) * lerp(14, 3, u)); this.fov = 50; }
    else {
      const u = clamp(c.v / c.spec.vmax, 0, 1.25), back = this.input.back, wrecked = !!c.repair, inside = S.cam === 2 && !wrecked;
      // Follow the line of travel while the tail swings out. Look into the
      // corner so the car moves to the outside of the picture, clear of the exit.
      const look = c.yaw + c.slip * 0.82;
      if (!wrecked || this.jump) this.cy = this.jump || this.cy == null ? look : this.cy + wrapPi(look - this.cy) * (1 - Math.exp(-(7.5 + u * 3) * dt));
      const swing = !back && !wrecked && !this.calm ? c.slip * smooth(0.08, 0.42, Math.abs(c.slip)) : 0;
      this.driftPan = this.jump ? 0 : damp(this.driftPan || 0, swing, 8, dt);
      this.bz = damp(this.jump ? 0 : this.bz ?? 0, c.boosting ? [0, 0.8, 1.05, 1.1, 1.35][c.level] : c.surge > 0 ? 0.45 : 0, 6, dt);
      // Keep the pullback through linked turns, even as slip crosses zero.
      // Let it settle more slowly on exit so the boost doesn't snap the view.
      const pull = c.drifting && !inside && !back && !wrecked && !this.calm ? 1 : 0;
      this.driftZoom = this.jump || inside || back || this.calm ? 0 : damp(this.driftZoom || 0, pull, pull ? 5 : 3.6, dt);
      const low = S.cam === 0, fv = low ? 53 : S.cam === 2 ? 74 : 60;
      this.fov = damp(this.jump ? fv : this.fov, fv + u * (low ? 9 : 15) + this.bz * 10 + this.driftZoom * 3, 5, dt);
      if (inside) { seat = !back; this.yy = null; dashboardView(c, back, this.cp, this.ct); this.roll = -c.roll * 0.5; }
      else { const far = S.cam === 1, d = (far ? 8.4 : 5.8) + u * 0.38 - this.bz * 0.36 + this.driftZoom * (far ? 1.2 : 1.05) + (C.aspect < 0.9 ? 1.6 : 0), h = (far ? 3.1 : 1.96) + this.driftZoom * 0.49, a = this.cy + (back ? Math.PI : 0); this.yy = chaseHeight(this.jump ? null : this.yy, c, dt); this.gp = this.jump ? c.pitch : damp(this.gp ?? 0, clamp(c.pitch, -0.12, 0.12), 4, dt); this.cp.set(c.x - Math.sin(a) * d, this.yy + h + this.gp * d * 0.75, c.z - Math.cos(a) * d); const lead = back ? 0 : this.driftPan * clamp((C.aspect - 1.2) * 3.5, 0, 3.3);
        this.ct.set(c.x + Math.sin(a) * 7 - Math.cos(a) * lead, this.yy + (far ? 1.05 : 1.35) - this.gp * 7, c.z + Math.cos(a) * 7 + Math.sin(a) * lead);
        this.roll = this.calm ? 0 : c.slip * 0.055 + c.steer * u * 0.012; const t = c.road; t.locate(this.cp.x, this.cp.z, c.f, this.cq || (this.cq = {}), 10); const lim = t.edgeAt(this.cq.f) - 0.25, main = this.world.track; let free = Math.abs(this.cq.lat) <= lim; if (!free && main.trails.length) { const q = main.locate(this.cp.x, this.cp.z, c.f, this.cm ||= {}, 14); free = c.route ? Math.abs(q.lat) < main.edge - 0.25 : !!main.gap(q.f, q.lat); } /* near a side road the view may hang over either one */ if (!free) { const o = this.cq.lat - Math.sign(this.cq.lat) * lim; this.cp.x -= this.cq.rx * o; this.cp.z -= this.cq.rz * o; } this.cp.y = Math.max(this.cp.y, this.cq.y0 + clamp(this.cq.lat, -lim, lim) * this.cq.slope + 0.9); }
      blur = smooth(0.55, 1.2, u) * 0.10 + this.bz * 0.09; ca = this.bz * 0.2 + this.shake * 0.4; if (S.shake) this.shake = Math.max(this.shake, c.offroad ? 0.1 * u : 0, u > 0.98 ? 0.03 + this.bz * 0.05 : 0);
    }
    C.position.copy(this.cp); C.up.set(0, 1, 0); this.shake = damp(this.shake, 0, 5.5, dt); if (S.shake && this.shake > 0.004 && !this.ph3) { const k = this.shake * (seat ? 0.045 : 0.24), n = this.time * 31; C.position.x += Math.sin(n * 1.1) * k; C.position.y += Math.sin(n * 1.7 + 1) * k; C.position.z += Math.cos(n * 1.3) * k; } C.lookAt(this.ct); if (this.roll) C.rotateZ(this.roll); if (this.phase === 'done' && this.panel && !this.arrest) C.rotateY(Math.atan(0.42 * this.panel * Math.tan(this.fov * Math.PI / 360) * C.aspect)); /* the car moves clear of the results */ C.fov = C.aspect < 1 ? Math.min(100, this.fov * lerp(1.5, 1, clamp(C.aspect))) : this.fov; C.updateProjectionMatrix(); C.updateMatrixWorld();
    if (c) { const hz = U.uHorizon.value, l = (hz.r + hz.g + hz.b) * 0.3 + 0.05; this.post.u.mud.value.setRGB(l * 0.24, l * 0.165, l * 0.1); this.glass.update(dt || 0, c.v, seat, C.aspect, this.post.u); }
    /* Another camera, a look behind or photo mode is a new picture: nothing of the last one may bleed into it. */ const shot = this.ph3 ? 'photo' : `${S.cam}${!!this.input.back}${S.cam === 2 && !!c?.repair}`, turned = shot !== this.shot; this.shot = shot;
    if (this.jump || turned) this.cut = true; if (this.jump || dt <= 0) this.camVel.set(0, 0, 0); else if (!turned) this.camVel.lerp(tmp.copy(C.position).sub(old).divideScalar(dt), 0.35); if (this.camVel.length() > 130) this.camVel.setLength(130); this.jump = false; this.post.shutter = this.calm || dt <= 0 ? 0 : (0.0038 + blur * 0.04) / Math.max(dt, 1 / 240) * (stage.touch ? 0.5 : 1); /* the shutter is open that many seconds. On a small screen a long smear just looks soft */ this.post.u.ca.value = ca; this.post.u.grey.value = damp(this.post.u.grey.value, this.mode === 'paused' && !this.ph3 ? 1 : 0, 8, dt || 0.016);
  }
  /* ---------- frame ---------- */
  /** The logs swing by the race clock. Before the start it counts down to zero, so nothing jumps when the lights go out. */
  sway(dt) { const H = this.world.hazards; if (!H.logs.length || this.live || this.lan.racing) return; H.time = this.mode === 'race' && ['intro', 'count'].includes(this.phase) ? this.phaseT - (this.phase === 'count' ? 3.8 : this.chase ? 3.4 : 7.2) : H.time + dt; }
  views3d(dt) {
    const dashboard = S.cam === 2 && !this.ph3 && !this.introCam && this.phase === 'race' && (this.mode === 'race' || this.mode === 'paused');
    this.wheels.begin();
    const night = this.lit; this.cars.forEach((c, i) => { const v = this.views[i]; v.visible = !c.left && (!c.out || c === this.me) && !(this.lan.racing && c.done != null && c !== this.me); if (!v.visible) return; v.position.set(c.x, c.y, c.z); v.lod(v.position.distanceTo(this.camera.position)); if (c.tumble) v.position.y += Math.max(0, ...[-1, 1].flatMap(sd => [0, c.spec.roofY].map(h => -(sd * c.spec.hw * Math.sin(c.tumble) + h * Math.cos(c.tumble))))); /* rests on whichever side is down */ v.rotation.set(c.pitch * 0.9, c.yaw, bodyRoll(c, dashboard && c === this.me), 'YXZ'); const dp = 0; v.shell.position.y = -c.squat + dp; v.shell.rotation.z = -c.steer * clamp(c.v / 60) * 0.03 - c.slip * 0.05; v.shell.rotation.x = (c.input.brake && c.v > 4 ? 0.014 : 0) - (c.boosting ? 0.014 : 0); v.blob.material.visible = true; v.blob.visible = !c.stuntRoll && !c.tumble && (c.grounded || c.air < 0.25); v.brake(c.input.brake > 0.1 && !c.drifting && this.live, night); const lv = c.boosting ? c.level : 0; if (lv) v.lv = lv; v.fk = damp(v.fk || 0, c.boosting ? 1 : c.surge > 0 ? 0.95 : 0, c.boosting || c.surge > 0 ? 18 : 7, dt); v.flame(v.fk, BOOST[c.boosting ? lv : c.surge > 0 ? 0 : v.lv || 0]); v.damage(c.health, clamp(c.v / 60), this.time, p => this.losePart(v, p, c)); v.updateMatrixWorld(true); this.wheels.set(i, v, c.spec, clamp(c.steer * lerp(0.42, 0.14, smooth(0.09, 0.3, Math.abs(c.slip))) - c.slip * 0.95, -0.6, 0.6), c.spin, null, smooth(45, 8, c.health)); });
    this.flow?.update(this.camera.position, this.arrest && this.me); if (this.chase) flashBeacons(this.time, this.calm);
    const w = this.world, f = this.me || this.cars[0]; if (w.lamp && f) { let b = null, bd = 1e9; for (const l of w.road.userData.lamps) { const d = Math.hypot(l[0] - f.x, l[2] - f.z); if (d < bd) { bd = d; b = l; } } w.lamp.position.set(b[0], b[1] - 0.6, b[2]); w.lamp.intensity = 90 * smooth(30, 8, bd); const v = this.views[this.cars.indexOf(f)]; v.localToWorld(w.head.position.set(0, 0.95, f.spec.L / 2 - 0.1)); v.localToWorld(w.head.target.position.set(0, -0.6, f.spec.L / 2 + 24)); }
    if (w.beam && f) this.headlights(f, dt);
    if (w.course.tunnel && f) w.weather.visible = !w.track.gallery[Math.round(f.f) % w.track.N];
  }
  /** The road with no other light: point the beam, tell the driver when a lamp goes, and lift the gloom a little where there is no race to win. */
  headlights(c, dt) {
    const w = this.world, B = w.beam, was = B.out, same = B.car === c; B.update(this.views[this.cars.indexOf(c)], c, dt, this.time, this.calm); const shown = this.mode === 'show' ? 1 : this.mode === 'menu' || this.ph3 || ['finish', 'done'].includes(this.phase) ? 0.45 : 0; w.hemi.intensity = w.course.hemi[2] * (1 + shown * 4); this.scene.environmentIntensity = 1 + shown * 5;
    if (same && B.out && !was && this.mode === 'race' && this.phase === 'race' && !c.repair) { this.say('Headlight out', 2); this.audio.lampOut(); }
  }
  /** Light trails and the tint at the edges of the screen, both in the colour of the current boost. */
  glow(dt) {
    const c = this.me, v = this.views[this.cars.indexOf(c)], u = this.post.u, on = !!(c && v && c.boosting && this.mode !== 'show'), col = BOOST[on ? c.level : 0]; if (on) u.bCol.value.setRGB(...col.edge); u.bAmt.value = damp(u.bAmt.value, on && !this.ph3 && !this.calm ? 0.55 + col.size * 0.4 : 0, on ? 9 : 4, dt || 0.016);
    this.cars.forEach((car, i) => {
      const trail = this.trails[i], view = this.views[i];
      const glowing = car.boosting || (car.surge > 0 && !this.calm);
      if (!glowing && !trail.mesh.visible) return;
      const [x, y, z] = view.body.tailAt;
      trail.update([-1, 1].map(s => {
        view.shell.localToWorld(tmp.set(x * s, y, z));
        return [tmp.x, tmp.y, tmp.z];
      }), -Math.cos(car.yaw), Math.sin(car.yaw), glowing, BOOST[car.level].edge, dt, car === c ? 0 : 9);
    });
  }
  hud(dt) {
    const ui = this.ui, c = this.me, t = this.world.track; if (!c || !['race', 'paused'].includes(this.mode)) return; if (dt) this.noRoom(); const trial = this.kind === 'trial', kmh = Math.abs(c.v) * 3.6 * 1.12, sp = Math.round(S.units === 'kmh' ? kmh : kmh * 0.6214); ui.set('#hSpeed', String(sp)); ui.dial(S.units, sp); ui.set('#hCharge', Math.round(c.boost * 100) + '%'); ui.set('#hBoost', `scaleX(${c.boost.toFixed(3)})`, 'transform'); const m = c.mark, bs = `boost l${c.level}${c.boost >= 0.995 ? ' full' : ''}${m ? ' marked' : ''}${c.perfect ? ' now' : ''}${(this.gotT = Math.max(0, (this.gotT || 0) - dt)) > 0 ? ' got' : ''}`; ui.set('#boost', bs, 'className'); ui.set('#nitro', 'n' + c.level + (c.perfect ? ' ripe' : c.boost >= 0.995 && !c.level ? ' brim' : c.boost <= 0.04 ? ' dry' : ''), 'className'); if (c.perfect && !this.wasPerfect && this.mode === 'race') { this.audio.ready(); this.input.rumble(0.3, 60); } this.wasPerfect = c.perfect; if (m) { ui.set('#hMark', (m[0] * 100).toFixed(1) + '%', 'left'); ui.set('#hMark', ((m[1] - m[0]) * 100).toFixed(1) + '%', 'width'); }
    // Show the route here only. A second centred toast covers the car in flight.
    let routeHint = '';
    if (c.route) routeHint = c.road.name;
    else if (this.live && c.v > 0) {
      for (const r of t.routes) {
        const gap = (r.start - c.f) * t.ds;
        if (gap <= 0 || gap >= 180) continue;
        const distance = S.units === 'mph' ? Math.ceil(gap * 3.28084 / 25) * 25 + ' ft' : Math.ceil(gap / 10) * 10 + ' m';
        const word = r.trail ? 'Side road' : 'Shortcut'; routeHint = (r.side > 0 ? word + ' ↗ ' : '↖ ' + word + ' ') + distance;
      }
    }
    ui.set('#health', c.shield ? 'protected' : c.health <= 30 ? 'critical' : '', 'className');
    ui.set('#hp', c.health);
    ui.set('#health', c.health / 100, '--hp');
    ui.set('#repair', c.repair ? String(Math.ceil(c.repair - 1e-8)) : '');
    ui.set('#hTime', fmtTime(c.done ?? (this.live ? this.raceT - (trial ? this.lapStart : 0) : 0))); if (this.input.isTouch) this.phoneNote(routeHint); else ui.set('#hBest', this.finishNote || routeHint || (this.chase ? this.bestBounty(this.world.course.id) : this.goalNow()) || (this.best?.lap ? `Best lap ${fmtTime(this.best.lap)}` : '')); const C = this.chase; if (C) { ui.set('#hPos', String(C.heat)); ui.set('#hOf', ' heat'); ui.set('#hLap', 'Bounty ' + Math.round(C.bounty / 10) * 10); ui.pursuit(C.over ? null : C.mission, C.bust, C.away, C.grip, m => this.dist(m)); } else if (trial) { ui.set('#hPos', String(Math.max(1, this.lapNo || 1))); ui.set('#hOf', ''); ui.set('#hLap', this.laps?.length ? `Last lap ${fmtTime(this.laps.at(-1))}` : c.best == null ? 'Run up to the line' : 'Lap'); } else if (this.kind === 'elimination') {
      const remaining = this.order?.length || this.cars.length;
      ui.set('#hPos', String(this.pos));
      ui.set('#hOf', '/' + remaining);
      ui.set('#hLap', 'Last out in ' + Math.ceil(this.cutAt - this.raceT) + 's');
      ui.set('#hLap', this.pos === remaining && this.live ? 'atRisk' : '', 'className');
    } else { ui.set('#hPos', String(this.pos || this.cars.length)); ui.set('#hOf', '/' + this.cars.length); ui.set('#hLap', `Lap ${this.lapNo || 1} of ${this.lan.racing ? this.lan.room.laps : LAPS}`); }
    if (!trial && !C && this.order && (this.hudN = (this.hudN || 0) + 1) % 12 === 0) { const p = this.pos - 1, a = clamp(p - 2, 0, Math.max(0, this.order.length - 5)); ui.list(this.order.slice(a, a + 5).map((o, i) => { const g = Math.abs(o.dist - c.dist) / Math.max(20, c.v); return [a + i + 1, o.name, o === c ? '' : `${a + i < p ? '▲' : '▼'} ${g.toFixed(1)} s`, o === c]; })); } if (trial) ui.list([]);
    this.noteT = Math.max(0, (this.noteT || 0) - dt);
    this.driftHold = c.drifting || c.repair || !c.driftDistance ? 0 : Math.max(0, this.driftHold - dt);
    const sliding = c.drifting && c.driftDistance >= 2, clean = this.driftHold > 0;
    ui.set('#slide', clean ? 'clean' : sliding ? 'active' : '', 'className');
    if (sliding || clean) {
      ui.set('#slide span', clean ? 'Clean exit' : 'Drift');
      ui.set('#slide b', S.units === 'mph' ? Math.round(c.driftDistance * 3.281) + ' ft' : Math.round(c.driftDistance) + ' m');
      ui.set('#slide i', 'scaleX(' + (clean ? 1 : clamp(c.driftDistance / FULL_DRIFT).toFixed(2)) + ')', 'transform');
    }
    let note = '';
    if (this.phase === 'count' && this.lastCount === 3 && !c.input.throttle && !this.input.isTouch) note = 'Accelerate just before Go';
    else if (this.noteT > 0) note = this.note;
    else if (sliding && c.slick > 0.4 && this.day.sky !== 'sand' && c.boost < 1) note = 'Extra charge';
    else if (!sliding && !clean && !c.level && c.boost >= 0.995) note = 'Double tap for full blast';
    else if (!sliding && c.draft > 0.45) note = 'Slipstream';
    ui.set('#drift', note && !c.repair ? 'on' : '', 'className');
    if (note) ui.set('#drift span', note);
    if (c.wrong > 1.2) ui.toast('Wrong way', 500); ui.map(this.cars, c, this.ghost.visible ? this.ghost : null, this.callouts.cars, dt, this.traffic);
  }
  /** Name the nearest cars, with their place and how far off they are. */
  names() {
    if (!this.named || this.input.isTouch /* a phone has no room for them */ || this.mode !== 'race' || !['count', 'race'].includes(this.phase) || this.introCam || this.me.done != null) { if (this.mode !== 'paused' || this.ph3) this.callouts.hide(); return; }
    const me = this.me, order = this.order?.includes(me) ? this.order : [...this.cars].sort((a, b) => b.progress - a.progress), fx = Math.sin(me.yaw), fz = Math.cos(me.yaw);
    this.callouts.update(me, this.cars, c => { const d = Math.hypot(c.x - me.x, c.z - me.z), along = (c.x - me.x) * fx + (c.z - me.z) * fz; return `${ORD(order.indexOf(c) + 1)} · ${Math.abs(along) < 4 ? 'alongside' : this.dist(d) + (along > 0 ? ' ahead' : ' behind')}`; });
  }
  /** A small health bar over each police car you have hurt. */
  marks() {
    this.copBars ||= this.chase.patrols.map(c => { const tag = document.createElement('span'); tag.className = 'cop'; tag.append(document.createElement('i')); $('#drivers').append(tag); return [c, tag]; });
    for (const [c, tag] of this.copBars) { if (c.health >= 100 || c.repair) { tag.hidden = true; continue; } this.lan.place(tag, c, 60); if (!tag.hidden) tag.firstChild.style.transform = `scaleX(${c.health / 100})`; }
  }
  tick(real) {
    const paused = this.mode === 'paused', dt = Math.min(real, 0.05) * (paused ? 0 : this.slow); if (!this.world || this.loading) return; this.time += dt; U.uTime.value = this.time; U.uThaw.value = this.world.track.surface.scale; this.input.pollPad(); if (this.ph3) this.fly(Math.min(real, 0.05)); if (!paused) { this.sway(dt); this.sim(dt); } this.world.pickups.update(this.time, dt); this.world.pickups.group.visible = !(this.mode === 'race' && (this.phase === 'finish' || this.phase === 'done')); this.world.hazardView.update(); this.views3d(dt); this.glow(dt); this.updateGhost(); this.cam(paused ? 0 : dt); if (!paused) { this.parts.update(dt); this.debris.update(dt); }
    const focus = tmp.copy(this.ct).sub(this.camera.position); focus.y = 0; focus.normalize().multiplyScalar(this.world.span * 0.55).add(this.camera.position); if (this.mode === 'show' || this.ph3) focus.copy(this.ct); this.world.update(this.time, focus, this.camVel, this.camera); this.names(); if (this.chase && this.phase === 'race') this.marks(); this.hud(dt); this.sound(dt);
  }
  /** You hear a log come across the road just ahead, so you can time it by ear. */
  hearLogs(c, R) {
    const H = this.world.hazards; for (const p of H.logs) {
      const dx = p.x - this.camera.position.x, dz = p.z - this.camera.position.z, d = Math.hypot(dx, dz), side = Math.sign(logAt(p, H.time + SWING)), was = p.side; p.side = side; if (!was || was === side || d > 95 || (p.x - c.x) * Math.sin(c.yaw) + (p.z - c.z) * Math.cos(c.yaw) < -8) continue;
      this.audio.swing((1 - d / 95) ** 1.3, (dx * R[0] + dz * R[2]) / (d || 1));
    }
  }
  sound(dt) { const c = this.me; if (!c || this.mode !== 'race') return; const R = this.camera.matrixWorld.elements; if (this.world.hazards.logs.length) this.hearLogs(c, R); const l = this.cars.filter(o => o !== c && !o.out).map(o => { const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz) || 1; return { car: o, d, pan: (dx * R[0] + dz * R[2]) / d, closing: ((Math.sin(c.dir) * c.v - Math.sin(o.dir) * o.v) * dx + (Math.cos(c.dir) * c.v - Math.cos(o.dir) * o.v) * dz) / d }; }).sort((a, b) => a.d - b.d); this.audio.drive(c, l, S.cam === 2, dt || 0.016); this.audio.wade(this.wade || 0); this.wade = 0; const siren = this.chase && this.phase !== 'done' && !this.arrest && l.find(o => o.car.police && !o.car.repair && !o.car.tossed); this.audio.siren(siren ? siren.d : 1e9, siren?.pan || 0, siren?.closing || 0, dt || 0.016); if (this.phase === 'count' && c.input.throttle) c.wheelspin = 0.8; }
  /** The nearest things that move by themselves, for the motion blur and the upscaler. */
  movers() {
    const l = [], C = this.camera.position, add = (object, x, y, z) => { if (object.visible) l.push({ object, x, y, z, d: (object.position.x - C.x) ** 2 + (object.position.z - C.z) ** 2 }); };
    this.cars.forEach((c, i) => { const s = c.spec; add(this.views[i], s.hw + 0.14, s.roofY + 0.34, s.L / 2 + 0.2); }); this.traffic?.list.forEach((v, i) => add(this.flow.cars[i], v.kind.hw + 0.12, v.kind.H + 0.16, v.kind.L / 2 + 0.14));
    return l.sort((a, b) => a.d - b.d).slice(0, stage.touch ? 5 : 8);
  }
  draw(early) { if (!this.world || this.loading && !early) return; this.renderer.info.reset(); this.reflect(); this.post.movers = this.movers(); this.post.render(this.scene, this.camera, this.world.course.shafts, this.world, this.cut); this.cut = false; this.world.skids.endFrame(); if (this.wantSnap) { this.wantSnap = false; this.ui.flash(0.8); const show = () => { this.draw(); $('#print img').src = this.canvas.toDataURL('image/jpeg', 0.94); $('#print').hidden = false; }; if (this.files) { this.canvas.toBlob(b => { if (b) this.files.save({ filename: `long-light-${this.world.course.id}.png`, data: b }).catch(show); }, 'image/png'); return; } if (self.origin === 'null' || self !== top) return show(); this.canvas.toBlob(b => { if (!b) return; const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `long-light-${this.world.course.id}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/png'); } }
  /** Is there any low ground under the water line in view? Drawing the mirror is wasted if not. Checked a few times a second. */
  waterAhead(level) {
    if (this.time - (this.waterT ?? -1) < 0.15 && this.time >= this.waterT) return this.waterOn; this.waterT = this.time; const C = this.camera, d = C.getWorldDirection(this.wd ||= V()), a = Math.atan2(d.x, d.z), half = Math.atan(Math.tan(C.fov * Math.PI / 360) * C.aspect);
    for (let k = -3; k <= 3; k++) for (let r = 12; r < 760; r *= 1.45) if (this.world.terrain.at(C.position.x + Math.sin(a + k / 3 * half) * r, C.position.z + Math.cos(a + k / 3 * half) * r) < level) return this.waterOn = true;
    return this.waterOn = false;
  }
  /** On a wet day the road is the mirror, tilted to match the slope under the car. Otherwise it is the sea or lake. */
  reflect() {
    const q = this.tier, w = this.world, M = this.mirror, water = w.course.water, c = this.me || this.cars[0]; if (!q.mirror || this.shed) return M.dispose(); if (!w.caster.shadow.map || (!U.uWet.value && water == null) || !c) return M.off();
    if (!U.uWet.value && !this.waterAhead(water)) return M.off();
    if (M.lit && !this.cut && (this.odd = !this.odd)) return; // every other frame will do: it is looked up by place, so it stays put while you move
    M.swap = w.flora.userData.mirror; M.size(Math.max(2, Math.round(this.pw * q.render * q.mirror)), Math.max(2, Math.round(this.ph * q.render * q.mirror)));
    if (!U.uWet.value) return M.render(this.renderer, this.scene, this.camera, tmp.set(0, water, 0), tmp2.set(0, 1, 0), false);
    const p = c.road.pos(c.f + 10 / c.road.ds, 0, this.rq ||= {}); M.render(this.renderer, this.scene, this.camera, tmp.set(p.px, p.py + 0.05, p.pz), tmp2.set(-p.grade * p.tx - p.slope * p.rx, 1, -p.grade * p.tz - p.slope * p.rz).normalize(), true);
  }
  /** Trade resolution for frame rate and for heat, slowly and with a memory for what did not work. */
  adapt(real) {
    const tier = this.tier; if (this.loading || document.hidden || real > 0.25 || !this.world) return;
    if (this.warm) { this.warm -= Math.min(this.warm, real); return; }
    const s = this.scaler.frame(real, tier, this.post.gpu, S.quality === 'high' ? 1.4 : 1);
    if (this.scaler.stuck && !this.shed && tier.ao) { this.shed = true; this.post.effects({}); this.post.size(this.pw, this.ph, s * tier.render); this.world.shade({ ...tier, soft: 0 }); } // sharpness is as low as it should go: drop the depth effects for good
    if (s !== this.scale) { this.scale = s; this.post.size(this.pw, this.ph, s * tier.render); }
  }
  /** Paused, with nothing left to fade: the picture stays up by itself, so the graphics chip can rest. */
  idle(real) { const sig = `${this.ui.screen}${S.quality}${S.cam}${this.pw}`; if (this.mode !== 'paused' || this.ph3 || this.wantSnap || this.stale || sig !== this.sig) { this.sig = sig; this.restT = 0; this.stale = false; return false; } this.restT += real; return this.restT > 1.2; }
  async run() {
    try { await document.fonts.load('800 40px Archivo'); } catch { /* fall back to system type */ } const first = store.get('last', 'dusk'); await loadGround(); await this.load(first); this.attract(); this.toTitle(); if (__LAN_HOST__) this.lan.open(); let last = performance.now();
    const pace = this.pacer = new Pacer(S.fps);
    const loop = now => { if (pace.due(now)) { const real = Math.max(0, (now - last) / 1000); last = now; this.adapt(real); this.tick(real); if (!this.idle(real)) this.draw(); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  }
}

const fail = m => { $('#cover').classList.remove('off'); $('#coverName').textContent = 'Can’t start'; $('#coverHour').textContent = ''; $('#coverMsg').textContent = m; };
try { const game = new Game(); game.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail('The graphics context was lost. Reload the page to carry on.'); }); game.run().catch(e => { console.error(e); fail('Something went wrong while building the course. Reload to try again.'); }); }
catch (e) { console.error(e); fail('Long Light needs WebGL 2. Turn on hardware acceleration in your browser, or try another browser.'); }
