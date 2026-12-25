import { mod, rng } from './util.js';

/* A day is one race's setup: which way round the road runs, the weather, where canisters and ramps stand, one
   favourite and one goal. It all comes from a single number, so the same seed gives the same day on every
   machine. Seed 0 is the classic day, which is the road as it was first built. */

export const SKIES = {
  clear: { name: 'Clear', tip: 'Dry road, full grip.' },
  rain: { name: 'Rain', tip: 'Standing water is slippery. Drift through it for extra boost.' },
  frost: { name: 'Frost', tip: 'Ice in the bends melts a little every lap.' },
  sand: { name: 'Blown sand', tip: 'Drifts lie on one side of the road and slow you down.' },
};
const CLIMATE = { dawn: ['rain', 'frost'], noon: ['sand', 'rain'], dusk: ['rain', 'sand'], night: ['frost'], sol: ['sand', 'rain'], haku: ['rain', 'frost'], keys: ['rain', 'sand'], jungle: ['rain'], dark: ['rain', 'frost'] };

export const GOALS = {
  clean: { need: 1, text: () => 'Finish without damage' },
  drift: { need: 4, hud: 'Longest slide', text: n => `Drift for ${n} seconds in one slide` },
  pass: { need: 3, hud: 'Clean passes', text: n => `Make ${n} clean passes` },
  perfect: { need: 3, hud: 'Perfect boosts', text: n => `Land ${n} perfect boosts` },
  route: { need: 3, hud: 'Shortcuts', text: n => `Take ${n} shortcuts` },
  slide: { need: 4, hud: 'Patches drifted', text: n => `Drift through ${n} slippery patches` },
  podium: { need: 1, text: () => 'Finish in the top three' },
};

/** Today's seed in the player's own calendar, so it works offline and changes at midnight. */
export const today = (d = new Date()) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
export const MAX_SEED = 99999999;
export const shuffle = () => 1 + Math.floor(Math.random() * MAX_SEED);
export const validSeed = n => Number.isInteger(n) && n >= 0 && n <= MAX_SEED;

/* Whoever suits the day's weather is a touch quicker. It is not shown. */
const WATCH = { clear: ['Sam', 'Dario', 'Yuki', 'Sundar'], rain: ['Elon', 'Elon', 'Jensen'], frost: ['Sundar', 'Yuki', 'Elon'], sand: ['Jensen', 'Dario', 'Sundar'] };

export function makeDay(seed, course) {
  if (!seed) return { seed: 0, reverse: false, sky: 'clear', phase: 0, rival: 'Sam', goal: 'clean' };
  let h = seed; for (const ch of course.id) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  const r = rng(h), pick = list => list[Math.floor(r() * list.length)];
  const reverse = r() < 0.45, sky = r() < 0.34 ? 'clear' : pick(CLIMATE[course.id]);
  // A clear, forward day keeps the original layout, so lap records there stay comparable.
  const phase = reverse || sky !== 'clear' ? 0.12 + r() * 0.76 : 0;
  const rival = pick(course.routes ? [...WATCH[sky], 'Mark'] : WATCH[sky]);
  const goals = ['clean', 'drift', 'pass', 'perfect', 'podium', ...(course.routes ? ['route'] : []), ...(sky === 'rain' || sky === 'frost' ? ['slide', 'slide'] : [])];
  return { seed, reverse, sky, phase, rival, goal: pick(goals) };
}
/** A new seed whose weather on this road is not `sky`. */
export const otherSky = (course, sky) => { let seed; do seed = shuffle(); while (makeDay(seed, course).sky === sky); return seed; };
export const goalText = day => GOALS[day.goal].text(GOALS[day.goal].need);
/** Two days with the same key are the same road to drive, even if the goal differs. Phase 0 is the original
    layout. Any other day is laid out by its seed. */
export const dayKey = (id, d) => `${id}|${d.reverse ? 'r' : 'f'}|${d.sky}|${d.phase && d.seed}`;
/** Lap records are kept apart by direction and weather. Classic records keep their old name. */
export const recordKey = (id, d) => id + (d.reverse ? '.reverse' : '') + (d.sky === 'clear' ? '' : '.' + d.sky);
export const describe = d => [d.reverse && 'Reversed', SKIES[d.sky].name].filter(Boolean).join(' · ');

/* ---------- turning a course into that day's course ---------- */
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

/** Run the control points the other way. Everything keyed by control point moves with them. */
export function reversed(c) {
  const n = c.pts.length, span = ([a, b]) => [n - b, n - a];
  return {
    ...c, flip: n, pts: c.pts.map((_, i) => c.pts[mod(-i, n)]), jumps: (c.jumps || []).map(([u, h, w]) => [n - u, h, w]),
    bridges: (c.bridges || []).map(span), gallery: (c.gallery || []).map(span),
    ...(c.routes && { routes: c.routes.map(o => ({ ...o, from: n - o.to, to: n - o.from, side: -o.side })) }),
    ...(c.trails && { trails: c.trails.map(o => ({ ...o, from: n - o.to, to: n - o.from, side: -o.side, pts: [...o.pts].reverse() })) }),
  };
}

function weathered(c, sky) {
  const s = c.sky, tint = (to, k) => ({ zenith: mix(s.zenith, to, k), mid: mix(s.mid, to, k), horizon: mix(s.horizon, to, k * 0.8), glow: mix(s.glow, to, k * 0.7) });
  const [far, base, fall, dens] = c.fog;
  if (sky === 'rain') return {
    ...c, sun: { ...c.sun, power: c.sun.power * 0.5, color: mix(c.sun.color, '#dfe6f2', 0.45) },
    sky: { ...s, ...(c.dark ? { cloud: 0.92, stars: 0.08 } : { ...tint('#66738c', 0.5), cloud: 0.92, cloudLit: mix(s.cloudLit, '#aab4c6', 0.55), cloudShade: mix(s.cloudShade, '#4d566b', 0.6) }) },
    hemi: [mix(c.hemi[0], '#aebbd2', c.dark ? 0.1 : 0.5), mix(c.hemi[1], '#6d7078', c.dark ? 0.08 : 0.35), c.hemi[2] * 1.2], fog: [far * 1.55, base, fall, dens * 1.5], shafts: c.shafts * 0.35,
    weather: { type: 'rain', count: 2400 },
  };
  if (sky === 'frost') return {
    ...c, sun: { ...c.sun, color: mix(c.sun.color, '#eef4ff', 0.35) }, sky: { ...s, ...tint('#cfe2f5', c.dark ? 0.01 : c.moon ? 0.08 : 0.26) },
    hemi: [mix(c.hemi[0], '#d5e6fb', c.dark ? 0.12 : 0.4), mix(c.hemi[1], '#9db0c4', c.dark ? 0.12 : 0.4), c.hemi[2]], fog: [far * 1.2, base, fall, dens * 1.35],
    weather: c.moon ? c.weather : { type: 'snow', count: 520 },
    ground: c.moon ? c.ground : c.ground + `
      float ice = smoothstep(.42,.62, nz(p.xz*.031).g*.6 + nz(p.xz*.008).r*.5)*smoothstep(.55,.85,n.y); c = mix(c, vec3(.74,.80,.88), ice*.72); rough = mix(rough, .62, ice);`,
  };
  if (sky === 'sand') return {
    ...c, sun: { ...c.sun, power: c.sun.power * 0.85, color: mix(c.sun.color, '#ffce8c', 0.35) }, sky: { ...s, ...tint('#d9a066', 0.34) },
    hemi: [mix(c.hemi[0], '#e6c08e', 0.35), c.hemi[1], c.hemi[2]], fog: [far * 1.7, base + 4, fall, dens * 1.8 + 0.0006], shafts: c.shafts + 0.12,
    weather: { type: 'sand', count: 900 },
  };
  return c;
}
export function courseFor(course, day) {
  let c = day.reverse ? reversed(course) : course;
  c = weathered(c, day.sky);
  return { ...c, day, phase: day.phase, key: dayKey(course.id, day) };
}

/* ---------- three suns a road ---------- */
export const SUNS = { win: 'Win a race', lap: 'Beat the target lap', goal: 'Complete a goal' };
const TARGET = { dawn: [52, 49.5], noon: [62, 59], dusk: [54.5, 51.5], night: [58, 54.5], sol: [54.5, 51.5], haku: [60, 57], keys: [59.5, 56], jungle: [54, 51], dark: [59.5, 56.5] }, SLOWER = { clear: 1, rain: 1.02, frost: 1.035, sand: 1.02 };
/** Lap times to beat: one for the sun, and a harder one shown only after it. */
export const targets = (id, d) => TARGET[id].map(t => Math.round(t * SLOWER[d.sky] * 10) / 10);
export const sunCount = suns => Object.values(suns).reduce((n, s) => n + Object.keys(SUNS).filter(k => s[k]).length, 0);
