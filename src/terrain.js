import * as THREE from 'three';
import { clamp, lerp, smooth, makeNoise } from './util.js';
import { atmos, U } from './atmos.js';

const SIZE = 1560, G = 421, CELL = SIZE / (G - 1), HALF = SIZE / 2, REACH = 150;

/** Heightfield around the road, with hill shadow and ambient occlusion baked per vertex. */
export class Terrain {
  constructor(course, track) {
    this.course = course; this.track = track; this.noise = makeNoise(course.seed);
    const near = this.near = new Int32Array(G * G).fill(-1), dist = this.dist = new Float32Array(G * G).fill(REACH);
    const R = Math.ceil(REACH / CELL);
    for (let s = 0; s < track.N; s += 2) {
      const cx = Math.round((track.x[s] + HALF) / CELL), cz = Math.round((track.z[s] + HALF) / CELL);
      for (let j = Math.max(0, cz - R); j <= Math.min(G - 1, cz + R); j++) for (let i = Math.max(0, cx - R); i <= Math.min(G - 1, cx + R); i++) {
        const d = Math.hypot(i * CELL - HALF - track.x[s], j * CELL - HALF - track.z[s]), q = j * G + i;
        if (d < dist[q]) { dist[q] = d; near[q] = s; }
      }
    }
    const h = this.h = new Float32Array(G * G);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) h[j * G + i] = this.#shape(i * CELL - HALF, j * CELL - HALF, dist[j * G + i], near[j * G + i]);
    // Cut a corridor through hills and keep foliage clear of the upper decks.
    // Preserve the original road distance for placing the bridge supports.
    this.mainDist = track.routes.length ? dist.slice() : dist;
    for (const r of track.routes) if (!r.trail) for (let i = r.lip; i <= r.end; i += 2) {
      const cx = Math.round((r.x[i] + HALF) / CELL), cz = Math.round((r.z[i] + HALF) / CELL);
      for (let z = cz - 10; z <= cz + 10; z++) for (let x = cx - 10; x <= cx + 10; x++) {
        if (x < 0 || z < 0 || x >= G || z >= G) continue;
        const d = Math.hypot(x * CELL - HALF - r.x[i], z * CELL - HALF - r.z[i]), q = z * G + x;
        dist[q] = Math.min(dist[q], d);
        if (this.mainDist[q] < track.edge + 3) continue;
        h[q] = Math.min(h[q], lerp(r.y[i] - 4, h[q], smooth(10, 35, d)));
      }
    }
    for (const r of track.trails) this.#grade(r);
    this.#bake();
  }
  /** Lay the land up to a side road: level under it, sloping back to the hill or the hollow beside it. */
  #grade(r) {
    const { h, dist, mainDist, track } = this, cells = new Map(), R = 9;
    for (let i = r.start; i <= r.end; i++) {
      const cx = Math.round((r.x[i] + HALF) / CELL), cz = Math.round((r.z[i] + HALF) / CELL);
      for (let z = Math.max(0, cz - R); z <= Math.min(G - 1, cz + R); z++) for (let x = Math.max(0, cx - R); x <= Math.min(G - 1, cx + R); x++) { const d = Math.hypot(x * CELL - HALF - r.x[i], z * CELL - HALF - r.z[i]), q = z * G + x, c = cells.get(q); if (!c || d < c[0]) cells.set(q, [d, i, x, z]); }
    }
    for (const [q, [d, i, x, z]] of cells) {
      dist[q] = Math.min(dist[q], d); if (mainDist[q] < track.edge + 3.5) continue;
      const lat = (x * CELL - HALF - r.x[i]) * r.rx[i] + (z * CELL - HALF - r.z[i]) * r.rz[i], y = r.y[i] + clamp(lat, -r.edge - 3, r.edge + 3) * r.slope[i] - 0.5;
      h[q] = lerp(y, h[q], smooth(r.edge + 3.4, r.edge + (h[q] > y ? 20 : 27), d));
    }
  }
  #shape(x, z, d, s) {
    const c = this.course, t = this.track;
    if (s < 0) return c.height(x, z, REACH, 30, this.noise);
    const lat = (x - t.x[s]) * t.rx[s] + (z - t.z[s]) * t.rz[s], e = t.edge;
    const ry = t.y[s] + clamp(lat, -e - 3, e + 3) * t.slope[s];
    const nat = c.height(x, z, d, ry, this.noise), br = t.bridgeSoft[s];
    const cut = nat > ry ? 26 : 44; // steeper where the hill was cut, gentler where it was filled
    const land = lerp(ry - 0.5, nat, smooth(e + 3.5, e + cut, d));
    if (br > 0) return Math.min(lerp(land, nat, smooth(0.05, 0.6, br)), lerp(land, ry - 2.5, br));
    return land;
  }
  at(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, G - 1.001), fz = clamp((z + HALF) / CELL, 0, G - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, q = j * G + i, h = this.h;
    return lerp(lerp(h[q], h[q + 1], u), lerp(h[q + G], h[q + G + 1], u), v);
  }
  mainRoadDist(x, z) { return this.roadDist(x, z, this.mainDist); }
  roadDist(x, z, distances = this.dist) { const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL); return i < 0 || j < 0 || i >= G || j >= G ? REACH : distances[j * G + i]; }
  slopeAt(x, z) { return Math.hypot(this.at(x + 2, z) - this.at(x - 2, z), this.at(x, z + 2) - this.at(x, z - 2)) / 4; }
  #bake() {
    const h = this.h, sun = U.uSunDir.value, out = new Uint8Array(G * G * 4), l = Math.hypot(sun.x, sun.z), dx = sun.x / l, dz = sun.z / l, rise = sun.y / l;
    const get = (x, z) => { const i = clamp(Math.round(x), 0, G - 1), j = clamp(Math.round(z), 0, G - 1); return h[j * G + i]; };
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      const q = j * G + i, y = h[q] + 1.2; let vis = 1;
      for (let s = 2, st = 1.5; s < 130; s += st, st *= 1.07) {
        const x = i + dx * s, z = j + dz * s; if (x < 0 || z < 0 || x > G - 1 || z > G - 1) break;
        const ray = y + rise * s * CELL - get(x, z); vis = Math.min(vis, 0.5 + ray / (s * CELL * 0.055)); if (vis <= 0) break;
      }
      let occ = 0;
      for (let a = 0; a < 8; a++) for (const r of [3, 8]) { const c = Math.cos(a * 0.785), s = Math.sin(a * 0.785); occ += clamp((get(i + c * r, j + s * r) - h[q]) / (r * CELL)) / 16; }
      out[q * 4] = 255 * smooth(0, 1, clamp(vis)); out[q * 4 + 1] = 255 * clamp(1 - occ * 1.25); out[q * 4 + 3] = 255;
    }
    const t = this.bakeTex = new THREE.DataTexture(out, G, G, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    const half = new Uint16Array(G * G); for (let i = 0; i < G * G; i++) half[i] = THREE.DataUtils.toHalfFloat(h[i]);
    const ht = this.heightTex = new THREE.DataTexture(half, G, G, THREE.RedFormat, THREE.HalfFloatType); ht.magFilter = ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
    U.tBake.value = t; U.uBakeP.value.set(-HALF - CELL / 2, -HALF - CELL / 2, 1 / (SIZE + CELL));
  }
  meshes(mobile = false) {
    const group = new THREE.Group(), h = this.h, mat = this.material = groundMaterial(this.course), C = 7, n = (G - 1) / C;
    const nrm = (i, j) => { const a = h[j * G + Math.max(0, i - 1)], b = h[j * G + Math.min(G - 1, i + 1)], c = h[Math.max(0, j - 1) * G + i], d = h[Math.min(G - 1, j + 1) * G + i]; const x = (a - b) / (2 * CELL), z = (c - d) / (2 * CELL), l = Math.hypot(x, 1, z); return [x / l, 1 / l, z / l]; };
    const idx = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; if ((i + j) & 1) idx.push(a, c, b, b, c, d); else idx.push(a, c, d, a, d, b); }
    for (let cj = 0; cj < C; cj++) for (let ci = 0; ci < C; ci++) {
      const P = [], N = [];
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const gi = ci * n + i, gj = cj * n + j; P.push(gi * CELL - HALF, h[gj * G + gi], gj * CELL - HALF); N.push(...nrm(gi, gj)); }
      const indices = mobile ? hillIndices(idx, n, ci, cj, this.dist) : idx;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setIndex(indices); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
    }
    // the far country: same land function, coarse grid, with a hole where the detailed part sits
    const FS = 5200, F = 131, fc = FS / (F - 1), P = [], I = [];
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
      const x = i * fc - FS / 2, z = j * fc - FS / 2, inside = Math.abs(x) < HALF && Math.abs(z) < HALF;
      P.push(x, inside ? this.at(x, z) - 5 : this.course.height(x, z, REACH, 30, this.noise) - 1.2, z);
    }
    const deep = HALF - fc * 1.2;
    for (let j = 0; j < F - 1; j++) for (let i = 0; i < F - 1; i++) {
      const x0 = i * fc - FS / 2, z0 = j * fc - FS / 2; if (x0 > -deep && x0 + fc < deep && z0 > -deep && z0 + fc < deep) continue;
      const a = j * F + i, b = a + 1, c = a + F, d = c + 1; I.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    const far = new THREE.Mesh(g, mat); far.frustumCulled = false; group.add(far);
    return group;
  }
}

export const GROUND_FN = c => `vec3 groundCol(vec3 p, vec3 n, out float rough){ ${c.ground} return c; }`;
export const BUMP = `
vec3 bump(vec3 n, vec3 p, float amp){
  vec2 q = n.y > .7 ? p.xz : vec2(p.x + p.z, p.y*1.4); float e = .012;
  float a = nz(q*.055).r + nz(q*.31).g*.42, b = nz((q*.055) + vec2(e, 0.)).r + nz((q*.31) + vec2(e*2., 0.)).g*.42, c = nz((q*.055) + vec2(0., e)).r + nz((q*.31) + vec2(0., e*2.)).g*.42;
  return normalize(n + vec3(a - b, 0., a - c)*amp);
}`;
function groundMaterial(c) {
  return atmos(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.35 }), {
    vPars: 'varying vec3 vN0;', vMain: `vN0 = normal;\n#ifdef USE_INSTANCING\nvN0 = normalize(mat3(instanceMatrix)*normal);\n#endif`,
    fPars: 'varying vec3 vN0;' + GROUND_FN(c) + BUMP,
    fColor: 'float gRough; vec3 gN = normalize(vN0); diffuseColor.rgb = groundCol(vWPos, gN, gRough);',
    fRough: `float gd = length(vWPos - cameraPosition); vec4 gr = grain(vWPos, gN, .31), gs = grain(vWPos, gN, .067); float gk = smoothstep(150., 12., gd);
      diffuseColor.rgb *= mix(1., .72 + .38*gr.a, gk*.8)*mix(1., .88 + .16*gs.a, smoothstep(300., 40., gd));
      roughnessFactor = clamp(gRough + (gr.b*.6 + gs.b*.4 - .56)*.7, .3, 1.); if (uWet > 0.) roughnessFactor *= mix(1., .5, uWet*gN.y*.6);`,
    fNormal: 'normal = normalize((viewMatrix*vec4(bump(gN, vWPos, 2.2*(1. - smoothstep(80., 420., length(vWPos - cameraPosition)))) + (abs(gN.y) > .7 ? vec3(gr.r - .5, 0., gr.g - .5) : vec3(0., gr.g - .5, 0.))*.9*gk, 0.)).xyz);',
  });
}

// Keep the exact road cut and all shared boundary vertices. Farther from
// the route each 4x4 patch needs just a centre and its original perimeter.
function hillIndices(full, n, ci, cj, distance) {
  const out = [], stride = n + 1;
  for (let j = 0; j < n; j += 4) for (let i = 0; i < n; i += 4) {
    const centre = (cj * n + j + 2) * G + ci * n + i + 2;
    if (distance[centre] < 95) {
      for (let k = 0; k < 4; k++) {
        const first = ((j + k) * n + i) * 6;
        for (let a = first; a < first + 24; a++) out.push(full[a]);
      }
      continue;
    }
    const middle = (j + 2) * stride + i + 2;
    let v = j * stride + i;
    for (const step of [stride, 1, -stride, -1]) {
      for (let k = 0; k < 4; k++) { out.push(middle, v, v + step); v += step; }
    }
  }
  return out;
}
