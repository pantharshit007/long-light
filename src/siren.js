import { clamp } from './util.js';

const HARM = [0, 1, 0.52, 0.34, 0.2, 0.11, 0.07, 0.04, 0.025]; // a horn driver: warm below, little on top

/** The nearest police siren. A slow wail that rises fast and falls slowly, a quicker yelp once the car is on top of you.
    It stays between 330 and 820 Hz, and air takes the top off it with distance. */
export class Siren {
  constructor(c, out, rev) {
    const g = (v, to) => { const a = c.createGain(); a.gain.value = v; a.connect(to); return a; };
    const im = new Float32Array(HARM), wave = c.createPeriodicWave(new Float32Array(HARM.length), im), pan = c.createStereoPanner ? c.createStereoPanner() : g(1, out); if (c.createStereoPanner) pan.connect(out);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.4; lp.frequency.value = 900;
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 620; body.Q.value = 0.8; body.gain.value = 4; lp.connect(body);
    this.dry = g(0, pan); this.wet = g(0, rev); body.connect(this.dry); body.connect(this.wet);
    this.osc = [0, 1].map(i => { const o = c.createOscillator(); o.setPeriodicWave(wave); o.detune.value = i ? 7 : -7; o.connect(lp); o.start(); return o; });
    this.pan = pan.pan; this.lp = lp.frequency; this.phase = 0; this.near = 0;
  }
  /** d: metres away, pan: -1 to 1, closing: metres a second towards you, t: the audio clock. */
  set(d, pan, closing, dt, t) {
    this.near += ((d < 24 ? 1 : d > 34 ? 0 : Math.round(this.near)) - this.near) * (1 - Math.exp(-3 * dt)); const n = this.near;
    this.phase = (this.phase + dt * (0.27 + 1.05 * n)) % 1; const u = this.phase, up = 0.36, k = u < up ? 1 - (1 - u / up) ** 2.2 : (1 - (u - up) / (1 - up)) ** 1.5;
    const lo = 330 + 70 * n, hi = 820, f = lo * Math.pow(hi / lo, k) * (1 + clamp(closing, -45, 45) / 340), v = Math.pow(clamp(1 - d / 190), 1.5), far = clamp(d / 120);
    for (const o of this.osc) o.frequency.setTargetAtTime(f, t, 0.02); this.lp.setTargetAtTime(1900 - 1250 * far, t, 0.08);
    this.dry.gain.setTargetAtTime(0.05 * v * (1 - 0.45 * far), t, 0.1); this.wet.gain.setTargetAtTime(0.05 * v * (0.25 + 0.75 * far), t, 0.1); this.pan?.setTargetAtTime(clamp(pan * 0.7, -0.8, 0.8), t, 0.06);
  }
}
