import { courseById } from './courses.js';
import { clamp, lerp } from './util.js';
import { renderTrack } from './music.js';
import { Siren } from './siren.js';
import { Passing } from './passing.js';
import { Drivers } from './drivers.js';
import { bag, load, take } from './recordings.js';

/* Nearly everything you hear is synthesised here: engines, tyres, wind, hits, and the score in music.js. The
   traffic in passing.js, the voices in drivers.js and the water are recordings. */
const mtof = m => 440 * 2 ** ((m - 69) / 12);
const GEARS = [0, 0.15, 0.3, 0.46, 0.63, 0.81, 1.35];
const VOICE = { kite: [1, 0.42, 1.0], corso: [0.86, 0.55, 0.85], falco: [1.22, 0.3, 1.15], bruto: [0.62, 0.8, 0.7] };

const BEDS = { jungle: 'bed-jungle', dark: 'bed-fen' };
export const SWING = 0.55;
export class Audio {
  constructor() { this.vol = { music: 0.6, sfx: 0.8 }; this.voices = true; this.gear = 1; }
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; let c; try { c = this.ctx = new C({ latencyHint: 'interactive' }); } catch { return; } this.build(c);
  }
  build(c) {
    const g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; }, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.18; comp.connect(c.destination); this.g = g;
    this.master = g(0.9, comp); this.sfx = g(this.vol.sfx, this.master); this.road = g(1, this.sfx); const top = this.top = c.createBiquadFilter(); top.type = 'highshelf'; top.frequency.value = 230; top.gain.value = 0; top.connect(this.road); this.car = g(0, top); this.tune = g(1, this.master); this.music = g(this.vol.music, this.tune);
    const nb = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 2.4, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); } const rv = c.createConvolver(); rv.buffer = ir; const rg = g(0.45, this.sfx); rv.connect(rg); this.rev = rv;
    const loop = (f, type, q, to) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const a = g(0, to); s.connect(b); b.connect(a); s.start(0, Math.random()); return { f: b.frequency, a: a.gain, src: s }; }; this.loop = loop;
    /* engine: two rich oscillators a hair apart, a sub, intake noise, through soft clipping */
    const N = 24, re = new Float32Array(N), im = new Float32Array(N), odd = [0, 1, 0.75, 0.52, 0.72, 0.36, 0.42, 0.2, 0.26, 0.17, 0.2, 0.11, 0.14]; for (let i = 1; i < N; i++) { const a = (odd[i] ?? 0.9 / i) * (i > 12 ? 0.6 : 1), p = i * i * 1.7; re[i] = a * Math.sin(p); im[i] = a * Math.cos(p); } const wave = c.createPeriodicWave(re, im), shp = c.createWaveShaper(), cv = new Float32Array(513); for (let i = 0; i < 513; i++) cv[i] = Math.tanh((i / 256 - 1) * 2.6); shp.curve = cv;
    const osc = (type, to, v) => { const o = c.createOscillator(); if (type instanceof PeriodicWave) o.setPeriodicWave(type); else o.type = type; const a = g(v, to); o.connect(a); o.start(); return { o, f: o.frequency, a: a.gain }; }; this.osc = osc;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.9; const eg = g(0, this.car); shp.connect(lp); lp.connect(eg); this.eng = { a: osc(wave, shp, 0.32), b: osc(wave, shp, 0.24), sub: osc('triangle', shp, 0.35), lp: lp.frequency, g: eg.gain, intake: loop(900, 'bandpass', 1.2, shp), whine: osc('sine', eg, 0) };
    this.wind = loop(500, 'lowpass', 0.4, this.car); this.tyre = loop(1150, 'bandpass', 3.2, this.car); this.squeal = osc('sawtooth', null, 0); const sq = c.createBiquadFilter(); sq.type = 'bandpass'; sq.frequency.value = 1500; sq.Q.value = 5; this.squeal.o.disconnect(); this.sqG = g(0, this.car); this.squeal.o.connect(sq); sq.connect(this.sqG); this.dirt = loop(260, 'lowpass', 0.7, this.car); this.jet = loop(1700, 'bandpass', 0.7, this.car); this.scrape = loop(2700, 'bandpass', 2.5, this.car);
    this.rivals = [0, 1, 2].map(() => { const p = c.createStereoPanner ? c.createStereoPanner() : g(1); p.connect(this.car); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; f.connect(p); const o = osc(wave, f, 0); return { ...o, pan: p.pan, lp: f.frequency }; }); this.wail = new Siren(c, this.car, this.rev); this.passing = new Passing(c, this.car, { horn: x => this.honk(x), pass: () => this.whoosh() }); this.drivers = new Drivers(c); this.wash = loop(2300, 'bandpass', 0.6, this.car); this.water = bag(['splash-1', 'splash-2', 'splash-3']); this.drops = bag(['patter-1', 'patter-2']); this.trunks = bag(['log-hit-1', 'log-hit-2']); this.ropes = bag(['log-swing-1', 'log-swing-2']); load(c); if (this.want) { this.bed(this.want.id); this.#need(); }
  }
  setVol(k, v) { this.vol[k] = v; if (this.ctx) this[k].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  hush(on) { if (!this.ctx) return; if (on) { this.passing.stop(); this.drivers.stop(); this.unduck(); } this.car.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.12); }
  /** Follow the player's car every frame. */
  drive(p, rivals, inside, dt) {
    if (!this.ctx) return; const t = this.ctx.currentTime, k = 0.03, S = (a, v, tc = k) => a.setTargetAtTime(v, t, tc), [pitch, sub, bright] = VOICE[p.spec.id], u = clamp(Math.abs(p.v) / p.spec.vmax, 0, 1.3), thr = p.input.throttle; let ng = 1; while (ng < 6 && u > GEARS[ng]) ng++; if (ng !== this.gear) { if (ng > this.gear && thr) { this.shiftT = 0.11; if (ng > 2) this.pop(0.1); } this.gear = ng; } this.shiftT = Math.max(0, (this.shiftT || 0) - dt);
    const lo = GEARS[this.gear - 1], hi = GEARS[this.gear], rpm = this.rpm = lerp(this.rpm ?? 0.3, clamp((u - lo * 0.55) / (hi - lo * 0.55), 0.16, 1) * (this.shiftT > 0 ? 0.8 : 1) + p.wheelspin * 0.4 + (p.grounded ? 0 : 0.12), 1 - Math.exp(-14 * dt)); const f = (46 + rpm * 128) * pitch; S(this.eng.a.f, f, 0.015); S(this.eng.b.f, f * 1.006 + 0.7, 0.015); S(this.eng.sub.f, f * 0.5, 0.015); S(this.eng.sub.a, 0.35 * sub); S(this.eng.lp, (320 + rpm * 1500 + thr * 1700 + (p.boosting ? 1200 : 0)) * bright * (inside ? 1.3 : 1)); S(this.eng.g, (0.055 + thr * 0.065 + rpm * 0.045) * (this.shiftT > 0 ? 0.35 : 1), 0.02); S(this.eng.intake.a, thr * 0.14 * rpm); S(this.eng.intake.f, 500 + rpm * 1500); S(this.eng.whine.f, 900 + u * 2600); S(this.eng.whine.a, u * 0.018);
    S(this.wind.f, 200 + u * u * 1700); S(this.wind.a, u * u * 0.1); const sl = p.grounded ? clamp(Math.abs(p.slip) * 2.1 - 0.22) * clamp(p.v / 16) : 0, snow = p.track.course.id === 'night', ws = p.wheelspin * 0.5, hard = p.input.brake && p.v > 14 && p.grounded ? 0.35 : 0; const tv = Math.max(sl, ws, hard); S(this.tyre.a, tv * (snow ? 0.22 : 0.1)); S(this.tyre.f, snow ? 520 : 950 + tv * 450 + p.v * 5); S(this.sqG.gain, snow ? 0 : tv * 0.075); S(this.squeal.f, 560 + p.v * 3.2 + Math.sin(t * 23) * 18 + Math.sin(t * 61) * 12, 0.01); S(this.dirt.a, p.offroad || (p.road.trail && p.grounded) ? 0.4 * clamp(Math.abs(p.v) / 25) : snow ? 0.05 * u : 0); S(this.jet.a, p.boosting ? 0.17 : 0, 0.05); S(this.jet.f, 900 + u * 1500); S(this.scrape.a, p.scrape * 0.2);
    this.rivals.forEach((v, i) => { const r = rivals[i]; if (!r) { S(v.a, 0); return; } const c = r.car, ru = clamp(c.v / c.spec.vmax); S(v.f, (60 + 120 * ((ru * 5.3) % 1 * 0.5 + 0.4)) * VOICE[c.spec.id][0] * (1 + clamp(-r.closing, -45, 45) / 340 * -1), 0.04); S(v.a, 0.3 * Math.pow(clamp(1 - r.d / 70), 2)); S(v.lp, 500 + 1800 * clamp(1 - r.d / 40)); if (v.pan) S(v.pan, clamp(r.pan * 0.8, -0.9, 0.9)); });
  }
  /** The nearest police siren, see siren.js. */
  siren(d, pan, closing, dt) { if (this.ctx) this.wail.set(d, pan, closing, dt, this.ctx.currentTime); }
  /** Someone speaks from `from` to `to`: the road and the music step back so the words come through, and nobody starts to honk. The rumble of the engine, where there
      are no words, steps back least, so the car doesn't seem to cut out. */
  duck(from, to) { const t = this.ctx.currentTime; for (const [p, low, full] of this.#beds()) { p.cancelScheduledValues(t); p.setTargetAtTime(low, Math.max(t, from - 0.1), 0.025); p.setTargetAtTime(full, Math.max(t, to), 0.13); } this.passing.rest = Math.max(this.passing.rest, to + 0.5); }
  unduck() { const t = this.ctx.currentTime; for (const [p, , full] of this.#beds()) { p.cancelScheduledValues(t); p.setTargetAtTime(full, t, 0.1); } }
  #beds() { return [[this.road.gain, 0.85, 1], [this.top.gain, -4.5, 0], [this.tune.gain, 0.5, 1]]; }
  /** Two clicks of a police radio. */
  radio() { this.burst({ f0: 2100, f1: 1900, d: 0.07, v: 0.12, q: 3 }); this.burst({ f0: 1700, f1: 1500, d: 0.16, v: 0.08, q: 2, at: 0.09 }); }
  burst(o) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(); f.type = o.type || 'bandpass'; f.Q.value = o.q ?? 1; f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(o.f1 || o.f0, t + o.d); const a = this.g(0, o.to || this.sfx); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(o.v, t + (o.a || 0.004)); a.gain.exponentialRampToValueAtTime(0.0001, t + o.d); s.connect(f); f.connect(a); s.start(t, Math.random()); s.stop(t + o.d + 0.05); }
  tone(o) { if (!this.ctx) return; const c = this.ctx, t = (o.t ?? c.currentTime) + (o.at || 0), s = c.createOscillator(); s.type = o.w || 'sine'; s.frequency.setValueAtTime(o.f0, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + (o.sweep || o.d)); if (o.det) s.detune.value = o.det; const a = this.g(0, null); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(o.v, t + (o.a || 0.004)); if (o.hold) a.gain.setValueAtTime(o.v, t + o.hold); a.gain.exponentialRampToValueAtTime(0.0001, t + o.d); let end = s; if (o.lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = o.q || 1; f.frequency.setValueAtTime(o.lp, t); if (o.lp1) f.frequency.exponentialRampToValueAtTime(o.lp1, t + o.d * 0.8); s.connect(f); end = f; } end.connect(a); a.connect(o.to || this.sfx); if (o.rev) a.connect(o.rev); if (o.rev2) a.connect(o.rev2); s.start(t); s.stop(t + o.d + 0.05); }
  hit(k) { this.burst({ f0: 900 + k * 1600, f1: 160, d: 0.16 + k * 0.3, v: 0.25 + k * 0.5, q: 0.6 }); this.tone({ f0: 130, f1: 38, d: 0.2 + k * 0.2, v: 0.35 + k * 0.5 }); if (k > 0.3) { this.burst({ f0: 4200, f1: 1800, d: 0.35, v: k * 0.22, q: 5 }); this.tone({ f0: 612, f1: 540, d: 0.25, v: k * 0.06, w: 'square' }); } }
  #side(pan) { const p = this.ctx.createStereoPanner?.(); if (!p) return this.sfx; p.pan.value = clamp(pan, -0.8, 0.8); p.connect(this.sfx); return p; }
  /** Play a recording once. False when it isn't there, so the caller can make up a sound instead. */
  #once(name, v, { pan = 0, rate = 1 } = {}) { const b = take(name); if (!b) return false; const s = this.ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate; s.connect(this.g(v, this.#side(pan))); s.start(); return true; }
  /** A tree trunk against bodywork: the knock of the wood, its hollow ring and some splinters. */
  log(k, pan = 0) {
    if (!this.ctx || k < 0.03) return; if (this.#once(this.trunks(), 1.15 * k, { pan, rate: 0.95 + Math.random() * 0.1 })) return this.tone({ f0: 96, f1: 40, d: 0.24, v: 0.4 * k }); const to = this.#side(pan);
    this.tone({ f0: 118, f1: 44, d: 0.26, v: 0.95 * k, to }); this.burst({ f0: 1500, f1: 240, d: 0.075, v: 0.9 * k, q: 0.6, a: 0.001, to });
    for (const [f, d, v] of [[196, 0.17, 0.5], [437, 0.1, 0.36], [765, 0.06, 0.22]]) this.tone({ f0: f, f1: f * 0.94, d, v: v * k, a: 0.001, w: 'triangle', to }); for (const at of [0.05, 0.085, 0.14, 0.2]) this.burst({ f0: 2600 + Math.random() * 1800, f1: 900, d: 0.03, v: 0.25 * k * (1 - at * 2), q: 1.4, at, to });
  }
  /** The trunk crossing the road just ahead: the air it pushes, and its ropes. Loudest after `SWING` seconds. */
  swing(k, pan = 0) { if (!this.ctx || k < 0.03 || this.#once(this.ropes(), 0.85 * k, { pan, rate: 0.96 + Math.random() * 0.08 })) return; const to = this.#side(pan); this.burst({ f0: 170, f1: 520, d: 1, a: SWING, v: 0.7 * k, q: 1.1, to }); this.burst({ f0: 900, f1: 420, d: 0.9, a: SWING, v: 0.14 * k, q: 0.8, to }); }
  /** A headlight gone: glass, then a short electric fizz. */
  lampOut() { if (!this.ctx) return; if (!this.#once('lamp-out', 0.55)) { for (const [f, at] of [[3350, 0], [4700, 0.03], [2750, 0.07], [5600, 0.11]]) this.tone({ f0: f, f1: f * 0.98, d: 0.16, v: 0.035, a: 0.001, at }); this.burst({ f0: 6200, f1: 3000, d: 0.11, v: 0.2, q: 0.8, a: 0.001 }); } for (const at of [0.2, 0.245, 0.31, 0.42]) this.burst({ f0: 2300, f1: 1500, d: 0.028, v: 0.13, q: 2, a: 0.001, at }); this.tone({ f0: 118, f1: 58, d: 0.3, v: 0.06, w: 'sawtooth', lp: 900, lp1: 160, at: 0.16 }); }
  /** What lives beside the road, under everything else: birds in the jungle, crickets and frogs on the fen. */
  async bed(id) {
    if (!this.ctx || this.place === id) return; this.place = id; const t = this.ctx.currentTime; if (this.wild) { this.wild.a.gain.setTargetAtTime(0, t, 0.4); this.wild.s.stop(t + 3); this.wild = null; }
    const name = BEDS[id]; if (!name) return; await load(this.ctx); const b = take(name); if (!b || this.place !== id) return; const s = this.ctx.createBufferSource(), a = this.g(0, this.sfx); s.buffer = b; s.loop = true; s.connect(a); s.start(); a.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.8); this.wild = { s, a };
  }
  land(k) { this.tone({ f0: 95, f1: 36, d: 0.22, v: 0.3 + k * 0.4 }); this.burst({ f0: 500, f1: 180, d: 0.18, v: 0.25, type: 'lowpass' }); }
  boost(l = 1) { const k = l > 1 ? 1.25 : 1; this.burst({ f0: 260, f1: 5200, d: 0.55 * k, v: 0.34 * k, q: 0.9, a: 0.05 }); this.tone({ f0: 80, f1: 230 * k, d: 0.4 * k, v: 0.25, w: 'triangle' }); if (l === 2) [76, 83].forEach((m, i) => this.tone({ f0: mtof(m), d: 0.45, v: 0.07, at: i * 0.06, w: 'triangle', rev: this.rev })); if (l === 4) { this.tone({ f0: 70, f1: 30, d: 0.7, v: 0.5 }); this.burst({ f0: 900, f1: 120, d: 0.8, v: 0.3, q: 0.5, at: 0.04 }); } }
  /** Canister: a short glassy step that climbs along a row; the gold one adds the chord. */
  can(big, n = 0) { (big ? [69, 76, 81, 85] : [[73, 80], [76, 83], [80, 85]][n]).forEach((m, i) => this.tone({ f0: mtof(m), d: big ? 0.55 : 0.28, v: 0.085, at: i * 0.045, w: 'triangle', rev: this.rev })); this.burst({ f0: 5200, f1: 2400, d: 0.12, v: 0.09, q: 1.5 }); }
  /** The moment to tap again for a perfect boost: two quick rising notes. */
  ready() { [81, 88].forEach((m, i) => this.tone({ f0: mtof(m), d: 0.16, v: 0.13, at: i * 0.065, w: 'triangle' })); }
  pop(v) { this.burst({ f0: 420, f1: 150, d: 0.07, v: v * 2.2, q: 0.8 }); }
  /** Oncoming traffic, every frame. See passing.js. */
  traffic(near, go) { if (this.ctx) this.passing.update(near, go); }
  overtake(pan) { if (this.ctx) this.passing.overtake(pan); }
  whoosh() { this.burst({ f0: 1800, f1: 320, d: 0.42, v: 0.13, q: 0.7, a: 0.07 }); }
  /** Wheels hit standing water. `k` is how hard, 0 to 1, and `d` how many metres away the car is. */
  splash(k, pan = 0, d = 0) {
    if (!this.ctx) return; const c = this.ctx, near = 1 / (1 + d / 9), b = take(this.water()); if (!b) return this.burst({ f0: 1100, f1: 420, d: 0.4, v: 0.3 * k * near, q: 0.5, a: 0.03 });
    const s = c.createBufferSource(), f = c.createBiquadFilter(), t = c.currentTime, loud = (0.35 + 0.75 * k) * near, bright = (2600 + 8000 * k) * near ** 0.5, a = this.g(0, null), p = c.createStereoPanner?.(); s.buffer = b; s.playbackRate.value = 0.88 + Math.random() * 0.16; /* harder is louder and brighter, not higher */ f.type = 'lowpass'; 
    a.gain.setValueAtTime(loud * 0.3, t); a.gain.linearRampToValueAtTime(loud, t + 0.03); f.frequency.setValueAtTime(bright * 0.2, t); f.frequency.linearRampToValueAtTime(bright, t + 0.12); // a splash swells, it does not click
    s.connect(f); f.connect(a);
    if (p) { p.pan.value = clamp(pan, -0.8, 0.8); a.connect(p); p.connect(this.sfx); } else a.connect(this.sfx); s.start();
  }
  /** The same water landing on the windscreen, a moment after the splash. */
  patter(k) {
    if (!this.ctx) return; const c = this.ctx, b = take(this.drops()); if (!b) return;
    const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = 0.92 + Math.random() * 0.2; s.connect(this.g(0.16 + 0.26 * k, this.sfx)); s.start(c.currentTime + 0.09);
  }
  /** The rush of water under the car for as long as it is in a puddle. `k` as above. */
  wade(k) { if (this.ctx) { this.wash.a.setTargetAtTime(k * 0.3, this.ctx.currentTime, 0.1); this.wash.f.setTargetAtTime(700 + k * 1100, this.ctx.currentTime, 0.12); } }
  /** A plain horn for a browser that can't get or read the recordings. */
  honk({ v, pan }) { const deep = v.kind.id === 'truck', p = this.ctx.createStereoPanner?.(); if (p) { p.pan.value = clamp(pan, -0.8, 0.8); p.connect(this.car); } for (const [f, w] of deep ? [[185, 'sawtooth'], [233, 'square']] : [[415, 'square'], [523, 'square']]) this.tone({ f0: f * 1.04, f1: f * 0.93, sweep: 0.55, d: 0.62, hold: 0.42, a: 0.02, v: 0.075, w, lp: 1900, lp1: 1200, to: p || this.car, rev: this.rev }); }
  /** The driver of `v` shouts at you after a crash that cost `cost` percent of your health, or after a close pass (`cost` null). */
  shout(v, cost, pan) { if (!this.ctx || !this.voices) return; const said = this.drivers.shout(v, cost, pan, this.sfx, this.rev); if (said) this.duck(this.drivers.from, this.drivers.until); return said; }
  beep(go) { if (go) { for (const m of [74, 78, 81]) this.tone({ f0: mtof(m), d: 0.9, v: 0.12, w: 'triangle', hold: 0.35 }); } else this.tone({ f0: mtof(62), d: 0.3, v: 0.22, w: 'triangle', hold: 0.1 }); }
  move() { this.burst({ f0: 2600, f1: 1900, d: 0.035, v: 0.09, q: 2 }); this.tone({ f0: 520, d: 0.05, v: 0.035, w: 'triangle' }); }
  pick() { this.tone({ f0: 330, f1: 495, d: 0.14, v: 0.1, w: 'triangle', sweep: 0.05 }); this.burst({ f0: 3000, f1: 1200, d: 0.06, v: 0.1, q: 1 }); }
  chime(up = true) { (up ? [69, 73, 76, 81] : [69, 66]).forEach((m, i) => this.tone({ f0: mtof(m), d: 0.5, v: 0.08, at: i * 0.07, w: 'triangle', rev: this.rev })); }
  /** level 0: the quiet menu version, 1: the race. The loops are rendered in the background and swap in when ready. */
  play(id, level) { this.want = { id: courseById(id)?.base || id, level }; if (level < 1) this.level = 0; this.bed(this.want.id); this.#need(); }
  async #need() {
    if (!this.ctx || this.busy) return; this.busy = true; this.loops ||= new Map();
    for (;;) { // the version asked for first, then the race version of the same road so it is waiting at the start line
      const { id, level } = this.want, main = id + (level ? ':race' : ':menu'), key = !this.loops.has(main) ? main : !this.loops.has(id + ':race') ? id + ':race' : null; this.#swap(); if (!key) break;
      let b = null; try { b = await renderTrack(id, key.endsWith('menu'), matchMedia('(pointer: coarse)').matches ? 32000 : 44100, () => this.want.id === id); } catch (e) { console.warn('music', e); break; }
      if (b) { this.loops.set(key, b); for (const k of this.loops.keys()) if (this.loops.size > 4 && !k.startsWith(this.want.id)) this.loops.delete(k); }
    }
    this.busy = false;
  }
  #swap() {
    const { id, level } = this.want, key = id + (level ? ':race' : ':menu'), b = this.loops.get(key); if (!b || this.on?.key === key) return; const c = this.ctx, t = c.currentTime + 0.03, out = this.on;
    const g = this.g(0, this.music), s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(g); s.start(t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85, t + (level ? 0.05 : 1.2)); if (out) { out.g.gain.cancelScheduledValues(t); out.g.gain.setTargetAtTime(0, t, level ? 0.05 : 0.35); out.s.stop(t + 2); } this.on = { key, s, g }; this.level = this.lv ?? 0;
  }
  /** On the last lap the whole track lifts: a semitone up and that much faster. */
  set level(v) { this.lv = v; if (this.on) this.on.s.playbackRate.setTargetAtTime(v > 1 && this.on.key.endsWith('race') ? 1.0595 : 1, this.ctx.currentTime, 0.25); }
  get level() { return this.lv; }
}
