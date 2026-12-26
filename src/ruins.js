import * as THREE from 'three';
import { TAU, lerp, merge, paint } from './util.js';
import { atmos, PARS, U } from './atmos.js';
import { FAR_SHADOW } from './shadows.js';
import { K, tone } from './arch.js';
import { barn, cottage } from './houses.js';

/* What people left behind on the two wildest roads: temples in the jungle, stones and a mast on the fen. */
const { OLD, WOOD, PAINT, THATCH } = K, STONE = '#a7a088';
const slab = (k, x, y, z, w, h, d, b = 0.09, c = STONE) => k.box(x, y, z, w, h, d, OLD, c, { b, v0: y });

export function templeRuins({ t, terrain, r, spot, E, anim, group, beside, sites, copies, scatter }) {
  // stepped pyramids: battered tiers with a rim, a stair between two ramps, and a roofed room on top
  const pyramid = k => {
    for (let i = 0; i < 7; i++) { const s = 26 - i * 3.1, y = i ? i * 2.3 : 0, y0 = i ? y : -8; k.at(0, 0, 0, 0, () => { for (let q = 0; q < 4; q++) k.at(0, 0, 0, q * Math.PI / 2, () => { const a = s / 2, b = a - 0.42; k.face([[-a, y0, a], [a, y0, a], [b, y + 1.95, b], [-b, y + 1.95, b]], OLD, STONE, 0, y0); }); }); k.box(0, y + 1.95, 0, s - 0.4, 0.4, s - 0.4, OLD, tone(STONE, 1.08), { b: 0.1, v0: y + 1.95 }); }
    for (let i = 0; i < 27; i++) k.box(0, 0.05 + i * 0.6, 14.6 - i * 0.4, 5, 0.62, 0.7, OLD, tone(STONE, 1.06), { b: 0.06 }); for (const s of [-1, 1]) for (let i = 0; i < 7; i++) slab(k, s * 2.95, i * 2.3 - 0.3, 13.7 - i * 1.55, 0.9, 2.9, 2.1);
    k.box(0, 16.3, 0, 6.4, 3.6, 5, OLD, STONE, { b: 0.08, v0: 16 }).box(0, 16.4, 2.5, 1.7, 2.6, 0.06, PAINT, '#0b0d0a', { skip: '' }); slab(k, 0, 19.7, 0, 7.2, 0.7, 5.8, 0.2); slab(k, 0, 20.4, 0, 5.2, 2.6, 0.8, 0.12); for (const x of [-1.7, 0, 1.7]) k.box(x, 21.1, 0, 0.7, 1.1, 0.84, PAINT, '#1a1f16', { skip: '' });
    k.near(() => { for (const x of [-2.4, 2.4]) k.box(x, 17, 2.5, 0.9, 2, 0.3, OLD, tone(STONE, 0.9), { b: 0.1 }); for (let i = 0; i < 7; i++) slab(k, Math.sin(i * 7) * 13, -0.8, 15 + Math.cos(i * 5) * 2.5, 1.2 + i % 3 * 0.4, 1.3, 1, 0.14); });
  };
  copies(pyramid, sites(4, { gap: 16, far: 90, w: 14, apart: 260, up: [-8, 40], open: 9, slope: 0.6, wide: 8 }).map(p => [p.x, p.y, p.z, p.ry, 1]), 160);
  // carved stones watching the road
  const stele = k => { slab(k, 0, -0.6, 0, 1.9, 0.95, 1.5, 0.12); slab(k, 0, 0.3, 0, 1.3, 3.1, 0.7, 0.1); slab(k, 0, 3.4, 0, 1.55, 0.42, 0.85, 0.12); k.near(() => { k.box(0, 2.1, 0.4, 0.95, 1, 0.22, OLD, tone(STONE, 1.05), { b: 0.09 }).box(0, 2.55, 0.52, 0.2, 0.34, 0.14, OLD, STONE, { b: 0.05 }); for (const s of [-1, 1]) k.box(s * 0.25, 2.72, 0.49, 0.22, 0.12, 0.06, PAINT, '#20251a').box(s * 0.44, 0.9, 0.36, 0.2, 1.1, 0.16, OLD, STONE, { b: 0.05 }).box(s * 0.62, 2.3, 0.38, 0.16, 0.5, 0.18, OLD, STONE, { b: 0.06 }); k.box(0, 2.3, 0.52, 0.42, 0.09, 0.05, PAINT, '#20251a').box(0, 0.9, 0.38, 0.6, 0.85, 0.12, OLD, tone(STONE, 0.92), { b: 0.05 }); }); };
  scatter(stele, beside(16, 2.2, 7, 1.1), 60); const column = h => k => { slab(k, 0, -0.8, 0, 1.6, 1.15, 1.6, 0.12); for (let i = 0; i < h; i++) k.lathe(Math.sin(i * 7) * 0.05, 0.35 + i * 0.92, 0, [[0.5, 0], [0.55, 0.05], [0.53, 0.85], [0.48, 0.92]], 11, OLD, tone(STONE, 0.9 + 0.1 * Math.sin(i * 5))); if (h > 4) slab(k, 0, 0.35 + h * 0.92, 0, 1.4, 0.45, 1.4, 0.14); };
  scatter(column(5), beside(10, 3, 12, 1.2), 60); scatter(column(2), beside(10, 3, 12, 1.2), 60);
  // two stone gates across the road, their sides stepping in to meet at the top
  const W = E + 2.1, rows = 7, gate = k => {
    for (const s of [-1, 1]) { k.box(s * (W + 1.7), -6, 0, 3.4, 12.8, 4, OLD, STONE, { b: 0.12, v0: -6 }).box(s * (W + 1.8), 6.4, 0, 4, 0.8, 4.6, OLD, tone(STONE, 1.08), { b: 0.14, skip: '' }); for (let i = 0; i < rows; i++) { const inX = lerp(W, 0.9, (i + 1) / rows), out = W + 3.4 - i * 0.55; k.box(s * (out + inX) / 2, 7 + i * 0.84, 0, out - inX, 0.86, 4 - i * 0.14, OLD, tone(STONE, 0.94 + 0.05 * (i % 3)), { b: 0.08, skip: '', v0: i }); } k.near(() => { for (const z of [2.05, -2.05]) k.box(s * (W + 1.7), 2.7, z, 1.5, 2.1, 0.3, OLD, tone(STONE, 1.05), { b: 0.12, skip: '' }).box(s * (W + 1.7), 0.4, z, 2.2, 1.4, 0.2, OLD, STONE, { b: 0.07, skip: '' }); }); }
    k.box(0, 6.95 + rows * 0.84, 0, 2 * W + 2, 0.9, 3.6, OLD, STONE, { b: 0.16, skip: '' }); for (const x of [-6, -3, 0, 3, 6]) k.box(x, 13.7, 0, 1.7, x ? 1.6 : 2.4, 1, OLD, STONE, { b: 0.12, skip: '' });
    for (let i = 0; i < 30; i++) { const x = (r() - 0.5) * 2 * W * 0.86, z = (r() < 0.5 ? -1 : 1) * 1.88, h = 1 + r() * 2.8; k.rod([x, 12.6, z], [x + (r() - 0.5) * 0.4, 12.6 - h, z], 0.05, 3, THATCH, '#4d6b2a', 0.015); } }; // hanging roots
  copies(gate, spot([6.4, 22.4]).map(i => { const p = t.pos(i, 0, {}); return [p.x, p.y0, p.z, p.yaw, 1]; }), 120); macaws({ t, group, r, anim });
}

/** Small flocks of macaws crossing over the road. */
function macaws({ t, group, r, anim }) {
  const wing = s => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.26, s * 0.42, 0.05, 0.2, 0, 0, -0.16, s * 0.42, 0.05, 0.2, s * 0.92, 0, -0.2, 0, 0, -0.16], 3)); g.computeVertexNormals(); const C = [new THREE.Color('#d3271c'), new THREE.Color('#f2b51c'), new THREE.Color('#1f64c4')]; return paint(g, '#fff', x => C[Math.abs(x) > 0.8 ? 2 : Math.abs(x) > 0.3 ? 1 : 0]); };
  const body = new THREE.SphereGeometry(0.15, 8, 6); body.scale(1, 1, 2.1); const tail = new THREE.ConeGeometry(0.1, 0.95, 5).rotateX(-Math.PI / 2).translate(0, 0, -0.7), geo = merge([paint(body, '#d3271c'), paint(tail, '#c22a1c'), wing(1), wing(-1)]);
  const m = atmos(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), { key: 'macaw', vMain: 'transformed.y += abs(position.x)*sin(uTime*11. + instanceMatrix[3].y*3. + float(gl_InstanceID)*1.7)*.75;' }), birds = [];
  for (let f = 0; f < 5; f++) { const p = t.pos(r() * t.N, 0, {}), R = 26 + r() * 26, h = 12 + r() * 9, w = (r() < 0.5 ? -1 : 1) * (0.2 + r() * 0.08); for (let i = 0; i < 4; i++) birds.push({ x: p.px, y: p.py + h + r() * 3, z: p.pz, R: R + (r() - 0.5) * 6, a: r() * 0.1 + i * 0.085 + f * 2, w }); }
  const mesh = new THREE.InstancedMesh(geo, m, birds.length), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1.25, 1.25, 1.25); mesh.frustumCulled = false; mesh.castShadow = true; group.add(mesh);
  anim.push(tm => { birds.forEach((b, i) => { const a = b.a + tm * b.w; e.set(0, a + (b.w > 0 ? 0 : Math.PI), b.w > 0 ? 0.3 : -0.3, 'YXZ'); M.compose(v.set(b.x - Math.cos(a) * b.R, b.y + Math.sin(tm * 0.7 + i) * 0.5, b.z + Math.sin(a) * b.R), q.setFromEuler(e), one); mesh.setMatrixAt(i, M); }); mesh.instanceMatrix.needsUpdate = true; });
}

export function fenRuins({ terrain, group, r, beside, sites, copies, scatter, wires, claim }) {
  wires('#54493d', 0.4, 0.05);
  // tall stones: one ring, and a few alone by the road
  const stone = (k, a) => { const q = a[0]; k.at(0, 0, 0, 0, () => k.sheet(10, 5, (i, j) => { const u = i / 10 * TAU, y = j / 5, w = (1 - 0.28 * y * y) * (j === 5 ? 0.55 : 1), sq = 1 / Math.max(Math.abs(Math.cos(u)), Math.abs(Math.sin(u))) * 0.55 + 0.45, wob = 1 + 0.12 * Math.sin(y * 5 + q + u * 2); return [Math.sin(u) * 0.72 * w * sq * wob + 0.12 * Math.sin(y * 3 + q), -0.9 + y * 5.1 + 0.25 * Math.sin(u + q) * y, Math.cos(u) * 0.36 * w * sq * wob, u, y * 3]; }, PAINT, '#8f8d86').sheet(10, 1, (i, j) => { const u = i / 10 * TAU, sq = 1 / Math.max(Math.abs(Math.cos(u)), Math.abs(Math.sin(u))) * 0.55 + 0.45, wob = 1 + 0.12 * Math.sin(5 + q + u * 2), w = j ? 0 : 0.72 * 0.55; return [Math.sin(u) * 0.72 * w * sq * wob + 0.12 * Math.sin(3 + q), 4.2 + (j ? 0.12 : 0.25 * Math.sin(u + q)), Math.cos(u) * 0.36 * w * sq * wob, u, j]; }, PAINT, '#8f8d86'), 1, 0.05 * Math.sin(q), 0.06 * Math.cos(q * 3)); };
  const [hill] = sites(1, { gap: 8, far: 26, w: 9, slope: 0.3, up: [-4, 12] }); if (hill) { const ring = []; for (let i = 0; i < 11; i++) { const a = i * TAU / 11, x = hill.x + Math.sin(a) * 8, z = hill.z + Math.cos(a) * 8; if (i !== 7) ring.push([x, terrain.at(x, z), z, a, 0.8 + r() * 0.3]); } scatter(stone, ring, 90); } scatter(stone, beside(14, 1.5, 9, 1), 60);
  // the only houses out here, most of them dark, and barns that are going down into the wet
  copies((k) => cottage(k, r, r() < 0.45), sites(7, { gap: 6, far: 30, w: 6, apart: 130, up: [-4, 12], slope: 0.4 }).map(p => [p.x, p.y, p.z, p.ry, 1]), 80);
  copies(k => k.at(0, -0.7, 0, 0.6, () => barn(k, { c: '#5f564a', roof: '#6d6660', lean: 0.055 }), 0.85), sites(4, { gap: 7, far: 34, w: 7, apart: 200, up: [-5, 8] }).map(p => [p.x, p.y, p.z, p.ry, 1]), 80);
  // jetties and a boat or two in the black pools
  const jetty = k => { for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.rod([s * 0.8, -4, i * 1.9], [s * 0.8 + 0.04 * Math.sin(i * 9), 0.9 + 0.2 * Math.sin(i * 5 + s), i * 1.9], 0.1, 6, WOOD, '#57493a'); for (let i = 0; i < 40; i++) if (i % 11 !== 7) k.box(0.05 * Math.sin(i * 3), 0.32, i * 0.29, 1.9, 0.06, 0.24, WOOD, tone('#6b5b49', 0.8 + 0.3 * Math.abs(Math.sin(i * 7))), { skip: '' }); k.at(1.9, -0.1, 7, 0.3, () => k.sheet(6, 4, (i, j) => { const u = i / 6 * 2 - 1, a = (j / 4 - 0.5) * Math.PI; return [Math.sin(a) * 0.62 * Math.sqrt(1 - Math.abs(u) ** 3), 0.5 - Math.cos(a) * 0.55 + 0.1 * u * u, u * 1.9, u * 2, j * 0.3]; }, WOOD, '#5a4a38')); };
  const water = 5.2, wet = []; for (let n = 0; n < 900 && wet.length < 6; n++) { const x = (r() - 0.5) * 1100, z = (r() - 0.5) * 1000, y = terrain.at(x, z), d = terrain.roadDist(x, z); if (y < water + 0.2 || y > water + 1.2 || d < 15 || d > 60 || wet.some(w => Math.hypot(w[0] - x, w[2] - z) < 60)) continue; for (let a = 0; a < 8; a++) if (terrain.at(x + Math.sin(a * TAU / 8) * 9, z + Math.cos(a * TAU / 8) * 9) < water - 0.6 && terrain.roadDist(x + Math.sin(a * TAU / 8) * 12, z + Math.cos(a * TAU / 8) * 12) > 13) { wet.push([x, water, z, a * TAU / 8, 1]); claim(x, z, 1, 2); break; } }
  scatter(jetty, wet, 60);
  // two radio masts on the high ground: the one thing you can steer by from anywhere
  const mast = k => { for (let i = 0; i < 22; i++) { const y = i * 3, w = (1.5 - i * 0.045) / 2, v = w - 0.0225, c = i % 6 < 3 ? '#a33a2c' : '#c9c4ba'; for (let s = 0; s < 4; s++) k.at(0, 0, 0, s * Math.PI / 2, () => k.rod([w, y, w], [v, y + 3, v], 0.06, 4, PAINT, c).rod([-w, y, w], [w, y, w], 0.04, 3, PAINT, c).rod([-w, y, w], [v, y + 3, v], 0.03, 3, PAINT, c)); } };
  const high = []; for (let i = 0, best; i < 2; i++) { best = null; for (let k = 0; k < 260; k++) { const a = r() * TAU, d = 380 + r() * 220, x = Math.sin(a) * d, z = Math.cos(a) * d - 60, y = terrain.at(x, z); if (terrain.roadDist(x, z) > 40 && (!best || y > best[1]) && !high.some(h => Math.hypot(h[0] - x, h[2] - z) < 520)) best = [x, y, z, r() * TAU, 1]; } if (best) high.push(best); } copies(mast, high);
  const red = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: U, vertexShader: `attribute vec4 aAt; varying vec2 v; varying float k; ${PARS.replace(FAR_SHADOW, '')} void main(){ v = position.xy; vec4 e = viewMatrix*vec4(aAt.xyz, 1.); k = pow(.5 + .5*sin(uTime*2.1 + aAt.w), 6.) + .12; e.xy += v*max(1.5, -e.z*.011); gl_Position = projectionMatrix*e; }`, fragmentShader: 'varying vec2 v; varying float k; void main(){ float r = length(v); gl_FragColor = vec4(vec3(1., .07, .03)*k*(smoothstep(.24, .12, r)*3. + .35*pow(max(0., 1. - r), 3.)), 0.); }' });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(high.flatMap(([x, y, z], i) => [66.4, 33].flatMap(h => [x, y + h, z, i * 2]))), 4)); g.instanceCount = high.length * 2; const m = new THREE.Mesh(g, red); m.frustumCulled = false; group.add(m);
}
