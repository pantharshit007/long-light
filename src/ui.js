import { COURSES, ALL_COURSES } from './courses.js';
import { CARS, LIVERIES } from './car.js';
import { clamp, fmtTime, store } from './util.js';
import { stage } from './stage.js';
import { SUNS } from './day.js';

const $ = s => document.querySelector(s), el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const x in a) x in e && x !== 'style' ? (e[x] = a[x]) : e.setAttribute(x, a[x]); e.append(...k); return e; };
import { PACE, BLOCK } from './physics.js';
const T0 = 3, T1 = 26, dayX = h => (h - T0) / (T1 - T0), dayY = h => 0.5 - 0.44 * Math.cos((h - 12.6) / 24 * Math.PI * 2);

export class UI {
  constructor(audio) {
    this.audio = audio; this.go = () => {}; this.screen = 'boot'; this.cache = new Map();
    document.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; audio.start(); audio.pick(); const a = b.dataset.go; if (a) this.go(a); });
    document.addEventListener('pointerover', e => { const b = e.target.closest?.('button'); if (b && b !== this.over && e.pointerType === 'mouse') audio.move(); this.over = b; });
    let d = ''; for (let i = 0; i <= 120; i++) { const h = T0 + (T1 - T0) * i / 120; d += `${i ? 'L' : 'M'}${(i / 120 * 1000).toFixed(1)} ${(dayY(h) * 220).toFixed(1)}`; } $('#dayCurve').setAttribute('d', d); $('#dayNight').setAttribute('d', d + 'L1000 110 L0 110Z');
    this.stops = ALL_COURSES.map(c => { const y = dayY(c.time), b = el('button', { className: 'stop' + (y > 0.62 ? ' up' : ''), type: 'button' }, el('i'), el('span', {}, el('small', { textContent: c.hour }), c.word)); b.dataset.route = c.id; b.style.left = dayX(c.time) * 100 + '%'; b.style.top = y * 100 + '%'; b.onclick = () => this.onCourse(c.id); $('#day').append(b); return b; });
    this.cars = CARS.map((c, i) => { const b = el('button', { type: 'button', textContent: c.name }); b.onclick = () => this.onCar(i); $('#kCars').append(b); return b; });
    this.paints = LIVERIES.map((l, i) => { const b = el('button', { type: 'button', title: l.name, 'aria-label': l.name }); ['a', 'b', 'c'].forEach((k, j) => b.style.setProperty('--' + k, l.c[j])); b.onclick = () => this.onPaint(i); $('#kPaint').append(b); return b; });
    document.querySelectorAll('#cDeal button').forEach(b => { b.onclick = () => this.onDay(b.dataset.day); });
    $('#boost').style.setProperty('--block', BLOCK * 100 + '%');
    this.skills = PACE.map(({ name: n }, i) => { const b = el('button', { type: 'button', textContent: n, 'aria-label': n + ' rivals' }); b.onclick = () => this.onSkill(i); $('#kSkill').append(b); return b; });
    $('#kStats').append(...['Top speed', 'Launch', 'Grip', 'Drift'].flatMap(n => [el('dt', { textContent: n }), el('dd', {}, el('i'))]));
  }
  show(name) { this.screen = name; document.body.dataset.screen = name; stage.sync(); if (name !== 'none') this.hud(false); document.activeElement?.blur?.(); this.mark(null); if (name !== 'none') $('#' + name).scrollTop = 0; }
  theme(c) { const r = document.documentElement.style; r.setProperty('--accent', c.accent); r.setProperty('--ink', c.ink); r.setProperty('--skew', { dawn: 52, noon: 14, dusk: -56, night: -34 }[c.base || c.id] + 'deg'); }
  /* ---- one-dimensional focus with a spatial feel, shared by keyboard and gamepad ---- */
  items() { const s = $('#' + this.screen); return s ? [...s.querySelectorAll('button, input')].filter(b => b.offsetParent !== null && !b.disabled && !b.classList.contains('locked')) : []; }
  mark(b) { document.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); if (b) { b.classList.add('sel'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }
  nav(dir) {
    const L = this.items(); if (!L.length) return; const cur = L.find(b => b === document.activeElement || b.classList.contains('sel')); if (!cur) { this.mark(L.find(b => !b.classList.contains('back')) || L[0]); this.audio.move(); return; }
    if (cur.type === 'range' && (dir === 'left' || dir === 'right')) { dir === 'left' ? cur.stepDown() : cur.stepUp(); cur.dispatchEvent(new Event('input')); return; }
    const mid = b => { const r = b.getBoundingClientRect(); return stage.at(r.left + r.width / 2, r.top + r.height / 2); }, [cx, cy] = mid(cur); let best = null, bs = 1e9; for (const b of L) { if (b === cur) continue; const [x, y] = mid(b), dx = x - cx, dy = y - cy, [a, o] = { left: [-dx, dy], right: [dx, dy], up: [-dy, dx], down: [dy, dx] }[dir]; if (a < 6) continue; const s = a + Math.abs(o) * 2.2; if (s < bs) { bs = s; best = b; } } if (best) { this.mark(best); this.audio.move(); }
  }
  press() { const c = document.activeElement?.closest?.('button') || $('.sel'); if (c) c.click(); else { const L = this.items().filter(b => !b.classList.contains('back')); this.mark(this.screen === 'course' || this.screen === 'car' ? $(`#${this.screen} .go`) : L[0]); } }
  /* ---- menus ---- */
  title(course, best) {
    $('#tPlace').textContent = course.name;
    $('#tHour').textContent = course.hour;
    $('#tourBest').textContent = best;
  }
  course(c, kind, length, units, best) {
    const tour = kind === 'tour', miles = units === 'mph';
    const distance = (length / (miles ? 1609.344 : 1000)).toFixed(2) + (miles ? ' mi' : ' km');
    $('#cMode').textContent = tour ? 'Full day · 4 races' : (kind === 'trial' ? 'Time trial' : kind === 'chase' ? 'Police chase' : kind === 'elimination' ? 'Elimination · 8 cars' : 'Single race · 3 laps') + ' · ' + distance;
    if (!tour && c.routes) $('#cMode').textContent += ' · ' + c.routes.length + ' shortcuts';
    $('#cName').textContent = c.name; $('#cBlurb').textContent = tour ? 'Four roads, dawn to midnight. Points at every finish, one winner.' : c.blurb; $('#cFacts').textContent = tour ? 'Starts at Kumo Ridge, 05:40' : kind === 'chase' ? 'Get out of reach until they lose you. Do not get boxed in.' : kind === 'elimination' ? 'Every 20 seconds, the last car drops out. Survive seven cuts to win.' : best ? `Your best lap ${fmtTime(best)}${store.volatile ? ', kept until you close this tab' : ''}` : 'No lap set yet'; this.stops.forEach((b, i) => { b.hidden = tour && i >= COURSES.length; b.disabled = tour; b.setAttribute('aria-pressed', ALL_COURSES[i].id === c.id); b.classList.toggle('locked', tour); }); this.sun(c.time); }
  /** The day's card: weather, who to watch, what to try for, and the suns already won here. */
  forecast({ on, sky, title, tip, rival, goal, suns, target, tour }) {
    $('#cDay').hidden = tour; $('#cSky').dataset.sky = sky; $('#cTitle').textContent = title; $('#cTip').textContent = tip; $('#cRival').textContent = rival; $('#cGoal').textContent = goal && 'Goal: ' + goal; $('#cTarget').textContent = target;
    document.querySelectorAll('#cDeal button').forEach(b => b.setAttribute('aria-pressed', b.dataset.day === on)); $('#cSuns').hidden = !suns; this.suns($('#cSuns'), suns || {});
  }
  /** The bar under the clock line: filling towards a getaway, or towards an arrest. */
  pursuit(away, bust, cool) { const on = bust > 0.04 ? 'bust' : away > 0.02 || cool ? 'away' : ''; this.set('#pursuit', on, 'className'); if (!on) return; this.set('#pursuit span', on === 'bust' ? 'Boxed in' : cool ? 'Getting away' : 'Spotted'); this.set('#pursuit b', `scaleX(${(on === 'bust' ? bust : away).toFixed(3)})`, 'transform'); }
  suns(box, won = {}) { box.replaceChildren(...Object.entries(SUNS).map(([k, text]) => el('span', { className: won[k] ? 'won' : '', title: text, textContent: text }))); }
  /** Two short lines while the camera circles the grid. */
  brief(day, goal) { $('#brief b').textContent = day; $('#brief span').textContent = goal; $('#brief').classList.toggle('on', !!(day || goal)); }
  sun(h) { const from = this.sunH ?? 0, t0 = performance.now(), s = $('#sun'); this.sunH = h; const id = (this.sunId = (this.sunId || 0) + 1); const f = () => { if (id !== this.sunId) return; const u = clamp((performance.now() - t0) / 1100), e = 1 - Math.pow(1 - u, 3.4), x = from ? from + (h - from) * e : h; s.style.left = dayX(x) * 100 + '%'; s.style.top = dayY(x) * 100 + '%'; if (u < 1 && from) requestAnimationFrame(f); }; f(); }
  car(i, p, sk, trial, locked, chase) { $('#kSkill span').textContent = chase ? 'Police' : 'Rivals'; const c = CARS[i]; $('#kName').textContent = c.name; $('#kKind').textContent = c.kind; $('#kBlurb').textContent = c.blurb; Object.values(c.stats).forEach((v, k) => { $('#kStats').querySelectorAll('i')[k].style.transform = `scaleX(${v})`; }); this.cars.forEach((b, k) => b.setAttribute('aria-pressed', k === i)); this.paints.forEach((b, k) => { const no = locked(k), l = LIVERIES[k]; b.setAttribute('aria-pressed', k === p); b.classList.toggle('shut', no); b.title = no ? `${l.name}, ${l.suns} suns` : l.name; b.setAttribute('aria-label', b.title); }); this.skills.forEach((b, k) => b.setAttribute('aria-pressed', k === sk)); $('#kSkill').style.display = trial ? 'none' : ''; $('#car .go').textContent = trial ? 'Start time trial' : chase ? 'Start chase' : 'Start race'; }
  settings(S, change) {
    const f = $('#fields'); f.textContent = ''; const seg = (name, key, opts) => { const row = el('div', { className: 'row' }), bs = opts.map(([v, n]) => { const b = el('button', { type: 'button', textContent: n }); b.setAttribute('aria-pressed', S[key] === v); b.onclick = () => { change(key, v); bs.forEach(x => x.setAttribute('aria-pressed', x === b)); }; return b; }); row.append(...bs); f.append(el('div', { className: 'f' }, name, row)); };
    const rng = (name, key) => { const r = el('input', { type: 'range', min: 0, max: 1, step: 0.05 }); r.value = S[key]; r.oninput = () => change(key, +r.value); r.onpointermove = e => { if (!stage.turned || !e.buttons) return; const b = r.getBoundingClientRect(); r.value = (e.clientY - b.top) / b.height; r.oninput(); }; /* browsers only follow sideways drags, and a turned slider runs down the screen */ f.append(el('label', {}, name, r)); }; rng('Music', 'music'); rng('Car and effects', 'sfx'); if (stage.canFill) seg('Full screen', 'full', [[true, 'On'], [false, 'Off']]); seg('Picture', 'quality', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']]); seg('Speed in', 'units', [['kmh', 'km/h'], ['mph', 'mph']]); seg('Steering help', 'help', [[true, 'On'], [false, 'Off']]); seg('Camera shake', 'shake', [[true, 'On'], [false, 'Off']]);
  }
  results(title, sub, rows, next, again, same, suns, note) { $('#rSuns').hidden = !suns && !note; this.suns($('#rSuns div'), suns); $('#rSuns p').textContent = note || ''; $('#rSame').style.display = again && same ? '' : 'none'; $('#rAgain').textContent = same ? 'New day' : 'Race again'; $('#rTitle').textContent = title; $('#rSub').textContent = sub; const t = $('#rTable'); t.textContent = ''; for (const r of rows) t.append(el('tr', { className: r.me ? 'me' : '' }, ...r.cells.map(x => el('td', { textContent: x })))); $('#rNext').textContent = next || ''; $('#rNext').style.display = next ? '' : 'none'; $('#rAgain').style.display = again ? '' : 'none'; }
  /* ---- loading ---- */
  cover(c, p, m) { const k = $('#cover'); if (!c) { k.classList.add('off'); return; } k.classList.remove('off'); $('#coverHour').textContent = c.hour; $('#coverName').textContent = c.name; $('#coverBar').style.transform = `scaleX(${p})`; $('#coverMsg').textContent = m; }
  /* ---- HUD ---- */
  set(id, v, prop = 'textContent') { const k = id + prop; if (this.cache.get(k) === v) return; this.cache.set(k, v); const e = $(id); prop === 'textContent' || prop === 'className' ? (e[prop] = v) : e.style.setProperty(prop, v); }
  hud(on) { document.body.classList.toggle('hud', on); }
  /** Messages wait for the countdown to clear, so the two never share the screen. */
  /** A short message. One marked `keep` stays its full time: only another like it replaces it. */
  toast(t, ms = 1500, keep = false) { if (!keep && performance.now() < (this.kept || 0)) return; clearTimeout(this.tw); const wait = (this.countEnd || 0) - performance.now(); if (wait > 0) { this.tw = setTimeout(() => this.toast(t, ms, keep), wait + 60); return; } this.kept = keep ? performance.now() + ms : 0; const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(this.tt); this.tt = setTimeout(() => e.classList.remove('on'), ms); }
  count(t) { this.kept = 0; const e = $('#count'); e.textContent = t; e.classList.remove('pop'); void e.offsetWidth; clearTimeout(this.ct); clearTimeout(this.tw); this.countEnd = 0; $('#toast').classList.remove('on'); if (!t) return; e.classList.add('pop'); this.countEnd = performance.now() + 850; this.ct = setTimeout(() => { e.classList.remove('pop'); e.textContent = ''; }, 850); }
  drift(score, label, on) { $('#drift').classList.toggle('on', on); if (on) { this.set('#drift b', score); this.set('#drift span', label); } }
  flash(a) { const f = $('#flash'); f.style.transition = 'none'; f.style.opacity = a; void f.offsetWidth; f.style.transition = 'opacity .5s'; f.style.opacity = 0; }
  list(rows) { const key = rows.map(r => r.join()).join('|'); if (key === this.lk) return; this.lk = key; const o = $('#hList'); o.textContent = ''; for (const [p, n, g, me] of rows) o.append(el('li', { className: me ? 'me' : '' }, el('span', { textContent: p }), el('span', { textContent: n }), el('span', { textContent: g }))); }
  /* ---- minimap ---- */
  mapPrep(t, accent) { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < t.N; i++) { a = Math.min(a, t.x[i]); b = Math.max(b, t.x[i]); c = Math.min(c, t.z[i]); d = Math.max(d, t.z[i]); } this.m = { s: 260 / Math.max(b - a, d - c), cx: (a + b) / 2, cz: (c + d) / 2 }; const p = new Path2D(), q = this.m; for (let i = 0; i < t.N; i += 4) { const x = 150 + (t.x[i] - q.cx) * q.s, y = 150 + (t.z[i] - q.cz) * q.s; i ? p.lineTo(x, y) : p.moveTo(x, y); } p.closePath(); const g = $('#map canvas').getContext('2d'), x = 150 + (t.x[0] - q.cx) * q.s, y = 150 + (t.z[0] - q.cz) * q.s, rx = t.rx[0] * 9, rz = t.rz[0] * 9;
    g.clearRect(0, 0, 300, 300); g.lineJoin = 'round'; g.strokeStyle = 'rgba(10,6,16,.45)'; g.lineWidth = 11; g.stroke(p); g.strokeStyle = '#fff6ea'; g.lineWidth = 4.5; g.stroke(p); g.beginPath(); g.moveTo(x - rx, y - rz); g.lineTo(x + rx, y + rz); g.lineWidth = 4; g.strokeStyle = accent; g.stroke();
    for (const route of t.routes) {
      g.beginPath();
      for (let i = route.start; i <= route.end; i++) {
        g.lineTo(150 + (route.x[i] - q.cx) * q.s, 150 + (route.z[i] - q.cz) * q.s);
      }
      g.lineWidth = 8; g.strokeStyle = '#17121cb0'; g.stroke();
      g.lineWidth = 4.5; g.strokeStyle = '#ffc639'; g.stroke();
    }
    this.dots ||= [...document.querySelectorAll('#map i')]; }
  /** The track is drawn once; only the dots move, as transforms, so the map costs nothing per frame. */
  map(cars, me, ghost, foe) {
    const q = this.m, D = this.dots; if (!q) return; let n = 0;
    const dot = (o, cls, bg) => { const d = D[n++]; if (d.className !== cls) d.className = cls; if (d.bg !== bg) d.style.background = d.bg = bg; d.style.transform = `translate(${(50 + (o.x - q.cx) * q.s / 3).toFixed(2)}cqw, ${(50 + (o.z - q.cz) * q.s / 3).toFixed(2)}cqw)`; };
    if (ghost) dot(ghost, 'gh', ''); for (const o of cars) if (o !== me && !o.out && !o.left) dot(o, o === foe ? 'on foe' : o.police ? 'on cop' : 'on', o.police ? '' : o.livery?.c[0] || '#fff'); dot(me, 'me', ''); while (n < D.length) { if (D[n].className) D[n].className = ''; n++; }
  }
}
export { $, fmtTime, store };
