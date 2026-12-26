import * as THREE from 'three';
import { TAU, lerp, clamp, rng, smooth, merge, paint, canvasTex, box, cyl, gable } from './util.js';
import { atmos } from './atmos.js';
import { instanced, place, propMat } from './road.js';
import { templeRuins, fenRuins } from './ruins.js';

/* ---------- foliage: clouds of alpha-tested leaf cards with spherical normals ---------- */
const CELL = { blossom: [0, 0.5], needle: [0.5, 0.5], feather: [0, 0], frond: [0.51, 0.01, 0.23, 0.48], leaf: [0.76, 0.05, 0.22, 0.44], solid: [0.985, 0.015] };
function leafAtlas() {
  const t = canvasTex(512, 512, (c) => {
    const r = rng(3); c.clearRect(0, 0, 512, 512);
    const g = v => `rgb(${v},${v},${v})`;
    // the browser flips Y, so the canvas's top row is v = .5..1
    for (let i = 0; i < 150; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, s = 9 + r() * 9; c.fillStyle = g(150 + r() * 105 | 0); c.beginPath(); for (let k = 0; k < 5; k++) { const q = a + k * TAU / 5; c.moveTo(x, y); c.ellipse(x + Math.cos(q) * s * 0.55, y + Math.sin(q) * s * 0.55, s * 0.62, s * 0.42, q, 0, TAU); } c.fill(); }
    c.lineCap = 'round';
    for (let b = 0; b < 9; b++) { const a = -Math.PI / 2 + (b - 4) * 0.3, L = 112 - Math.abs(b - 4) * 7, x0 = 384, y0 = 236; for (let i = 0; i < 34; i++) { const t = i / 34, x = x0 + Math.cos(a) * L * 1.95 * t, y = y0 + Math.sin(a) * L * 1.95 * t, l = 25 * (1 - t * 0.55); for (const s of [-1, 1]) { c.strokeStyle = g(120 + r() * 120 | 0); c.lineWidth = 3.6; c.beginPath(); c.moveTo(x, y); c.lineTo(clamp(x + Math.cos(a + s * 0.8) * l, 260, 508), Math.max(4, y + Math.sin(a + s * 0.8) * l)); c.stroke(); } } }
    for (let i = 0; i < 230; i++) { const t = r(), x = 128 + (r() - 0.5) * 140 * Math.sin(Math.PI * (0.12 + t * 0.8)), y = 490 - t * 180; c.strokeStyle = g(120 + r() * 125 | 0); c.lineWidth = 5; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + (r() - 0.5) * 12, y - 16, clamp(x + (x - 128) * 0.14, 8, 248), Math.max(262, y - 30)); c.stroke(); }
    // a palm frond and a banana leaf, both growing up from the bottom edge
    c.strokeStyle = g(225); c.lineWidth = 5; c.beginPath(); c.moveTo(320, 506); c.lineTo(320, 266); c.stroke();
    for (let i = 0; i < 46; i++) { const t = i / 46, y = 500 - t * 226, l = 56 * Math.sin(Math.PI * (0.16 + t * 0.8)) ** 0.7, drop = 26 + 10 * r(); for (const s of [-1, 1]) { c.strokeStyle = g(130 + r() * 115 | 0); c.lineWidth = 4.2; c.beginPath(); c.moveTo(320, y); c.quadraticCurveTo(320 + s * l * 0.6, y - drop, 320 + s * l, y - drop * 0.8); c.stroke(); } }
    c.fillStyle = g(170); c.beginPath(); c.moveTo(445, 484); c.bezierCurveTo(382, 440, 384, 310, 445, 264); c.bezierCurveTo(506, 310, 508, 440, 445, 484); c.fill();
    for (let i = 0; i < 34; i++) { const y = 474 - i * 5.8; for (const s of [-1, 1]) { c.strokeStyle = g(i % 2 ? 205 : 140); c.lineWidth = 2; c.beginPath(); c.moveTo(445, y); c.lineTo(445 + s * 46 * Math.sin(Math.PI * (0.12 + i / 34 * 0.82)), y - 13); c.stroke(); } }
    c.globalCompositeOperation = 'destination-out'; for (const [x, y, a] of [[400, 350, -0.3], [492, 372, 0.35], [404, 410, -0.2], [487, 312, 0.3]]) { c.beginPath(); c.ellipse(x, y, 22, 2.6, a, 0, TAU); c.fill(); } c.globalCompositeOperation = 'source-over'; // torn by the wind
    c.strokeStyle = g(245); c.lineWidth = 4; c.beginPath(); c.moveTo(445, 508); c.lineTo(445, 270); c.stroke();
    c.fillStyle = '#fff'; c.fillRect(498, 498, 14, 14);
  });
  // canvases drop colour where alpha is 0, which would fringe every leaf in black; refill it
  const S = 512, src = t.image.getContext('2d').getImageData(0, 0, S, S).data, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const a = (y * S + x) * 4, b = ((S - 1 - y) * S + x) * 4, k = src[a + 3] / 255; for (let q = 0; q < 3; q++) d[b + q] = src[a + q] * k + 178 * (1 - k); d[b + 3] = src[a + 3]; }
  const o = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); o.colorSpace = THREE.SRGBColorSpace; o.generateMipmaps = true; o.minFilter = THREE.LinearMipmapLinearFilter; o.magFilter = THREE.LinearFilter; o.anisotropy = 4; o.needsUpdate = true; t.dispose(); return o;
}
const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3(), _b = new THREE.Vector3();
function cards(r, blobs, count, size, cell, dark, light, o = {}) {
  const P = [], N = [], C = [], T = [], [u0, v0] = CELL[cell], cd = new THREE.Color(dark), cl = new THREE.Color(light), c = new THREE.Color();
  const vol = blobs.map(b => b[3] * b[4] + b[3] * b[5]), tot = vol.reduce((a, b) => a + b, 0);
  let lo = 1e9, hi = -1e9; for (const b of blobs) { lo = Math.min(lo, b[1] - b[4]); hi = Math.max(hi, b[1] + b[4]); }
  for (let i = 0; i < count; i++) {
    let k = 0, w = r() * tot; while (k < blobs.length - 1 && w > vol[k]) w -= vol[k++];
    const b = blobs[k], y = o.top ? 1 - r() * 1.5 : 1 - 2 * r(), a = r() * TAU, q = Math.sqrt(Math.max(0, 1 - y * y)), rad = 0.68 + 0.32 * Math.sqrt(r());
    _n.set(Math.cos(a) * q, y, Math.sin(a) * q); const cx = b[0] + _n.x * b[3] * rad, cy = b[1] + _n.y * b[4] * rad, cz = b[2] + _n.z * b[5] * rad;
    _v.copy(_n).add(_t.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5)).normalize();
    if (o.up) { _b.set(0, 1, 0).addScaledVector(_n, 0.35).normalize(); _t.crossVectors(_b, _v).normalize(); } else { _t.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(_v).normalize(); _b.crossVectors(_v, _t); }
    const s = size * (0.75 + r() * 0.5), nn = _n.clone().add(new THREE.Vector3(0, 0.28, 0)).normalize(), h = clamp((cy - lo) / (hi - lo));
    c.copy(cd).lerp(cl, clamp(h * 0.75 + r() * 0.4)).multiplyScalar(0.62 + 0.38 * smooth(0.68, 1, rad));
    for (const [x, y2] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      P.push(cx + (_t.x * x + _b.x * y2) * s, cy + (_t.y * x + _b.y * y2) * s, cz + (_t.z * x + _b.z * y2) * s); N.push(nn.x, nn.y, nn.z); C.push(c.r, c.g, c.b); T.push(u0 + (0.05 + 0.9 * (x * 0.5 + 0.5)) * 0.5, v0 + (0.05 + 0.9 * (y2 * 0.5 + 0.5)) * 0.5);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}
const solidUV = g => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, ...CELL.solid); return g; };
function limb(pts, r0, r1, color, seg = 6) { const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 6, 1, seg, false), P = g.attributes.position, U = g.attributes.uv; const cv = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); for (let i = 0; i < P.count; i++) { const t = U.getX(i), c = cv.getPointAt(t), k = lerp(r0, r1, t); _v.fromBufferAttribute(P, i).sub(c).multiplyScalar(k).add(c); P.setXYZ(i, _v.x, _v.y, _v.z); } return solidUV(paint(g, color)); }

/** Arching leaves: each is a strip that rises, bends over and hangs. `list` holds [x, y, z, heading, length, rise, droop, half width]. */
function leaves(r, list, cell, parts, dark, light) {
  const P = [], N = [], C = [], T = [], [u0, v0, uw, vh] = CELL[cell], cd = new THREE.Color(dark), cl = new THREE.Color(light), c = new THREE.Color();
  for (const [x, y, z, a, len, rise, droop, w] of list) {
    const dx = Math.sin(a), dz = Math.cos(a), tone = r() * 0.45, tilt = (r() - 0.5) * 0.5, at = k => [x + dx * len * (k - 0.12 * k * k), y + len * (rise * k - droop * k * k), z + dz * len * (k - 0.12 * k * k)];
    for (let i = 0; i < parts; i++) {
      const k0 = i / parts, k1 = (i + 1) / parts, A = at(k0), B = at(k1), sl = (rise - 2 * droop * (k0 + k1) / 2), nl = Math.hypot(sl, 1);
      for (const [s, k, p] of [[-1, k0, A], [1, k0, A], [1, k1, B], [-1, k0, A], [1, k1, B], [-1, k1, B]]) {
        P.push(p[0] - dz * s * w, p[1] + s * tilt * w - 0.18 * w, p[2] + dx * s * w); N.push(-dx * sl / nl * 0.6, 0.9, -dz * sl / nl * 0.6);
        c.copy(cd).lerp(cl, clamp(0.12 + k * 0.6 + tone)); C.push(c.r, c.g, c.b); T.push(u0 + (s * 0.5 + 0.5) * uw, v0 + (0.02 + k * 0.96) * vh);
      }
    }
  }
  const g = new THREE.BufferGeometry(); for (const [k, a, n] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); return g;
}

const TREES = {
  kapok(r, hi) { // the giants: a bare pale trunk on fins, and a flat crown above everything else
    const H = 17 + r() * 5, bark = '#8d8776', bl = [[0, H + 1.6, 0, 5.4, 1.7, 5.4]], g = [limb([[0, -1, 0], [0.25, H * 0.5, 0.1], [0, H, 0]], 0.95, 0.5, bark, hi ? 9 : 5)];
    for (let i = 0; i < 6; i++) {
      const a = i * TAU / 6 + r() * 0.5, d = 5.2 + r() * 2.2, y = H + 0.3 + r() * 1.8, x = Math.sin(a), z = Math.cos(a); bl.push([x * d, y, z * d, 3.5, 1.15, 3.5]); g.push(limb([[0, H - 2.6 - r() * 2, 0], [x * d * 0.45, H - 0.6, z * d * 0.45], [x * d, y, z * d]], 0.34, 0.12, bark, hi ? 6 : 4));
      if (i % 2 === 0 || hi) { const fin = new THREE.BufferGeometry(), w = 2.3 + r() * 1.2, h = 3.2 + r() * 2.4, q = 0.11, o = 0.3; const v = [[x * o, h, z * o], [x * w, -0.8, z * w], [x * o, -0.8, z * o]].map(p => [[p[0] - z * q, p[1], p[2] + x * q], [p[0] + z * q, p[1], p[2] - x * q]]); fin.setAttribute('position', new THREE.Float32BufferAttribute([v[0][0], v[1][0], v[2][0], v[0][1], v[2][1], v[1][1], v[0][0], v[0][1], v[1][1], v[0][0], v[1][1], v[1][0]].flat(), 3)); fin.computeVertexNormals(); g.push(solidUV(paint(fin, '#7d7867'))); }
      if (hi && i % 2) for (let k = 0; k < 3; k++) { const b = a + r() * 1.6, e = d * (0.5 + r() * 0.6), l = 5 + r() * 9; g.push(limb([[Math.sin(b) * e, y, Math.cos(b) * e], [Math.sin(b) * e + 0.3, y - l * 0.5, Math.cos(b) * e], [Math.sin(b) * e - 0.2, y - l, Math.cos(b) * e + 0.2]], 0.05, 0.035, '#4d5a2c', 3)); } // lianas
    }
    g.push(cards(r, bl, hi ? 210 : 52, hi ? 1.2 : 2.5, 'blossom', '#0d3314', '#79a83a')); return merge(g);
  },
  broadleaf(r, hi, dark = '#0a2b14', light = '#5f9a34') {
    const H = 6.5 + r() * 3, g = [limb([[0, -0.8, 0], [0.4, H * 0.5, 0.1], [0, H, 0]], 0.34, 0.18, '#5d5342', hi ? 6 : 4)], bl = [[0, H + 1.2, 0, 2.7, 1.8, 2.7]];
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + r(), d = 1.8 + r() * 1.1; bl.push([Math.cos(a) * d, H - 0.8 + r() * 2.2, Math.sin(a) * d, 1.9, 1.25, 1.9]); }
    g.push(cards(r, bl, hi ? 150 : 34, hi ? 0.92 : 2, 'blossom', dark, light)); return merge(g);
  },
  palm(r, hi) {
    const H = 5 + r() * 4, x = 0.8 + r() * 1.3, list = [], n = hi ? 14 : 8; for (let i = 0; i < n; i++) { const up = i / n; list.push([x, H - 0.1, 0, i * 2.4 + r() * 0.4, 2.9 + r() * 0.8, lerp(0.05, 1, up), lerp(0.75, 0.85, up), hi ? 0.62 : 0.8]); }
    const rings = limb([[0, -0.7, 0], [x * 0.35, H * 0.5, 0], [x, H, 0]], 0.2, 0.12, '#7a6b52', hi ? 7 : 4); return merge([rings, leaves(r, list, 'frond', hi ? 4 : 2, '#123d16', '#86b83e')]);
  },
  fern(r, hi) { const list = [], n = hi ? 11 : 6, H = 0.2 + (r() < 0.5 ? 1.7 : 0); for (let i = 0; i < n; i++) list.push([0, H, 0, i * 2.4 + r() * 0.5, 1.5 + r() * 0.7, 0.75 + r() * 0.5, 0.95, hi ? 0.34 : 0.45]); return merge([limb([[0, -0.4, 0], [0.05, H * 0.5, 0], [0, H, 0]], 0.13, 0.1, '#3d3020', 5), leaves(r, list, 'frond', hi ? 3 : 2, '#12401a', '#8fc748')]); },
  banana(r, hi) { const list = [], n = hi ? 9 : 5; for (let i = 0; i < n; i++) list.push([(r() - 0.5) * 0.4, 0.1 + r() * 0.5, (r() - 0.5) * 0.4, i * 2.4 + r() * 0.6, 1.7 + r() * 1.1, 1 + r() * 0.8, 0.9 + r() * 0.5, 0.36 + r() * 0.12]); return leaves(r, list, 'leaf', hi ? 3 : 2, '#15501f', '#a3d44e'); },
  birch(r, hi) { // white stems are the first thing a headlight finds
    const H = 7 + r() * 3, bl = [], g = []; for (let s = 0; s < (hi ? 2 : 1); s++) { const a = r() * TAU, d = s ? 0.7 : 0, lean = 0.5 + r() * 0.7, stem = limb([[Math.cos(a) * d, -0.6, Math.sin(a) * d], [Math.cos(a) * (d + lean * 0.3), H * 0.5, Math.sin(a) * (d + lean * 0.3)], [Math.cos(a) * (d + lean), H * (s ? 0.8 : 1), Math.sin(a) * (d + lean)]], 0.15, 0.04, '#e9e4d8', 6), P = stem.attributes.position, C = stem.attributes.color; for (let i = 0; i < P.count; i += 3) if (r() < 0.13) for (let k = 0; k < 3; k++) C.setXYZ(i + k, 0.05, 0.045, 0.04); g.push(stem); }
    for (let i = 0; i < 7; i++) { const a = r() * TAU, y = H * (0.5 + 0.07 * i), d = 0.5 + r() * 0.9; bl.push([Math.cos(a) * d, y, Math.sin(a) * d, 0.9, 0.75, 0.9]); } g.push(cards(r, bl, hi ? 74 : 22, hi ? 0.5 : 1, 'blossom', '#4a4a1c', '#c4a94a')); return merge(g);
  },
  snag(r, hi) { // drowned trees
    const H = 4.5 + r() * 3, g = [limb([[0, -0.8, 0], [0.3, H * 0.5, 0.1], [0.1, H, 0.3]], 0.28, 0.06, '#8b8478', hi ? 7 : 4)]; for (let i = 0; i < (hi ? 9 : 5); i++) { const a = r() * TAU, y = H * (0.35 + r() * 0.55), l = 0.8 + r() * 1.6, x = Math.cos(a), z = Math.sin(a); g.push(limb([[0.2, y, 0.1], [x * l * 0.6, y + l * 0.3, z * l * 0.6], [x * l, y + l * (0.3 + r() * 0.8), z * l]], 0.08, 0.015, '#8b8478', 4)); } return merge(g);
  },
  cherry(r, hi) {
    const bark = '#4a3238', H = 2.6, bl = [], g = [limb([[0, -0.6, 0], [0.15, 1.2, 0.05], [-0.1, H, 0.1]], 0.34, 0.2, bark)];
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + r(), d = 1.7 + r() * 0.8, y = H + 1.2 + r() * 1.3; bl.push([Math.cos(a) * d, y, Math.sin(a) * d, 1.55, 1.05, 1.55]); if (hi) g.push(limb([[-0.1, H - 0.3, 0.1], [Math.cos(a) * d * 0.5, H + 0.6, Math.sin(a) * d * 0.5], [Math.cos(a) * d, y, Math.sin(a) * d]], 0.16, 0.05, bark, 5)); }
    bl.push([0, H + 2.6, 0, 1.9, 1.2, 1.9]); g.push(cards(r, bl, hi ? 230 : 46, hi ? 0.62 : 1.35, 'blossom', '#c26a8c', '#ffdbe2')); return merge(g);
  },
  maple(r, hi) {
    const g = [limb([[0, -0.6, 0], [0.1, 1.4, 0], [0, 3, 0.1]], 0.3, 0.16, '#4b3a34')], bl = [[0, 4, 0, 1.9, 1.5, 1.9], [0.9, 3.3, 0.5, 1.4, 1, 1.4], [-0.9, 3.4, -0.4, 1.4, 1, 1.4], [0, 5.3, 0, 1.2, 1, 1.2]];
    g.push(cards(r, bl, hi ? 170 : 34, hi ? 0.64 : 1.45, 'blossom', '#1f3b1d', '#7d9640')); return merge(g);
  },
  pine(r, hi) { // umbrella pine
    const H = 7.5 + r() * 1.5, lean = 0.8, g = [limb([[0, -0.8, 0], [lean * 0.3, H * 0.5, 0], [lean, H, 0]], 0.36, 0.2, '#6d4a37')], bl = [[lean, H + 0.9, 0, 2.6, 0.95, 2.6]];
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + r() * 0.6, d = 2.2; bl.push([lean + Math.cos(a) * d, H + 0.35 + r() * 0.7, Math.sin(a) * d, 1.8, 0.75, 1.8]); if (hi) g.push(limb([[lean * 0.8, H - 1.4, 0], [lean + Math.cos(a) * 1.2, H - 0.3, Math.sin(a) * 1.2], [lean + Math.cos(a) * d, H + 0.3, Math.sin(a) * d]], 0.14, 0.05, '#6d4a37', 5)); }
    g.push(cards(r, bl, hi ? 230 : 44, hi ? 0.72 : 1.6, 'needle', '#1d2f16', '#6f7f33', { up: 1 })); return merge(g);
  },
  cypress(r, hi) {
    const H = 9 + r() * 2, bl = []; for (let i = 0; i < 12; i++) { const t = i / 11, w = 1.02 * Math.pow(Math.sin(Math.PI * (0.2 + t * 0.78)), 0.8) + 0.06; bl.push([(r() - 0.5) * 0.16, 1 + t * H * 0.86, (r() - 0.5) * 0.16, w, H * 0.13, w]); }
    return merge([limb([[0, -0.6, 0], [0, 1, 0], [0, 2, 0]], 0.2, 0.15, '#5a4030', 5), cards(r, bl, hi ? 230 : 40, hi ? 0.6 : 1.1, 'feather', '#1b3015', '#62752f', { up: 1 })]);
  },
  spruce(r, hi) {
    const H = 9 + r() * 3, g = [limb([[0, -0.6, 0], [0, H * 0.4, 0], [0, H * 0.85, 0]], 0.26, 0.06, '#3d3230', 5)], P = [], N = [], C = [], T = [], [u0, v0] = CELL.needle, tiers = hi ? 11 : 6;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, y = 1.1 + t * (H - 1.2), len = lerp(2.7, 0.45, Math.pow(t, 0.85)), n = hi ? 9 - Math.floor(t * 4) : 5, w = hi ? len * 0.52 : len * 0.8;
      for (let k = 0; k < n; k++) {
        const a = k * TAU / n + i * 1.3 + r() * 0.3, dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, drop = len * (0.34 + r() * 0.12), rise = 0.28 * len;
        const q = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
        for (const [s, l] of q) { P.push(dx * len * l * 1.05 + sx * s * w, y + rise * (1 - l) - drop * l - Math.abs(s) * 0.06, dz * len * l * 1.05 + sz * s * w); N.push(dx * 0.6, 0.85, dz * 0.6); const sn = clamp(0.55 + l * 0.5 + (r() - 0.5) * 0.5); C.push(lerp(0.035, 0.62, sn * l), lerp(0.085, 0.72, sn * l), lerp(0.085, 0.84, sn * l)); T.push(u0 + (0.03 + 0.94 * (s * 0.5 + 0.5)) * 0.5, v0 + 0.02 + l * 0.46); }
      }
    }
    const c = new THREE.BufferGeometry(); for (const [k, a, s] of [['position', P, 3], ['normal', N, 3], ['uv', T, 2], ['color', C, 3]]) c.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); g.push(c); return merge(g);
  },
  bush(r, hi, dark = '#5c5a2a', light = '#b3a25a') { return merge([cards(r, [[0, 0.35, 0, 0.8, 0.55, 0.8], [0.6, 0.25, 0.2, 0.5, 0.4, 0.5]], hi ? 46 : 14, hi ? 0.4 : 0.7, 'blossom', dark, light, { top: 1 })]); },
  saguaro(r) {
    const g = [], H = 5 + r() * 2.5, rib = (x, y, z) => 0.75 + 0.35 * Math.abs(Math.sin(Math.atan2(z, x) * 6)), col = '#5f7a3c';
    const tube = (pts, rad) => { const l = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 12, rad, 12, false); g.push(solidUV(paint(l, col, (x, y, z, i) => 0.78 + 0.32 * ((i % 2)))));  const e = new THREE.SphereGeometry(rad, 12, 6), q = pts.at(-1); e.translate(...q); g.push(solidUV(paint(e, col, rib))); };
    tube([[0, -0.5, 0], [0, H * 0.5, 0], [0, H, 0]], 0.34);
    for (const s of r() < 0.3 ? [1] : [1, -1]) { const y = H * (0.35 + r() * 0.2), u = 1.3 + r() * 1.4; tube([[0, y, 0], [s * 0.7, y + 0.1, 0], [s * 1.05, y + 0.55, 0], [s * 1.08, y + u, 0]], 0.22); } return merge(g);
  },
};

export function foliageMaterial(tex) {
  return atmos(new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42 }), {
    key: 'leaf', flatNormal: true, shadeMix: '.96',
    vMain: `#ifdef USE_INSTANCING
      float sw = max(position.y - 1.2, 0.)*.012; float ph = instanceMatrix[3].x*.13 + instanceMatrix[3].z*.17; transformed.x += sin(uTime*1.7 + ph + position.y*.4)*sw + sin(uTime*4.3 + position.x*2.1 + ph)*sw*.35; transformed.z += cos(uTime*1.3 + ph + position.x*.5)*sw;
      #endif`,
    map: `vec4 lt = texture2D(map, vMapUv); vec2 tq = vMapUv*512.; float lod = max(0., .5*log2(max(dot(dFdx(tq), dFdx(tq)), dot(dFdy(tq), dFdy(tq))))); lt.a *= 1. + lod*.28; diffuseColor *= lt;`,
    fEmissive: `{ vec3 rd = normalize(vWPos - cameraPosition); float th = pow(max(dot(rd, uSunDir), 0.), 5.); totalEmissiveRadiance += diffuseColor.rgb*uSunCol*(th*2.4 + .22)*bk.x*(1. - uMoon); }`,
  });
}

// Roadside trees have a detailed model and a much cheaper distant one.
// On phones, batch by distance to the camera instead of distance to any
// section of road. The inner batch also supplies nearby offscreen shadows.
function mobilePlants(group) {
  const batches = [], frustum = new THREE.Frustum(), matrix = new THREE.Matrix4();
  const last = new THREE.Vector3(), rotation = new THREE.Quaternion(), sphere = new THREE.Sphere();
  let fov, aspect;
  group.userData.update = camera => {
    if (Math.abs(fov - camera.fov) < 2 && aspect === camera.aspect &&
        last.distanceToSquared(camera.position) < 64 && rotation.angleTo(camera.quaternion) < 0.08) return;
    last.copy(camera.position); rotation.copy(camera.quaternion);
    fov = camera.fov; aspect = camera.aspect;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const update of batches) update();
  };
  return (items, material, near, far, tint, range, radius) => {
    if (!items.length) return;
    const mesh = (geometry, shadow) => {
      const m = new THREE.InstancedMesh(geometry, material, items.length);
      m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
      group.add(m);
      return m;
    };
    const close = mesh(near, !!far), distant = far && mesh(far, false);
    const all = distant ? [close, distant] : [close];
    place(close, items);
    const transforms = close.instanceMatrix.array.slice();
    const colors = items.map(tint), detailed = new Uint8Array(items.length);
    for (const m of all) {
      m.setColorAt(0, colors[0]);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    batches.push(() => {
      for (const m of all) m.count = 0;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        sphere.center.set(item[0], item[1], item[2]);
        const d2 = sphere.center.distanceToSquared(last);
        if (d2 > range * range) continue;
        // Separate entry and exit distances to prevent flicker at the boundary.
        const limit = detailed[i] ? 125 : 115;
        detailed[i] = d2 < limit * limit;
        const m = distant && !detailed[i] ? distant : close;
        if (!m.castShadow) {
          // Include the crown and the movement allowed between updates.
          sphere.radius = radius * item[5] + 8 + Math.sqrt(d2) * 0.1;
          if (!frustum.intersectsSphere(sphere)) continue;
        }
        matrix.fromArray(transforms, i * 16);
        m.setMatrixAt(m.count, matrix); m.setColorAt(m.count++, colors[i]);
      }
      for (const m of all) {
        m.visible = m.count > 0;
        if (!m.visible) continue;
        for (const a of [m.instanceMatrix, m.instanceColor]) {
          a.clearUpdateRanges(); a.addUpdateRange(0, m.count * a.itemSize); a.needsUpdate = true;
        }
      }
    });
  };
}

export function buildFlora(course, t, terrain, quality) {
  const r = rng(course.seed * 7 + 1), group = new THREE.Group(), mat = foliageMaterial(leafAtlas()), n = terrain.noise, E = t.edge, dens = quality.trees;
  const mobile = quality.mobile && mobilePlants(group);
  const water = course.water ?? -999;
  const scatter = (count, o) => {
    const near = [], far = [], split = o.split ?? 46; let tries = count * 14;
    while (near.length + far.length < count * dens && tries-- > 0) {
      const byRoad = r() < (o.road ?? 0.6); let x, z;
      if (byRoad) { const p = t.pos(r() * t.N, (r() < 0.5 ? -1 : 1) * (E + (o.min ?? 4) + Math.pow(r(), 1.6) * (o.spread ?? 70)), {}); x = p.px; z = p.pz; } else { x = (r() - 0.5) * 1480; z = (r() - 0.5) * 1480; }
      const d = terrain.roadDist(x, z); if (d < E + (o.min ?? 4)) continue;
      if (terrain.clear.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2])) continue; const y = terrain.at(x, z); if (y < water + (o.shore ?? 1.5) || y > (o.maxY ?? 400)) continue;
      if (terrain.slopeAt(x, z) > (o.slope ?? 0.6)) continue; if (o.patch && n(x * 0.011 + o.patch, z * 0.011) < (o.cut ?? 0)) continue;
      const s = lerp(...(o.size ?? [0.8, 1.3]), r()); (d < split ? near : far).push([x, y - 0.1, z, r() * TAU, s, s * (0.9 + r() * 0.25)]);
    }
    return { near, far };
  };
  const tint = (a, i) => new THREE.Color().setHSL(0, 0, 0.82 + 0.18 * Math.abs(Math.sin(i * 12.9)));
  const put = (kind, count, o = {}, ...args) => {
    const s = scatter(count, o), V = o.variants ?? 2;
    for (let v = 0; v < V; v++) {
      const f = (_, i) => i % V === v, seed = course.seed + v * 31;
      if (mobile) {
        const models = hi => TREES[kind](rng(seed), hi, ...args);
        mobile(s.near.filter(f).concat(s.far.filter(f)), mat, models(true), models(false), tint, o.low ? 320 : Infinity, kind === 'kapok' ? 28 : 16);
        continue;
      }
      const add = l => { for (const m of l) m.userData.grass = !!o.low; group.add(...l); }; // `low`: too small to be missed in a reflection
      if (s.near.length) add(instanced(TREES[kind](rng(seed), true, ...args), mat, s.near.filter(f), true, 4, tint));
      if (s.far.length) add(instanced(TREES[kind](rng(seed), false, ...args), mat, s.far.filter(f), false, 3, tint));
    }
  };
  const rocks = (count, o) => {
    const s = scatter(count, { split: 9999, ...o }), g = new THREE.IcosahedronGeometry(1, 3), P = g.attributes.position;
    for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); const k = 0.8 + 0.42 * n(_v.x * 1.4 + _v.y, _v.z * 1.4 - _v.y * 0.6) + 0.12 * n(_v.x * 4, _v.z * 4 + _v.y * 3); P.setXYZ(i, _v.x * k * 1.25, _v.y * k * 0.8, _v.z * k); }
    g.computeVertexNormals(); group.add(...instanced(g, terrain.material, s.near.map(a => [a[0], a[1] - a[4] * 0.15, a[2], a[3], a[4], a[5]]), true, 4));
  };
  const grass = (count, base, tip, o = {}) => {
    const P = [], N = [], C = [], a = new THREE.Color(base), b = new THREE.Color(tip), gr = rng(5);
    for (let i = 0; i < 9; i++) { const q = gr() * TAU, d = gr() * 0.3, x = Math.cos(q) * d, z = Math.sin(q) * d, w = 0.035, h = 0.4 + gr() * 0.45, lx = (gr() - 0.5) * 0.4, lz = (gr() - 0.5) * 0.4, c = Math.cos(q * 3), s = Math.sin(q * 3); P.push(x - c * w, 0, z - s * w, x + c * w, 0, z + s * w, x + lx, h, z + lz); for (let k = 0; k < 3; k++) N.push(0, 1, 0); C.push(a.r, a.g, a.b, a.r, a.g, a.b, b.r, b.g, b.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    const m = atmos(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'grass', flatNormal: true, vMain: 'float gd = distance(cameraPosition, instanceMatrix[3].xyz); transformed *= smoothstep(130., 70., gd); float gp = instanceMatrix[3].x*.4 + instanceMatrix[3].z*.3; transformed.x += sin(uTime*2.4 + gp)*.10*position.y; transformed.z += cos(uTime*1.9 + gp)*.08*position.y;', fEmissive: '{ vec3 rd = normalize(vWPos - cameraPosition); totalEmissiveRadiance += diffuseColor.rgb*uSunCol*pow(max(dot(rd, uSunDir), 0.), 4.)*1.1*bk.x*(1. - uMoon); }' });
    const s = scatter(count, { road: 1, min: 1, spread: 16, slope: 0.8, split: 9999, size: [0.7, 1.5], ...o });
    if (mobile) return mobile(s.near, m, g, null, tint, 140, 1);
    const tufts = instanced(g, m, s.near, false, 8, tint); for (const o of tufts) o.userData.grass = true; group.add(...tufts);
  };
  switch (course.id) {
    case 'dawn': put('cherry', 1300, { patch: 2, cut: -0.3, spread: 60, size: [0.9, 1.7] }); put('maple', 2100, { min: 9, spread: 110, road: 0.3, size: [1, 1.9], slope: 0.75 }); put('bush', 420, { variants: 1, spread: 26, min: 1.5 }, '#5d7434', '#e79ab0'); rocks(240, { slope: 1.6, shore: -1, size: [0.4, 2] }); grass(9000, '#33421c', '#9aa24a'); break;
    case 'noon': put('saguaro', 330, { split: 9999, slope: 0.35, size: [0.8, 1.35], spread: 60 }); put('bush', 1000, { variants: 2, slope: 0.5, min: 1.5, spread: 60 }, '#57572c', '#b9a861'); rocks(620, { slope: 1.4, size: [0.4, 3] }); grass(3800, '#8a6a35', '#e2bf78', { patch: 5, cut: 0 }); break;
    case 'dusk': put('cypress', 1000, { patch: 3, cut: -0.02, size: [0.8, 1.35], spread: 60, road: 0.45, slope: 0.7 }); put('pine', 1500, { min: 6, spread: 90, road: 0.35, slope: 0.7, size: [0.85, 1.4] }); put('bush', 900, { variants: 2, min: 1.2, spread: 34, slope: 0.8 }, '#4b4d23', '#a78fc0'); rocks(330, { slope: 1.8, shore: -3, size: [0.5, 2.6] }); grass(8500, '#5f5526', '#e0bf6a'); break;
    case 'night': put('spruce', 3400, { min: 4.5, spread: 120, road: 0.4, slope: 0.85, size: [0.8, 1.7] }); rocks(260, { slope: 1.6, size: [0.5, 2.4] }); break;
    case 'jungle':
      put('kapok', 560, { min: 6, spread: 80, road: 0.5, split: 44, slope: 0.7, size: [0.8, 1.35] }); put('broadleaf', 3100, { min: 4.5, spread: 70, road: 0.5, slope: 1, size: [0.8, 1.7], split: 34 }); put('palm', 1100, { min: 2.4, spread: 34, road: 0.85, size: [0.75, 1.35], split: 34 });
      put('banana', 2600, { min: 1.3, spread: 24, road: 1, size: [0.8, 1.7], shore: 0.4, split: 22, low: true }); put('fern', 2400, { min: 1.3, spread: 28, road: 1, size: [0.8, 1.7], shore: 0.4, split: 22, low: true }); put('bush', 900, { variants: 2, min: 1.6, spread: 26, road: 1, split: 22, low: true }, '#123f1c', '#4f9a34'); put('bush', 260, { variants: 1, min: 1.6, spread: 16, road: 1, split: 22, low: true }, '#1c5a24', '#f0563c'); rocks(240, { slope: 1.8, shore: -2, size: [0.5, 2.6] }); grass(6500, '#1f4214', '#9ac14a'); break;
    case 'dark':
      put('birch', 1300, { min: 3, spread: 60, road: 0.7, patch: 4, cut: -0.25, size: [0.8, 1.35], shore: 0.8 }); put('snag', 420, { min: 3, spread: 60, road: 0.6, shore: -0.8, maxY: 16, size: [0.8, 1.4] }); put('spruce', 700, { min: 12, spread: 120, road: 0.3, slope: 0.85, patch: 9, cut: 0.05, size: [0.8, 1.4] }); put('bush', 800, { variants: 2, min: 1.2, spread: 26, slope: 0.8 }, '#33381a', '#d6b445');
      rocks(320, { slope: 1.6, shore: -1, size: [0.4, 2] }); grass(6000, '#4a4426', '#c9bd84', { spread: 13 }); grass(3600, '#4c4a2c', '#cfc391', { road: 0.4, spread: 60, shore: -0.7, maxY: 7.2, size: [2, 3.6] }); break; // reeds
  }
  return group;
}

/* ---------- buildings and landmarks ---------- */
const GLOW = (k = 1) => new THREE.Color(5.2 * k, 2.7 * k, 1.05 * k);
export function buildLandmarks(course, t, terrain) {
  const group = new THREE.Group(), r = rng(course.seed + 77), spot = us => us.map(u => course.flip ? course.flip - u : u), mat = propMat({ side: THREE.DoubleSide }), E = t.edge, anim = [];
  const flat = (x, z, w) => Math.min(terrain.at(x - w, z - w), terrain.at(x + w, z - w), terrain.at(x - w, z + w), terrain.at(x + w, z + w));
  const beside = (count, gap0, gap1, w, side) => { // building plots facing the road
    const list = []; let tries = 900; while (list.length < count && tries--) { const f = r() * t.N, sd = side || (r() < 0.5 ? -1 : 1), p = t.pos(f, sd * (E + gap0 + r() * (gap1 - gap0)), {}); if (terrain.roadDist(p.px, p.pz) < E + gap0 - 1.5) continue; const y = flat(p.px, p.pz, w); if (y < (course.water ?? -99) + 1.5 || terrain.slopeAt(p.px, p.pz) > 0.42) continue; if (list.some(q => Math.hypot(q[0] - p.px, q[2] - p.pz) < w * 2.6)) continue; list.push([p.px, y, p.pz, p.yaw - sd * Math.PI / 2, 0.92 + r() * 0.2]); } return list; };
  const wires = (tint, opacity, bent = 0) => { // poles and three sagging lines along one side of the road
    const poles = [], lines = []; let prev = null; for (let i = 0; i < t.N; i += 19) { const p = t.pos(i, E + 7, {}), d = terrain.roadDist(p.px, p.pz); if (d < E + 5) { prev = null; continue; } const y = terrain.at(p.px, p.pz); poles.push([p.px, y, p.pz, p.yaw, 1, 1, bent * Math.sin(i), bent * Math.cos(i * 1.7)]); const tops = [-1, 0, 1].map(k => new THREE.Vector3(p.px + p.rx * k * 1.1, y + 8.05, p.pz + p.rz * k * 1.1)); if (prev) tops.forEach((q, k) => { for (let s = 0; s < 8; s++) for (const u of [s / 8, (s + 1) / 8]) { const v = prev[k].clone().lerp(q, u); v.y -= Math.sin(Math.PI * u) * 1.1; lines.push(v); } }); prev = tops; }
    add(merge([cyl(0.12, 0.17, 9.5, 7, tint, 0, 3.6, 0), box(2.8, 0.16, 0.16, tint, 0, 7.8, 0)]), poles); const wl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: '#2c211c', transparent: true, opacity })); wl.frustumCulled = false; group.add(wl);
  };
  const add = (geo, list, c) => { if (list.length) group.add(...instanced(geo, mat, list, true, 1, c)); };
  if (course.id === 'dusk') {
    const house = v => {
      const w = [7, 9, 6][v], d = [6, 7, 6][v], h = [5.6, 6.4, 8.4][v], g = [box(w, h + 5, d, '#ffffff', 0, h / 2 - 2.5, 0)];
      const roof = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(w + 1, 1.7, d + 1); roof.translate(0, h + 0.85, 0); const rf = roof.toNonIndexed(); rf.computeVertexNormals(); g.push(paint(rf, '#a8492c')); g.push(box(w + 0.9, 0.18, d + 0.9, '#7e3a26', 0, h, 0));
      for (let fl = 0; fl < Math.floor(h / 2.7); fl++) for (const fz of [1, -1]) for (let i = 0; i < 3; i++) { const x = (i - 1) * w * 0.3, y = 1.6 + fl * 2.7, lit = (i * 3 + fl * 5 + v + (fz > 0 ? 1 : 0)) % 4 === 0; g.push(box(0.9, 1.35, 0.06, lit ? GLOW(0.8) : '#33404e', x, y, fz * (d / 2 + 0.02))); for (const s of [-1, 1]) g.push(box(0.42, 1.4, 0.09, ['#3f7378', '#5e7d4c', '#2f5f86'][v], x + s * 0.68, y, fz * (d / 2 + 0.04))); }
      g.push(box(0.7, 1.6, 0.7, '#d9c4a5', w * 0.28, h + 1.3, 0)); return merge(g);
    };
    const wash = ['#fff1da', '#f7cf9c', '#eab08a', '#f9e3bd', '#e8a07e', '#ffffff'].map(c => new THREE.Color(c));
    for (let v = 0; v < 3; v++) add(house(v), beside(22, 9, 60, 4), (a, i) => wash[i % 6]);
    // bell tower
    add(merge([box(5, 24, 5, '#f0d9b4', 0, 8, 0), box(5.8, 0.5, 5.8, '#d8b98c', 0, 20, 0), ...[[2, 2], [-2, 2], [2, -2], [-2, -2]].map(([x, z]) => box(0.9, 4, 0.9, '#f0d9b4', x, 22, z)), box(5.6, 0.5, 5.6, '#d8b98c', 0, 24.2, 0), (() => { const c = new THREE.ConeGeometry(3.6, 4.5, 4); c.rotateY(Math.PI / 4); c.translate(0, 26.6, 0); return paint(c, '#a8492c'); })(), cyl(0.7, 1, 1.5, 10, '#8a6a34', 0, 22.4, 0)]), beside(2, 16, 40, 4));
    // lighthouse on the eastern head
    let best = null; for (let i = 0; i < 700; i++) { const x = 300 + r() * 330, z = 150 + r() * 330, y = terrain.at(x, z); if (y > 3 && terrain.roadDist(x, z) > 26 && terrain.roadDist(x, z) < 95 && (!best || z + x * 0.4 > best[2] + best[0] * 0.4)) best = [x, y - 1, z, 0, 1]; }
    if (best) { const g = [cyl(2.2, 3.4, 9, 20, '#fff4e2', 0, 3, 0), cyl(1.95, 2.2, 5, 20, '#d2452e', 0, 10, 0), cyl(1.6, 1.95, 7, 20, '#fff4e2', 0, 16, 0), cyl(2.5, 2.5, 0.35, 20, '#3a2a2c', 0, 19.6, 0), cyl(1.2, 1.2, 2.2, 14, new THREE.Color(14, 9, 4), 0, 20.9, 0), cyl(0.1, 1.7, 1.6, 20, '#d2452e', 0, 22.7, 0)]; add(merge(g), [best]);
      const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 150, 24, 1, true).translate(0, -75, 0).rotateZ(Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true, vertexShader: 'varying float d; varying float f; void main(){ d = length(position.xyz)/150.; vec4 w = modelMatrix*vec4(position, 1.); f = abs(dot(normalize(mat3(modelMatrix)*normal), normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float d; varying float f; void main(){ gl_FragColor = vec4(vec3(1., .75, .45)*pow(max(1. - d, 0.), 1.6)*f*f*.28, 0.); }' }));
      beam.position.set(best[0], best[1] + 20.9, best[2]); beam.frustumCulled = false; group.add(beam); anim.push(tm => { beam.rotation.y = tm * 0.5; }); }
    // sailing boats
    const sail = (pts, c) => { const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(...p) : s.moveTo(...p))); return paint(new THREE.ShapeGeometry(s), c); }; const hull = new THREE.SphereGeometry(1, 14, 8, 0, TAU, Math.PI / 2, Math.PI / 2); hull.scale(4.6, 1.5, 1.25); hull.translate(0, 0.8, 0);
    const boats = []; for (let i = 0; i < 26; i++) { const x = -700 + r() * 1500, z = 470 + r() * 480; if (terrain.at(x, z) < -4) boats.push([x, 0, z, -0.5 + r() * 0.9, 1 + r() * 0.9]); }
    const bm = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), { key: 'boat', vMain: 'float bp = instanceMatrix[3].x; float ba = sin(uTime*.9 + bp)*.05; transformed.z += transformed.y*ba; transformed.y += sin(uTime*1.1 + bp)*.18;' });
    group.add(...instanced(merge([paint(hull, '#fff6e6'), box(8, 0.12, 1.9, '#9b6a42', 0, 0.82, 0), cyl(0.07, 0.09, 11, 6, '#e8d8c0', 0.3, 6, 0), sail([[0.1, 1.8], [-4, 1.8], [0.1, 11]], '#fff0d8'), sail([[0.6, 1.6], [4.2, 1.4], [0.6, 9.4]], '#ffd9b0')]), bm, boats, false));
  }
  if (course.id === 'dawn') {
    const red = '#c5341f', blk = '#2b2028', w = E + 1.7, torii = merge([cyl(0.42, 0.5, 9.6, 14, red, w, 3.8, 0), cyl(0.42, 0.5, 9.6, 14, red, -w, 3.8, 0), cyl(0.62, 0.66, 1.4, 14, blk, w, 0, 0), cyl(0.62, 0.66, 1.4, 14, blk, -w, 0, 0), box(2 * w + 2.6, 0.55, 0.5, red, 0, 6.9, 0), box(0.6, 1.1, 0.36, blk, 0, 7.7, 0), (() => { const g = new THREE.BoxGeometry(2 * w + 5.4, 0.65, 0.8, 24, 1, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + (P.getX(i) / w) ** 2 * 0.55); g.translate(0, 8.55, 0); g.computeVertexNormals(); return paint(g, red); })(), (() => { const g = new THREE.BoxGeometry(2 * w + 6.4, 0.3, 1.25, 24, 1, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + (P.getX(i) / w) ** 2 * 0.6); g.translate(0, 9.03, 0); g.computeVertexNormals(); return paint(g, blk); })()]);
    const at = []; for (const [n, u] of spot([4.2, 8.5, 11.4, 17.6]).entries()) { let i = 0; while (i < t.N - 1 && t.u[i] < u) i++; for (let k = 0; k < (n === 2 ? 5 : 1); k++) { const p = t.pos(i + k * 4, 0, {}); at.push([p.x, p.y0, p.z, p.yaw, 1]); } } add(torii, at);
    const lantern = merge([box(0.7, 0.3, 0.7, '#8d8a8c', 0, 0.1, 0), cyl(0.16, 0.2, 1, 8, '#8d8a8c', 0, 0.7, 0), box(0.62, 0.14, 0.62, '#8d8a8c', 0, 1.25, 0), box(0.42, 0.42, 0.42, GLOW(1.1), 0, 1.53, 0), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box(0.09, 0.46, 0.09, '#8d8a8c', x * 0.24, 1.53, z * 0.24)), (() => { const c = new THREE.ConeGeometry(0.68, 0.42, 4); c.rotateY(Math.PI / 4); c.translate(0, 1.96, 0); return paint(c, '#77747a'); })()]);
    const ll = []; for (let i = 0; i < t.N; i += 22) { const sd = (i / 22) % 2 ? 1 : -1, p = t.pos(i, sd * (E + 1.3), {}); if (!t.gap(i, sd)) ll.push([p.px, p.py - 0.1, p.pz, p.yaw, 1.15]); } add(lantern, ll);
    const pag = []; for (let i = 0; i < 5; i++) { const y = i * 4, s = 1 - i * 0.13; pag.push(box(7 * s, 3.2, 7 * s, '#f3e2d2', 0, y + 1.6, 0), box(7.3 * s, 0.3, 7.3 * s, red, 0, y + 0.2, 0)); for (let k = -1; k <= 1; k++) for (const z of [-1, 1]) { pag.push(box(1.1 * s, 1.7, 0.1, GLOW(0.7), k * 2 * s, y + 1.7, z * 3.52 * s), box(0.1, 1.7, 1.1 * s, GLOW(0.7), z * 3.52 * s, y + 1.7, k * 2 * s)); } const c = new THREE.CylinderGeometry(3.9 * s, 7.9 * s, 1.5, 4, 3); const P = c.attributes.position; for (let q = 0; q < P.count; q++) { const e = Math.hypot(P.getX(q), P.getZ(q)) / (7.9 * s); P.setY(q, P.getY(q) - 0.5 * Math.sin(Math.PI * e) + 0.4 * e ** 6); } c.rotateY(Math.PI / 4); c.translate(0, y + 3.7, 0); c.computeVertexNormals(); pag.push(paint(c, '#4a4a58')); } pag.push(cyl(0.05, 0.28, 5, 8, '#c79a45', 0, 22.6, 0), box(9, 6, 9, '#7f7678', 0, -3, 0)); add(merge(pag), beside(3, 20, 60, 5));
    const minka = merge([box(8, 5, 6, '#e9d8c6', 0, 0, 0), ...[-3, -1, 1, 3].map(x => box(1.5, 1.9, 0.08, GLOW(0.6), x, 1.2, 3.02)), ...[-4, -2, 0, 2, 4].map(x => box(0.16, 5, 0.16, '#4b332c', x, 0, 3.04)), gable(9.4, 4, 8.4, '#574a46', 0, 2.4, 0)]); add(minka, beside(14, 11, 46, 4.5));
  }
  if (course.id === 'noon') {
    // rock arches the road runs through, cut from the same strata as the walls
    const n = terrain.noise, arch = (f, R, tube, seed) => { const g = new THREE.TorusGeometry(R, tube, 18, 60, Math.PI * 1.16), P = g.attributes.position; g.rotateZ(-Math.PI * 0.08); for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); const a = Math.atan2(_v.y, _v.x), cx = Math.cos(a) * R, cy = Math.sin(a) * R, k = 1 + 0.42 * n(a * 2.2 + seed, _v.z * 0.12) + 0.5 * Math.max(0, 0.45 - Math.sin(a)) + 0.12 * n(a * 9, _v.z * 0.5 + seed); P.setXYZ(i, cx + (_v.x - cx) * k * (Math.abs(cx + (_v.x - cx) * k) < E + 1.6 && _v.y < 7 ? 0.4 : 1), (cy + (_v.y - cy) * k) * 0.92, _v.z * k * 1.5); } const p = t.pos(f, 0, {}); g.rotateY(p.yaw); g.translate(p.x, p.y0 - 1.5, p.z); g.computeVertexNormals(); const m = new THREE.Mesh(g, terrain.material); m.castShadow = m.receiveShadow = true; group.add(m); };
    const iu = u => { let i = 0; while (i < t.N - 1 && t.u[i] < u) i++; return i; }; const [a1, a2, a3] = spot([9.6, 16.4, 26.5]); arch(iu(a1), E + 9, 5.2, 1); arch(iu(a2), E + 8.5, 4.6, 8); arch(iu(a3), E + 10, 6, 15);
    const stripes = [['#e4452c', '#fff2d8'], ['#1c6e8c', '#ffcf56'], ['#f08a24', '#7a1f3d'], ['#fff2d8', '#2f7a6b']];
    for (let i = 0; i < 9; i++) { const [a, b] = stripes[i % 4].map(c => new THREE.Color(c)), g = new THREE.SphereGeometry(9, 32, 24), P = g.attributes.position; for (let q = 0; q < P.count; q++) { const y = P.getY(q); if (y < 0) { const s = 1 - 0.32 * (y / 9) ** 2; P.setXYZ(q, P.getX(q) * s, y * 1.32, P.getZ(q) * s); } } g.computeVertexNormals(); const m = new THREE.Mesh(merge([paint(g, a, (x, y, z) => { const k = Math.floor((Math.atan2(z, x + 1e-4) / TAU + 0.5) * 16) % 2; return Math.abs(y) < 1.1 ? new THREE.Color('#fff8ea') : k ? a : b; }), box(2.2, 1.7, 2.2, '#7b5433', 0, -15.4, 0), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box(0.07, 4, 0.07, '#4d3b30', x, -12.8, z))]), mat); const p = t.pos(r() * t.N, (r() - 0.5) * 300, {}); m.position.set(p.px, p.py + 85 + r() * 90, p.pz); m.scale.setScalar(1.2 + r() * 0.8); const y0 = m.position.y, ph = r() * 9; anim.push(tm => { m.position.y = y0 + Math.sin(tm * 0.12 + ph) * 6; }); group.add(m); }
    // telegraph line
    wires('#6a4a34', 0.55);
    add(merge([cyl(2.6, 2.6, 4, 18, '#a9553a', 0, 11, 0), cyl(0.1, 2.9, 1.5, 18, '#6e3826', 0, 13.7, 0), ...[[1.8, 1.8], [1.8, -1.8], [-1.8, 1.8], [-1.8, -1.8]].map(([x, z]) => box(0.22, 11, 0.22, '#5e4434', x, 4, z)), box(3.8, 0.16, 0.16, '#5e4434', 0, 5, 1.8), box(3.8, 0.16, 0.16, '#5e4434', 0, 5, -1.8)]), beside(6, 9, 34, 3));
  }
  if (course.id === 'night') {
    const cabin = merge([box(8, 6, 6.4, '#5a3a2a', 0, 0.4, 0), box(8.6, 2.6, 7, '#3d4046', 0, -1.4, 0), ...[-2.6, 0, 2.6].map(x => box(1.35, 1.35, 0.08, GLOW(1.2), x, 1.7, 3.23)), ...[-2.6, 2.6].map(x => box(1.35, 1.35, 0.08, GLOW(1.2), x, 1.7, -3.23)), box(0.08, 1.2, 1.2, GLOW(1.2), 4.03, 4.2, 0), box(0.08, 1.2, 1.2, GLOW(1.2), -4.03, 4.2, 0), gable(8, 3.6, 6.4, '#4a2e22', 0, 3.4, 0), gable(9.6, 4.1, 8.4, '#e6eff9', 0, 3.52, 0), box(0.9, 3, 0.9, '#53565d', 2, 6.6, 0)]);
    add(cabin, beside(30, 8, 50, 4.5));
  }
  const tools = { course, t, terrain, group, r, spot, mat, E, anim, flat, beside, add, wires };
  if (course.id === 'jungle') templeRuins(tools); if (course.id === 'dark') fenRuins(tools);
  return { group, update: tm => { for (const f of anim) f(tm); } };
}
