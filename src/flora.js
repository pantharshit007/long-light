import * as THREE from 'three';
import { TAU, lerp, clamp, rng, smooth, merge, paint, canvasTex, box, cyl, gable } from './util.js';
import { atmos } from './atmos.js';
import { instanced, place, propMat } from './road.js';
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
