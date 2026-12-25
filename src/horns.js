import car1 from './sound/car-1.mp3';
import car2 from './sound/car-2.mp3';
import car3 from './sound/car-3.mp3';
import car4 from './sound/car-4.mp3';
import car5 from './sound/car-5.mp3';
import car6 from './sound/car-6.mp3';
import van from './sound/van.mp3';
import truck from './sound/truck.mp3';
import bus1 from './sound/bus-1.mp3';
import bus2 from './sound/bus-2.mp3';
import { clamp } from './util.js';

/* The horns of oncoming traffic: recordings of real cars, a truck and two buses, from BigSoundBank.com (CC0). Every vehicle keeps
   one horn, a little higher or lower than the next one like it, and its driver leans on it, taps it or does both. */
const FILES = { car1, car2, car3, car4, car5, car6, van, truck, bus1, bus2 };
/** Which recordings a kind of vehicle may have, and how fast each is played. Slower is lower and longer. */
const FITS = {
  hatch: [['car2', 1], ['car4', 1], ['car1', 1], ['car6', 1], ['car3', 1], ['car5', 1]],
  van: [['van', 0.94], ['car4', 0.84], ['car3', 0.82], ['bus1', 1.08]],
  truck: [['truck', 1], ['bus2', 0.74], ['truck', 0.84], ['bus1', 0.68]],
};
/** Presses of the horn as [start, length] in seconds. The last one of `lean` lasts as long as the recording. */
const LEAN = [[0, 9]], WAYS = [LEAN, [[0, 0.16], [0.27, 0.34]], [[0, 0.12], [0.2, 0.12], [0.4, 9]], [[0, 0.34]], LEAN];
const LOUD = 0.62;

export class Horns {
  constructor(ctx) {
    this.ctx = ctx; this.takes = {};
    for (const [name, url] of Object.entries(FILES)) {
      const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0));
      try { ctx.decodeAudioData(bytes.buffer, b => { this.takes[name] = b; }, () => {})?.catch?.(() => {}); } catch { /* the plain horn in audio.js stands in */ }
    }
  }
  /** One driver's horn. `eta` is how many seconds until they pass, `closing` how fast you near each other in m/s, and `side`
      which side they pass on. False when there is no recording to play. */
  play({ id, kind }, pan, side, eta, closing, out, rev) {
    const fits = FITS[kind.id] || FITS.hatch, [name, speed] = fits[id % fits.length], take = this.takes[name]; if (!take) return false;
    const c = this.ctx, t = c.currentTime + 0.01, own = speed * (1 + ((id * 7) % 5 - 2) * 0.018), near = clamp(closing, 0, 90) / 340 * 0.6, by = t + clamp(eta, 0.1, 2);
    const p = c.createStereoPanner?.(), all = c.createGain(); if (p) { p.pan.setValueAtTime(clamp(pan, -0.8, 0.8), t); p.pan.linearRampToValueAtTime(side * 0.75, by + 0.1); all.connect(p); p.connect(out); } else all.connect(out);
    const wet = c.createGain(); wet.gain.value = 0.5; all.connect(wet); wet.connect(rev);
    all.gain.setValueAtTime(LOUD * 0.55, t); all.gain.linearRampToValueAtTime(LOUD, by); all.gain.linearRampToValueAtTime(LOUD * 0.2, by + 0.7);
    for (const [at, d] of eta < 0.7 ? LEAN : WAYS[Math.floor(Math.random() * WAYS.length)]) {
      const s = c.createBufferSource(), a = c.createGain(), from = t + at, long = Math.min(d, take.duration / (own * (1 + near))), end = from + long; s.buffer = take;
      const r = s.playbackRate; r.setValueAtTime(own * (1 + near), from); if (by - 0.12 > from) { r.setValueAtTime(own * (1 + near), by - 0.12); r.linearRampToValueAtTime(own * (1 - near), by + 0.12); } // the drop in pitch as they go by
      a.gain.setValueAtTime(1, from); if (long === d) { a.gain.setValueAtTime(1, end - 0.03); a.gain.linearRampToValueAtTime(0, end + 0.03); }
      s.connect(a); a.connect(all); s.start(from); if (long === d) s.stop(end + 0.05); // a whole recording ends by itself, later when the pitch has dropped
    }
    return true;
  }
}
