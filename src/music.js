/* The score. Six written tracks, one per road (the borrowed roads share), each rendered once into a loop by an offline audio context: that
   leaves room for fuller sounds than live synthesis, and the frame rate can never disturb the beat.

   Melodies are one character per sixteenth: a digit or letter picks a note of the scale, "-" holds it, "." rests. */
const hz = m => 440 * 2 ** ((m - 69) / 12);
export const TRACKS = {
  /* Kumo Ridge: bright house on the "royal road" progression, plucked strings carrying the tune */
  dawn: {
    bpm: 118, voice: 'koto', kit: 'house', swing: 0.08, scale: [62, 64, 66, 67, 69, 71, 73, 74, 76, 78, 79, 81, 83],
    chords: [[43, 59, 62, 66, 69], [45, 57, 61, 64, 71], [42, 57, 61, 64, 69], [47, 59, 62, 66, 69], [43, 59, 62, 66, 69], [45, 57, 61, 64, 69], [38, 57, 62, 66, 69], [42, 57, 62, 66, 69]],
    tune: ['9---8---7--5----', '6---8---4-------', '9---8---6--4----', '5--7--9---------', 'b---9---8--7----', '8--9--8-6---4---', '7-----------4-5-', '7-------........'],
    bass: '..0.0..0..0.0.1.', arp: '0.2.3.2.1.3.2.3.', form: ['groove', 'hook', 'groove', 'break', 'drop', 'drop'],
  },
  /* Redwall: desert rock, palm-muted riff under a twanging lead */
  noon: {
    bpm: 134, voice: 'twang', kit: 'rock', swing: 0, scale: [52, 55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79, 81],
    chords: [[40, 52, 59, 64, 68], [40, 52, 59, 64, 67], [43, 55, 59, 62, 67], [45, 57, 61, 64, 69], [40, 52, 59, 64, 68], [40, 52, 59, 64, 67], [36, 55, 60, 64, 67], [38, 57, 62, 66, 69]],
    tune: ['a-----9-8---7---', '8-------5---7---', '9-----8-7---6---', '7-----------8-9-', 'a-----9-8---7---', '8---a---b---a---', '9---8---6---8---', '9-------7---8---'],
    bass: '0.0.0.0.0.0.0.0.', arp: '0.0.2.0.3.0.2.1.', riff: '0.00.00.0.0.3.2.', form: ['groove', 'hook', 'groove', 'break', 'drop', 'drop'],
  },
  /* Costa Lume: warm coastal synthwave, octave bass and a singing lead */
  dusk: {
    bpm: 122, voice: 'saw', kit: 'wave', swing: 0, scale: [66, 68, 69, 71, 73, 74, 76, 78, 80, 81, 83, 85],
    chords: [[42, 57, 61, 66, 69], [38, 57, 62, 66, 69], [45, 57, 61, 64, 69], [40, 56, 59, 64, 68], [42, 57, 61, 66, 69], [38, 57, 62, 66, 73], [47, 59, 62, 66, 69], [37, 56, 61, 64, 68]],
    tune: ['4-----7-----6-4-', '5-------4---2---', '4-----6-----4-2-', '3-------1-------', '4-----7-----8-9-', '9---8---7---5---', '5-----7---5---3-', '4-------6---4---'],
    bass: '0.1.0.1.0.1.0.1.', arp: '0123210301232103', form: ['groove', 'hook', 'groove', 'break', 'drop', 'drop'],
  },
  /* Vetr Pass: fast, cold drum and bass with long notes over it */
  night: {
    bpm: 172, voice: 'glass', kit: 'dnb', swing: 0, scale: [60, 62, 63, 65, 67, 68, 70, 72, 74, 75, 77, 79, 80, 82],
    chords: [[36, 55, 60, 63, 70], [36, 55, 60, 63, 67], [44, 56, 60, 63, 67], [44, 56, 60, 63, 72], [41, 56, 60, 65, 68], [41, 56, 60, 65, 72], [43, 55, 58, 62, 67], [46, 58, 62, 65, 70]],
    tune: ['9---------------', '8-------7-------', '9---------------', 'a-------9-------', 'c---------------', 'b-------a-------', 'b---------------', '8-------6-------'],
    bass: '0--0--0---0-..1.', arp: '0.3.2.3.1.3.2.3.', form: ['groove', 'groove', 'hook', 'hook', 'break', 'build', 'drop', 'drop'],
  },
  /* Selva Balam: hand drums and claves under a marimba, with a breathy flute on top at the end */
  jungle: {
    bpm: 126, voice: 'marimba', kit: 'tribal', swing: 0.06, scale: [57, 60, 62, 64, 67, 69, 71, 72, 74, 76, 79, 81, 84],
    chords: [[45, 57, 60, 64, 67], [45, 57, 60, 64, 69], [38, 57, 60, 62, 66], [40, 55, 59, 62, 64], [45, 57, 60, 64, 67], [45, 57, 60, 64, 69], [41, 57, 60, 64, 69], [40, 56, 59, 62, 64]],
    tune: ['9--7--5-7--5--4-', '5--4--3-5-------', '8--7--5-7--8--9-', '9-----6-4-------', '9--7--5-7--5--9-', 'a--9--7-9-------', '9--7--5-4--5----', '6-----3-6--3----'],
    bass: '0..0..1...0.0.1.', arp: '0..2..1..3..2..1', form: ['groove', 'hook', 'groove', 'break', 'drop', 'drop'],
  },
  /* Raven Fen: a slow heartbeat, a very deep bass and one lonely whistle a long way off */
  dark: {
    bpm: 140, voice: 'hollow', kit: 'half', swing: 0, scale: [59, 64, 66, 67, 69, 71, 72, 74, 76, 78, 79, 81, 83],
    chords: [[40, 52, 59, 64, 67], [40, 52, 59, 64, 66], [36, 55, 59, 64, 67], [36, 55, 59, 64, 71], [45, 57, 60, 64, 71], [45, 57, 60, 64, 69], [41, 57, 60, 64, 69], [47, 54, 57, 63, 66]],
    tune: ['5-------------3-', '2-------1-------', '5-------------6-', '5-------3-------', '4-------6-----8-', '7-----6-4-------', '6-------4-------', '2-------5-------'],
    bass: '0-----0-..0---1-', arp: '0..3..2.0..3..1.', form: ['groove', 'hook', 'groove', 'break', 'drop', 'drop'],
  },
};
const PART = { // what plays in each eight-bar part
  menu: { drums: 0, bass: 0, pad: 0.8, arp: 0.7, tune: 0.45, stab: 0 }, groove: { drums: 1, bass: 1, pad: 0.55, arp: 0.9, tune: 0, stab: 0, crash: 1 }, hook: { drums: 1, bass: 1, pad: 0.7, arp: 0.5, tune: 0.9, stab: 0.5, crash: 1 },
  break: { drums: 0, bass: 0.35, pad: 1.1, arp: 0.7, tune: 0.75, stab: 0, rise: 1 }, build: { drums: 0.5, bass: 0.4, pad: 1.3, arp: 1.2, tune: 0.6, stab: 0.5, rise: 1 }, drop: { drums: 1.12, bass: 1.1, pad: 0.8, arp: 0.7, tune: 1.1, stab: 1, crash: 1, high: 1 },
};
const KITS = { // sixteen steps: k kick, s snare, h closed hat, o open hat, r shaker, c high and d low hand drum, v claves
  house: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', o: '..x...x...x...x.', fill: '........s.s.ssss' },
  rock: { k: 'x.....x.x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '..............x.', r: 'xxxxxxxxxxxxxxxx', fill: 't.t.t.tts.s.ssss' },
  wave: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '..x...x...x...x.', fill: 't..t..t.t.t.ssss' },
  dnb: { k: 'x.........x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', r: 'xxxxxxxxxxxxxxxx', g: '.......x.x.....x', fill: '....s..s.s..ssss' },
  tribal: { k: 'x...x...x...x...', s: '............x...', h: '..x...x...x...x.', r: 'xxxxxxxxxxxxxxxx', c: '..x..xx...x..x..', d: 'x......xx......x', v: 'x..x..x...x.x...', fill: 't.tt.tt.t.ttt.tt' },
  half: { k: 'x..x......x.....', s: '........x.......', h: 'x.x.x.xxx.x.x.x.', o: '..............x.', r: '....x.......x...', fill: '........t..t..ss' },
};

const TAIL = 3;
/** Render one eight-bar part with its ringing tail. Short parts keep the audio graph small, which keeps this fast. */
async function renderPart(T, name, rate) {
  const q = 60 / T.bpm / 4, len = 128 * q, C = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, Math.ceil((len + TAIL) * rate), rate);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, buf = (sec, ch, fn) => { const b = C.createBuffer(ch, Math.ceil(sec * rate), rate); for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = fn(i, d.length, c); } return b; };
  const gain = (v, to) => { const g = C.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filt = (type, f, Q, to) => { const b = C.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q; if (to) b.connect(to); return b; }, pan = (p, to) => { const n = C.createStereoPanner(); n.pan.value = p; n.connect(to); return n; };
  const drive = (k, to) => { const s = C.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh((i / 512 - 1) * k) / Math.tanh(k); s.curve = c; s.connect(to); return s; };
  /* desk: drums and bass straight to the bus; everything tonal goes through `duck`, which breathes with the kick */
  const clip = drive(1.25, C.destination), glue = C.createDynamicsCompressor(); glue.threshold.value = -15; glue.ratio.value = 2.6; glue.attack.value = 0.012; glue.release.value = 0.16; glue.connect(clip); const bus = filt('highpass', 28, 0.7, glue), drums = gain(0.8, bus), low = gain(0.36, bus), air = filt('highshelf', 2800, 0.7, gain(2.3, bus)), duck = gain(1, filt('highpass', 130, 0.6, air)), low2 = gain(1, low); air.gain.value = 4;
  const verb = C.createConvolver(); verb.buffer = buf(1.9, 2, (i, n) => (rnd() * 2 - 1) * (1 - i / n) ** 2.8 * Math.min(1, i / (rate * 0.012))); verb.connect(filt('highpass', 220, 0.7, gain(0.34, duck))); const echoIn = gain(1), eL = C.createDelay(1), eR = C.createDelay(1); eL.delayTime.value = eR.delayTime.value = q * 3; const fb = gain(0.42, eL); echoIn.connect(eL); eL.connect(pan(-0.95, duck)); eL.connect(eR); eR.connect(pan(0.95, duck)); eR.connect(filt('lowpass', 3600, 0.5, fb)); eR.connect(gain(0.3, verb));
  const noise = buf(2, 1, () => rnd() * 2 - 1);
  const env = (p, t, a, peak, d, end = 0.0001) => { p.setValueAtTime(0.0001, t); p.linearRampToValueAtTime(peak, t + a); p.setTargetAtTime(end, t + a, d / 4.5); };
  const osc = (type, f, t, d, to, det = 0) => { const o = C.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(t + d); return o; };
  const hiss = (t, d, v, type, f, Q, to, f1) => { const s = C.createBufferSource(); s.buffer = noise; s.loop = true; const g = gain(0, to), b = filt(type, f, Q, g); if (f1) b.frequency.exponentialRampToValueAtTime(f1, t + d); env(g.gain, t, 0.001, v, d); s.connect(b); s.start(t, rnd()); s.stop(t + d * 1.6); return g; };
  /* ---- drums ---- */
  const heavy = T.kit === 'dnb' || T.kit === 'half', deep = heavy ? 1.12 : 1, kick = (t, v) => { const g = gain(0, drums); env(g.gain, t, 0.002, 0.95 * v, 0.34); const o = osc('sine', 170 * deep, t, 0.5, g); o.frequency.setValueAtTime(190 * deep, t); o.frequency.exponentialRampToValueAtTime(49, t + 0.085); hiss(t, 0.02, 0.35 * v, 'highpass', 2600, 0.7, drums); if (!heavy || v > 0.8) { duck.gain.setTargetAtTime(T.kit === 'rock' ? 0.72 : 0.42, t, 0.006); duck.gain.setTargetAtTime(1, t + 0.05, q * 1.1); low2.gain.setTargetAtTime(0.35, t, 0.004); low2.gain.setTargetAtTime(1, t + 0.06, q * 0.7); } };
  const roomy = gain(0.3, verb), snare = (t, v) => { const d = T.kit === 'wave' || T.kit === 'half' ? 0.3 : 0.19; const n = hiss(t, d, 0.5 * v, 'bandpass', T.kit === 'house' ? 1700 : 2400, 0.55, drums); n.connect(roomy); hiss(t, d * 0.7, 0.22 * v, 'highpass', 5200, 0.6, drums); const g = gain(0, drums); env(g.gain, t, 0.001, 0.42 * v, 0.13); const o = osc('triangle', 215, t, 0.3, g); o.frequency.exponentialRampToValueAtTime(165, t + 0.09); if (T.kit === 'house') for (const k of [0.011, 0.023]) hiss(t + k, 0.05, 0.3 * v, 'bandpass', 1500, 0.8, drums).connect(roomy); };
  const right = pan(0.22, drums), left = pan(-0.28, drums), hat = (t, v) => hiss(t, 0.045, 0.17 * v, 'highpass', 8200, 0.8, right), open = (t, v) => hiss(t, 0.2, 0.15 * v, 'highpass', 7200, 0.8, right), shake = (t, v) => hiss(t, 0.05, 0.075 * v, 'bandpass', 6200, 1.4, left);
  const tom = (t, v, f) => { const g = gain(0, drums); env(g.gain, t, 0.002, 0.6 * v, 0.28); g.connect(roomy); const o = osc('sine', f, t, 0.5, g); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.2); hiss(t, 0.03, 0.14 * v, 'bandpass', 1200, 0.8, drums); }, crash = (t, v) => { hiss(t, 1.9, 0.2 * v, 'highpass', 4300, 0.5, left).connect(roomy); const g = gain(0, drums); env(g.gain, t, 0.003, 0.5 * v, 0.7); osc('sine', 44, t, 1.2, g); };
  const hand = (t, v, f) => { const g = gain(0, f > 300 ? right : left); env(g.gain, t, 0.001, 0.5 * v, f > 300 ? 0.13 : 0.24); g.connect(roomy); const o = osc('sine', f * 1.35, t, 0.4, g); o.frequency.exponentialRampToValueAtTime(f, t + 0.03); osc('sine', f * 1.59, t, 0.2, gain(0.28, g)); hiss(t, 0.018, 0.2 * v, 'bandpass', f * 5, 0.9, f > 300 ? right : left); }, stick = (t, v) => { const g = gain(0, left); env(g.gain, t, 0.001, 0.2 * v, 0.06); g.connect(roomy); osc('sine', 2380, t, 0.12, g); osc('sine', 3710, t, 0.08, gain(0.3, g)); };
  const rise = (t, d) => { const g = gain(0, duck), b = filt('bandpass', 300, 1.6, g), s = C.createBufferSource(); s.buffer = noise; s.loop = true; b.frequency.setValueAtTime(350, t); b.frequency.exponentialRampToValueAtTime(7600, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + d); g.gain.linearRampToValueAtTime(0, t + d + 0.02); g.connect(gain(0.4, verb)); s.connect(b); s.start(t); s.stop(t + d + 0.05); };
  /* ---- tones ---- */
  const bassBus = drive(2.2, low2), bass = (t, m, d, v) => { const g = gain(0, bassBus), f = filt('lowpass', 200, 5, g), dn = heavy; f.frequency.setValueAtTime(T.kit === 'rock' ? 900 : 1300, t); f.frequency.setTargetAtTime(dn ? 420 : 190, t, dn ? 0.12 : 0.07); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.4 * v, t + 0.006); g.gain.setValueAtTime(0.4 * v, t + d * 0.8); g.gain.linearRampToValueAtTime(0, t + d); osc('sawtooth', hz(m), t, d + 0.02, f, dn ? -14 : -5); osc(dn ? 'sawtooth' : 'square', hz(m), t, d + 0.02, f, dn ? 14 : 5); const s = gain(0, low2); s.gain.setValueAtTime(0, t); s.gain.linearRampToValueAtTime(0.5 * v, t + 0.008); s.gain.setValueAtTime(0.5 * v, t + d * 0.85); s.gain.linearRampToValueAtTime(0, t + d); osc('sine', hz(m < 34 ? m + 12 : m), t, d + 0.02, s); };
  const pads = [-1, -0.55, 0, 0.55, 1].map(p => pan(p, duck)), padFilt = pads.map(p => { const f = filt('lowpass', 900, 0.8, p); f.connect(gain(0.35, verb)); return f; }), pad = (t, notes, d, v) => notes.forEach((m, k) => [-12, -4, 5, 12].forEach((det, j) => { const g = gain(0, padFilt[[0, 4, 1, 3][(j + k) % 4]]); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.024 * v, t + 0.09); g.gain.setValueAtTime(0.024 * v, t + d - 0.03); g.gain.linearRampToValueAtTime(0, t + d + 0.22); osc('sawtooth', hz(m), t, d + 0.25, g, det); }));
  const stabVerb = gain(0.25, verb), stab = (t, notes, v) => [0, 1].forEach(j => { const g = gain(0, pads[j ? 3 : 1]), f = filt('lowpass', 3800, 1.2, g); f.frequency.setTargetAtTime(700, t, 0.09); env(g.gain, t, 0.004, 0.048 * v, 0.24); g.connect(stabVerb); for (const m of notes) osc('sawtooth', hz(m), t, 0.4, f, j ? 9 : -9); });
  /* plucked string: a burst of noise circulating in a tuned delay, written straight into a buffer */
  const strings = new Map(), string = (m, bright) => { const key = m + '_' + bright; if (strings.has(key)) return strings.get(key); const f = hz(m), n = rate / f - 0.5, N = Math.floor(n), fr = n - N, line = new Float32Array(N + 1); let lp = 0; for (let i = 0; i < line.length; i++) { lp += (rnd() * 2 - 1 - lp) * bright; line[i] = lp; } let p = 0, y1 = 0; const keep = 0.9965 - Math.max(0, 60 - m) * 0.00004, b = buf(1.5, 1, i => { const L = line.length, a = line[p % L], c = line[(p + 1) % L], x = a + (c - a) * (1 - fr), y = (x + y1) * 0.5 * keep; y1 = x; line[p % L] = y; p++; return a * Math.min(1, i / 40); }); strings.set(key, b); return b; };
  const pluck = (t, m, d, v, bright, to) => { const s = C.createBufferSource(); s.buffer = string(m, bright); const g = gain(0, to); g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0, t + d, 0.09); s.connect(g); s.start(t); s.stop(Math.min(t + d + 0.6, t + 1.5)); };
  const wide = pan(-0.12, duck), wideR = pan(0.6, duck), send = gain(0.42, echoIn), vsend = gain(0.4, verb), amp = drive(5, filt('lowpass', 4200, 0.7, filt('peaking', 1400, 0.8, gain(0.3, wide)))), ampIn = filt('highpass', 180, 0.7, amp), kotoBody = filt('peaking', 900, 1.1, gain(1, wide)); kotoBody.gain.value = 5; const kIn = gain(1, kotoBody); kIn.connect(send); kIn.connect(vsend); const twIn = filt('peaking', 2300, 1, gain(1, wide)); twIn.gain.value = 5; const tw = drive(2.4, twIn); tw.connect(send); tw.connect(vsend);
  const glass = (t, m, d, v, to = wideR) => { const g = gain(0, to), f = hz(m); env(g.gain, t, 0.003, 0.17 * v, Math.max(0.5, d * 1.4)); g.connect(send); g.connect(vsend); const c = osc('sine', f, t, d + 1.4, g); const mg = gain(0, c.frequency); mg.gain.setValueAtTime(f * 2.6 * v, t); mg.gain.setTargetAtTime(f * 0.15, t, 0.11); osc('sine', f * 3.007, t, d + 1.4, mg); };
  const sing = (t, m, d, v) => { const g = gain(0, wide), f = filt('lowpass', 1500, 1.6, g); f.frequency.setTargetAtTime(3400, t, 0.05); f.frequency.setTargetAtTime(1900, t + 0.12, 0.25); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.105 * v, t + 0.018); g.gain.setTargetAtTime(0.075 * v, t + 0.05, 0.2); g.gain.setTargetAtTime(0, t + d, 0.07); g.connect(send); g.connect(vsend); const vib = gain(0); vib.gain.setValueAtTime(0, t + 0.15); vib.gain.linearRampToValueAtTime(11, t + 0.5); osc('sine', 5.4, t, d + 0.4, vib); for (const [ty, det, oct] of [['sawtooth', -8, 0], ['sawtooth', 8, 0], ['square', 0, -12]]) { const o = osc(ty, hz(m + oct), t, d + 0.4, oct ? gain(0.45, f) : f, det); vib.connect(o.detune); } };
  /* a wooden bar over a tube: the note, its fourth harmonic and the tap of the stick */
  const marimba = (t, m, v, to = wide) => { const f = hz(m), g = gain(0, to), h = gain(0, to), long = 0.62 * 2 ** ((60 - m) / 22); env(g.gain, t, 0.002, 0.44 * v, long); env(h.gain, t, 0.001, 0.13 * v, 0.09); g.connect(vsend); g.connect(send); h.connect(vsend); osc('sine', f, t, long * 1.6, g); osc('sine', f * 3.93, t, 0.3, h); osc('sine', f * 9.6, t, 0.12, gain(0.35, h)); hiss(t, 0.012, 0.1 * v, 'bandpass', 1900, 0.8, to); };
  /* a tube of air: nearly a sine, sliding into the note, with breath around it. `far` puts it across the valley */
  const flute = (t, m, d, v, far) => { const f = hz(m), g = gain(0, far ? gain(0.55, wide) : wide), at = far ? 0.13 : 0.045; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.2 * v, t + at); g.gain.setTargetAtTime(0.15 * v, t + at, 0.25); g.gain.setTargetAtTime(0, t + d, far ? 0.16 : 0.05); g.connect(far ? gain(1.5, verb) : vsend); g.connect(send); const vib = gain(0); vib.gain.setValueAtTime(0, t + 0.16); vib.gain.linearRampToValueAtTime(far ? 16 : 13, t + 0.6); osc('sine', far ? 4.6 : 5.6, t, d + 0.8, vib); for (const [k, a] of [[1, 1], [2, far ? 0.10 : 0.2], [3, far ? 0.16 : 0.06]]) { const o = osc('sine', f * k, t, d + 0.8, gain(a, g)); o.frequency.setValueAtTime(f * k * (far ? 0.955 : 0.98), t); o.frequency.setTargetAtTime(f * k, t, far ? 0.06 : 0.02); vib.connect(o.detune); } const s = C.createBufferSource(); s.buffer = noise; s.loop = true; const b = filt('bandpass', f * 2, 2.4, gain(far ? 0.10 : 0.22, g)); s.connect(b); s.start(t, rnd()); s.stop(t + d + 0.6); };
  const lead = (t, m, d, v, big) => { if (T.voice === 'marimba') { marimba(t, m, 1.1 * v); marimba(t + 0.006, m - 12, 0.5 * v); if (big) flute(t, m, d * 0.95, 0.95 * v); } else if (T.voice === 'hollow') { flute(t, m, d * 0.96, 1.25 * v, true); if (big) glass(t, m + 12, d, 0.4 * v); } else if (T.voice === 'koto') { pluck(t, m, Math.max(d, 0.35), 0.62 * v, 0.6, kIn); if (big) { sing(t, m, d * 0.95, 0.62 * v); pluck(t + 0.012, m + 12, d, 0.26 * v, 0.7, kIn); } } else if (T.voice === 'twang') { pluck(t, m, d, 0.5 * v, 0.85, tw); if (big) { pluck(t, m + 12, d, 0.22 * v, 0.9, tw); sing(t, m, d * 0.95, 0.6 * v); } } else if (T.voice === 'saw') { sing(t, m, d * 0.95, 1.05 * v); if (big) glass(t, m + 12, d, 0.5 * v); } else { glass(t, m, d, 1.05 * v, wide); sing(t, m, d * 0.96, (big ? 0.75 : 0.45) * v); } };
  const runs = s => { const out = []; for (let i = 0; i < 16; i++) { const c = s[i]; if (c === '.' || c === '-') continue; let n = 1; while (i + n < 16 && s[i + n] === '-') n++; out.push([i, parseInt(c, 16), n]); } return out; };
  /* ---- arrange ---- */
  const K = KITS[T.kit];
  const P = PART[name]; for (const f of padFilt) f.frequency.setValueAtTime(P.rise ? 500 : name === 'menu' ? 760 : name === 'drop' ? 2600 : 1150, 0);
  for (let b = 0; b < 8; b++) {
    const t0 = b * 16 * q, at = i => t0 + i * q + (i & 1 ? q * T.swing : 0), ch = T.chords[b], top = ch.slice(1), last = b === 7;
    const openUp = P.rise ? 500 + 3400 * ((b + 1) / 8) ** 2 : name === 'menu' ? 760 : name === 'drop' ? 2600 : 1150; for (const f of padFilt) f.frequency.linearRampToValueAtTime(openUp, t0 + 15 * q);
    pad(t0, top, 16 * q, P.pad * (T.kit === 'tribal' ? 0.5 : 1)); if (P.crash && b === 0) crash(t0, name === 'drop' ? 1 : 0.6); if (P.rise && b === 4) rise(t0, 64 * q);
    if (P.drums) { const v = P.drums, half = P.drums < 1, fill = last && !half; for (let i = 0; i < 16; i++) { const t = at(i), hu = 0.72 + rnd() * 0.4; if (!half && K.k[i] === 'x' && !(fill && i > 11)) kick(t, v); if (!half && K.s[i] === 'x' && !(fill && i > 7)) snare(t, v); if (K.g?.[i] === 'x') snare(t, 0.22 * v); if (K.h[i] === 'x' && (i % 2 === 0 || name !== 'groove')) hat(t, hu * v * (i % 4 === 2 ? 1.15 : 0.8)); if (K.o?.[i] === 'x' && (name === 'drop' || name === 'hook')) open(t, hu * v); if (K.c?.[i] === 'x') hand(t, hu * v * 1.25, 345); if (K.d?.[i] === 'x') hand(t, hu * v * 1.6, 208); if (K.v?.[i] === 'x' && name !== 'groove') stick(t, hu * v); if (K.r?.[i] === 'x') shake(t, hu * v * (i % 4 === 2 ? 1.3 : 0.75));
      if (fill && K.fill[i] === 's') snare(t, v * (0.45 + i / 28)); if (fill && K.fill[i] === 't') tom(t, v, [210, 170, 130][Math.floor(i / 3) % 3]); } if (half) for (let i = 0; i < 16; i += b < 4 ? 4 : b < 6 ? 2 : 1) snare(at(i), 0.25 + 0.5 * (b * 16 + i) / 128); }
    else if (P.rise && T.kit === 'tribal') for (let i = 0; i < 16; i++) { const hu = 0.55 + 0.05 * b + rnd() * 0.3; if (K.c[i] === 'x') hand(at(i), hu, 345); if (K.d[i] === 'x') hand(at(i), hu * 1.3, 208); if (K.v[i] === 'x' && b > 3) stick(at(i), hu); shake(at(i), hu * (i % 4 === 2 ? 1.1 : 0.6)); } // the drums never stop, they only step back
    else if (P.rise && b > 5) for (let i = 0; i < 16; i += b === 6 ? 2 : 1) snare(at(i), 0.2 + 0.4 * ((b - 6) * 16 + i) / 32);
    if (P.bass) { const root = ch[0] > 40 ? ch[0] - 12 : ch[0]; if (P.bass < 0.5 && !(T.kit === 'half' && b > 3)) bass(t0, root, 15 * q, P.bass); else for (const [i, k, n] of runs(T.bass)) bass(at(i), root + k * 12 + (last && i > 13 ? 7 : 0), n * q * (heavy ? 0.95 : T.kit === 'rock' ? 1.5 : 0.92 * (T.kit === 'house' ? 1.5 : 1)), P.bass); }
    if (T.riff && P.bass > 0.5) for (const [i, k] of runs(T.riff)) for (const o of [12, 19]) pluck(at(i), ch[0] + o + (k ? k + (k > 2 ? 0 : 0) : 0), k ? q * 1.6 : q * 0.75, 0.5 * P.bass, 0.5, ampIn);
    if (P.arp) for (const [i, k] of runs(T.arp)) { const m = top[k] + 12, v = P.arp * (i % 4 ? 0.7 : 1); T.voice === 'koto' ? pluck(at(i), m, q * 3, 0.24 * v, 0.45, i % 8 < 4 ? wideR : kIn) : T.voice === 'twang' ? pluck(at(i), m, q * 1.5, 0.15 * v, 0.7, wideR) : T.voice === 'marimba' ? marimba(at(i), m, 0.36 * v, wideR) : glass(at(i), m, q * 1.4, (T.voice === 'glass' ? 0.42 : 0.36) * v); }
    if (P.stab) for (const i of T.kit === 'house' ? [2, 5, 10, 13] : T.kit === 'dnb' ? [0, 6] : T.kit === 'half' ? [0] : T.kit === 'tribal' ? [3, 6, 11, 14] : [0, 6, 12]) stab(at(i), top.map(m => m + (P.high ? 12 : 0)), P.stab * (T.kit === 'tribal' ? 0.3 : 1));
    if (P.tune) for (const [i, k, n] of runs(T.tune[b])) lead(at(i), T.scale[k] + (T.voice === 'twang' || T.voice === 'glass' ? 0 : 0), n * q, P.tune * (0.9 + rnd() * 0.15), !!P.high);
  }
  return C.startRendering();
}

/** Render one loop. menu = the quiet version. Resolves to a stereo AudioBuffer, already levelled. */
export async function renderTrack(id, menu, rate = 44100, alive = () => true) {
  const T = TRACKS[id], form = menu ? ['menu'] : T.form, part = Math.round(128 * 60 / T.bpm / 4 * rate), n = part * form.length, out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: rate }), d = [out.getChannelData(0), out.getChannelData(1)];
  for (const name of new Set(form)) { // repeated parts are rendered once and laid down wherever they occur; tails wrap round the loop
    const raw = await renderPart(T, name, rate); if (!alive()) return null;
    for (let c = 0; c < 2; c++) { const a = raw.getChannelData(c), o = d[c]; form.forEach((f, k) => { if (f !== name) return; let j = k * part; for (let i = 0; i < a.length; i++) { o[j] += a[i]; if (++j === n) j = 0; } }); }
    await new Promise(r => setTimeout(r, 0));
  }
  let sum = 0, peak = 0; for (const o of d) for (let i = 0; i < n; i += 3) { sum += o[i] * o[i]; peak = Math.max(peak, Math.abs(o[i])); }
  const k = Math.min((menu ? 0.085 : 0.14) / Math.sqrt(sum / (2 * n / 3)), 1.22 / peak); for (const o of d) for (let i = 0; i < n; i++) { const x = o[i] * k, m = Math.abs(x); o[i] = m < 0.8 ? x : Math.sign(x) * (0.8 + 0.19 * Math.tanh((m - 0.8) / 0.19)); }
  return out;
}
export { renderPart };
