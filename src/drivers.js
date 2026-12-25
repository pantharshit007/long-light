import drivers from './sound/drivers.mp3';
import VOICES from './sound/drivers.json';
import { unpack } from './recordings.js';
import { clamp } from './util.js';

/* What the drivers you hit shout back. The voices are synthetic, made with Kokoro (Apache 2.0) and pushed into a shout. They are
   packed one after another into a single file, and drivers.json says where each line starts and how long it lasts. */
const ANGRY = 10, LOUD = 0.95; // from this much damage, in percent of your health, they stop asking and start swearing
const deep = VOICES.filter(v => v.deep), last = new Map();

export class Drivers {
  constructor(ctx) { this.ctx = ctx; this.takes = unpack(ctx, { drivers }); this.until = 0; this.mad = false; }
  /** The driver of `v` was just hit. `cost` is the damage in percent, `pan` where they are, and `v.said` how rude they have been
      since you met them: nobody repeats themselves while you scrape along their door. Returns the line, or nothing. */
  shout(v, cost, pan, out, rev) {
    const c = this.ctx, take = this.takes.drivers, mad = cost >= ANGRY, t = c.currentTime; if (!take || (v.said || 0) >= (mad ? 2 : 1)) return;
    if (t < this.until) { if (!mad || this.mad) return; this.now.gain.cancelScheduledValues(t); this.now.gain.setTargetAtTime(0, t, 0.02); } // one at a time, but a bad crash cuts off a mere "hey"
    v.said = mad ? 2 : 1; const crowd = v.kind.id === 'truck' && deep.length ? deep : VOICES, voice = crowd[v.id % crowd.length], lines = mad ? voice.angry : voice.mild, key = voice.name + mad, n = lines.length;
    let i = Math.floor(Math.random() * n); if (n > 1 && i === last.get(key)) i = (i + 1) % n; last.set(key, i); const [at, long, words] = lines[i];
    const from = t + (cost >= 60 ? 1.1 : mad ? 0.4 : 0.22), s = c.createBufferSource(), a = c.createGain(), p = c.createStereoPanner?.(), wet = c.createGain(), k = LOUD * (mad ? 1.2 : 1); // after the bang, not under it
    s.buffer = take; s.playbackRate.value = 1 + ((v.id * 5) % 7 - 3) * 0.008; a.gain.setValueAtTime(k, from); a.gain.linearRampToValueAtTime(k * (cost >= 60 ? 0.9 : 0.6), from + long); // they fall behind
    if (p) { p.pan.value = clamp(pan, -0.6, 0.6); s.connect(a); a.connect(p); p.connect(out); } else { s.connect(a); a.connect(out); } wet.gain.value = 0.3; a.connect(wet); wet.connect(rev);
    s.start(from, at, long); this.now = a; this.mad = mad; this.until = from + long + 0.15; return words;
  }
}
