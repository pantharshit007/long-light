import { COURSES, ALL_COURSES } from './courses.js';
import { CARS, LIVERIES } from './car.js';
import { clamp, damp, fmtTime, store, wrapPi } from './util.js';
import { stage } from './stage.js';
import { SUNS, sunCount } from './day.js';

const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const x in a) x in e && x !== 'style' ? (e[x] = a[x]) : e.setAttribute(x, a[x]); e.append(...k); return e; };
import { PACE, BLOCK } from './physics.js';
/** Low and high ground on the map, and how far past the road it reaches, in metres. */
const LAND = { dawn: [[74, 92, 58], [142, 134, 124]], noon: [[150, 92, 56], [196, 130, 86]], dusk: [[122, 112, 62], [176, 150, 108]], night: [[96, 116, 138], [176, 192, 212]], jungle: [[34, 74, 40], [118, 146, 84]], dark: [[30, 32, 38], [66, 68, 74]] }, EDGE = 190;
/* The roads stand side by side in the order of the day, and a smooth line through them shows how high the sun is. */
const ROADS = [...ALL_COURSES].sort((a, b) => a.time - b.time), high = h => 0.5 - 0.44 * Math.cos((h - 12.6) / 24 * Math.PI * 2), slot = time => (ROADS.findIndex(c => c.time === time) + 0.5) / ROADS.length;
const DAY = [2, ...ROADS.map(c => c.time), 26.5].map(high), dayY = x => { const f = clamp(x * ROADS.length + 0.5, 0, DAY.length - 1.001), i = Math.floor(f), u = f - i, at = k => DAY[clamp(k, 0, DAY.length - 1)], [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))); };

/** The three views, in the order the button and the C key go through them. */
export const CAMERAS = ['Low', 'Wide', 'Dashboard'];

export class UI {
  constructor(audio) {
    this.audio = audio; this.go = () => {}; this.screen = 'boot'; this.cache = new Map();
    document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; audio.start(); audio.pick(); const a = b.dataset.go; if (a) this.go(a); });
    document.addEventListener('pointerover', e => { const b = e.target.closest?.('button'); if (b && b !== this.over && e.pointerType === 'mouse') audio.move(); this.over = b; });
    let d = ''; for (let i = 0; i <= 120; i++) d += `${i ? 'L' : 'M'}${(i / 0.12).toFixed(1)} ${(dayY(i / 120) * 100).toFixed(1)}`; $('#dayCurve').setAttribute('d', d); $('#dayNight').setAttribute('d', d + 'L1000 100 L0 100Z');
    this.stops = ROADS.map(c => { const b = el('button', { className: 'stop', type: 'button' }, el('i'), el('b', { textContent: c.name }), el('small', { textContent: c.hour }), el('u')); b.dataset.route = c.id; b.style.setProperty('--y', high(c.time).toFixed(3)); b.onclick = () => this.onCourse(c.id); $('#day').append(b); return b; });
    this.cars = CARS.map((c, i) => { const b = el('button', { type: 'button', textContent: c.name }); b.onclick = () => this.onCar(i); $('#kCars').append(b); return b; });
    this.paints = LIVERIES.map((l, i) => { const b = el('button', { type: 'button', title: l.name, 'aria-label': l.name }); ['a', 'b', 'c'].forEach((k, j) => b.style.setProperty('--' + k, l.c[j])); b.onclick = () => this.onPaint(i); $('#kPaint').append(b); return b; });
    document.querySelectorAll('#cDeal button').forEach(b => { b.onclick = () => this.onDay(b.dataset.day); });
    $('#boost').style.setProperty('--block', BLOCK * 100 + '%');
    this.skills = PACE.map(({ name: n }, i) => { const b = el('button', { type: 'button', textContent: n, 'aria-label': n + ' rivals' }); b.onclick = () => this.onSkill(i); $('#kSkill').append(b); return b; });
    this.tabs = [...document.querySelectorAll('#guide .tabs button')]; for (const b of this.tabs) b.onclick = () => this.tab(b.dataset.tab); this.tab('drive');
    $('#kStats').append(...['Top speed', 'Launch', 'Grip', 'Drift'].flatMap(n => [el('dt', { textContent: n }), el('dd', {}, el('i'))]));
  }
  show(name) { this.screen = name; $('#finale').classList.remove('on'); document.body.dataset.screen = name; stage.sync(); if (name !== 'none') this.hud(false); document.activeElement?.blur?.(); this.mark(null); if (name !== 'none') $('#' + name).scrollTop = 0; }
  theme(c) { const r = document.documentElement.style; r.setProperty('--accent', c.accent); r.setProperty('--ink', c.ink); r.setProperty('--skew', { dawn: 52, noon: 14, dusk: -56, night: -34, jungle: 32, dark: -18 }[c.base || c.id] + 'deg'); }
  /* ---- one-dimensional focus with a spatial feel, shared by keyboard and gamepad ---- */
  items() { const s = $('#' + this.screen); return s ? [...s.querySelectorAll('button, input')].filter(b => b.offsetParent !== null && !b.disabled && !b.classList.contains('locked')) : []; }
  mark(b) { document.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); if (b) { b.classList.add('sel'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  nav(dir) {
    const L = this.items(); if (!L.length) return; const cur = L.find(b => b === document.activeElement || b.classList.contains('sel')); if (!cur) { this.mark(L.find(b => !b.matches('.back, #closeBtn')) || L[0]); this.audio.move(); return; }
    if (cur.type === 'range' && (dir === 'left' || dir === 'right')) { dir === 'left' ? cur.stepDown() : cur.stepUp(); cur.dispatchEvent(new Event('input')); return; }
    const mid = b => { const r = b.getBoundingClientRect(); return stage.at(r.left + r.width / 2, r.top + r.height / 2); }, [cx, cy] = mid(cur); let best = null, bs = 1e9; for (const b of L) { if (b === cur) continue; const [x, y] = mid(b), dx = x - cx, dy = y - cy, [a, o] = { left: [-dx, dy], right: [dx, dy], up: [-dy, dx], down: [dy, dx] }[dir]; if (a < 6) continue; const s = a + Math.abs(o) * 2.2; if (s < bs) { bs = s; best = b; } } if (best) { this.mark(best); this.audio.move(); }
  }
  press() { const c = document.activeElement?.closest?.('button') || $('.sel'); if (c) c.click(); else { const L = this.items().filter(b => !b.matches('.back, #closeBtn')); this.mark(this.screen === 'course' || this.screen === 'car' ? $(`#${this.screen} .go`) : L[0]); } }
  /* ---- menus ---- */
  title(course, best) {
    $('#tPlace').textContent = course.name;
    $('#tHour').textContent = course.hour;
    $('#tourBest').textContent = best;
  }
  /** `best` is a lap time or, in a chase, what to do. `suns` holds what was won on every road. */
  course(c, kind, length, units, best, suns) {
    const tour = kind === 'tour', miles = units === 'mph', grid = kind === 'race' || kind === 'elimination', some = (n, one) => [n, n === 1 ? one : one + 's'];
    $('#cMode').textContent = tour ? 'Race the full day' : { trial: 'Time trial', chase: 'Police chase', elimination: 'Elimination' }[kind] || 'Single race';
    $('#cName').textContent = tour ? 'Dawn to midnight' : c.name; $('#cBlurb').textContent = tour ? 'Points at every finish, one winner.' : c.blurb;
    const stats = tour ? [some(4, 'race'), ['8', 'drivers'], ['05:40', 'first start']] : [...(grid ? [kind === 'race' ? some(3, 'lap') : ['8', 'cars']] : []), [(length / (miles ? 1609.344 : 1000)).toFixed(2), miles ? 'miles' : 'km'], ...(c.routes ? [some(c.routes.length, 'shortcut')] : []), ...(c.trails ? [some(c.trails.length, 'side road')] : []), ...(kind === 'race' || kind === 'trial' ? [[best ? fmtTime(best) : 'None yet', 'your best lap', 'best']] : [])];
    $('#cStats').replaceChildren(...stats.map(([n, what, cls]) => el('div', { className: cls || '' }, el('dt', { textContent: what }), el('dd', { textContent: n }))));
    $('#cFacts').textContent = kind === 'chase' ? best : kind === 'elimination' ? 'Every 20 seconds, the last car drops out. Survive seven cuts to win.' : best && !tour && store.volatile ? 'Your lap is kept until you close this tab' : '';
    this.stops.forEach((b, i) => { const r = ROADS[i], n = kind === 'chase' ? 0 : sunCount({ x: suns[r.id] || {} }); b.hidden = tour && !COURSES.includes(r); b.disabled = tour; b.setAttribute('aria-pressed', r.id === c.id); b.classList.toggle('locked', tour); b.setAttribute('aria-label', `${r.name}, ${r.word}, ${r.hour}` + (n ? `, ${n} of 3 suns` : '')); b.lastChild.replaceChildren(...(kind === 'chase' || tour ? [] : [0, 1, 2].map(k => el('s', { className: k < n ? 'won' : '' })))); });
    this.sun(c.time);
  }
  /** The day's card: the weather, who is after you, and what there is to win. `goals` are { text, value, sun, won }. */
  forecast({ on, sky, title, tip, wanted, goals, tour }) {
    $('#cDay').hidden = tour; $('#cSky').dataset.sky = sky; $('#cTitle').textContent = title; $('#cTip').textContent = tip; $('#cWanted').textContent = wanted;
    document.querySelectorAll('#cDeal button').forEach(b => b.setAttribute('aria-pressed', b.dataset.day === on));
    $('#cGoals').replaceChildren(...goals.map(g => el('li', { className: (g.sun ? 'sun' : '') + (g.won ? ' won' : ''), title: g.won ? 'Sun earned' : '' }, el('span', { textContent: g.text }), el('b', { textContent: g.value || '' }))));
  }
  /** The task in a chase: which of the three steps you are on, how much of it is left, and how far along each one is.
      `m` is what Chase.mission says. While they are boxing you in, that takes over, with `grip` seconds to break out. */
  pursuit(m, bust = 0, away = 0, grip = 0, dist = x => x + ' m') {
    if (!m) { this.set('#pursuit', '', 'className'); this.task = this.gap = null; return; }
    const caught = bust > 0.04, [task, left, unit] = caught ? ['Break out', grip + ' s', 'to escape'] : m.step === 1 ? ['Survive', m.left + ' s', 'left'] : m.step === 2 ? ['Break away', dist(m.left), 'to go'] : [m.still ? 'Keep moving' : 'Stay clear', m.left + ' s', 'left'];
    /* Losing ground turns the number red. It takes a real swing to flip it, so it never flickers. */
    if (m.step !== 2 || this.gap == null) { this.gap = m.step === 2 ? m.bar : null; this.losing = false; } else if (this.losing ? m.bar < this.gap : m.bar > this.gap) this.gap = m.bar; else if (Math.abs(m.bar - this.gap) > 0.06) { this.losing = !this.losing; this.gap = m.bar; }
    this.set('#pursuit', `step${m.step}${caught ? ' bust' : ''}${caught && bust > 0.7 ? ' last' : ''}${this.losing && !caught ? ' losing' : ''}`, 'className');
    this.set('#pTask', task); this.set('#pLeft', left); this.set('#pUnit', unit); this.set('#pCaught', `scaleX(${bust.toFixed(3)})`, 'transform');
    [1, 2, 3].forEach(n => this.set(`#pursuit li:nth-child(${n}) i`, `scaleX(${(n < m.step ? 1 : n === m.step ? m.bar : n === 3 ? away : 0).toFixed(3)})`, 'transform'));
    if (this.task !== task) { if (this.task && !matchMedia('(prefers-reduced-motion: reduce)').matches) $('#pTask').animate([{ opacity: 0, transform: 'translateY(.35em)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.23, 1, .32, 1)' }); this.task = task; }
  }
  suns(box, won = {}) { box.replaceChildren(...Object.entries(SUNS).map(([k, text]) => el('span', { className: won[k] ? 'won' : '', title: text, textContent: text }))); }
  /** Two short lines while the camera circles the grid. */
  brief(day, goal) { $('#brief b').textContent = day; $('#brief span').textContent = goal; $('#brief').classList.toggle('on', !!(day || goal)); }
  /** The word that lands when it is over, between two film bars. `tone` is busted, away or empty. */
  finale(word, line, tone) { const f = $('#finale'); $('#finale b').textContent = word; $('#finale span').textContent = line; f.className = 'on ' + tone; }
  /** Move the sun to that time, along the curve. The browser runs it, so it stays smooth while the next road loads. */
  sun(time) {
    const s = $('#sun'), to = slot(time), was = this.glide, k = was?.a.playState === 'running' ? was.a.effect.getComputedTiming().progress : 1, from = was ? was.from + (was.to - was.from) * k : to; if (was?.to === to) return; was?.a.cancel();
    s.style.left = to * 100 + '%'; s.style.top = `calc(var(--curve) * ${dayY(to).toFixed(4)})`; const w = $('#day').offsetWidth, h = $('#day svg').clientHeight, still = from === to || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const path = Array.from({ length: 25 }, (_, i) => { const x = from + (to - from) * i / 24; return { transform: `translate(${((x - to) * w).toFixed(1)}px, ${((dayY(x) - dayY(to)) * h).toFixed(1)}px)` }; });
    this.glide = { from, to, a: s.animate(path, { duration: still ? 0 : 300 + 260 * Math.abs(to - from), easing: 'cubic-bezier(.77, 0, .175, 1)' }) };
  }
  car(i, p, sk, trial, locked, chase) { $('#kSkill span').textContent = chase ? 'Police' : 'Rivals'; const c = CARS[i]; $('#kName').textContent = c.name; $('#kKind').textContent = c.kind; $('#kBlurb').textContent = c.blurb; Object.values(c.stats).forEach((v, k) => { $('#kStats').querySelectorAll('i')[k].style.transform = `scaleX(${v})`; }); this.cars.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); this.paints.forEach((b, k) => { const no = locked(k), l = LIVERIES[k]; b.setAttribute('aria-pressed', k === p); b.classList.toggle('shut', no); b.title = no ? `${l.name}, ${l.suns} suns` : l.name; b.setAttribute('aria-label', b.title); }); this.skills.forEach((b, k) => b.setAttribute('aria-pressed', k === sk)); $('#kSkill').style.display = trial ? 'none' : ''; $('#car .go').textContent = trial ? 'Start time trial' : chase ? 'Start chase' : 'Start race'; }
  /** `level` is the traffic this lap has had so far, -1 if it has already changed, or null if there is no lap to spoil. */
  settings(S, level, change) {
    const f = $('#fields'); f.textContent = '';
    const seg = (name, key, opts, hint, then) => {
      const row = el('div', { className: 'row' }), say = hint && el('small', { textContent: hint }); if (say) say.setAttribute('role', 'status');
      const bs = opts.map(([v, n]) => { const b = el('button', { type: 'button', textContent: n }); b.setAttribute('aria-pressed', S[key] === v); b.onclick = () => { change(key, v); bs.forEach(x => x.setAttribute('aria-pressed', x === b)); then?.(v, say); }; return b; });
      row.append(...bs); f.append(el('div', { className: 'f' }, name, row, ...(say ? [say] : [])));
    };
    const rng = (name, key) => { const r = el('input', { type: 'range', min: 0, max: 1, step: 0.05 }); r.value = S[key]; r.oninput = () => change(key, +r.value); r.onpointermove = e => { if (!stage.turned || !e.buttons) return; const b = r.getBoundingClientRect(); r.value = (e.clientY - b.top) / b.height; r.oninput(); }; /* browsers only follow sideways drags, and a turned slider runs down the screen */ f.append(el('label', {}, name, r)); return f.lastChild; };
    const onOff = [[true, 'On'], [false, 'Off']], note = v => level == null || v === level ? 'Cars coming the other way' : 'This lap won\u2019t count as a best lap, because traffic changed';
    if (stage.touch) { let feel; const show = v => { feel.style.display = v === 'arrows' ? 'none' : ''; }; seg('Steer with', 'steer', [['wheel', 'Wheel'], ['arrows', 'Arrows']], '', show); feel = rng('Wheel sensitivity', 'sense'); show(S.steer); }
    seg('Cornering help', 'help', onOff, 'Leans the car into bends and away from walls');
    seg('Oncoming traffic', 'traffic', [[0, 'Off'], [1, 'Light'], [2, 'Busy']], note(S.traffic), (v, say) => { say.textContent = note(v); });
    rng('Music', 'music'); rng('Car and effects', 'sfx'); seg('Driver voices', 'voices', onOff); if (stage.canFill) seg('Full screen', 'full', onOff);
    seg('Picture', 'quality', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']], stage.touch ? 'Auto favours smooth racing. High favours sharper detail.' : '');
    seg('Frame rate', 'fps', [[60, '60'], [0, 'Full']], 'On fast screens, 60 keeps the machine cool and quiet');
    seg('Speed in', 'units', [['kmh', 'km/h'], ['mph', 'mph']]); seg('Camera shake', 'shake', onOff);
  }
  results(title, sub, rows, next, again, deal, suns, note, scene) { $('#results').className = 'screen veil' + (scene ? ' scene ' + scene : ''); $('#rSuns').hidden = !suns && !note; this.suns($('#rSuns div'), suns || {}); $('#rSuns p').textContent = note || ''; $('#rDeal').style.display = again && deal ? '' : 'none'; $('#rNext').classList.toggle('lead', !again); $('#rTitle').textContent = title; $('#rSub').textContent = sub; const t = $('#rTable'); t.textContent = ''; for (const r of rows) t.append(el('tr', { className: r.me ? 'me' : '' }, ...r.cells.map(x => el('td', { textContent: x })))); $('#rNext').textContent = next || ''; $('#rNext').style.display = next ? '' : 'none'; $('#rAgain').style.display = again ? '' : 'none'; }
  /** Which page of the guide shows in Settings. */
  tab(name) { for (const b of this.tabs) b.setAttribute('aria-pressed', b.dataset.tab === name); document.querySelectorAll('#guide [data-page]').forEach(p => { p.hidden = p.dataset.page !== name; }); }
  /* ---- loading ---- */
  cover(c, p, m) { const k = $('#cover'); if (!c) { k.classList.add('off'); return; } k.classList.remove('off'); $('#coverHour').textContent = c.hour; $('#coverName').textContent = c.name; $('#coverBar').style.transform = `scaleX(${p})`; $('#coverMsg').textContent = m; }
  /* ---- HUD ---- */
  set(id, v, prop = 'textContent') { const k = id + prop; if (this.cache.get(k) === v) return; this.cache.set(k, v); const e = $(id); prop === 'textContent' || prop === 'className' ? (e[prop] = v) : e.style.setProperty(prop, v); }
  hud(on) { document.body.classList.toggle('hud', on); }
  /** Messages wait for the countdown to clear, so the two never share the screen. */
  /** A short message. One marked `keep` stays its full time: only another like it replaces it. */
  camera(n) { $('#camBtn').setAttribute('aria-label', `Change camera, now ${CAMERAS[n]}`); }
  toast(t, ms = 1500, keep = false) { if (!keep && performance.now() < (this.kept || 0)) return; clearTimeout(this.tw); const wait = (this.countEnd || 0) - performance.now(); if (wait > 0) { this.tw = setTimeout(() => this.toast(t, ms, keep), wait + 60); return; } this.kept = keep ? performance.now() + ms : 0; const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), ms); }
  count(t) { this.kept = 0; const e = $('#count'); e.textContent = t; e.classList.remove('pop'); void e.offsetWidth; clearTimeout(this.ct); clearTimeout(this.tw); this.countEnd = 0; $('#toast').classList.remove('on'); if (!t) return; e.classList.add('pop'); this.countEnd = performance.now() + 850; this.ct = setTimeout(() => { e.classList.remove('pop'); e.textContent = ''; }, 850); }
  /** The speed dial. The scale is drawn once for each unit; after that only two numbers change. */
  dial(units, speed) {
    const top = units === 'mph' ? 240 : 360, at = clamp(speed / top) * 360;
    if (this.units !== units) {
      this.units = units; this.set('#hUnit', units === 'mph' ? 'mph' : 'km/h'); const P = (r, a) => `${(170 + r * Math.cos(a)).toFixed(1)} ${(150 + r * Math.sin(a)).toFixed(1)}`, A = u => (170 + 200 * u) * Math.PI / 180, arc = `M${P(106, A(0))}A106 106 0 1 1 ${P(106, A(1))}`; let g = '', d = '';
      for (let i = 0; i <= 6; i++) { const a = A(i / 6); g += `<text x="${170 + 130 * Math.cos(a)}" y="${150 + 130 * Math.sin(a) + 4.5}">${top / 6 * i}</text>`; }
      for (let i = 0; i <= 24; i++) d += `M${P(i % 4 ? 91 : 87, A(i / 24))}L${P(94, A(i / 24))}`;
      $('#dial').innerHTML = `<path d="${d}"/>${g}`; for (const p of document.querySelectorAll('#cut, #nitro .arc path')) p.setAttribute('d', arc);
    }
    this.set('#nitro', String(Math.round(at / 10) * 10), '--lit'); this.set('#nitro', (170 + at / 1.8).toFixed(0) + 'deg', '--at');
  }
  flash(a) { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = a; void f.offsetWidth; f.style.transition = 'opacity .5s'; f.style.opacity = 0; }
  list(rows) { const key = rows.map(r => r.join()).join('|'); if (key === this.lk) return; this.lk = key; const o = $('#hList'); o.textContent = ''; for (const [p, n, g, me] of rows) o.append(el('li', { className: me ? 'me' : '' }, el('span', { textContent: p }), el('span', { textContent: n }), el('span', { textContent: g }))); }
  /* ---- minimap ---- */
  /** Draw the whole area once, from above: land, water and every road to scale. */
  mapPrep(t, course, terrain, pickups) {
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < t.N; i++) { a = Math.min(a, t.x[i]); b = Math.max(b, t.x[i]); c = Math.min(c, t.z[i]); d = Math.max(d, t.z[i]); }
    const cv = $('#map canvas'), P = cv.width, size = Math.max(b - a, d - c) + 2 * EDGE, x0 = (a + b - size) / 2, z0 = (c + d - size) / 2, k = P / size, g = cv.getContext('2d'); this.m = { size, x0, z0 };
    const n = 256, land = document.createElement('canvas'), lg = (land.width = land.height = n, land.getContext('2d')), im = lg.createImageData(n, n), [lo, hi] = LAND[course.base || course.id], st = size / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) * st, z = z0 + (j + 0.5) * st, h = terrain.at(x, z), wet = course.water != null && h < course.water, lit = clamp(0.5 + (terrain.at(x + st, z + st) - terrain.at(x - st, z - st)) / st * 0.32, 0.12, 1), u = clamp((h - 5) / 110), q = (j * n + i) * 4;
      for (let e = 0; e < 3; e++) im.data[q + e] = wet ? [28, 78, 108][e] * (1 - clamp((course.water - h) / 40) * 0.35) : (lo[e] + (hi[e] - lo[e]) * u) * (0.55 + 0.75 * lit); im.data[q + 3] = 255;
    }
    lg.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(land, 0, 0, P, P);
    const line = (r, from, to, shut) => { const p = new Path2D(); for (let i = from; i <= to; i += 2) p.lineTo((r.x[i % t.N] - x0) * k, (r.z[i % t.N] - z0) * k); if (shut) p.closePath(); return p; }, ink = (p, w, col, dash = []) => { g.setLineDash(dash.map(v => v * k)); g.lineWidth = w * k; g.strokeStyle = col; g.stroke(p); };
    g.lineJoin = g.lineCap = 'round'; for (const r of t.trails) { const p = line(r, r.start, r.end); ink(p, 19, '#120d18b8'); ink(p, 11, '#d9a765', [14, 15]); }
    const main = line(t, 0, t.N - 1, true); ink(main, 27, '#120d18d9'); ink(main, 18, '#f6efe2');
    for (const r of t.routes) if (!r.trail) { const p = line(r, r.start, r.end); ink(p, 20, '#120d18d9'); ink(p, 12, '#ffc639'); }
    g.setLineDash([]); g.lineCap = 'butt'; for (const [o, col] of [[0, '#17121c'], [1, course.accent]]) { g.beginPath(); for (const s of [-1, 1]) { const x = (t.x[0] + t.tx[0] * o * 6 - x0) * k, y = (t.z[0] + t.tz[0] * o * 6 - z0) * k; g.lineTo(x + t.rx[0] * 15 * s * k, y + t.rz[0] * 15 * s * k); } g.lineWidth = 6 * k; g.strokeStyle = col; g.stroke(); }
    // Use a separate pool so a row of bottles can never displace a car.
    this.pins ||= Array.from({ length: 14 }, () => {
      const pin = el('u');
      $('#map .disc').append(pin);
      return pin;
    });
    this.landmarks = [...t.hazards.items, ...pickups];
    this.dots ||= [...document.querySelectorAll('#map i')]; this.turn = null;
  }
  /** Your heading is always up. The picture is drawn once and only moves as a transform, so the map costs nothing to
      paint. The cars named on the road have a ring. Police wait at the rim when they are further away than it shows. */
  map(cars, me, ghost, near, dt = 0, traffic) {
    const q = this.m, D = this.dots; if (!q) return; let n = 0; const turn = this.turn = this.turn == null ? me.dir : this.turn + wrapPi(me.dir - this.turn) * (1 - Math.exp(-9 * dt)), wide = this.wide = damp(this.wide ?? 300, 270 + clamp(me.v / 80) * 130, 1.5, dt), k = 100 / wide, th = turn - Math.PI, cs = Math.cos(th), sn = Math.sin(th), CY = 64;
    $('#map canvas').style.transform = `translate(50cqw, ${CY}cqw) rotate(${th.toFixed(4)}rad) scale(${(q.size * k / 100).toFixed(4)}) translate(${(-(me.x - q.x0) / q.size * 100).toFixed(3)}cqw, ${(-(me.z - q.z0) / q.size * 100).toFixed(3)}cqw)`;
    const dot = (o, cls, bg, pin) => {
      const dx = (o.x - me.x) * k, dz = (o.z - me.z) * k; let x = 50 + dx * cs - dz * sn, y = CY + dx * sn + dz * cs, out = Math.hypot(x - 50, y - 50); if (out > 46) { if (!pin) return; x = 50 + (x - 50) * 47 / out; y = 50 + (y - 50) * 47 / out; cls += ' far'; }
      const d = D[n++]; if (!d) return; if (d.className !== cls) d.className = cls; if (d.bg !== bg) d.style.background = d.bg = bg; d.style.transform = `translate(${x.toFixed(2)}cqw, ${y.toFixed(2)}cqw)`;
    };
    let count = 0;
    for (const p of this.landmarks) {
      if (p.gone || count === this.pins.length) continue;
      const dx = (p.x - me.x) * k, dz = (p.z - me.z) * k;
      const x = 50 + dx * cs - dz * sn, y = CY + dx * sn + dz * cs;
      if ((x - 50) ** 2 + (y - 50) ** 2 > 46 ** 2) continue;
      const pin = this.pins[count++], kind = p.kind || (p.big ? 'gold' : 'blue');
      if (pin.className !== kind) pin.className = kind;
      pin.style.transform = `translate(${x.toFixed(2)}cqw, ${y.toFixed(2)}cqw) rotate(45deg)`;
    }
    while (count < this.pins.length) {
      const pin = this.pins[count++];
      if (pin.className) pin.className = '';
    }
    if (ghost) dot(ghost, 'gh', ''); for (const o of cars) if (o !== me && !o.out && !o.left && !o.tossed) dot(o, near.includes(o) ? 'on near' : o.police ? 'on cop' : 'on', o.police ? '' : o.livery?.c[0] || '#fff', o.police); dot(me, 'me', ''); if (traffic) for (const v of traffic.list) if (!v.tossed) dot(v, 'on way', ''); while (n < D.length) { if (D[n].className) D[n].className = ''; n++; }
    $('#map > b').style.transform = `translate(${(50 + 41 * sn).toFixed(2)}cqw, ${(50 - 41 * cs).toFixed(2)}cqw) translate(-50%, -50%)`;
  }
}
export { $, fmtTime, store };
