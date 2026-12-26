import * as THREE from 'three';
import { clamp, lerp, smooth } from './util.js';

const PX = 256, CELL = 64, MOST = 60;
/** The sheet of water a puddle throws over the windscreen, in seconds: how fast it lands, how long it stays whole, and how long it takes to run off. */
export const SHEET = { land: 0.12, hold: 0.9, clear: 2.6 };

/** One mark, drawn once. Water stores which way its surface leans in red and green, so the last pass can bend the
    view through it. Dirt stores how thick it is in blue, as a blot with specks thrown around it. */
function mark(dirt) {
  const el = document.createElement('canvas'); el.width = el.height = CELL; const x = el.getContext('2d'), im = x.createImageData(CELL, CELL), any = n => Math.random() * n, a = any(6), b = any(6), c = any(6);
  const specks = Array.from({ length: 7 }, () => { const t = any(6.28), d = 0.55 + any(0.33); return [Math.cos(t) * d, Math.sin(t) * d, 0.05 + any(0.09)]; });
  for (let j = 0; j < CELL; j++) for (let i = 0; i < CELL; i++) {
    const u = (i + 0.5) / CELL * 2 - 1, v = (j + 0.5) / CELL * 2 - 1, r = Math.hypot(u, v), t = Math.atan2(v, u); let q, thick = 0, k = 0;
    if (dirt) { q = r / (0.42 + 0.1 * Math.sin(3 * t + a) + 0.07 * Math.sin(5 * t + b) + 0.05 * Math.sin(9 * t + c)); k = smooth(1.1, 0.6, q); for (const [m, n, w] of specks) k = Math.max(k, smooth(w * 1.15, w * 0.6, Math.hypot(u - m, v - n))); thick = 0.8 + 0.2 * Math.sin(u * 9 + a) * Math.sin(v * 8 + b); }
    else { q = r / (0.74 + 0.14 * Math.sin(2 * t + a) + 0.08 * Math.sin(3 * t + b) + 0.04 * Math.sin(5 * t + c)); k = smooth(1, 0.72, q); }
    const lean = dirt ? 0 : Math.min(q, 1) ** 1.3 / (r || 1); im.data.set([128 + 126 * u * lean, 128 - 126 * v * lean, 255 * thick, 255 * k], (j * CELL + i) * 4);
  }
  x.putImageData(im, 0, 0); return el;
}

/** Water and dirt on the windscreen. Positions run from -1 to 1 up the screen, and by the same measure across it. */
export class Glass {
  constructor() { this.drops = []; this.wide = 1; this.sheet = 0; this.age = 9; this.flow = 0; }
  /** Dry again, also in the picture: nothing calls update() once you have left the car. */
  clear(u) { this.drops.length = 0; this.sheet = 0; u.wet.value = u.film.value.x = 0; }
  add(dirt, k, wait = 0) {
    if (this.drops.length >= MOST) return; const x = (Math.random() < 0.5 ? -1 : 1) * Math.random() ** 0.7 * this.wide, big = Math.random() ** 2.2;
    this.drops.push({ dirt, x, y: Math.random() * 1.9 - 0.95, r: (dirt ? 0.035 + big * 0.065 : 0.026 + big * 0.1) * (0.75 + 0.35 * k) * lerp(0.5, 1, clamp(Math.abs(x) / (this.wide * 0.55))) /* the middle stays clear enough to drive by */, wait, t: 0, hold: 0.35 + Math.random() * 0.95, go: 0.6 + Math.random() * 0.8, beat: Math.random() * 6, run: 0, pic: Math.floor(Math.random() * 4) });
  }
  /** The car has just driven into water, `k` from 0 to 1. */
  hit(k) {
    const now = this.cover(); this.sheet = Math.max(now, lerp(0.5, 1, smooth(0, 0.7, k))); this.age = now > 0.05 ? SHEET.land : 0; this.flow = Math.random() * 10; // a second puddle tops the water up, it never piles higher
    for (let n = Math.round(8 + 14 * k); n > 0; n--) this.add(false, k, Math.random() * 0.2); for (let n = Math.round(3 + 6 * k); n > 0; n--) this.add(true, k, 0.03 + Math.random() * 0.2);
  }
  /** How much of the sheet is on the glass now, 0 to 1. At 1 about half of the view is lost. */
  cover() { const t = this.age - SHEET.land; return this.sheet * (t < 0 ? this.age / SHEET.land : 1 - smooth(SHEET.hold, SHEET.hold + SHEET.clear, t)); }
  /** It is still in the water. */
  spray(k, dt) { if (Math.random() < 9 * k * dt) this.add(Math.random() < 0.25, k); }
  /** The air pushes the drops up and out, and takes the last of them about two and a half seconds after they land. A parked car keeps them. */
  update(dt, v, seen, wide, u) {
    this.wide = wide; this.age += dt * lerp(0.4, 1, clamp(Math.abs(v) / 14)); this.flow += dt * (0.1 + 0.5 * clamp(Math.abs(v) / 60)); const film = this.cover(); if (film < 0.004 && this.age > SHEET.land) this.sheet = 0; u.film.value.set(seen ? film : 0, this.flow, wide);
    const air = clamp(Math.abs(v) / 14), push = 0.12 + 0.95 * clamp(Math.abs(v) / 60); let k = 0;
    for (const d of this.drops) {
      if (d.wait > 0) { d.wait -= dt; this.drops[k++] = d; continue; } d.t += dt * air; d.left = 1 - smooth(d.hold, d.hold + 1.15, d.t);
      const jerk = 0.55 + 0.45 * Math.sin(d.t * 9 + d.beat), s = d.dirt ? 0.35 : 1, l = Math.hypot(d.x * 0.7, 1); d.run = push * air * d.go * s * jerk * smooth(d.hold * 0.4, d.hold + 0.5, d.t); d.ux = d.x * 0.7 / l; d.uy = 1 / l;
      d.x += d.ux * d.run * dt; d.y += d.uy * d.run * dt - (1 - air) * d.r * 0.5 * dt; if (d.left > 0.02 && Math.abs(d.y) < 1.2) this.drops[k++] = d;
    }
    this.drops.length = k; const on = seen && k > 0; u.wet.value = on ? 1 : 0; if (on) this.#draw(u);
  }
  #draw(u) {
    if (!this.el) { this.el = document.createElement('canvas'); this.el.height = PX; this.x = this.el.getContext('2d'); this.pics = [false, true].map(dirt => [0, 1, 2, 3].map(() => mark(dirt))); }
    const w = Math.min(640, Math.round(PX * this.wide)); if (!this.tex || this.el.width !== w) { this.el.width = w; this.tex?.dispose(); this.tex = new THREE.CanvasTexture(this.el); this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter; u.tWet.value = this.tex; }
    const x = this.x, H = PX / 2; x.globalAlpha = 1; x.fillStyle = 'rgb(128,128,0)'; x.fillRect(0, 0, w, PX);
    for (const d of this.drops) {
      if (d.wait > 0) continue; const pic = this.pics[+d.dirt][d.pic], put = (px, py, r) => x.drawImage(pic, w / 2 + (px - r) * H, H - (py + r) * H, r * 2 * H, r * 2 * H), r = d.r * (0.6 + 0.4 * d.left); x.globalAlpha = Math.min(1, d.left * 2.2);
      const tail = Math.min(d.run * 0.16, d.r * 3.5); if (!d.dirt && tail > d.r * 0.3) for (let i = 4; i > 0; i--) put(d.x - d.ux * tail * i / 4, d.y - d.uy * tail * i / 4, r * (0.8 - i * 0.13)); put(d.x, d.y, r);
    }
    this.tex.needsUpdate = true;
  }
}
