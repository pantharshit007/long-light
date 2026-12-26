import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { TAU, clamp, lerp, rng, smooth } from './util.js';
import { U, PARS } from './atmos.js';
import { GROUND_FN } from './terrain.js';
import { leafLight } from './forest.js';
import { CELL } from './trees.js';

/* Grass around the camera. The ground is tiled with 4 m squares of ready-made blades; only squares near and in front of
   the camera are drawn. The vertex shader stands each blade on the land, thins the blades out with distance (the ones
   that stay get wider) and takes the colour of the root from the ground, so the field melts into the hill behind it. */

const TILE = 4, REACH = 66, NEAR = 15, MID = 34;
const COUNT = 900, thin = d => Math.min(1, Math.pow(10 / Math.max(d, 1), 1.5)); // how many of a square's blades are left at a distance

/* Per road: colours at the tip, height in metres, how dense, how far the root takes the ground's colour, and what flowers. */
const FIELD = {
  dawn: { tip: ['#6f8a3c', '#a9b45c'], tall: 0.52, dense: 1, heads: 0.25, head: '#d9c9a0', flowers: 0.5, petals: ['#ffffff', '#f6b6d2', '#c98ae0'] },
  haku: { tip: ['#4f8a3e', '#94b458'], tall: 0.55, dense: 1, heads: 0.2, head: '#cfcf9a', flowers: 0.5, petals: ['#ffffff', '#fff2a0', '#a8a4f0'] },
  dusk: { tip: ['#b09c54', '#e2c684'], tall: 0.78, dense: 0.95, heads: 0.75, head: '#ecd49a', flowers: 0.3, petals: ['#e2341c', '#f0532a', '#ffe9d0'] },
  keys: { tip: ['#5c9a40', '#a8bf5c'], tall: 0.42, dense: 0.95, heads: 0.25, head: '#dccf98', flowers: 0.35, petals: ['#ffd23a', '#ff8a3a', '#ffffff'] },
  noon: { tip: ['#b8a064', '#e2cf98'], tall: 0.46, dense: 0.6, clump: 0.5, heads: 0.3, head: '#ead09a', flowers: 0.12, petals: ['#ffcf3a', '#ffe27a', '#e07ab0'] },
  sol: { tip: ['#b8a468', '#e2d2a0'], tall: 0.42, dense: 0.5, clump: 0.52, heads: 0.3, head: '#ead09a', flowers: 0.08, petals: ['#ffcf3a', '#ffe27a', '#e07ab0'] },
  night: { tip: ['#8a7a5c', '#a8977a'], tall: 0.42, dense: 0.05, clump: 0.7, heads: 0.22, head: '#b8a684', flowers: 0, petals: ['#ffffff'] },
  jungle: { tip: ['#3f7a2c', '#86ad42'], tall: 0.72, dense: 1, wide: 1.7, heads: 0.12, head: '#c4c08a', flowers: 0.16, petals: ['#ff6a3a', '#ffd84a', '#ffffff'] },
  dark: { tip: ['#7f8a48', '#cdbd88'], tall: 0.75, dense: 0.85, heads: 0.6, head: '#d8c8a0', flowers: 0.05, petals: ['#e8e4f0'], reeds: 1.9 },
};
/** Roads that share scenery still have their own plants. */
export const lookOf = c => ({ 'Haku Sound': 'haku', 'Marea Keys': 'keys', 'Sol Basin': 'sol' })[c.name] || c.id;

/** Metres from the nearest tarmac or dirt road, for each point of the height grid. Negative on the road. */
export function vergeDistance(track, terrain) {
  const { near, dist } = terrain, G = Math.sqrt(near.length), S = 1560, c = S / (G - 1), H = S / 2, out = new Float32Array(near.length);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const q = j * G + i, s = near[q]; if (s < 0) { out[q] = 150; continue; } // to the line through the nearest samples, not to a sample
    const x = i * c - H - track.x[s], z = j * c - H - track.z[s], a = x * track.tx[s] + z * track.tz[s], b = x * track.rx[s] + z * track.rz[s]; out[q] = Math.hypot(Math.max(0, Math.abs(a) - track.ds * 2), b) - track.edge; }
  for (const r of track.trails) for (let i = r.start; i <= r.end; i++) { const e = r.edgeAt(i), R = 9, cx = Math.round((r.x[i] + H) / c), cz = Math.round((r.z[i] + H) / c); for (let z = Math.max(0, cz - R); z <= Math.min(G - 1, cz + R); z++) for (let x = Math.max(0, cx - R); x <= Math.min(G - 1, cx + R); x++) { const q = z * G + x; out[q] = Math.min(out[q], Math.hypot(x * c - H - r.x[i], z * c - H - r.z[i]) - e); } }
  const at = (x, z) => { const fx = clamp((x + H) / c, 0, G - 1.001), fz = clamp((z + H) / c, 0, G - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, q = j * G + i; return lerp(lerp(out[q], out[q + 1], u), lerp(out[q + G], out[q + G + 1], u), v); };
  return { at, data: out, G, S, cell: c };
}

/** What grows where: metres from the road (r), how thick (g), how tall (b). */
function fieldMask(course, terrain, verge, F) {
  const { G, cell, S } = verge, d = new Uint8Array(G * G * 4), n = terrain.noise, h = terrain.h, water = course.water ?? -999, full = new Uint8Array(Math.ceil(S / TILE) ** 2), T = Math.ceil(S / TILE);
  const shut = new Uint8Array(G * G); for (const [cx, cz, R] of terrain.clear || []) { const r = R * 0.8, i0 = Math.max(0, Math.floor((cx - r + S / 2) / cell)), i1 = Math.min(G - 1, Math.ceil((cx + r + S / 2) / cell)), j0 = Math.max(0, Math.floor((cz - r + S / 2) / cell)), j1 = Math.min(G - 1, Math.ceil((cz + r + S / 2) / cell)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(i * cell - S / 2 - cx, j * cell - S / 2 - cz) < r) shut[j * G + i] = 1; }
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const q = j * G + i, x = i * cell - S / 2, z = j * cell - S / 2, y = h[q], v = verge.data[q]; let k = 0, tall = F.tall; if (v > 96) continue; // the camera hardly ever gets that far from a road
    const sl = Math.hypot(h[j * G + Math.min(G - 1, i + 1)] - h[j * G + Math.max(0, i - 1)], h[Math.min(G - 1, j + 1) * G + i] - h[Math.max(0, j - 1) * G + i]) / (2 * cell);
    k = smooth(0.95, 0.6, sl) * smooth(water + 0.5, water + 1.6, y); const m = n(x * 0.021 + 5, z * 0.021); tall *= 0.85 + 0.4 * m + 0.35 * smooth(9, 2, v);
    if (F.reeds) { const wet = Math.max(smooth(3.4, 1.2, y - water) * smooth(-0.9, -0.2, y - water), smooth(1.8, 3, v) * smooth(16, 9, v) * smooth(-0.05, 0.25, n(x * 0.012 + 40, z * 0.012))); if (wet > 0) { k = Math.max(k, wet * smooth(-0.25, 0.2, n(x * 0.03, z * 0.03 + 9))); tall = lerp(tall, F.reeds, wet); } }
    if (shut[q]) k = 0; d[q * 4] = 255 * clamp(v / 25.5); d[q * 4 + 1] = 255 * clamp(k); d[q * 4 + 2] = 255 * clamp(tall / 2.5); d[q * 4 + 3] = 255;
    if (k > 0.02 && v > -2.5) { const a = Math.floor((x + S / 2) / TILE), b = Math.floor((z + S / 2) / TILE); for (let o = -1; o <= 1; o++) for (let p = -1; p <= 1; p++) if (a + o >= 0 && b + p >= 0 && a + o < T && b + p < T) full[(b + p) * T + a + o] = 1; }
  }
  const t = new THREE.DataTexture(d, G, G, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return { tex: t, full, T };
}
/** The colour of the bare ground seen from above, so that roots can match it with one lookup. */
function groundPicture(renderer, course, terrain, size) {
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), old = renderer.getRenderTarget();
  const q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { ...U, tHeight: { value: terrain.heightTex } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `varying vec2 vUv; uniform sampler2D tHeight; ${PARS} ${GROUND_FN(course)}
      void main(){ vec2 e = vec2(1./421., 0.); float s = 3.714*2.; vec3 p = vec3(vUv.x/uBakeP.z + uBakeP.x, texture2D(tHeight, vUv).r, vUv.y/uBakeP.z + uBakeP.y);
        vec3 n = normalize(vec3(texture2D(tHeight, vUv - e.xy).r - texture2D(tHeight, vUv + e.xy).r, s, texture2D(tHeight, vUv - e.yx).r - texture2D(tHeight, vUv + e.yx).r)); float r; gl_FragColor = vec4(sqrt(clamp(groundCol(p, n, r)*.92, 0., 1.)), 1.); }` }));
  renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(old); q.material.dispose(); q.dispose(); return rt;
}

const LAND = `uniform highp sampler2D tHeight; uniform sampler2D tField, tGround;
  // the same two triangles per grid square that the land is made of, so roots neither float nor sink
  float landAt(vec2 xz){ vec2 g = clamp((xz + 780.)/3.7142857, vec2(0.), vec2(419.999)); ivec2 c = ivec2(g); vec2 f = g - vec2(c);
    float a = texelFetch(tHeight, c, 0).r, b = texelFetch(tHeight, c + ivec2(1, 0), 0).r, d = texelFetch(tHeight, c + ivec2(0, 1), 0).r, e = texelFetch(tHeight, c + ivec2(1, 1), 0).r;
    if (((c.x + c.y) & 1) == 1) return f.x + f.y < 1. ? a + (b - a)*f.x + (d - a)*f.y : e + (d - e)*(1. - f.x) + (b - e)*(1. - f.y);
    return f.x > f.y ? a + (b - a)*f.x + (e - b)*f.y : a + (d - a)*f.y + (e - d)*f.x; }
  vec2 onMap(vec2 xz){ return (xz - uBakeP.xy)*uBakeP.z; }
  float h1(vec2 p){ p = fract(p*vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x); }
  vec2 gust(vec2 xz){ float g = textureLod(tNoise, xz*.011 - uTime*vec2(.055, .021), 1.).r; float q = textureLod(tNoise, xz*.05 - uTime*vec2(.16, .07), 1.).g; return vec2(.9, .36)*(.10 + 1.15*smoothstep(.42, .72, g) + .5*(q - .5)); }`;

export function plantGrass(renderer, map, course, terrain, verge, quality) {
  const F = FIELD[lookOf(course)], group = new THREE.Group(), r = rng(77), { tex, full, T } = fieldMask(course, terrain, verge, F), ground = groundPicture(renderer, course, terrain, quality.mobile ? 1024 : 2048), scale = (quality.mobile ? 0.45 : quality.trees < 0.8 ? 0.55 : 1) * F.dense, // sparse roads carry smaller squares, not hidden blades
    reach = quality.mobile ? 0.75 : 1, S = verge.S, C = c => new THREE.Color(c);
  const uniforms = { tHeight: { value: terrain.heightTex }, tField: { value: tex }, tGround: { value: ground.texture }, uTip: { value: F.tip.map(C) }, uPatch: { value: new THREE.Vector4(F.clump || 0, F.wide || 1, REACH * reach, scale) } };
  // One square: blades stand in tufts, and any first part of the list is spread evenly over the square.
  const tufts = Array.from({ length: 90 }, () => [r() * TILE, r() * TILE, r()]), blades = Array.from({ length: COUNT }, (_, i) => { const t = tufts[(i * 37) % 90], a = r() * TAU, d = Math.sqrt(r()) * 0.26; return [t[0] + Math.cos(a) * d, t[1] + Math.sin(a) * d, i / COUNT / scale, r()]; });
  const field = (count, joints) => { // `joints` rows of two vertices below the tip
    const P = [], B = [], I = []; for (let i = 0; i < count; i++) { const b = blades[i], v0 = P.length / 3; for (let j = 0; j < joints; j++) for (const s of [-1, 1]) { P.push(s, j / joints, 0); B.push(...b); } P.push(0, 1, 0); B.push(...b); for (let j = 0; j < joints - 1; j++) { const a = v0 + j * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } const a = v0 + (joints - 1) * 2; I.push(a, a + 1, a + 2); }
    return tileable(P, B, I);
  };
  const tileable = (P, B, I, uv) => { const g = new THREE.InstancedBufferGeometry(), n = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('blade', new THREE.Float32BufferAttribute(B, 4)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); const a = new THREE.InstancedBufferAttribute(new Float32Array(1400 * 2), 2); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('square', a); g.instanceCount = 0; return g; };
  const mat = leafLight(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
    key: 'grass', flatNormal: true, uniforms,
    vPars: `attribute vec4 blade; attribute vec2 square; varying vec3 vBlade; varying float vUp; uniform sampler2D tNoise; uniform vec3 uBakeP, uTip[2]; uniform vec4 uPatch; ${LAND}`,
    vNormal: `float bt = position.y; vec2 bl = blade.xy; float turn = floor(h1(square + 7.)*4.); bl = turn < 1. ? bl : turn < 2. ? vec2(4. - bl.y, bl.x) : turn < 3. ? 4. - bl : vec2(bl.y, 4. - bl.x);
      vec2 at = square + bl; vec3 fd = texture2D(tField, onMap(at)).rgb; float off = fd.r*25.5, bh = h1(at*13.7 + blade.w), bq = h1(at*5.1 + 3.), ang = bh*6.2832; vec3 side = vec3(cos(ang), 0., sin(ang));
      float land = landAt(at), away = distance(uEye, vec3(at.x, land, at.y)); vec4 np = textureLod(tNoise, at*.043, 1.), nb = textureLod(tNoise, at*.012, 0.);
      float left = min(1., pow(10./max(away, 1.), 1.5)), stay = smoothstep(blade.z - .02, blade.z + .10*left, left);
      float thick = fd.g*smoothstep(uPatch.x - .12, uPatch.x + .06, np.r + .12*(bq - .5) + step(uPatch.x, .001)); stay *= step(bq, thick)*smoothstep(.55, 1.1, off)*(1. - smoothstep(uPatch.z*.72, uPatch.z, away));
      float tall = fd.b*2.5*(.55 + .75*bh)*(.62 + .76*np.a)*mix(.55, 1., smoothstep(.6, 2.2, off))*stay;
      objectNormal = normalize(vec3(side.z*.55, 1., -side.x*.55) + vec3(0., 0., .001));`,
    vMain: `float wide = (.0065 + .0045*blade.w)*uPatch.y*max(1., pow(away/9., .92))*(1. + .5*step(1.2, tall)); vec2 wind = gust(at); float bend = .22 + .5*blade.w; vec2 over = (vec2(side.z, -side.x)*bend + wind*.62)*tall;
      vec3 tipCol = mix(uTip[0], uTip[1], clamp(np.g*1.3 - .25 + (bq - .5)*.7, 0., 1.)); vec3 root = texture2D(tGround, onMap(at)).rgb; root *= root;
      vBlade = mix(root*mix(1., .62, smoothstep(.1, .5, tall)*smoothstep(50., 12., away)), tipCol*(.75 + .4*bq), smoothstep(0., .85, bt)*smoothstep(uPatch.z, uPatch.z*.3, away)*.8 + .2*bt); vUp = bt;
      transformed = vec3(at.x, land - .04, at.y) + side*position.x*wide*(1. - bt*.6)*step(.001, tall) + vec3(over.x*bt*bt, tall*(bt - .22*bt*bt*dot(over, over)/max(tall*tall, .01)), over.y*bt*bt);
      if (tall < .02) transformed = vec3(at.x, -9999., at.y);`,
    fPars: 'varying vec3 vBlade; varying float vUp;', map: 'diffuseColor.rgb = vBlade; leafThin = .25 + .6*vUp;',
  });
  const lods = [field(COUNT * scale | 0, 3), field(COUNT * scale * thin(NEAR) * 1.12 | 0, 2), field(COUNT * scale * thin(MID) * 1.12 | 0, 1)];
  /* Seed heads and flowers: textured cards standing among the blades near the camera. */
  const HEADS = quality.mobile ? 16 : 34, P = [], B = [], I = [], V = [];
  for (let i = 0; i < HEADS; i++) for (const cross of [0, 1]) { const b = [r() * TILE, r() * TILE, i / HEADS, r()], v0 = P.length / 3; if (cross) b.splice(0, 4, ...B.slice(-4)); for (const [x, y] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { P.push(x, y, cross); B.push(...b); V.push(x * 0.5 + 0.5, y); } I.push(v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3); }
  const heads = tileable(P, B, I, V), box = c => `vec4(${CELL[c].map(v => v.toFixed(5)).join(', ')})`;
  const headMat = leafLight(new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, alphaTest: 0.4 }), {
    key: 'heads', flatNormal: true, uniforms: { ...uniforms, uHead: { value: C(F.head) }, uPetal: { value: [0, 1, 2].map(i => C(F.petals[i % F.petals.length])) }, uShare: { value: new THREE.Vector2(F.heads, F.flowers) } },
    vPars: `attribute vec4 blade; attribute vec2 square; varying vec3 vBlade; varying float vStem; uniform sampler2D tNoise; uniform vec3 uBakeP, uHead, uPetal[3]; uniform vec4 uPatch; uniform vec2 uShare; ${LAND}`,
    vNormal: `vec2 at = square + fract(blade.xy*.25 + vec2(h1(square), h1(square + 9.)))*4.; vec3 fd = texture2D(tField, onMap(at)).rgb; float off = fd.r*25.5, bq = h1(at*3.1), bh = h1(at*7.7 + 2.), land = landAt(at), away = distance(uEye, vec3(at.x, land, at.y));
      float spot = textureLod(tNoise, at*.017 + .4, 0.).a, kind = bq < uShare.x ? 0. : smoothstep(.46, .62, spot)*uShare.y > fract(bq*17.3) ? 1. : 2.;
      float stay = (kind < 1.5 ? 1. : 0.)*step(bh, max(fd.g, uShare.x*step(fd.g, .1)*fd.g*4.))*smoothstep(.8, 1.4, off)*(1. - smoothstep(24., 38., away)); float tall = fd.b*2.5; objectNormal = vec3(0., 1., 0.);`,
    vMain: `float ang = bh*6.2832 + position.z*1.5708; vec2 wind = gust(at); vec3 side = vec3(cos(ang), 0., sin(ang)); vStem = position.y; int pk = int(floor(fract(spot*9.)*2.99));
      if (kind < .5) { float H = tall*(1.15 + .5*bh)*stay; vBlade = uHead*1.6*(.8 + .4*fract(bq*31.)); vMapUv = ${box('head')}.xy + uv*${box('head')}.zw; transformed = vec3(at.x, land - .05, at.y) + side*position.x*H*.125 + vec3(wind.x*H*.8*position.y*position.y, H*position.y, wind.y*H*.8*position.y*position.y); }
      else { float R = (.032 + .022*bh)*(1. + away*.03)*stay, H = tall*(.75 + .35*fract(bq*13.)); vec3 nU = normalize(vec3(wind.x*.8 + side.x*.7, 1., wind.y*.8 + side.z*.7)), sA = normalize(cross(nU, vec3(0., .2, 1.))), sB = cross(sA, nU); vBlade = uPetal[pk]*1.1;
        vMapUv = pk == 0 ? ${box('daisy')}.xy + uv*${box('daisy')}.zw : ${box('poppy')}.xy + uv*${box('poppy')}.zw; vec3 c = vec3(at.x + wind.x*H*.5, land + H*.86, at.y + wind.y*H*.5);
        transformed = position.z < .5 ? c + (sA*position.x + sB*(position.y*2. - 1.))*R : c + nU*(position.y*2. - 1.)*R*.5 + sA*position.x*R; if (position.z > .5) stay = 0.; } if (stay < .02) transformed = vec3(0., -9999., 0.);`,
    fPars: 'varying vec3 vBlade; varying float vStem;', map: 'vec4 lt = texture2D(map, vMapUv); lt.rgb *= lt.rgb*vBlade; vec2 tq = vMapUv*2048.; lt.a *= 1. + max(0., .5*log2(max(max(dot(dFdx(tq), dFdx(tq)), dot(dFdy(tq), dFdy(tq))), 1e-6)))*.3; diffuseColor *= lt; leafThin = .8;',
  });
  const meshes = [...lods.map(g => new THREE.Mesh(g, mat)), new THREE.Mesh(heads, headMat)]; for (const m of meshes) { m.frustumCulled = false; m.receiveShadow = true; m.userData.grass = true; m.visible = false; group.add(m); }
  const frustum = new THREE.Frustum(), M = new THREE.Matrix4(), ball = new THREE.Sphere(), last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Quaternion(), far = REACH * reach, spots = []; let fov = 0;
  group.userData.update = camera => {
    const p = camera.position; if (last.distanceToSquared(p) < 2.2 && look.angleTo(camera.quaternion) < 0.03 && Math.abs(fov - camera.fov) < 1) return; last.copy(p); look.copy(camera.quaternion); fov = camera.fov;
    M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(M); spots.length = 0; const n = Math.ceil(far / TILE), cx = Math.floor((p.x + S / 2) / TILE), cz = Math.floor((p.z + S / 2) / TILE);
    for (let j = Math.max(0, cz - n); j <= Math.min(T - 1, cz + n); j++) for (let i = Math.max(0, cx - n); i <= Math.min(T - 1, cx + n); i++) {
      if (!full[j * T + i]) continue; const x = i * TILE - S / 2, z = j * TILE - S / 2, flat = Math.hypot(x + 2 - p.x, z + 2 - p.z); if (flat > far + 3) continue; const y = terrain.at(x + 2, z + 2), d = Math.hypot(flat, y - p.y) - 3.4; if (d > far) continue;
      ball.center.set(x + 2, y + 0.6, z + 2); ball.radius = 4.6 + flat * 0.045; let seen = true; for (let k = 0; k < 4 && seen; k++) seen = frustum.planes[k].distanceToPoint(ball.center) > -ball.radius; if (seen) spots.push([d, x, z]);
    }
    spots.sort((a, b) => a[0] - b[0]); const count = [0, 0, 0, 0], put = (k, s) => { const a = lodsAll[k].attributes.square.array; if (count[k] < 1400) { a[count[k] * 2] = s[1]; a[count[k]++ * 2 + 1] = s[2]; } };
    for (const s of spots) { put(s[0] < NEAR ? 0 : s[0] < MID ? 1 : 2, s); if (s[0] < 38) put(3, s); }
    lodsAll.forEach((g, k) => { const a = g.attributes.square; a.clearUpdateRanges(); a.addUpdateRange(0, count[k] * 2); a.needsUpdate = count[k] > 0; g.instanceCount = count[k]; meshes[k].visible = count[k] > 0; });
  };
  const lodsAll = [...lods, heads]; group.userData.dispose = () => { tex.dispose(); ground.dispose(); }; group.userData.stats = () => lodsAll.reduce((a, g) => a + g.instanceCount * g.index.count / 3, 0) | 0;
  return group;
}
