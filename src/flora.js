import * as THREE from 'three';
import { TAU, lerp, clamp, rng, smooth, merge, paint, canvasTex, box, cyl, gable } from './util.js';
import { atmos } from './atmos.js';
import { instanced, place, propMat } from './road.js';
import { templeRuins, fenRuins } from './ruins.js';
import { buildTree, boulder } from './trees.js';
import { leafAtlas, plantForest, stoneMaterial } from './forest.js';
import { plantGrass, vergeDistance, lookOf } from './grass.js';

/* ---------- what grows where ---------- */
const _v = new THREE.Vector3();
const GREEN = ['#a9b58c', '#dce2a6', '#f0dc98'], FRESH = ['#b4bc92', '#e6e8aa', '#f4e6a0'], OLIVE = ['#b4b4a4', '#dcdcc4', '#d8d0a8'], DEEP = ['#98a68c', '#c8d2a0', '#e0e0a0'], RUST = ['#c8a878', '#f0cc84', '#e09a68'];
const bracts = (tints, count = 60, size = 0.3) => ({ cell: 'bract', count, size, tints });
/* Lists of [model, how many, where, how it looks]. `min` is metres from the tarmac, `spread` how far the belt along the road
   reaches, `road` the share that stands in it rather than anywhere on the map. The order is a wall seen from the car: shrubs, then trees, then forest. */
const verge = (o = {}) => ({ min: 1.3, spread: 15, road: 0.96, bias: 1.9, girth: 0.9, variants: 1, slope: 1.2, ...o }); // the belt right behind the barrier, wide plants a little further back so that they do not hang over it
const CEDAR = { h: 15, bare: 0.32, slim: 0.95, tints: ['#a4b090', '#d4dcb4'] };
const JUNIPER = { cell: 'pine', dense: 1, tints: ['#8e967c', '#b4b894', '#c8c8a0'], leaf: { size: 0.4, gain: 1.5, nodes: 74, lift: 0.5 } };
const MOUNTAIN = [
  ['cherry', 3000, { patch: 2, cut: -0.3, min: 4.6, spread: 46, road: 0.55, slope: 1, size: [0.85, 1.35], gap: 5 }], ['broad', 7500, { min: 7, spread: 110, road: 0.2, size: [0.85, 1.5], slope: 1.15, gap: 4.2 }, { tints: GREEN }], ['broad', 3200, { min: 7, spread: 90, road: 0.22, size: [0.8, 1.3], slope: 1.15, variants: 1, gap: 4 }, { cell: 'maple', h: 2.6, tints: ['#b4b894', '#e4e2a8', '#f0c890'] }],
  ['spruce', 6500, { min: 6.5, spread: 100, road: 0.22, size: [0.75, 1.3], slope: 1.2, variants: 1, gap: 3, patch: 13, cut: -0.12 }, CEDAR],
];
const PLANTS = {
  dawn: [...MOUNTAIN, ['bush', 3400, verge({ size: [0.8, 1.7], range: 260 }), { flower: bracts(['#f29ab8', '#ffd0de', '#ffffff'], 90, 0.2), dense: 1, tints: GREEN }], ['bush', 4200, verge({ spread: 40, bias: 1.7, size: [0.8, 2.1], range: 300 }), { tints: FRESH, dense: 1 }]],
  haku: [...MOUNTAIN, ['bush', 2200, verge({ size: [0.8, 1.7], range: 260 }), { flower: bracts(['#ffffff', '#f4f6ff'], 110, 0.17), dense: 1, tints: GREEN }], ['bush', 3600, verge({ spread: 40, bias: 1.7, size: [0.8, 2.1], range: 300 }), { tints: FRESH, dense: 1 }], ['fern', 2400, verge({ size: [0.7, 1.2], range: 130 })]],
  noon: [
    ['saguaro', 420, { min: 6, slope: 0.35, size: [0.7, 1.2], spread: 80, gap: 6, variants: 1 }], ['bush', 2400, { min: 4, spread: 70, road: 0.65, girth: 0.8, bias: 1.7, patch: 5, cut: -0.1, slope: 1.1, size: [1.2, 3], range: 700, variants: 1, gap: 2 }, JUNIPER],
    ['scrub', 11000, verge({ spread: 60, bias: 2.2, road: 0.85, girth: 0.4, size: [0.9, 2.1], range: 420 }), { tints: ['#b4bcac', '#dfe4cc'] }], ['scrub', 3000, verge({ spread: 40, size: [0.6, 1.3], range: 320 })],
  ],
  sol: [['bush', 1300, { min: 4, spread: 80, road: 0.65, girth: 0.8, bias: 1.7, slope: 1.1, size: [1.1, 2.4], range: 700, variants: 1, gap: 2 }, JUNIPER], ['scrub', 15000, verge({ spread: 80, bias: 2.2, road: 0.8, girth: 0.4, size: [0.9, 2.1], range: 460 }), { tints: ['#b4bcac', '#dfe4cc'] }], ['scrub', 3500, verge({ spread: 40, size: [0.6, 1.3], range: 320 })]],
  dusk: [
    ['cypress', 2800, { patch: 3, cut: -0.02, min: 4.5, size: [0.8, 1.35], spread: 60, road: 0.35, slope: 0.8, variants: 1, gap: 2.2 }], ['pine', 6000, { min: 5.5, spread: 95, road: 0.2, slope: 0.85, size: [0.85, 1.4], gap: 5.5 }], ['broad', 4500, { min: 5, spread: 80, road: 0.28, slope: 0.95, size: [0.45, 0.85], variants: 1, gap: 3.2 }, { h: 2, w: 1.1, tints: OLIVE, wood: '#7a7064' }],
    ['bush', 2600, verge({ size: [0.8, 1.6], range: 280, patch: 7, cut: -0.15 }), { flower: bracts(['#ee6aa4', '#ff9cc8', '#f6c4da'], 90, 0.22), dense: 1, tints: OLIVE }], ['bush', 5000, verge({ spread: 40, bias: 2, size: [0.55, 1.7], range: 320, patch: 17, cut: -0.2 }), { cell: 'pine', tints: ['#b4b494', '#e0dcae', '#fff'], leaf: { size: 0.62, gain: 1.7 } }],
  ],
  keys: [
    ['palm', 3800, { min: 3.4, spread: 50, road: 0.45, slope: 0.7, size: [0.85, 1.35], shore: 1, gap: 3 }, { h: 6.5, more: 4.5, frond: 3.6, nuts: 1 }], ['broad', 7500, { min: 6, spread: 90, road: 0.2, slope: 1.1, size: [0.6, 1.1], variants: 1, gap: 3.6 }, { cell: 'jungle', h: 2.4, w: 1.1, tints: DEEP }],
    ['banana', 1000, verge({ min: 2, spread: 20, size: [0.9, 1.6], range: 240 })], ['bush', 2000, verge({ size: [0.8, 1.7], range: 280 }), { cell: 'jungle', leaf: { size: 0.6 }, flower: bracts(['#f0301c', '#ff4a3a', '#ff5a80'], 46, 0.2), dense: 1 }], ['bush', 4600, verge({ spread: 38, bias: 1.7, size: [0.8, 2.2], range: 320 }), { tints: FRESH, dense: 1 }],
  ],
  night: [['spruce', 17000, { min: 3.6, spread: 120, road: 0.26, bias: 1.8, slope: 1.05, size: [0.55, 1.45], gap: 2.8 }, { snow: 1 }]],
  jungle: [
    ['kapok', 1200, { min: 6.5, spread: 90, road: 0.3, slope: 0.7, size: [0.8, 1.3], gap: 12, variants: 1 }], ['jungle', 16000, { min: 4.5, spread: 80, road: 0.2, slope: 1.2, size: [0.7, 1.45], gap: 3.4 }], ['palm', 2200, { min: 3, spread: 36, road: 0.5, size: [0.75, 1.3], variants: 1, gap: 2.4 }], ['bamboo', 1500, { min: 3.2, spread: 26, road: 0.9, size: [0.75, 1.2], variants: 1, gap: 2.4, patch: 21, cut: -0.05 }],
    ['banana', 3200, verge({ spread: 24, size: [0.8, 1.7], shore: 0.4, low: 1, range: 200 })], ['fern', 5200, verge({ spread: 28, size: [0.8, 2], shore: 0.4, low: 1, range: 170, variants: 2 })], ['bush', 4200, verge({ spread: 34, size: [0.9, 2.6], range: 260 }), { cell: 'jungle', leaf: { size: 0.66 }, dense: 1, tints: DEEP, flower: bracts(['#f0563c', '#ff9a4a'], 14, 0.2) }],
  ],
  dark: [
    ['snag', 2600, { min: 4, spread: 60, road: 0.55, shore: -0.6, size: [0.7, 1.35], gap: 5 }], ['birch', 3400, { min: 4, spread: 60, road: 0.45, patch: 4, cut: -0.1, size: [0.8, 1.35], shore: 0.8, gap: 2.4, variants: 1 }], ['spruce', 6000, { min: 8, spread: 120, road: 0.15, slope: 1, patch: 9, cut: -0.1, size: [0.7, 1.3], variants: 1, gap: 2.8 }],
    ['bush', 4200, verge({ spread: 26, size: [0.7, 1.8], range: 260 }), { tints: RUST, dense: 1 }],
  ],
};
/* How many boulders, their colour, and what lies on top of them. */
const ROCKS = { dawn: [1500, '#7d7a76', '#4a5a2c', 0.55], haku: [1700, '#77797a', '#46602c', 0.65], noon: [4600, '#b5704c', '#c8925e', 0.2], sol: [3000, '#b08a6c', '#c8a878', 0.25], dusk: [4200, '#b8a184', '#a08c54', 0.15], keys: [2300, '#c9c2b0', '#6f8a48', 0.1], night: [900, '#54585f', '#dfe8f4', 0.85], jungle: [1300, '#6d6c5c', '#38541e', 0.75], dark: [1100, '#6c6a64', '#5c5a30', 0.5] };

/** Everything that grows. The group's userData has update(camera), mirror(on), casters() and dispose(). */
export async function buildFlora(course, t, terrain, quality, renderer) {
  const map = await leafAtlas(renderer, quality.mobile ? 1024 : 2048), edge = vergeDistance(t, terrain), r = rng(course.seed * 7 + 1), n = terrain.noise, dens = quality.trees, water = course.water ?? -999, taken = new Map(), id = lookOf(course);
  const free = (x, z, gap) => { const cx = Math.floor(x / 12), cz = Math.floor(z / 12); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const a of taken.get((cx + i) * 4096 + cz + j) || []) if (Math.hypot(a[0] - x, a[1] - z) < Math.min(11.9, (gap + a[2]) / 2)) return false; const k = cx * 4096 + cz; (taken.get(k) || taken.set(k, []).get(k)).push([x, z, gap]); return true; };
  const scatter = (count, o) => {
    const list = [], min = o.min ?? 4; let tries = count * 16; count = Math.round(count * dens);
    while (list.length < count && tries-- > 0) {
      let x, z; if (r() < (o.road ?? 0.6)) { const p = t.pos(r() * t.N, (r() < 0.5 ? -1 : 1) * (t.edge + min + Math.pow(r(), o.bias ?? 1.6) * (o.spread ?? 70)), {}); x = p.px; z = p.pz; } else { x = (r() - 0.5) * 1480; z = (r() - 0.5) * 1480; }
      const s = lerp(...(o.size ?? [0.8, 1.3]), r()), off = edge.at(x, z); if (off < min + s * (o.girth ?? 0) || terrain.roadDist(x, z) < 6 + min) continue; // decks overhead are 6 m from the middle to the edge
      if (edge.roofed(Math.round((z + 780) / 1560 * 420) * 421 + Math.round((x + 780) / 1560 * 420))) continue; // no tree through a gallery roof
      if (terrain.clear.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2])) continue; const y = terrain.at(x, z); if (y < water + (o.shore ?? 1.5) || y > (o.maxY ?? 400)) continue;
      if (terrain.slopeAt(x, z) > (o.slope ?? 0.6)) continue; if (o.patch && n(x * 0.011 + o.patch, z * 0.011) < (o.cut ?? 0)) continue; if (o.gap && !free(x, z, o.gap * s)) continue;
      list.push([x, y - 0.1, z, r() * TAU, s, s * (0.88 + r() * 0.26)]);
    }
    return list;
  };
  const kinds = [], hue = () => { const v = 0.82 + r() * 0.32, h = (r() - 0.5) * 0.18; return [v * (1 + h), v, v * (1 - h * 0.6)]; };
  for (const [kind, count, o, look] of PLANTS[id]) { const list = scatter(count, o), V = o.variants ?? 2; for (let v = 0; v < V; v++) { const items = list.filter((_, i) => i % V === v), tints = items.map(hue); kinds.push({ name: kind, models: buildTree(kind, course.seed * 3 + v * 31 + kinds.length, look), items, tint: i => tints[i], range: o.range, low: o.low }); } }
  const [count, tint, crust, much] = ROCKS[id], stone = stoneMaterial(tint, crust, much); for (const [part, o, seed] of [[0.7, verge({ spread: 26, size: [0.32, 1.5], girth: 0.7, shore: -1, slope: 1.6 }), 3], [0.3, { min: 3, spread: 60, road: 0.6, size: [0.6, 2.4], shore: -2, slope: 1.6 }, 8]])
    kinds.push({ name: 'rock', rock: stone, models: [2, 3, 6].map(d => boulder(n, course.seed + seed, d)), items: scatter(count * part, o).map(a => [a[0], a[1] - a[4] * 0.1, a[2], a[3], a[4], a[5]]), range: 520, low: part > 0.5 });
  const forest = plantForest(renderer, map, kinds, quality), field = plantGrass(map, course, terrain, edge, quality), group = new THREE.Group(); group.add(...forest.children, ...field.children);
  Object.assign(group.userData, { mirror: forest.userData.mirror, casters: forest.userData.casters, update: (camera, dt) => { forest.userData.update(camera, dt); field.userData.update(camera, dt); }, stats: () => ({ ...forest.userData.stats(), grass: field.userData.stats() }), dispose: () => { forest.userData.dispose(); field.userData.dispose(); } });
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
