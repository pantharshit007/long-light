import { clamp, mod, rng } from './util.js';
import { Driver, PACE } from './physics.js';

/* Seven regulars, each with one habit you can learn and use. */
export const RIVALS = {
  Sam: { dry: 0.008, slick: 0.9 }, // Quickest on a dry road, careful on a slippery one.
  Elon: { dry: -0.004, slick: 1.12 }, // Barely lifts in the wet.
  Mark: { forks: true, forkCost: 0.0066 }, // Takes every shortcut going.
  Sundar: { covers: true, dry: 0.002 }, // Covers the inside line. Pass on the outside.
  Jensen: { late: 2.6, errs: true, dry: 0.004 }, // Brakes late, and runs wide on the last lap.
  Yuki: { saves: true, dry: 0.018 }, // Saves boost for the last lap.
  Dario: { launch: true, fade: 0.014, dry: 0.014 }, // Fast off the line, fades later.
};
export const NAMES = Object.keys(RIVALS);
const FULL = { Sam: 'Sam Altcoin', Elon: 'Elongated Musk', Mark: 'Mark Zuckerberg.exe', Sundar: 'Sundar Chai', Jensen: 'Jensen GPUang', Dario: 'Dario Overpay' };
/** The long name where there is room for it. Anyone else is called what they are called. */
export const fullName = name => Object.hasOwn(FULL, name) ? FULL[name] : name;

/** The order they line up in and how quick each one is today. */
export function lineup(day, seed, skill) {
  const r = rng(seed), names = [...NAMES], pace = NAMES.map((_, i) => -i * 0.0055);
  for (const list of [names, pace]) for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return names.map((name, i) => {
    const ai = new Driver(PACE[skill].skill + pace[i], r); Object.assign(ai, { trait: RIVALS[name], sky: day.sky, wobble: 0.12 + r() * 0.7 });
    if (name === day.rival) ai.skill += 0.006;
    return { name, ai };
  });
}

/** What a rival's habit does to them right now. */
export function habit(d, c, laps) {
  const T = d.trait; if (!T) return null;
  const lap = clamp(Math.floor(c.progress / c.track.N), 0, 99), last = lap >= laps - 1, u = mod(c.progress, c.track.N) / c.track.N;
  return {
    skill: (d.sky === 'clear' ? T.dry || 0 : (T.dry || 0) * 0.4) - (T.fade || 0) * Math.min(lap, 2) - (T.forkCost || 0) * c.track.routes.filter(r => !r.trail).length ** 2,
    slick: T.slick || 1, late: T.late || 0, forks: !!T.forks, covers: !!T.covers, hoard: !!T.saves && !last,
    err: !!T.errs && last && u > d.wobble && u < d.wobble + 0.05,
  };
}
