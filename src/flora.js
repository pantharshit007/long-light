import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TAU, lerp, clamp, rng, smooth, merge, paint, canvasTex, box, cyl, gable } from './util.js';
import { atmos } from './atmos.js';
import { instanced, place, propMat } from './road.js';
import { buildTree } from './trees.js';
import { leafAtlas, plantForest } from './forest.js';
import { plantGrass, vergeDistance } from './grass.js';

/* ---------- what grows where ---------- */
const _v = new THREE.Vector3();
const GREEN = ['#a9b58c', '#dce2a6', '#f0dc98'], FRESH = ['#b4bc92', '#e6e8aa', '#f4e6a0'], OLIVE = ['#b4b4a4', '#dcdcc4', '#d8d0a8'], DEEP = ['#98a68c', '#c8d2a0', '#e0e0a0'], RUST = ['#c8a878', '#f0cc84', '#e09a68'];
const bracts = (tints, count = 60, size = 0.3) => ({ cell: 'bract', count, size, tints });
/* Lists of [model, how many, where, how it looks]. `min` is metres from the tarmac, `spread` how far the belt along the road
   reaches, `road` the share that stands in it rather than anywhere on the map. The order is a wall seen from the car: shrubs, then trees, then forest. */
const PLANTS = {
  dawn: [
    ['cherry', 3400, { patch: 2, cut: -0.3, min: 5, spread: 48, road: 0.5, slope: 1, size: [0.85, 1.35], gap: 5 }], ['broad', 11000, { min: 8, spread: 110, road: 0.2, size: [0.85, 1.6], slope: 1.15, gap: 4.4 }, { tints: GREEN }], ['broad', 4600, { min: 8, spread: 90, road: 0.22, size: [0.8, 1.35], slope: 1.15, variants: 1, gap: 4 }, { cell: 'maple', h: 2.6, tints: ['#b4b894', '#e4e2a8', '#f0c890'] }],
    ['bush', 1500, { min: 1.7, spread: 22, road: 0.95, size: [0.7, 1.5], range: 260, variants: 1 }, { flower: bracts(['#f29ab8', '#ffd0de', '#ffffff'], 90, 0.2), dense: 1 }], ['bush', 2600, { min: 2, spread: 44, road: 0.9, slope: 1.3, size: [0.8, 2.1], range: 300, variants: 1 }, { tints: FRESH, dense: 1 }],
  ],
  noon: [['saguaro', 620, { min: 5, slope: 0.35, size: [0.7, 1.25], spread: 70, gap: 5 }], ['scrub', 3200, { slope: 0.5, min: 1.6, spread: 70, road: 0.75, size: [0.8, 1.9], range: 420 }]],
  dusk: [
    ['cypress', 2800, { patch: 3, cut: -0.02, min: 5, size: [0.8, 1.35], spread: 60, road: 0.35, slope: 0.7, variants: 1, gap: 2.2 }], ['pine', 7000, { min: 6.5, spread: 95, road: 0.2, slope: 0.75, size: [0.85, 1.4], gap: 5 }], ['broad', 4000, { min: 6, spread: 80, road: 0.25, slope: 0.8, size: [0.5, 0.85], variants: 1, gap: 3.2 }, { h: 2, w: 1.1, tints: OLIVE, wood: '#7a7064' }],
    ['bush', 1100, { min: 1.7, spread: 16, road: 1, size: [0.8, 1.7], range: 280, variants: 1, patch: 7, cut: -0.1 }, { flower: bracts(['#e23a94', '#ff7cc0', '#c42a7a']), dense: 1 }], ['bush', 3400, { min: 1.8, spread: 48, road: 0.85, size: [0.7, 1.8], range: 300, variants: 1, slope: 0.8 }, { cell: 'pine', tints: ['#b4b494', '#e0dcae', '#fff'], leaf: { size: 0.62, gain: 1.7 } }],
  ],
  keys: [
    ['palm', 3800, { min: 4, spread: 55, road: 0.42, slope: 0.6, size: [0.85, 1.35], shore: 1, gap: 3 }, { h: 6.5, more: 4.5, frond: 3.6, nuts: 1 }], ['broad', 7500, { min: 7, spread: 90, road: 0.2, slope: 1.1, size: [0.6, 1.1], variants: 1, gap: 3.6 }, { cell: 'jungle', h: 2.4, w: 1.1, tints: DEEP }],
    ['banana', 900, { min: 2, spread: 22, road: 1, size: [0.9, 1.6], variants: 1, range: 240 }], ['bush', 1200, { min: 1.7, spread: 18, road: 1, size: [0.8, 1.7], range: 280, variants: 1 }, { cell: 'jungle', leaf: { size: 0.6 }, flower: bracts(['#f0402c', '#ff8a3a', '#ff5a80'], 46, 0.24), dense: 1 }], ['bush', 2600, { min: 1.8, spread: 40, slope: 1.2, road: 0.85, size: [0.8, 2], range: 300, variants: 1 }, { tints: FRESH, dense: 1 }],
  ],
  night: [['spruce', 17000, { min: 4.5, spread: 130, road: 0.24, slope: 1.05, size: [0.55, 1.45], gap: 2.8 }, true]],
  jungle: [
    ['kapok', 1200, { min: 8, spread: 90, road: 0.3, slope: 0.7, size: [0.8, 1.3], gap: 12, variants: 1 }], ['jungle', 17000, { min: 5, spread: 80, road: 0.2, slope: 1.2, size: [0.7, 1.45], gap: 3.4 }], ['palm', 2600, { min: 3, spread: 36, road: 0.5, size: [0.75, 1.3], variants: 1, gap: 2.4 }],
    ['banana', 2800, { min: 1.5, spread: 24, road: 1, size: [0.8, 1.7], shore: 0.4, low: 1, range: 200, variants: 1 }], ['fern', 3400, { min: 1.3, spread: 28, road: 1, size: [0.8, 1.7], shore: 0.4, low: 1, range: 170, variants: 1 }], ['bush', 2600, { min: 1.7, spread: 36, road: 0.95, size: [0.9, 2.6], range: 260, variants: 1 }, { cell: 'jungle', leaf: { size: 0.66 }, dense: 1, tints: DEEP, flower: bracts(['#f0563c', '#ff9a4a'], 14, 0.2) }],
  ],
  dark: [
    ['birch', 5000, { min: 4, spread: 60, road: 0.4, patch: 4, cut: -0.25, size: [0.8, 1.35], shore: 0.8, gap: 2.4 }], ['snag', 520, { min: 4, spread: 60, road: 0.6, shore: -0.8, maxY: 16, size: [0.8, 1.4], variants: 1 }], ['spruce', 6500, { min: 8, spread: 120, road: 0.15, slope: 1, patch: 9, cut: -0.15, size: [0.7, 1.3], variants: 1, gap: 2.8 }],
    ['bush', 1700, { min: 1.7, spread: 30, road: 0.9, size: [0.7, 1.6], range: 260, variants: 1, slope: 0.8 }, { tints: RUST, dense: 1 }],
  ],
};
const ROCKS = { dawn: [240, { slope: 1.6, shore: -1, size: [0.4, 2] }], noon: [620, { slope: 1.4, size: [0.4, 3] }], dusk: [330, { slope: 1.8, shore: -3, size: [0.5, 2.6] }], night: [260, { slope: 1.6, size: [0.5, 2.4] }], jungle: [240, { slope: 1.8, shore: -2, size: [0.5, 2.6] }], dark: [320, { slope: 1.6, shore: -1, size: [0.4, 2] }] };

/** Everything that grows. The group's userData has update(camera), mirror(on), casters() and dispose(). */
export async function buildFlora(course, t, terrain, quality, renderer) {
  const map = await leafAtlas(renderer, quality.mobile ? 1024 : 2048), verge = vergeDistance(t, terrain), r = rng(course.seed * 7 + 1), n = terrain.noise, dens = quality.trees, water = course.water ?? -999, taken = new Map(), id = course.name === 'Marea Keys' ? 'keys' : course.id;
  const free = (x, z, gap) => { const cx = Math.floor(x / 12), cz = Math.floor(z / 12); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const a of taken.get((cx + i) * 4096 + cz + j) || []) if (Math.hypot(a[0] - x, a[1] - z) < Math.min(11.9, (gap + a[2]) / 2)) return false; const k = cx * 4096 + cz; (taken.get(k) || taken.set(k, []).get(k)).push([x, z, gap]); return true; };
  const scatter = (count, o) => {
    const list = [], min = o.min ?? 4; let tries = count * 16; count = Math.round(count * dens);
    while (list.length < count && tries-- > 0) {
      let x, z; if (r() < (o.road ?? 0.6)) { const p = t.pos(r() * t.N, (r() < 0.5 ? -1 : 1) * (t.edge + min + Math.pow(r(), 1.6) * (o.spread ?? 70)), {}); x = p.px; z = p.pz; } else { x = (r() - 0.5) * 1480; z = (r() - 0.5) * 1480; }
      const s = lerp(...(o.size ?? [0.8, 1.3]), r()), off = verge.at(x, z); if (off < min || terrain.roadDist(x, z) < 6 + min) continue; // decks overhead are 6 m from the middle to the edge
      if (off < 13 && t.gallery[terrain.near[Math.round((z + 780) / 1560 * 420) * 421 + Math.round((x + 780) / 1560 * 420)]] > 0) continue; // no tree through a gallery roof
      if (terrain.clear.some(c => Math.hypot(c[0] - x, c[1] - z) < c[2])) continue; const y = terrain.at(x, z); if (y < water + (o.shore ?? 1.5) || y > (o.maxY ?? 400)) continue;
      if (terrain.slopeAt(x, z) > (o.slope ?? 0.6)) continue; if (o.patch && n(x * 0.011 + o.patch, z * 0.011) < (o.cut ?? 0)) continue; if (o.gap && !free(x, z, o.gap * s)) continue;
      list.push([x, y - 0.1, z, r() * TAU, s, s * (0.88 + r() * 0.26)]);
    }
    return list;
  };
  const kinds = [], hue = () => { const v = 0.82 + r() * 0.32, h = (r() - 0.5) * 0.18; return [v * (1 + h), v, v * (1 - h * 0.6)]; };
  for (const [kind, count, o, look] of PLANTS[id]) { const list = scatter(count, o), V = o.variants ?? 2; for (let v = 0; v < V; v++) { const items = list.filter((_, i) => i % V === v), tints = items.map(hue); kinds.push({ name: kind, models: buildTree(kind, course.seed * 3 + v * 31 + kinds.length, look), items, tint: i => tints[i], range: o.range, low: o.low }); } }
  const stone = detail => { const g = new THREE.IcosahedronGeometry(1, detail), P = g.attributes.position; for (let i = 0; i < P.count; i++) { _v.fromBufferAttribute(P, i); const k = 0.8 + 0.42 * n(_v.x * 1.4 + _v.y, _v.z * 1.4 - _v.y * 0.6) + 0.12 * n(_v.x * 4, _v.z * 4 + _v.y * 3); P.setXYZ(i, _v.x * k * 1.25, _v.y * k * 0.8, _v.z * k); } const w = mergeVertices(g.deleteAttribute('normal').deleteAttribute('uv')); w.computeVertexNormals(); w.computeBoundingBox(); w.computeBoundingSphere(); return w; };
  const [count, o] = ROCKS[course.id]; kinds.push({ name: 'rock', rock: terrain.material, models: [stone(1), stone(1), stone(4)], items: scatter(count, o).map(a => [a[0], a[1] - a[4] * 0.15, a[2], a[3], a[4], a[5]]), range: 420 });
  const forest = plantForest(renderer, map, kinds, quality), field = plantGrass(map, course, terrain, verge, quality), group = new THREE.Group(); group.add(...forest.children, ...field.children);
  Object.assign(group.userData, { mirror: forest.userData.mirror, casters: forest.userData.casters, update: (camera, dt) => { forest.userData.update(camera, dt); field.userData.update(camera, dt); }, stats: () => ({ ...forest.userData.stats(), grass: field.userData.stats() }), dispose: () => { forest.userData.dispose(); field.userData.dispose(); } });
  return group;
}
