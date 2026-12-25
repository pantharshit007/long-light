import * as THREE from 'three';
import { stage } from './stage.js';
import { fullName } from './rivals.js';

/* Labels for the two cars nearest to you: a small box off to one side, with a dotted line down to the car. The box and
   its line have a fixed shape, so a frame only moves one element. A car right beside you gets no box: that is when you
   need to see the road. */
const SHOWN = 2, REACH = 110, STICK = 7, CLOSE = 30, APART = 36, at = new THREE.Vector3();

export class Callouts {
  constructor(root, camera) {
    this.root = root; this.camera = camera; this.cars = [];
    this.tags = Array.from({ length: SHOWN }, () => {
      const el = document.createElement('div'); el.className = 'call'; el.innerHTML = '<svg viewBox="0 0 64 58" aria-hidden="true"><g><path d="M3 5H24L62 56"/><circle cx="3" cy="5" r="3"/></g><g><path d="M3 -43H24L62 56"/><circle cx="3" cy="-43" r="3"/></g><g><path d="M3 43.5H24L62 56"/><circle cx="3" cy="43.5" r="3"/></g></svg><p><b></b><span></span></p>';
      return { el, name: el.querySelector('b'), info: el.querySelector('span'), dots: el.querySelectorAll('circle'), car: null, spot: null };
    });
  }
  /** After #drivers has been emptied for a new race. */
  clear() { this.cars = []; for (const t of this.tags) { t.car = null; t.el.className = 'call'; } this.root.append(...this.tags.map(t => t.el)); }
  /** The readouts a box must not cover, measured again when the stage changes size. */
  blocks(W, H) {
    if (this.w !== W || this.h !== H || !(this.age-- > 0)) { this.w = W; this.h = H; this.age = 60; this.busy = ['#map', '#hList', '.place', '.clock', '#nitro', '#pursuit'].map(q => this.root.parentNode.querySelector(q)).filter(e => e?.offsetWidth).map(e => { const r = e.id === 'map' ? e.offsetWidth * 0.08 : 0; return [e.offsetLeft + r, e.offsetTop + r, e.offsetLeft + e.offsetWidth - r, e.offsetTop + e.offsetHeight - r]; }); this.small = H <= 560; }
    return this.busy;
  }
  /** `cars` that may be named, and `about(car)`, the second line of the box. */
  update(me, cars, about) {
    const W = stage.w, H = stage.h, busy = this.blocks(W, H), seen = [];
    for (const c of cars) {
      if (c === me || c.out || c.left || c.done != null || c.tossed) continue; const d = Math.hypot(c.x - me.x, c.y - me.y, c.z - me.z); if (d > REACH) continue;
      at.set(c.x, c.y + 1.35, c.z).project(this.camera); if (at.z > 1 || at.z < -1 || Math.abs(at.x) > 0.97 || Math.abs(at.y) > 0.97) continue;
      seen.push({ c, far: d, d: d - (this.cars.includes(c) ? STICK : 0), x: (at.x + 1) * W / 2, y: (1 - at.y) * H / 2 }); // a named car keeps its name until another is clearly nearer
    }
    const two = seen.sort((a, b) => a.d - b.d).slice(0, SHOWN), near = two.filter(s => s.far > (this.tags.some(t => t.car === s.c) ? CLOSE : APART)); this.cars = two.map(s => s.c);
    for (const t of this.tags) if (t.car && !near.some(s => s.c === t.car)) { t.car = null; t.spot = null; t.el.className = 'call'; }
    for (const s of near) if (!this.tags.some(t => t.car === s.c)) { const t = this.tags.find(t => !t.car); t.car = s.c; t.spot = null; t.name.textContent = this.small || !s.c.ai ? s.c.name : fullName(s.c.name); t.text = ''; for (const d of t.dots) d.style.fill = s.c.livery?.c[0] || ''; }
    /* A box keeps its spot while that is clear. If not, it takes the first clear one: outwards, then the other side, then
       lower down, then higher up. With no room anywhere it goes away. */
    const small = this.small, line = small ? 45 : 63, tall = small ? 18 : 24, up = q => (small ? [37, 70, 10] : [53, 101, 14])[q], taken = [];
    const clear = ([side, level], s, wide, pad) => {
      const a = side < 0 ? s.x - line - wide : s.x + line, y = s.y - up(level), box = [a, y - tall, a + wide, y + tall];
      return box[0] > pad && box[2] < W - pad && box[1] > 4 && [...busy, ...taken].every(o => box[0] >= o[2] + pad || box[2] <= o[0] - pad || box[1] >= o[3] + pad || box[3] <= o[1] - pad) && box;
    };
    for (const s of near) {
      const t = this.tags.find(t => t.car === s.c), text = about(s.c), mate = near.find(o => o !== s); if (t.text !== text) { t.info.textContent = t.text = text; t.wide = t.name.parentNode.offsetWidth; }
      const out = mate && Math.abs(mate.x - s.x) > 4 ? Math.sign(s.x - mate.x) : s.x < W / 2 ? -1 : 1; let box = t.spot && clear(t.spot, s, t.wide, 1);
      if (!box) { t.spot = [[out, 0], [-out, 0], [out, 2], [-out, 2], [out, 1], [-out, 1]].find(q => box = clear(q, s, t.wide, 6)) || null; }
      if (box) { taken.push(box); t.el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px)`; }
      const cls = t.spot ? `call on ${t.spot[0] < 0 ? 'l' : 'r'}${['', ' high', ' low'][t.spot[1]]}` : 'call'; if (t.el.className !== cls) t.el.className = cls;
    }
  }
  hide() { if (!this.cars.length) return; this.cars = []; for (const t of this.tags) { t.car = null; t.spot = null; t.el.className = 'call'; } }
}
