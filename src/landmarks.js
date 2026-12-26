import * as THREE from 'three';
import { TAU, rng } from './util.js';
import { atmos } from './atmos.js';
import { K, Kit, archMat, roadId } from './arch.js';
import * as H from './houses.js';
import { templeRuins, fenRuins } from './ruins.js';

const { PLASTER, RUBBLE, WOOD, TIN, CONCRETE, METAL, PAINT, OLD, GLOW } = K;
/** Buildings and other things worth looking at. Each group of them is one mesh, so what is out of sight costs nothing. */
export function buildLandmarks(course, t, terrain) {
  const group = new THREE.Group(), r = rng(course.seed + 77), mat = archMat(), E = t.edge, anim = [], id = roadId(course), water = course.water ?? -99, made = []; group.name = 'landmarks';
  for (const [x, z, w] of terrain.pitch || []) terrain.clear.push([x, z, w, w - 2]); // the tents at the start
  const spot = us => us.map(u => { u = course.flip ? course.flip - u : u; let i = 0; while (i < t.N - 1 && t.u[i] < u) i++; return i; });
  const add = (kit, cast = true, change) => { if (kit.empty) return; const m = kit.mesh(mat, cast, change); group.add(m); made.push(m); return m; };
  const low = (x, z, w) => Math.min(...[[-w, -w], [w, -w], [-w, w], [w, w], [0, 0]].map(([a, b]) => terrain.at(x + a, z + b)));
  const high = (x, z, w) => Math.max(...[[-w, -w], [w, -w], [-w, w], [w, w], [0, 0]].map(([a, b]) => terrain.at(x + a, z + b)));
  const free = (x, z, w) => terrain.roadDist(x, z) > E + 2.5 + w && low(x, z, w) > water + 1 && !terrain.clear.some(c => c[3] && Math.hypot(c[0] - x, c[1] - z) < c[3] + w);
  const claim = (x, z, w, open = 2) => terrain.clear.push([x, z, w + open, w]); // the fourth number is how much the building itself takes up

  /* Where a driver's eyes rest: places straight ahead of a stretch of road that then bends away. Every candidate is scored by how
     long it stays near the middle of the view, how near it is, and whether a hill stands in front of it. */
  const looks = []; for (let i = 0; i < t.N; i += 7) looks.push({ x: t.x[i], y: t.y[i] + 1.5, z: t.z[i], tx: t.tx[i], tz: t.tz[i], dim: t.gallery[i] });
  const seen = (x, y, z, near = 25, reach = 330) => { let s = 0, best = null, top = 0; for (const o of looks) { if (o.dim) continue; const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz); if (d < near || d > reach) continue; const c = (dx * o.tx + dz * o.tz) / d; if (c < 0.90) continue; let clear = true; for (let q = 0.15; q < 0.95 && clear; q += 0.1) clear = terrain.at(o.x + dx * q, o.z + dz * q) < o.y + (y + 4 - o.y) * q; if (!clear) continue; const v = ((c - 0.90) / 0.10) * (1 - d / reach) ; s += v; if (v > top) { top = v; best = o; } } return [s, best]; };
  const sites = (count, { gap = 14, far = 70, w = 7, apart = 150, slope = 0.5, up = [-8, 40], open = 7, wide = 4.5, level = 99, tries = 420 } = {}) => {
    const all = []; for (let n = 0; n < tries; n++) { const p = t.pos(r() * t.N, (r() < 0.5 ? -1 : 1) * (E + gap + r() * (far - gap) + w), {}), x = p.px, z = p.pz; if (!free(x, z, w) || terrain.slopeAt(x, z) > slope) continue; const [lo, hi] = [low(x, z, w * 0.6), high(x, z, w * 0.6)]; if (hi - lo > level) continue; const y = lo + (hi - lo) * (level < 9 ? 0.85 : 0.35), dy = y - p.y0; if (dy < up[0] || dy > up[1]) continue; const [s, from] = seen(x, y, z); if (from) all.push({ x, y, z, s, from }); }
    all.sort((a, b) => b.s - a.s); const out = []; for (const a of all) { if (out.length >= count) break; if (out.some(b => Math.hypot(a.x - b.x, a.z - b.z) < apart) || !free(a.x, a.z, w)) continue; out.push(a); claim(a.x, a.z, w, open); const dx = a.x - a.from.x, dz = a.z - a.from.z, d = Math.hypot(dx, dz); for (let q = d * 0.45; q < d - w; q += 7) terrain.clear.push([a.from.x + dx * q / d, a.from.z + dz * q / d, wide]); a.ry = Math.atan2(-dx, -dz); } return out; // keep trees out of the line of sight
  };
  const beside = (count, gap0, gap1, w, side) => { // plots facing the road
    const list = []; let tries = 900; while (list.length < count && tries--) { const f = r() * t.N, sd = side || (r() < 0.5 ? -1 : 1), p = t.pos(f, sd * (E + gap0 + w * 0.5 + r() * (gap1 - gap0)), {}); if (terrain.roadDist(p.px, p.pz) < E + gap0 - 1.5 || t.gallery[Math.floor(f)]) continue; const lo = low(p.px, p.pz, w * 0.55), y = lo + (high(p.px, p.pz, w * 0.55) - lo) * 0.5; if (y < water + 1.5 || terrain.slopeAt(p.px, p.pz) > 0.42) continue; if (list.some(q => Math.hypot(q[0] - p.px, q[2] - p.pz) < w * 2.6) || terrain.clear.some(c => c[3] && Math.hypot(c[0] - p.px, c[1] - p.pz) < c[3] + w)) continue; list.push([p.px, y, p.pz, p.yaw - sd * Math.PI / 2, 0.92 + r() * 0.2]); } return list; };
  /** The same thing in several places: each stands in its own mesh, so far ones are left out when they are behind you. */
  const copies = (fn, list, change) => { for (const [x, y, z, ry, s = 1] of list) add(new Kit().at(x, y, z, ry, fn, s), true, change); };
  /** Many small things: gathered by the piece of the map they stand on. */
  const scatter = (fn, list, change = 60, cell = 220) => { const b = new Map(); for (const a of list) { const k = Math.round(a[0] / cell) * 99 + Math.round(a[2] / cell); (b.get(k) || b.set(k, new Kit()).get(k)).at(a[0], a[1], a[2], a[3], k => fn(k, a), a[4] ?? 1); } for (const k of b.values()) add(k, true, change); };
  /** A cluster of buildings on a slope. They face downhill, or the driver, and stand on terraces. */
  const village = (site, n, make, { spread = 30, w = 6.5, walls, steep = 0.42 } = {}) => {
    const kit = new Kit(), at = []; let tries = 260; while (at.length < n && tries--) { const a = r() * TAU, d = at.length ? 9 + Math.sqrt(r()) * spread : 0, x = site.x + Math.sin(a) * d, z = site.z + Math.cos(a) * d; if (terrain.roadDist(x, z) < E + 3 + w || terrain.slopeAt(x, z) > steep || low(x, z, w * 0.6) < water + 1 || at.some(b => Math.hypot(b[0] - x, b[2] - z) < w * 1.75)) continue;
      const gx = terrain.at(x + 4, z) - terrain.at(x - 4, z), gz = terrain.at(x, z + 4) - terrain.at(x, z - 4), dx = site.from.x - x, dz = site.from.z - z, dl = Math.hypot(dx, dz) || 1, lo = low(x, z, w * 0.55), y = lo + (high(x, z, w * 0.55) - lo) * 0.62, ry = Math.atan2(dx / dl - gx * 0.35, dz / dl - gz * 0.35) + (r() - 0.5) * 0.4; at.push([x, y, z]); claim(x, z, w, 0.5); kit.at(x, y, z, ry, () => { make(kit, at.length - 1); if (walls && r() < 0.7) kit.box((r() - 0.5) * 3, -4, w + 0.4, w * 2.1, 4.35, 0.5, RUBBLE, walls, { v0: -1, b: 0.09 }); }); }
    add(kit, true, 110); return at; };
  /** Poles beside the road with three sagging wires. */
  const wires = (tint, opacity, bent = 0) => {
    const poles = [], lines = []; let prev = null; for (let i = 0; i < t.N; i += 19) { const p = t.pos(i, E + 7, {}), d = terrain.roadDist(p.px, p.pz); if (d < E + 5) { prev = null; continue; } const y = terrain.at(p.px, p.pz); poles.push([p.px, y, p.pz, p.yaw]); const tops = [-1, 0, 1].map(k => new THREE.Vector3(p.px + p.rx * k * 1.1, y + 8.2, p.pz + p.rz * k * 1.1)); if (prev) tops.forEach((q, k) => { for (let s = 0; s < 8; s++) for (const u of [s / 8, (s + 1) / 8]) { const v = prev[k].clone().lerp(q, u); v.y -= Math.sin(Math.PI * u) * 1.1; lines.push(v); } }); prev = tops; }
    scatter((k, a) => k.at(0, 0, 0, 0, () => { k.rod([0, -1.5, 0], [0, 8.9, 0], 0.16, 7, WOOD, tint, 0.115).box(0, 7.8, 0.12, 2.6, 0.13, 0.1, WOOD, tint, { skip: '' }); k.near(() => { for (const x of [-1.1, 0, 1.1]) k.lathe(x, 7.93, 0.12, [[0.03, 0], [0.03, 0.08], [0.06, 0.1], [0.05, 0.2], [0, 0.23]], 6, PAINT, '#4f7a72'); for (const s of [-1, 1]) k.rod([s * 0.75, 7.84, 0.13], [0, 7.2, 0.13], 0.02, 3, METAL, '#4b4540'); }); }, 1, bent * Math.sin(a[0]), bent * Math.cos(a[2])), poles, 70); const wl = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lines), new THREE.LineBasicMaterial({ color: '#2c211c', transparent: true, opacity })); wl.frustumCulled = false; group.add(wl);
  };
  const dry = tint => (k, a) => { for (let i = 0; i < 3; i++) k.box(0, -1.5, -i * 2.6, 13 - i * 1.5, 1.5 + 0.95 + i * 0.75, 0.6, RUBBLE, tint, { v0: -1.5, b: 0.12 }); };

  if (id === 'dusk') {
    const places = sites(5, { gap: 12, far: 80, w: 9, apart: 210, up: [-3, 34] }); places.forEach((p, i) => { if (i < 3) copies(k => H.church(k, { c: ['#dcc193', '#cfae80', '#e3cda2'][i] }), [[p.x, p.y, p.z, p.ry, 1]], 140); village(p, i < 3 ? 13 : 8, k => H.villa(k, r), { walls: '#b79a70', spread: 34, steep: 0.6 }); });
    copies(k => H.villa(k, r), beside(14, 7, 34, 6)); boats(); head(300, 150, {});
  }
  if (id === 'keys') { for (const p of sites(5, { gap: 8, far: 46, w: 8, apart: 190, up: [-6, 14] })) village(p, 7, k => H.conch(k, r), { spread: 34, w: 7 }); copies(k => H.conch(k, r), beside(12, 6, 26, 6.5)); boats(); head(300, 150, { band: '#c24434', body: '#f2efe6' }); }
  /** The lighthouse stands on the farthest point of the coast that the road can see. */
  function head(x0, z0, look) { let best = null; for (let i = 0; i < 700; i++) { const x = x0 + r() * 330, z = z0 + r() * 330, y = terrain.at(x, z); if (y > 3 && terrain.roadDist(x, z) > 26 && terrain.roadDist(x, z) < 95 && free(x, z, 6) && (!best || z + x * 0.4 > best[2] + best[0] * 0.4)) best = [x, y - 0.3, z, 0.6, 1.15]; } if (!best) return; claim(best[0], best[2], 9, 4); copies(k => H.lighthouse(k, look), [best], 150);
    if (id === 'keys') return; const beam = new THREE.Mesh(new THREE.ConeGeometry(9, 150, 24, 1, true).translate(0, -75, 0).rotateZ(Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true, vertexShader: 'varying float d; varying float f; void main(){ d = length(position.xyz)/150.; vec4 w = modelMatrix*vec4(position, 1.); f = abs(dot(normalize(mat3(modelMatrix)*normal), normalize(cameraPosition - w.xyz))); gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float d; varying float f; void main(){ gl_FragColor = vec4(vec3(1., .75, .45)*pow(max(1. - d, 0.), 1.6)*f*f*.16, 0.); }' }));
    beam.position.set(best[0], best[1] + 20.5, best[2]); beam.frustumCulled = false; group.add(beam); anim.push(tm => { beam.rotation.y = tm * 0.5; }); }
  function boats() {
    const sail = (k, pts, bow, c) => k.sheet(4, 8, (i, j) => { const [[ax, ay], [bx, by], [cx, cy]] = pts, v = j / 8, u = i / 4 * (1 - v), x = ax + (bx - ax) * u + (cx - ax) * v, y = ay + (by - ay) * u + (cy - ay) * v; return [x, y, bow * Math.sin(Math.PI * Math.min(1, u / Math.max(1 - v, 0.01))) * (1 - v * 0.8), x, y]; }, PLASTER, c);
    const kit = new Kit(), hull = c => kit.sheet(10, 6, (i, j) => { const u = i / 10 * 2 - 1, a = (j / 6 - 0.5) * Math.PI, w = 1.35 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), u > 0 ? 2.1 : 5)), 0.75), y = Math.cos(a); return [-u * 4.8 - (u > 0 ? (1 - y) * 0.35 : 0), 1.05 + 0.25 * u * u - y * 1.5 * (1 - 0.45 * u * u), Math.sin(a) * w, u, j]; }, PAINT, c);
    hull('#ece8de'); kit.box(0, 0.98, 0, 7.6, 0.1, 1.9, WOOD, '#8d6844', { skip: 'b' }).box(-0.4, 1.05, 0, 2.6, 0.5, 1.2, PAINT, '#e8e2d2', { b: 0.12 }).box(-0.4, 1.22, 0, 2, 0.18, 1.24, K.GLASS, '#222428', { skip: 'tb' }).rod([0.3, 1, 0], [0.3, 12, 0], 0.08, 6, METAL, '#c9c4b8', 0.05).rod([0.3, 2.1, 0], [4.2, 2.1, 0.25], 0.06, 5, METAL, '#c9c4b8').rod([-4.6, 1.3, 0], [0.3, 11.4, 0], 0.015, 3, METAL, '#55585c'); sail(kit, [[0.4, 2.2], [4.1, 2.25], [0.4, 11.6]], 0.42, '#efe6d2'); sail(kit, [[-0.2, 1.9], [-4.3, 1.5], [0.2, 10]], 0.5, '#e8dcc2');
    const at = []; for (let i = 0; i < 26; i++) { const x = -700 + r() * 1500, z = 470 + r() * 480; if (terrain.at(x, z) < -4) at.push([x, 0, z, Math.PI - 0.5 + r() * 0.9, 1 + r() * 0.6]); } if (!at.length) return;
    const bm = archMat(), wave = bm.onBeforeCompile; bm.customProgramCacheKey = () => 'archboat'; bm.onBeforeCompile = sh => { wave(sh); sh.vertexShader = sh.vertexShader.replace('vS = aS;', 'vS = aS; float bp = instanceMatrix[3].x, ba = sin(uTime*.9 + bp)*.05; transformed.z += transformed.y*ba; transformed.y += sin(uTime*1.1 + bp)*.18;'); };
    const g = kit.mesh(bm).geometry, m = new THREE.InstancedMesh(g, bm, at.length), M = new THREE.Matrix4(); at.forEach(([x, y, z, a, s], i) => m.setMatrixAt(i, M.makeRotationY(a).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z))); m.computeBoundingSphere(); m.receiveShadow = false; group.add(m);
  }
  if (id === 'dawn' || id === 'haku') {
    const ring = id === 'dawn' ? spot([4.2, 8.5, 11.4, 17.6]) : spot([6.5, 11.4, 22.6]); ring.forEach((i, n) => copies(k => H.torii(k, E + 1.9, 6.9), Array.from({ length: n === 2 && id === 'dawn' ? 5 : 1 }, (_, j) => { const p = t.pos(i + j * 4, 0, {}); return [p.x, p.y0, p.z, p.yaw, 1]; })));
    copies(k => H.pagoda(k), sites(id === 'dawn' ? 2 : 1, { gap: 14, far: 70, w: 8, apart: 420, up: [-4, 40], open: 10 }).map(p => [p.x, p.y, p.z, p.ry, 1.1]), 150);
    copies(k => H.shrine(k), sites(id === 'dawn' ? 2 : 4, { gap: 6, far: 34, w: 6, apart: 190, up: [-3, 20] }).map(p => [p.x, p.y, p.z, p.ry, 1]));
    for (const p of sites(3, { gap: 9, far: 60, w: 9, apart: 200, up: [-6, 30] })) village(p, 6, k => H.farmhouse(k, r, { lit: id === 'dawn' ? 0.55 : 0.2 }), { spread: 34, w: 8.5, walls: '#7c7a6e' }); copies(k => H.farmhouse(k, r, { lit: 0.4 }), beside(6, 8, 30, 8));
    const ll = []; for (let i = 0, n = 0; i < t.N; i += 22, n++) { const sd = n % 2 ? 1 : -1, p = t.pos(i, sd * (E + 1.3), {}); if (!t.gap(i, sd) && !t.bridge[i]) ll.push([p.px, p.py - 0.12, p.pz, p.yaw, 1.15]); } scatter(k => H.stoneLantern(k), ll, 45);
    scatter(dry('#7d7a6c'), beside(9, 1.5, 6, 4).map(([x, y, z, ry]) => [x, y, z, ry, 1]), 60);
  }
  if (course.id === 'noon') {
    { // rock arches the road runs through, cut from the same strata as the walls
      const _v = new THREE.Vector3(), n = terrain.noise, arch = (f, R, tube, seed) => { const g = new THREE.TorusGeometry(R, tube, 18, 60, Math.PI * 1.16), P = g.attributes.position; g.rotateZ(-Math.PI * 0.08); for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); const a = Math.atan2(_v.y, _v.x), cx = Math.cos(a) * R, cy = Math.sin(a) * R, k = 1 + 0.42 * n(a * 2.2 + seed, _v.z * 0.12) + 0.5 * Math.max(0, 0.45 - Math.sin(a)) + 0.12 * n(a * 9, _v.z * 0.5 + seed); P.setXYZ(i, cx + (_v.x - cx) * k * (Math.abs(cx + (_v.x - cx) * k) < E + 1.6 && _v.y < 7 ? 0.4 : 1), (cy + (_v.y - cy) * k) * 0.92, _v.z * k * 1.5); } const p = t.pos(f, 0, {}); g.rotateY(p.yaw); g.translate(p.x, p.y0 - 1.5, p.z); g.computeVertexNormals(); const m = new THREE.Mesh(g, terrain.material); m.castShadow = m.receiveShadow = true; group.add(m); };
      const [a1, a2, a3] = spot([9.6, 16.4, 26.5]); arch(a1, E + 9, 5.2, 1); arch(a2, E + 8.5, 4.6, 8); arch(a3, E + 10, 6, 15);
    }
    if (id === 'noon') copies(k => H.pueblo(k, r), sites(3, { gap: 14, far: 60, w: 12, apart: 300, up: [-5, 26], level: 3 }).map(p => [p.x, p.y, p.z, p.ry, 1.1]), 140); else { copies(k => H.motel(k, r), sites(1, { gap: 10, far: 30, w: 14, up: [-4, 8], level: 1.8 }).map(p => [p.x, p.y, p.z, p.ry, 1]), 140); copies(k => H.barn(k, { c: '#74463a' }), sites(3, { gap: 14, far: 60, w: 9, apart: 260, up: [-5, 14], slope: 0.3 }).map(p => [p.x, p.y, p.z, p.ry + 0.5, 1]), 140); }
    copies(k => H.station(k), sites(id === 'noon' ? 1 : 2, { gap: 5, far: 24, w: 13, apart: 600, up: [-4, 8], level: 1.1 }).map(p => { const f = {}; t.locate(p.x, p.z, null, f); return [p.x, p.y, p.z, f.yaw - Math.sign(f.lat) * Math.PI / 2, 1]; }), 150);
    copies(k => H.waterTower(k), sites(3, { gap: 9, far: 34, w: 3.5, apart: 260, up: [-5, 20] }).map(p => [p.x, p.y, p.z, p.ry, 1])); copies(k => H.windpump(k), sites(id === 'noon' ? 2 : 4, { gap: 9, far: 40, w: 4, apart: 240, up: [-5, 20] }).map(p => [p.x, p.y, p.z, p.ry + 0.4, 1])); wires('#6a4a34', 0.55); balloons();
  }
  function balloons() {
    const kit = new Kit(), cloth = [['#c8402c', '#ecdfc4'], ['#24647c', '#e2b34c'], ['#d57a26', '#6c2140'], ['#ecdfc4', '#33705f']], line = Array.from({ length: 13 }, (_, i) => { const a = i / 12 * Math.PI, y = -Math.cos(a), R = Math.sin(a) * (y < 0 ? 1 - 0.30 * y * y : 1); return [Math.max(0.12, R * 9), y * (y < 0 ? 11.9 : 9)]; });
    for (let i = 0; i < 9; i++) { const p = t.pos(r() * t.N, (r() - 0.5) * 300, {}), [a, b] = cloth[i % 4]; kit.at(p.px, p.py + 85 + r() * 90, p.pz, r() * 6, () => {
      for (let g = 0; g < 16; g++) kit.sheet(2, 12, (u, j) => { const [R, y] = line[j], q = (g + u / 2) * TAU / 16, puff = 1 + (u === 1 ? 0.035 : 0); return [Math.sin(q) * R * puff, y, Math.cos(q) * R * puff, u, j]; }, PAINT, g % 2 ? a : b);
      kit.box(0, -16.6, 0, 1.9, 1.35, 1.9, WOOD, '#7b5433', { b: 0.15, skip: '' }).box(0, -15.3, 0, 2.05, 0.16, 2.05, PAINT, '#4d3526', { skip: '' }); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) kit.rod([x * 0.85, -15.3, z * 0.85], [x * 1.05, -11.4, z * 1.05], 0.035, 3, PAINT, '#3b2f28'); }, 1.2 + r() * 0.8); }
    const m = add(kit, false, 0); anim.push(tm => { m.position.y = Math.sin(tm * 0.12) * 6; });
  }
  if (id === 'night') { for (const p of sites(5, { gap: 8, far: 60, w: 8, apart: 200, up: [-6, 34] })) village(p, 6, k => H.cabin(k, r), { spread: 30, w: 7 }); copies(k => H.cabin(k, r), beside(12, 6, 32, 6.5)); }
  const tools = { course, t, terrain, group, r, spot, mat, E, anim, beside, sites, copies, scatter, add, wires, claim };
  if (id === 'jungle') templeRuins(tools); if (id === 'dark') fenRuins(tools);
  return { group, update: (tm, camera) => { for (const f of anim) f(tm); if (camera) for (const m of made) m.userData.detail(camera.position); } };
}
