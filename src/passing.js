import { bag, take } from './recordings.js';
import { clamp } from './util.js';

/* Traffic going by, and its horns. These are recordings of cars that really drive past, so the fading and the drop in pitch are
   already in them: they play once, at their own speed. `at` is the moment in the recording when the car is alongside. Each one
   is started so that this moment falls when the real one does, and moved along if you brake or boost meanwhile. */
const PASSES = {
  'pass-1': { at: 1.78, loud: 1.05 }, 'pass-2': { at: 1.3, loud: 1.1 }, 'pass-3': { at: 1.12, loud: 0.95 },
  'pass-4': { at: 0.75, loud: 1.1 }, 'pass-5': { at: 1.42, loud: 1.1 }, 'pass-6': { at: 1.42, loud: 1.2 },
};
/** `from` is where the horn starts. `whole` ones have the car itself going by in them too, so it needs no second sound. */
const HORNS = {
  'horn-car-1': { at: 2.25, from: 0.22, loud: 0.95, whole: true }, 'horn-car-2': { at: 2.75, from: 0.08, loud: 2, whole: true },
  'horn-small': { at: 1.44, from: 0.1, loud: 2.4 }, 'horn-truck': { at: 1.44, from: 0.2, loud: 1.2, whole: true },
};
/** The game has no saloon cars, so the hatchbacks borrow the car horns now and then. */
const FITS = { hatch: ['horn-small', 'horn-small', 'horn-car-1', 'horn-car-2'], van: ['horn-car-1', 'horn-car-2'], truck: ['horn-truck'] };
const WARN = 2.1, LATE = 0.35, TOGETHER = 0.45, REST = 1.2, SLIP = 0.1; // seconds

export class Passing {
  /** `plain.horn(car)` and `plain.pass(car)` stand in when there is no recording. */
  constructor(ctx, out, plain) {
    this.ctx = ctx; this.out = out; this.plain = plain; this.on = []; this.rest = 0; this.next = bag(Object.keys(PASSES));
    this.horn = Object.fromEntries(Object.entries(FITS).map(([kind, names]) => [kind, bag(names)]));
  }
  /** Every frame. `near` is the traffic around you as { v, eta, d, across, pan, lane }: `eta` is how many seconds until you are
      alongside, negative once you have passed, and `lane` says they are heading for you. `go` is false when nobody new may start. */
  update(near, go) {
    const t = this.ctx.currentTime; this.on = this.on.filter(s => t < s.end); near.sort((a, b) => a.eta - b.eta);
    for (const s of this.on) {
      if (!s.v) continue; const c = near.find(o => o.v === s.v); if (!c) { this.#drop(s); continue; } this.#place(s, c, 0.05);
      const off = s.zero + s.clip.at - t - c.eta; if (c.eta < 0.1 || Math.abs(off) < (s.clip.from ? 1.5 : 1) * SLIP || t - s.cued < 0.25) continue;
      if (c.eta > s.clip.at) { this.#drop(s); if (!s.clip.from || s.clip.whole) c.v.whoosh = false; } else this.#cue(s, s.clip.at - c.eta);
    }
    if (go) for (const c of near) {
      if (c.eta <= 0) continue; const { v } = c;
      if (c.lane && !v.honk && c.eta < WARN && c.eta > LATE && t > this.rest && !this.on.some(s => s.clip.from)) {
        const name = v.horn ||= (this.horn[v.kind.id] || this.horn.hatch)(), clip = HORNS[name];
        if (!take(name)) { if (c.eta < 1.5) { v.honk = true; this.rest = t + REST; this.plain.horn(c); } }
        else if (c.eta <= clip.at - clip.from) { v.honk = true; v.horn = null; if (clip.whole) { for (const s of this.on) if (s.v === v) this.#drop(s); v.whoosh = true; } this.#start(name, clip, c, clip.at - c.eta); this.rest = t + clip.at + REST; }
      }
      if (v.whoosh || c.across > 7) continue; const name = v.pass ||= this.next(), clip = PASSES[name];
      if (!take(name)) { if (c.eta < 0.12) { v.whoosh = true; this.plain.pass(); } } else if (c.eta <= clip.at && this.#room(c.eta)) { v.whoosh = true; v.pass = null; this.#start(name, clip, c, clip.at - c.eta); }
    }
  }
  /** You go past a rival, or anything else that is alongside right now. */
  overtake(pan) {
    const name = this.next(), clip = PASSES[name]; if (!take(name)) return this.plain.pass();
    if (this.#room(0.25)) this.#start(name, clip, { d: 0, across: 6, pan }, clip.at - 0.25);
  }
  /** Out, all of you: the race is paused or over. */
  stop() { for (const s of this.on) { this.#drop(s); if (s.v) s.v.whoosh = false; } }
  /** Two at a time at most, and one for cars that go by together. Someone who is well past makes room. */
  #room(eta) {
    const t = this.ctx.currentTime, busy = this.on.filter(s => !s.clip.from || s.clip.whole), due = s => s.zero + s.clip.at - t; if (busy.some(s => Math.abs(due(s) - eta) < TOGETHER)) return false;
    if (busy.length < 2) return true; const old = busy.sort((a, b) => due(a) - due(b))[0]; if (due(old) > -0.5) return false; this.#drop(old); return true;
  }
  #start(name, clip, c, at) {
    const x = this.ctx, vol = x.createGain(), pan = x.createStereoPanner?.(), s = { v: c.v, clip, take: take(name), name, vol, pan, cued: 0 };
    if (pan) { vol.connect(pan); pan.connect(this.out); } else vol.connect(this.out); this.#place(s, c, 0); this.#cue(s, at); this.on.push(s);
  }
  /** Play from `at` seconds into the recording, fading over from wherever it was. */
  #cue(s, at) {
    const x = this.ctx, t = x.currentTime, src = x.createBufferSource(), a = x.createGain(), fade = !s.clip.from ? 0.09 : s.cued || at < s.clip.from + 0.1 ? 0.03 : 0.3; this.#fade(s, fade); // a horn that joins in halfway through its note swells up
    a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(1, t + fade); src.buffer = s.take; src.connect(a); a.connect(s.vol); src.start(t, at); s.src = src; s.env = a; s.cued = t; s.zero = t - at; s.end = s.zero + s.take.duration;
    a.gain.setValueAtTime(1, Math.max(t + fade, s.end - 0.35)); a.gain.linearRampToValueAtTime(0, Math.max(t + fade + 0.01, s.end));
  }
  #fade(s, d) { if (!s.src) return; const t = this.ctx.currentTime, g = s.env.gain; if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); } g.linearRampToValueAtTime(0, t + d); s.src.stop(t + d + 0.02); }
  #drop(s) { this.#fade(s, 0.12); s.end = 0; }
  /** How loud and from which side. The recordings fade by themselves, so distance only has to help a little. */
  #place(s, c, ease) {
    const t = this.ctx.currentTime, horn = !!s.clip.from, vol = s.clip.loud * (horn ? 0.8 : 1.1 / (1 + c.across / 12)) / (1 + (c.d / (horn ? 140 : 75)) ** 2), pan = clamp(c.pan, -0.85, 0.85);
    for (const [p, x] of [[s.vol.gain, vol], [s.pan?.pan, pan]]) if (p) { if (ease) p.setTargetAtTime(x, t, ease); else p.setValueAtTime(x, t); }
  }
}
