import * as THREE from 'three';
import { rng } from './util.js';

/* Everything that happens to a road surface over the years, on one long strip that repeats: tar poured into cracks (red),
   repairs that are darker or lighter than the rest (green, half is neutral), and oil and rubber (blue). */
const W = 768, H = 1536;
let tex;
export function tarTexture() {
  if (tex) return tex; const el = document.createElement('canvas'); el.width = W; el.height = H; const c = el.getContext('2d'), r = rng(77), m = H / 36; // pixels in a metre
  c.fillStyle = 'rgb(0,128,0)'; c.fillRect(0, 0, W, H);
  const wrap = fn => { for (const o of [-H, 0, H]) { c.save(); c.translate(0, o); fn(); c.restore(); } }, only = (ch, v) => `rgb(${ch === 0 ? v : 0},${ch === 1 ? v : 0},${ch === 2 ? v : 0})`;
  const layer = (n, draw) => { const e = document.createElement('canvas'); e.width = W; e.height = H; const x = e.getContext('2d'); for (const o of [-H, 0, H]) { x.save(); x.translate(0, o); const q = rng(n); draw(x, q); x.restore(); } return e; };
  // repairs, cut square along the lane
  wrap(() => { const q = rng(5); for (let i = 0; i < 9; i++) { const v = 128 + (q() < 0.6 ? -1 : 1) * (34 + q() * 50), w = (0.9 + q() * 2.6) * m, h = (1.5 + q() ** 2 * 9) * m; c.fillStyle = only(1, Math.round(v)); c.fillRect(q() * W, q() * H, w, h); } });
  const cracks = layer(9, (x, q) => {
    x.lineCap = x.lineJoin = 'round'; const run = (px, py, a, len, w, ch) => { x.strokeStyle = ch; x.beginPath(); x.moveTo(px, py); for (let d = 0; d < len; d += 0.12 * m) { a += (q() - 0.5) * 0.55; px += Math.cos(a) * 0.12 * m; py += Math.sin(a) * 0.12 * m; x.lineTo(px, py); if (q() < 0.012 && w > 1.2) { x.stroke(); const b = a + (q() < 0.5 ? 1 : -1) * (0.6 + q() * 0.7); x.beginPath(); x.moveTo(px, py); let bx = px, by = py, ba = b; for (let e = 0; e < len * 0.25; e += 0.12 * m) { ba += (q() - 0.5) * 0.6; bx += Math.cos(ba) * 0.12 * m; by += Math.sin(ba) * 0.12 * m; x.lineTo(bx, by); } x.stroke(); x.beginPath(); x.moveTo(px, py); } } x.lineWidth = w; x.stroke(); };
    for (let i = 0; i < 9; i++) run(q() * W, q() * H, Math.PI / 2 + (q() - 0.5) * 0.4, (5 + q() * 12) * m, 0.055 * m + q() * 0.03 * m, only(0, 255)); // along the road
    for (let i = 0; i < 7; i++) run(-10, q() * H, (q() - 0.5) * 0.3, W * (0.5 + q()), 0.05 * m + q() * 0.03 * m, only(0, 255)); // and right across it
    for (let i = 0; i < 26; i++) run(q() * W, q() * H, q() * 6.28, (0.6 + q() * 2.4) * m, 1.1, only(0, 150));
  });
  const stains = layer(21, (x, q) => {
    for (let i = 0; i < 46; i++) { const px = q() * W, py = q() * H, R = (0.08 + q() ** 3 * 0.8) * m, g = x.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(0,0,255,${0.25 + q() * 0.5})`); g.addColorStop(0.6, `rgba(0,0,255,${0.1 + q() * 0.2})`); g.addColorStop(1, 'rgba(0,0,255,0)'); x.fillStyle = g; x.fillRect(px - R, py - R, 2 * R, 2 * R); }
    for (let i = 0; i < 7; i++) { const px = q() * W, py = q() * H, len = (4 + q() * 11) * m, bend = (q() - 0.5) * 2.4 * m, gap = 1.55 * m; for (const s of [0, gap]) { const g = x.createLinearGradient(0, py, 0, py + len); g.addColorStop(0, 'rgba(0,0,255,0)'); g.addColorStop(0.3, 'rgba(0,0,255,.75)'); g.addColorStop(0.8, 'rgba(0,0,255,.5)'); g.addColorStop(1, 'rgba(0,0,255,0)'); x.strokeStyle = g; x.lineWidth = 0.2 * m; x.beginPath(); x.moveTo(px + s, py); x.quadraticCurveTo(px + s + bend * 0.2, py + len / 2, px + s + bend, py + len); x.stroke(); } } // somebody braked hard here
  });
  c.globalCompositeOperation = 'lighter'; c.drawImage(cracks, 0, 0); c.drawImage(stains, 0, 0);
  tex = new THREE.CanvasTexture(el); tex.wrapT = THREE.RepeatWrapping; tex.wrapS = THREE.ClampToEdgeWrapping; tex.anisotropy = 8; tex.userData.shared = true; return tex;
}
