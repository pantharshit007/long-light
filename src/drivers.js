import { bag, take } from './recordings.js';
import { clamp } from './util.js';

/* What the drivers you hit shout back: [how loud to play it, where the first word starts in seconds]. */
const ANGRY = 10; // from this much damage, in percent of your health, they stop asking and start swearing
const MILD = { 'say-hey': [1, 0.06], 'say-oi': [1.38, 0.08] };
const MAD = { 'say-damn': [1.15, 0], 'say-fuck': [1.2, 0.12], 'say-asshole': [1.2, 0.07], 'say-watch-where': [1.57, 0.1], 'say-pay': [1.64, 0.13] };

export class Drivers {
  constructor(ctx) { this.ctx = ctx; this.until = 0; this.mad = false; this.mild = bag(Object.keys(MILD)); this.angry = bag(Object.keys(MAD)); }
  /** The driver of `v` was just hit. `cost` is the damage in percent, `pan` where they are, and `v.said` how rude they have been
      since you met them: nobody repeats themselves while you scrape along their door. Returns the line, or nothing. */
  shout(v, cost, pan, out, rev) {
    const c = this.ctx, t = c.currentTime, mad = cost >= ANGRY; if ((v.said || 0) >= (mad ? 2 : 1) || (t < this.until && (!mad || this.mad))) return;
    const name = mad ? this.angry() : this.mild(), [loud, at] = (mad ? MAD : MILD)[name], b = take(name); if (!b) return;
    if (t < this.until) { this.now.gain.cancelScheduledValues(t); this.now.gain.setTargetAtTime(0, t, 0.02); } // one at a time, but a bad crash cuts off a mere "hey"
    v.said = mad ? 2 : 1; const from = t + (cost >= 60 ? 1.1 : mad ? 0.4 : 0.22), long = b.duration - at, s = c.createBufferSource(), a = c.createGain(), p = c.createStereoPanner?.(), wet = c.createGain(); // after the bang, not under it
    const low = c.createBiquadFilter(), clear = c.createBiquadFilter(); low.type = 'highpass'; low.frequency.value = 120; clear.type = 'peaking'; clear.frequency.value = 2400; clear.gain.value = 3; // less rumble, more consonants
    s.buffer = b; a.gain.setValueAtTime(loud, from); a.gain.linearRampToValueAtTime(loud * (cost >= 60 ? 0.95 : 0.8), from + long); s.connect(low); low.connect(clear); clear.connect(a); // they fall behind
    if (p) { p.pan.value = clamp(pan, -0.6, 0.6); a.connect(p); p.connect(out); } else a.connect(out); wet.gain.value = 0.12; a.connect(wet); wet.connect(rev);
    s.start(from, at); this.now = a; this.src = s; this.mad = mad; this.from = from; this.until = from + long + 0.15; return name;
  }
  /** Paused or over: nobody finishes a sentence, or starts one that was still to come. */
  stop() { const t = this.ctx.currentTime; if (t >= this.until) return; this.now.gain.cancelScheduledValues(t); this.now.gain.setTargetAtTime(0, t, 0.03); this.src.stop(t + 0.2); this.until = 0; }
}
