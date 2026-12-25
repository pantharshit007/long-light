import * as THREE from 'three';
import { TAU, lerp, clamp, merge, paint, box, cyl, gable } from './util.js';
import { atmos, PARS, U } from './atmos.js';

/* What people left behind on the two wildest roads: temples in the jungle, stones and a mast on the fen. */
const STONE = '#c4bda4';
/** Old limestone: pale, streaked, and green where water sits. */
const mossy = (g, seed = 0, green = 0.5) => { const a = new THREE.Color(STONE), b = new THREE.Color('#3d5a25'), c = new THREE.Color(); return paint(g.index ? g.toNonIndexed() : g, STONE, (x, y, z) => { const n = Math.sin(x * 1.9 + seed) * Math.sin(z * 2.3 - seed) * Math.sin(y * 1.3 + seed * 2); return c.copy(a).multiplyScalar(0.8 + 0.25 * Math.abs(Math.sin(x * 5.1 + z * 3.7 + y * 2.9))).lerp(b, clamp(green * (0.4 + n))); }); };
const slab = (w, h, d, x, y, z, green = 0.5) => { const g = new THREE.BoxGeometry(w, h, d, Math.max(1, Math.round(w / 1.6)), Math.max(1, Math.round(h / 1.6)), Math.max(1, Math.round(d / 1.6))); g.translate(x, y, z); return mossy(g, x + y, green); };

export function templeRuins({ t, terrain, group, r, spot, E, anim, beside, add }) {
  // stepped pyramids with a stair up the front and a room on top
  const pyramid = []; for (let i = 0; i < 7; i++) { const s = 26 - i * 3.1; pyramid.push(slab(s, i ? 2.3 : 9, s, 0, i ? 1.15 + i * 2.3 : -2.2, 0, 0.62)); } for (let i = 0; i < 27; i++) pyramid.push(slab(5, 0.62, 0.62, 0, 0.3 + i * 0.6, 14.6 - i * 0.4, 0.22));
  for (const s of [-1, 1]) for (let i = 0; i < 7; i++) pyramid.push(slab(0.8, 2.9, 2, s * 2.95, 1.2 + i * 2.3, 13.7 - i * 1.55, 0.3));
  pyramid.push(slab(6.4, 3.6, 5, 0, 18.1, 0, 0.4), box(1.7, 2.6, 0.1, '#0b0d0a', 0, 17.7, 2.52), slab(7.2, 0.7, 5.8, 0, 20.1, 0, 0.6), slab(5, 2.6, 0.7, 0, 21.7, 0, 0.5), ...[-1.7, 0, 1.7].map(x => box(0.7, 1.1, 0.74, '#1a1f16', x, 21.7, 0)));
  const plots = beside(5, 24, 95, 13); add(merge(pyramid), plots); for (const [x, , z] of plots) terrain.clear.push([x, z, 21]);
  // carved stones watching the road
  const stele = merge([slab(1.9, 0.5, 1.5, 0, 0.1, 0, 0.7), slab(1.3, 3.2, 0.7, 0, 1.7, 0, 0.45), slab(0.9, 0.7, 0.2, 0, 2.6, 0.42, 0.2), ...[-0.24, 0.24].map(x => box(0.2, 0.16, 0.08, '#20251a', x, 2.7, 0.54)), box(0.44, 0.1, 0.08, '#20251a', 0, 2.38, 0.54), slab(1.5, 0.4, 0.8, 0, 3.4, 0, 0.6), slab(0.8, 0.9, 0.14, 0, 1.4, 0.4, 0.3), ...[-0.42, 0.42].map(x => slab(0.18, 1.6, 0.16, x, 1.5, 0.4, 0.2))]); add(stele, beside(16, 2.6, 9, 1.1));
  const column = h => merge([slab(1.5, 0.5, 1.5, 0, 0.1, 0, 0.6), ...Array.from({ length: h }, (_, i) => { const g = new THREE.CylinderGeometry(0.5, 0.54, 0.9, 11); g.translate(Math.sin(i * 7) * 0.05, 0.8 + i * 0.92, 0); return mossy(g, i, 0.5); })]); add(column(5), beside(10, 3, 16, 1)); add(column(2), beside(10, 3, 16, 1));
  // two stone gates across the road, their sides stepping in to meet at the top
  const W = E + 2.1, gate = [], rows = 7; for (const s of [-1, 1]) { gate.push(slab(3.4, 13, 4, s * (W + 1.7), 0.3, 0, 0.45), slab(4, 0.8, 4.6, s * (W + 1.8), 6.6, 0, 0.6)); for (let i = 0; i < rows; i++) { const inX = lerp(W, 0.9, (i + 1) / rows), out = W + 3.4 - i * 0.55; gate.push(slab(out - inX, 0.86, 4 - i * 0.14, s * (out + inX) / 2, 7.4 + i * 0.84, 0, 0.35 + 0.07 * i)); } gate.push(slab(1.3, 1.9, 0.5, s * (W + 1.7), 3.6, 2.1, 0.2)); }
  gate.push(slab(2 * W + 2, 0.9, 3.6, 0, 7.4 + rows * 0.84, 0, 0.75), ...[-6, -3, 0, 3, 6].map(x => slab(1.7, 1.5 + (x === 0 ? 0.8 : 0), 1, x, 14.6 + (x === 0 ? 0.4 : 0), 0, 0.6))); for (let i = 0; i < 26; i++) gate.push(box(0.05, 1 + r() * 2.6, 0.05, '#4d6b2a', (r() - 0.5) * 2 * W * 0.86, 12.2 - r() * 0.8, (r() < 0.5 ? -1 : 1) * 1.9)); // hanging roots
  const at = []; for (const u of spot([6.4, 22.4])) { let i = 0; while (i < t.N - 1 && t.u[i] < u) i++; const p = t.pos(i, 0, {}); at.push([p.x, p.y0, p.z, p.yaw, 1]); } add(merge(gate), at);
  macaws({ t, group, r, anim });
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

const WINDOW = new THREE.Color(3.1, 1.75, 0.6);
export function fenRuins({ terrain, group, r, beside, add, wires }) {
  wires('#54493d', 0.4, 0.05);
  // tall stones: one ring, and a few alone by the road
  const stone = seed => { const g = new THREE.BoxGeometry(1.5, 5.4, 0.8, 3, 6, 2), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = 1 - 0.2 * (y / 2.7) ** 2 * (y > 0 ? 1 : 0) + 0.13 * Math.sin(y * 2.1 + seed + x); P.setXYZ(i, x * k + 0.1 * Math.sin(y + seed), y + 0.3 * Math.sin(x * 2 + seed) * (y > 2 ? 1 : 0), z * k); } g.translate(0, 1.9, 0); const f = g.toNonIndexed(); f.computeVertexNormals(); return paint(f, '#8f8d86', (x, y, z) => 0.7 + 0.4 * Math.abs(Math.sin(x * 3 + y * 1.7 + z * 5))); };
  const hill = beside(1, 13, 30, 9)[0]; if (hill) { terrain.clear.push([hill[0], hill[2], 12]); const ring = []; for (let i = 0; i < 11; i++) { const a = i * TAU / 11, x = hill[0] + Math.sin(a) * 8, z = hill[2] + Math.cos(a) * 8; if (i !== 7) ring.push([x, terrain.at(x, z) - 0.3, z, a, 0.85 + r() * 0.3, 0.8 + r() * 0.4]); } add(stone(2), ring); } add(stone(5), beside(14, 3, 13, 1));
  // the only houses out here, most of them dark
  const cottage = lit => merge([box(8, 6, 5, '#b7b1a4', 0, -0.4, 0), gable(8.8, 3, 6, '#39352f', 0, 2.5, 0, Math.PI / 2), box(0.9, 2.4, 0.9, '#8d877b', -2.9, 5, 0), box(1.1, 2, 0.08, '#3c2f24', 0.2, 1, 2.52), ...[-2.4, 2.6].map((x, i) => box(1, 1, 0.08, lit && i ? WINDOW : '#0c0e10', x, 1.4, 2.52))]);
  for (const [lit, homes] of [[true, beside(3, 9, 34, 4.5)], [false, beside(5, 9, 40, 4.5)]]) { add(cottage(lit), homes); for (const [x, , z] of homes) terrain.clear.push([x, z, 8]); }
  // two radio masts on the high ground: the one thing you can steer by from anywhere
  const mast = []; for (let i = 0; i < 22; i++) { const y = i * 3, w = 1.5 - i * 0.045; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) mast.push(box(0.12, 3.1, 0.12, i % 6 < 3 ? '#a33a2c' : '#c9c4ba', x * w / 2, y + 1.5, z * w / 2)); mast.push(box(w, 0.08, 0.08, '#8a8379', 0, y, w / 2), box(0.08, 0.08, w, '#8a8379', w / 2, y, 0)); }
  const high = []; for (let i = 0, best; i < 2; i++) { best = null; for (let k = 0; k < 260; k++) { const a = r() * TAU, d = 380 + r() * 220, x = Math.sin(a) * d, z = Math.cos(a) * d - 60, y = terrain.at(x, z); if (terrain.roadDist(x, z) > 40 && (!best || y > best[1]) && !high.some(h => Math.hypot(h[0] - x, h[2] - z) < 520)) best = [x, y, z, r() * TAU, 1]; } if (best) high.push(best); } add(merge(mast), high);
  const red = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: U, vertexShader: `attribute vec4 aAt; varying vec2 v; varying float k; ${PARS} void main(){ v = position.xy; vec4 e = viewMatrix*vec4(aAt.xyz, 1.); k = pow(.5 + .5*sin(uTime*2.1 + aAt.w), 6.) + .12; e.xy += v*max(1.5, -e.z*.011); gl_Position = projectionMatrix*e; }`, fragmentShader: 'varying vec2 v; varying float k; void main(){ float r = length(v); gl_FragColor = vec4(vec3(1., .07, .03)*k*(smoothstep(.24, .12, r)*3. + .35*pow(max(0., 1. - r), 3.)), 0.); }' });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(high.flatMap(([x, y, z], i) => [66.4, 33].flatMap(h => [x, y + h, z, i * 2]))), 4)); g.instanceCount = high.length * 2; const m = new THREE.Mesh(g, red); m.frustumCulled = false; group.add(m);
}
