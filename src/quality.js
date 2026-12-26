/** Picture settings per tier. Phones get their own: far sharper than low, since they are held close,
    but with a lighter world than a desktop. `ratio` is pixels per CSS pixel, `cap` the most drawn in all.
    `soft` is the widest shadow edge in texels, `ao` and `fog` are samples per pixel and `mirror` is the size of the
    reflection against the picture. `still` stops the clouds. Zero turns each one off. */
export const TIERS = {
  low: { ratio: 1.1, cap: 1.3e6, samples: 2, trees: 0.55, weather: 0.5, shadow: 1024, span: 60, floor: 0.5, soft: 0, ao: 0, fog: 0, mirror: 0, still: true },
  phone: { mobile: true, ratio: 2, cap: 1.35e6, samples: 2, trees: 0.8, weather: 0.7, shadow: 1280, span: 48, floor: 0.65, soft: 0, ao: 0, fog: 0, mirror: 0 },
  high: { ratio: 1.6, cap: 4.2e6, samples: 4, trees: 1, weather: 1, shadow: 2048, span: 85, floor: 0.5, soft: 5.5, ao: 10, fog: 16, mirror: 0.42 },
};
// Keep a sharper image on High without the second scene render, depth
// resolves and long shadow filters of the desktop renderer.
TIERS.phoneHigh = { ...TIERS.phone, ratio: 2.25, cap: 1.75e6, shadow: 1536, span: 54, floor: 0.7 };
TIERS.phoneLow = { ...TIERS.low, mobile: true, samples: 0 };

export function tierFor(quality, touch, cores) {
  if (quality === 'low') return touch ? TIERS.phoneLow : TIERS.low;
  if (quality === 'high') return touch ? TIERS.phoneHigh : TIERS.high;
  return touch ? TIERS.phone : cores < 4 ? TIERS.low : TIERS.high;
}

export function samplesFor(tier, scale) {
  return tier.mobile && scale < 0.95 ? 0 : tier.samples;
}

const WINDOW = 50;
/** Trades resolution for frame rate, but only while that works. A browser that caps the frame rate (Low Power
    Mode runs at 30) looks just like a slow GPU, so two cuts that do not speed anything up are undone. */
export class Scaler {
  constructor() { this.reset(); }
  reset() { this.scale = 1; this.worst = 0; this.n = this.t = this.ok = this.cuts = 0; this.fail = 2; this.from = this.held = null; }
  /** Feed one frame's seconds. Returns the scale to draw at. */
  frame(real, tier) {
    if (tier.mobile) return this.phone(real, tier);
    const floor = tier.floor;
    this.n++; this.t += real;
    if (this.n < WINDOW) return this.scale;
    const ms = this.t / this.n * 1000, s = this.scale; this.n = this.t = 0;
    if (this.from && this.cuts >= 2) {
      const helped = ms < this.from.ms * 0.92;
      if (!helped) { this.scale = this.from.scale; this.held = ms; }
      this.from = null; this.cuts = 0;
      if (!helped) return this.scale;
    }
    if (this.held != null) { if (ms < this.held * 1.15 && ms > 21.5) return s; this.held = null; }
    if (ms > 21.5 && s > floor) {
      this.from ||= { scale: s, ms }; this.cuts++; this.fail = s; this.ok = 0;
      this.scale = Math.max(floor, s - (ms > 32 ? 0.2 : 0.1));
    } else {
      this.from = null; this.cuts = 0;
      if (ms < 13 && s < 1) this.scale = Math.min(1, s + 0.05);
      else if (ms < 17.6 && s < 1 && ++this.ok > 8 && s + 0.05 < this.fail - 0.01) { this.ok = 0; this.scale = s + 0.05; }
    }
    return this.scale;
  }

  phone(real, tier) {
    // At 10 fps the desktop window takes five seconds. React in eight
    // frames, ignoring the worst one so a single stall cannot soften the race.
    this.worst = Math.max(this.worst, real);
    this.t += real;
    if (++this.n < 8 || (this.n < 36 && this.t < 0.55)) return this.scale;
    const ms = (this.t - this.worst) * 1000 / (this.n - 1);
    this.n = this.t = this.worst = 0;
    const high = tier === TIERS.phoneHigh, slow = high ? 35 : 24;
    if (this.from) {
      // A capped browser may still deliver exactly 30 fps after a cut.
      // Restore sharpness if it didn't help. Never undo an emergency cut
      // while the phone is still struggling below 25 fps.
      const previous = this.from;
      this.from = null;
      if (ms <= 40 && ms > slow && ms >= previous.ms * 0.95) {
        this.held = ms;
        this.scale = previous.scale;
        return this.scale;
      }
    }
    if (this.held && ms > slow && ms < this.held * 1.15) return this.scale;
    this.held = null;
    if (ms > slow && this.scale > tier.floor) {
      this.from = { scale: this.scale, ms };
      this.fail = this.scale;
      this.ok = 0;
      const cut = ms > 55 ? 0.3 : ms > 36 ? 0.2 : 0.1;
      this.scale = Math.max(tier.floor, Math.round((this.scale - cut) * 100) / 100);
    } else if (ms > (high ? 26 : 19) || this.scale >= 1) {
      this.ok = 0;
    } else {
      const next = this.scale >= 0.85 ? 1 : Math.round((this.scale + 0.1) * 100) / 100;
      if (++this.ok < (next >= this.fail ? 12 : 4)) return this.scale;
      // Probe upward after sustained headroom, waiting longer before
      // retrying the most recent level that was too expensive.
      this.ok = 0;
      this.scale = next;
      if (this.scale >= this.fail) this.fail = 2;
    }
    return this.scale;
  }
}
