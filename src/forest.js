import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { atmos, U } from './atmos.js';
import colour from './art/leaves.webp';
import cutout from './art/leaves-a.webp';

/* Every tree, shrub and rock on the map in one system. The land is cut into 40 m cells. A few times a second the cells
   in front of the camera are sorted from near to far and each plant in them is handed to one of three pictures of
   itself: the full model, a middle one, or an impostor, which is a photograph of the full model taken at load time from
   eight sides. Neighbouring pictures overlap for a few metres and trade pixels, so nothing pops. */

const CELL = 40, VIEWS = 8, NEAR = 60, STONES = 230; // a boulder one metre high is gone at this distance
const eye = { value: new THREE.Vector3() }, everything = { value: 0 };
// The pattern moves on every frame, so the temporal filter turns it into a real blend. Standing still it would show as a screen door.
const DITHER = 'float dith(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715))) + uFrame); }';

/* ---------- the leaf atlas ---------- */
const picture = url => new Promise((ok, no) => new THREE.TextureLoader().load(url, ok, undefined, no));
/** Colour and cut-out arrive as two small pictures. Join them into one texture on the GPU, stored as square roots so dark greens keep their steps. */
export async function leafAtlas(renderer, size = 2048) {
  const [a, b] = await Promise.all([picture(colour), picture(cutout)]); for (const t of [a, b]) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
  a.colorSpace = b.colorSpace = THREE.NoColorSpace;
  const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const q = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { a: { value: a }, b: { value: b } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D a, b; void main(){ vec3 c = texture2D(a, vUv).rgb; c = mix(c/12.92, pow((c + .055)/1.055, vec3(2.4)), step(.04045, c)); gl_FragColor = vec4(sqrt(c), smoothstep(.12, .88, texture2D(b, vUv).r)); }' }));
  draw(renderer, rt, () => q.render(renderer)); q.material.dispose(); q.dispose(); a.dispose(); b.dispose(); rt.texture.userData.target = rt; return rt.texture;
}
function draw(r, rt, fn) { const old = r.getRenderTarget(), auto = r.autoClear, alpha = r.getClearAlpha(), xr = r.shadowMap.autoUpdate; r.setClearAlpha(0); r.shadowMap.autoUpdate = false; r.setRenderTarget(rt); fn(); r.setRenderTarget(old); r.autoClear = auto; r.setClearAlpha(alpha); r.shadowMap.autoUpdate = xr; }

/* ---------- light on leaves ---------- */
// Leaves are thin: they wrap light around the crown and glow in their own colour when the sun stands behind them.
const LAMBERT = `varying vec3 vViewPosition; float leafThin = 0.;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight){
  float nl = dot(geometryNormal, directLight.direction), wrap = .38*leafThin, front = max(0., nl + wrap)/((1. + wrap)*(1. + wrap));
  float toSun = max(dot(-geometryViewDir, directLight.direction), 0.), s2 = toSun*toSun; vec3 c = material.diffuseColor;
  vec3 glow = c*mix(vec3(1.), c/max(max(c.r, max(c.g, c.b)), .001), .85)*leafThin*(.16*max(0., -nl) + .20*s2 + 0.85*s2*s2*s2);
  reflectedLight.directDiffuse += directLight.color*RECIPROCAL_PI*(c*front + glow);
}
void RE_IndirectDiffuse_Lambert(const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight){ reflectedLight.indirectDiffuse += irradiance*BRDF_Lambert(material.diffuseColor); }
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;
/** atmos() plus the leaf light, and shadows looked up a little towards the sun so that a crown does not speckle itself. */
export function leafLight(mat, o, lift = '0.') {
  atmos(mat, o); const base = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    base(sh, r); Object.assign(sh.uniforms, { uEye: eye, uAll: everything });
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n#if defined(USE_SHADOWMAP) || NUM_SPOT_LIGHT_COORDS > 0\nworldPosition.xyz += uSunDir*(${lift})*(1. - uDark);\n#endif`).replace('#include <common>', '#include <common>\nuniform vec3 uEye, uSunDir; uniform float uAll, uDark;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_lambert_pars_fragment>', LAMBERT);
  };
  return mat;
}
// The trunk leans, branches nod and leaves tremble. Everything hangs on time and place, so all levels move together.
const WIND = `vec3 sway(vec3 p, vec3 at, float flutter){
  float ph = at.x*.11 + at.z*.15, gust = .55 + .45*sin(uTime*.37 + at.x*.013 - at.z*.017), up = max(p.y - .4, 0.), lean = up*up/(up + 9.)*.018*gust;
  vec3 o = vec3(sin(uTime*1.1 + ph), 0., cos(uTime*.9 + ph*1.3))*lean;
  o += vec3(sin(uTime*2.3 + p.x*.9 + p.y*.6 + ph), sin(uTime*2.9 + p.z*1.1 + ph)*.6, cos(uTime*2.6 + p.z*.8 + p.y*.5))*.035*flutter*gust;
  return o + vec3(sin(uTime*7.1 + p.y*5.3 + p.x*7.7 + ph), cos(uTime*8.3 + p.z*6.1 + p.x*3.), sin(uTime*6.7 + p.x*5.9))*.012*flutter*gust; }`;
const LOD = 'vec2 tq = vMapUv*2048.; float lod = max(0., .5*log2(max(max(dot(dFdx(tq), dFdx(tq)), dot(dFdy(tq), dFdy(tq))), 1e-6)));';

/** `level` 2 is the full model, 1 the middle one. `edge` holds the distances where each hands over to the next. */
function plantMaterial(map, level, edge, lift) {
  return leafLight(new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42 }), {
    key: 'plant' + level, flatNormal: true, uniforms: { uEdge: edge, uLift: { value: lift } },
    vPars: `attribute vec2 leaf; varying vec2 vLeaf; varying float vFade; uniform vec4 uEdge; uniform float uLift; ${WIND}`,
    vMain: `vLeaf = vec2(leaf.y, position.y);
      #ifdef USE_INSTANCING
      float pd = distance(uEye.xz, instanceMatrix[3].xz); vFade = ${level === 2 ? '-smoothstep(uEdge.x, uEdge.y, pd)' : 'pd < (uEdge.y + uEdge.z)*.5 ? max(1e-4, smoothstep(uEdge.x, uEdge.y, pd)) : -smoothstep(uEdge.z, uEdge.w, pd)'};
      transformed += sway(position, instanceMatrix[3].xyz, leaf.x);
      #endif`,
    fPars: `varying vec2 vLeaf; varying float vFade; ${DITHER}`,
    // vFade < 0: going out, > 0: coming in. The two sides of a hand-over keep opposite pixels.
    map: `{ float dz = dith(gl_FragCoord.xy); if (vFade < 0. ? dz < -vFade : dz >= vFade + step(vFade, 0.)) discard; }
      vec4 lt = texture2D(map, vMapUv); lt.rgb *= lt.rgb; ${LOD} lt.a = vLeaf.x > .01 ? lt.a*(1. + lod*.15) : 1.; diffuseColor *= lt; leafThin = vLeaf.x;`,
  }, 'uLift');
}
function depthMaterial(map) {
  const m = new THREE.MeshDepthMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'plantdepth';
  m.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; attribute vec2 leaf; varying float vThin; ${WIND}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvThin = leaf.y;\n#ifdef USE_INSTANCING\ntransformed += sway(position, instanceMatrix[3].xyz, leaf.x);\n#endif');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace('#include <map_fragment>', `vec4 lt = texture2D(map, vMapUv); ${LOD} diffuseColor.a = vThin > .01 ? lt.a*(1. + lod*.15) : 1.;`); };
  return m;
}

/** Boulders: `tint` is the stone, `crust` what settles on top (moss, dust or snow) and how much of it. */
export const stoneMaterial = (tint, crust, much) => atmos(new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, envMapIntensity: 0.35 }), {
  key: 'stone', uniforms: { uStone: { value: new THREE.Color(tint) }, uCrust: { value: new THREE.Color(crust) }, uMuch: { value: much }, uEye: eye, uReach: { value: STONES } }, vPars: 'varying vec3 vStone; uniform vec3 uEye; uniform float uReach;',
  vMain: 'vStone = normal;\n#ifdef USE_INSTANCING\nvStone = normalize(mat3(instanceMatrix)*normal); float sr = uReach*length(instanceMatrix[0].xyz); transformed *= 1. - smoothstep(sr*.6, sr, distance(uEye.xz, instanceMatrix[3].xz)); // far ones sink away\n#endif', fPars: 'varying vec3 vStone; uniform vec3 uStone, uCrust; uniform float uMuch;',
  fColor: `{ vec3 n = vStone/max(length(vStone), .01), a = abs(n); vec2 q = a.y > max(a.x, a.z) ? vWPos.xz : vec2(vWPos.x + vWPos.z, vWPos.y*1.7); vec4 l = nz(q*.11), s = nz(q*.42 + .3), g = grain(vWPos, n, .55), h = grain(vWPos, n, .17);
    float crack = smoothstep(.30, .46, s.r)*smoothstep(.2, .42, l.a); diffuseColor.rgb *= uStone*(.62 + .55*l.r + .25*(s.g - .5))*mix(.5, 1., crack)*(.7 + .22*g.a + .2*h.a);
    float top = smoothstep(.62 - uMuch*.7, .95 - uMuch*.55, n.y + (l.g - .5)*.5 + (s.r - .5)*.4); diffuseColor.rgb = mix(diffuseColor.rgb, uCrust*(.72 + .4*g.a)*(.8 + .4*s.g), top); }`,
});

/* ---------- impostors ---------- */
const BAKE_V = 'attribute vec2 leaf; varying vec2 vUv, vL; varying vec3 vC, vN; void main(){ vUv = uv; vL = leaf; vC = color; vN = normal; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }';
const BAKE_F = what => `varying vec2 vUv, vL; varying vec3 vC, vN; uniform sampler2D map; void main(){ vec4 t = texture2D(map, vUv); if (vL.y > .01 && t.a < .4) discard; ${what} }`;
/** Photograph every model from eight sides: one row each, colour in one texture and the way it faces (plus how thin it is) in another. */
function photograph(renderer, map, models, tile) {
  const w = VIEWS * tile, rows = models.length, over = 3, out = [0, 1].map(() => new THREE.WebGLRenderTarget(w, rows * tile, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 2 }));
  const big = new THREE.WebGLRenderTarget(w * over, tile * over, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cam = new THREE.OrthographicCamera(), scene = new THREE.Scene(), mesh = new THREE.Mesh(); mesh.frustumCulled = false; scene.add(mesh);
  const mats = [BAKE_F('gl_FragColor = vec4(sqrt(clamp(t.rgb*t.rgb*vC, 0., 1.)), 1.);'), BAKE_F('gl_FragColor = vec4(normalize(vN)*.5 + .5, 1.); gl_FragColor.b = vL.y > .01 ? gl_FragColor.b*.5 + .5 : gl_FragColor.b*.49;')].map(fragmentShader => new THREE.ShaderMaterial({ uniforms: { map: { value: map } }, vertexColors: true, side: THREE.DoubleSide, vertexShader: BAKE_V, fragmentShader }));
  // Shrink with a proper average, and let colour bleed into the empty part so nothing is outlined in black.
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { t: { value: big.texture }, px: { value: new THREE.Vector2(1 / big.width, 1 / big.height) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; void main(){ vec4 s = vec4(0.);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec4 q = textureLod(t, vUv + vec2(i, j)*px, 0.); s += vec4(q.rgb*q.a, q.a); } float a = s.a/9.; for (float l = 2.; l < 6. && s.a < .05; l += 1.) { vec4 q = textureLod(t, vUv, l); s = vec4(q.rgb, q.a); } gl_FragColor = vec4(s.a > 1e-3 ? s.rgb/s.a : vec3(.5), a); }` }));
  for (const [i, g] of models.entries()) {
    const P = g.attributes.position; let R = 0; for (let k = 0; k < P.count; k++) R = Math.max(R, Math.hypot(P.getX(k), P.getZ(k))); const y0 = Math.max(-0.3, g.boundingBox.min.y), y1 = g.boundingBox.max.y; g.userData.frame = new THREE.Vector3(R * 1.02, y0, (y1 - y0) * 1.02); mesh.geometry = g;
    Object.assign(cam, { left: -R * 1.02, right: R * 1.02, bottom: 0, top: (y1 - y0) * 1.02, near: 0.1, far: R * 4 }); cam.updateProjectionMatrix();
    for (const k of [0, 1]) {
      mesh.material = mats[k]; draw(renderer, big, () => { renderer.autoClear = false; renderer.clear(); for (let v = 0; v < VIEWS; v++) { const a = v / VIEWS * Math.PI * 2; cam.position.set(Math.sin(a) * R * 2, y0, Math.cos(a) * R * 2); cam.rotation.set(0, a, 0); big.viewport.set(v * tile * over, 0, tile * over, tile * over); renderer.setRenderTarget(big); renderer.render(scene, cam); } big.viewport.set(0, 0, big.width, big.height); });
      out[k].viewport.set(0, i * tile, w, tile); out[k].scissor.set(0, i * tile, w, tile); out[k].scissorTest = true; draw(renderer, out[k], () => { renderer.autoClear = false; quad.render(renderer); });
    }
  }
  big.dispose(); quad.material.dispose(); quad.dispose(); for (const m of mats) m.dispose(); return out;
}
function impostorMaterial(shots, rows, frames) {
  return leafLight(new THREE.MeshLambertMaterial({ map: shots[0].texture, side: THREE.DoubleSide, alphaTest: 0.36 }), {
    key: 'impostor' + rows, flatNormal: true, uniforms: { tFace: { value: shots[1].texture }, uPose: { value: frames.map(f => f.size) }, uSpan: { value: frames.map(f => f.edge) } },
    vPars: `attribute vec4 iAt, iForm; varying vec3 vTint, vSpin; varying float vFade; varying vec2 vShot; uniform vec4 uPose[${rows}], uSpan[${rows}];`,
    vMain: `int row = int(iForm.x + .5); vec4 fr = uPose[row]; vec2 fd = cameraPosition.xz - iAt.xz; float fl = max(length(fd), .01); fd /= fl;
      transformed = vec3(iAt.x + fd.y*position.x*fr.x*iForm.y, iAt.y + (fr.y + position.y*fr.z)*iForm.z, iAt.z - fd.x*position.x*fr.x*iForm.y); float lean = position.y*fr.z*.012; transformed.x += sin(uTime*1.1 + iAt.x*.11 + iAt.z*.15)*lean*position.y*.5;
      float turn = atan(fd.x, fd.y) - iAt.w; vShot = vec2(turn*${(VIEWS / Math.PI / 2).toFixed(6)}, iForm.x); vSpin = vec3(sin(iAt.w), cos(iAt.w), 0.);
      float pd = distance(uEye.xz, iAt.xz); vec4 sp = uSpan[row]; vFade = max(uAll, smoothstep(sp.z, sp.w, pd)); vFade *= 1. - smoothstep(fr.w*.8, fr.w, pd); if (vFade <= 0.) transformed = vec3(0., -9999., 0.);
      float tn = iForm.w; vTint = vec3(mod(tn, 256.), mod(floor(tn/256.), 256.), floor(tn/65536.))/160.;`,
    fPars: `varying vec3 vTint, vSpin; varying float vFade; varying vec2 vShot; uniform sampler2D tFace; ${DITHER}`,
    // Between two photographs each pixel picks one of them, which the eye (and the temporal filter) blends.
    map: `float dz = dith(gl_FragCoord.xy); if (dz >= vFade) discard; float view = floor(vShot.x + fract(dz*7.13 + .37)); vec2 su = vec2((mod(view, ${VIEWS}.) + clamp(vMapUv.x, .004, .996))/${VIEWS}., (vShot.y + clamp(vMapUv.y, .004, .996))/${rows}.);
      vec2 gx = dFdx(vMapUv)*vec2(${(1 / VIEWS).toFixed(5)}, ${(1 / rows).toFixed(5)}), gy = dFdy(vMapUv)*vec2(${(1 / VIEWS).toFixed(5)}, ${(1 / rows).toFixed(5)});
      vec4 lt = textureGrad(map, su, gx, gy), fc = textureGrad(tFace, su, gx, gy); leafThin = smoothstep(.45, .6, fc.b); vec3 fn = vec3(fc.rg*2. - 1., (fc.b > .5 ? fc.b*2. - 1. : fc.b*2.04)*2. - 1.); diffuseColor = vec4(lt.rgb*lt.rgb*vTint, lt.a);`,
    fNormal: 'fn = vec3(fn.x*vSpin.y + fn.z*vSpin.x, fn.y, -fn.x*vSpin.x + fn.z*vSpin.y); fn = fn/max(length(fn), .05); normal = normalize((viewMatrix*vec4(fn, 0.)).xyz + vec3(0., 0., 1e-3));',
  }, 'uPose[int(iForm.x + .5)].x*iForm.y*1.1');
}

/* ---------- the forest ---------- */
/** `kinds` = [{ models: [cheap, middle, full], items: [[x, y, z, yaw, size, height], ...], tint: () => [r, g, b], range, low, rock }]. */
export function plantForest(renderer, map, kinds, quality) {
  const group = new THREE.Group(), leafy = kinds.filter(k => !k.rock && k.items.length); kinds = [...leafy, ...kinds.filter(k => k.rock && k.items.length)]; const reach = quality.mobile ? 0.62 : 1, depth = depthMaterial(map), cells = new Map(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), Z = new THREE.Vector3(), C = new THREE.Color();
  const shots = photograph(renderer, map, leafy.map(k => k.models[2]), quality.mobile ? 96 : 128), frames = []; let total = 0;
  for (const [row, k] of kinds.entries()) {
    const box = k.models[2].boundingBox, tall = Math.max(box.max.y, box.max.x); k.size = tall; const big = THREE.MathUtils.clamp(tall / 9, 0.32, 1.9); // small things may change over sooner
    const a = 24 * big * reach, b = 96 * Math.pow(big, 0.8) * reach; k.edge = new THREE.Vector4(a, a * 1.22 + 1, b, b * 1.15 + 2); k.range = (k.range || 9999) * (quality.mobile ? 0.8 : 1);
    if (!k.rock) frames.push({ size: new THREE.Vector4(...k.models[2].userData.frame, k.range), edge: k.edge });
    const e = { value: k.edge }, mesh = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, 16); m.count = 0; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.userData.grass = true; m.setColorAt(0, C.set('#fff')); group.add(m); return m; };
    k.mats = [2, 1].map(l => k.rock ? k.rock : plantMaterial(map, l, e, tall * 0.24)); k.full = mesh(k.models[2], k.mats[0]); k.mid = mesh(k.models[1], k.mats[1]);
    k.shade = mesh(k.models[1], k.rock || k.mats[1]); k.shade.castShadow = true; k.shade.receiveShadow = false; k.shade.userData.shadowOnly = true; if (!k.rock) k.shade.customDepthMaterial = depth; k.shade.near = 0; k.shade.onBeforeShadow = () => { k.shade.count = k.shade.near; }; k.shade.onAfterShadow = () => { k.shade.count = 0; };
    k.matrix = new Float32Array(k.items.length * 16); k.tints = new Float32Array(k.items.length * 3);
    k.items.forEach((t, i) => {
      const c = k.tint?.(i) || [1, 1, 1]; M.compose(P.set(t[0], t[1], t[2]), Q.setFromAxisAngle(Y, t[3]), Z.set(t[4], t[5] ?? t[4], t[4])).toArray(k.matrix, i * 16); k.tints.set(c, i * 3);
      const cx = Math.floor(t[0] / CELL), cz = Math.floor(t[2] / CELL), id = cx * 4096 + cz; let s = cells.get(id); if (!s) cells.set(id, s = { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL, lo: 1e9, hi: -1e9, plants: [], far: [], rocks: [] }); s.lo = Math.min(s.lo, t[1]); s.hi = Math.max(s.hi, t[1] + tall * (t[5] ?? t[4])); s.plants.push([k, i]); total++;
      if (k.rock) s.rocks.push([k, i]); else s.far.push(t[0], t[1], t[2], t[3], row, t[4], t[5] ?? t[4], c.map(v => Math.round(THREE.MathUtils.clamp(v * 160, 0, 255))).reduce((a, v, j) => a + v * 256 ** j, 0));
    });
  }
  const list = [...cells.values()]; for (const s of list) { s.far = new Float32Array(s.far); s.n = s.far.length / 8; s.out = Math.max(0, ...s.plants.map(([k]) => k.edge.w)); s.r = Math.hypot(CELL * 0.71, (s.hi - s.lo) / 2) + 6; s.y = (s.lo + s.hi) / 2; }
  const plane = new THREE.InstancedBufferGeometry(); plane.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); plane.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); plane.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2)); plane.setIndex([0, 1, 2, 2, 1, 3]);
  const data = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.max(1, total) * 8), 8); data.setUsage(THREE.DynamicDrawUsage); plane.setAttribute('iAt', new THREE.InterleavedBufferAttribute(data, 4, 0)); plane.setAttribute('iForm', new THREE.InterleavedBufferAttribute(data, 4, 4)); plane.instanceCount = 0;
  const cards = new THREE.Mesh(plane, impostorMaterial(shots, leafy.length, frames)); cards.frustumCulled = false; cards.receiveShadow = true; cards.userData.keep = true; group.add(cards);

  // Growing a mesh's instance buffers is rare, so they start small.
  const room = (m, n) => { let cap = m.instanceMatrix.count; if (n <= cap) return; while (cap < n) cap *= 2; const old = [m.instanceMatrix, m.instanceColor]; m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16).setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage); m.instanceMatrix.array.set(old[0].array); m.instanceColor.array.set(old[1].array); m.dispose(); };
  const give = (m, k, i) => { const n = m.fill++; room(m, n + 1); for (let q = i * 16, o = n * 16, a = m.instanceMatrix.array, e = q + 16; q < e;) a[o++] = k.matrix[q++]; const a = m.instanceColor.array, o = n * 3; a[o] = k.tints[i * 3]; a[o + 1] = k.tints[i * 3 + 1]; a[o + 2] = k.tints[i * 3 + 2]; };
  const send = m => { for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, m.fill * a.itemSize); a.needsUpdate = m.fill > 0; } };
  const last = new THREE.Vector3(1e9, 0, 0), look = new THREE.Quaternion(), frustum = new THREE.Frustum(), sides = [0, 1, 2, 3], ball = new THREE.Sphere(), seen = []; let fov = 0, aspect = 0, far = 0, all = 0, mirrored = false;
  const PAD = 7, TURN = 0.07; // how far the camera may move and turn before the lists are made again
  const stone = (k, i, d) => { const size = k.items[i][4]; if (d < STONES * size + PAD) give(d < 24 * reach * size + PAD ? k.full : k.mid, k, i); }; // solid stone cannot fade, so it changes over where its size on screen is the same for all
  group.userData.update = camera => {
    eye.value.copy(camera.position);
    if (Math.abs(fov - camera.fov) < 1.5 && Math.abs(aspect - camera.aspect) < 0.01 && last.distanceToSquared(camera.position) < PAD * PAD && look.angleTo(camera.quaternion) < TURN) return;
    last.copy(camera.position); look.copy(camera.quaternion); fov = camera.fov; aspect = camera.aspect; camera.updateMatrixWorld(); frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    seen.length = 0; const X = last.x, Zz = last.z; for (const k of kinds) k.full.fill = k.mid.fill = k.shade.fill = 0;
    for (const s of list) {
      const d = s.d = Math.hypot(s.x - X, s.z - Zz); ball.center.set(s.x, s.y, s.z); ball.radius = s.r + PAD + d * (TURN + 0.03); let inView = true; for (const i of sides) if (frustum.planes[i].distanceToPoint(ball.center) < -ball.radius) { inView = i > 1 && d < s.out + 40; if (!inView) break; } // up and down is not checked close by: the mirror looks from below
      if (inView) seen.push(s); if (d < NEAR + CELL * 0.71 + PAD) for (const [k, i] of s.plants) { const o = i * 16 + 12; if (Math.hypot(k.matrix[o] - X, k.matrix[o + 2] - Zz) < NEAR + PAD) give(k.shade, k, i); }
    }
    seen.sort((a, b) => a.d - b.d); let n = 0, A = data.array; const close = [];
    for (const s of seen) {
      if (s.d > s.out + CELL * 0.71 + PAD) { A.set(s.far, n * 8); n += s.n; if (s.d < STONES * 2.4 + CELL) for (const [k, i] of s.rocks) stone(k, i, Math.hypot(k.items[i][0] - X, k.items[i][2] - Zz)); continue; }
      let c = -1; for (const [k, i] of s.plants) {
        const o = i * 16 + 12, x = k.matrix[o] - X, z = k.matrix[o + 2] - Zz, d = Math.hypot(x, z); if (!k.rock) c++; if (d > k.range + PAD) continue;
        ball.center.set(k.matrix[o], k.matrix[o + 1] + k.size * 0.5, k.matrix[o + 2]); ball.radius = k.size * 1.4 + PAD + d * (TURN + 0.03); if (frustum.planes[0].distanceToPoint(ball.center) < -ball.radius || frustum.planes[1].distanceToPoint(ball.center) < -ball.radius) continue;
        if (k.rock) { stone(k, i, d); continue; }
        if (d < k.edge.y + PAD) give(k.full, k, i); if (d > k.edge.x - PAD && d < k.edge.w + PAD) give(k.mid, k, i);
        if (d > k.edge.z - PAD) { for (let q = 0; q < 8; q++) A[n * 8 + q] = s.far[c * 8 + q]; n++; } else close.push(s, c);
      }
    }
    far = n; for (let j = 0; j < close.length; j += 2) { const s = close[j], c = close[j + 1]; for (let q = 0; q < 8; q++) A[n * 8 + q] = s.far[c * 8 + q]; n++; } all = n; // the rest is for the mirror only
    data.clearUpdateRanges(); data.addUpdateRange(0, all * 8); data.needsUpdate = true; plane.instanceCount = mirrored ? all : far;
    for (const k of kinds) { send(k.full); send(k.mid); send(k.shade); k.full.count = k.full.fill; k.mid.count = k.mid.fill; k.shade.near = k.shade.fill; k.full.visible = !mirrored && k.full.fill > 0; k.mid.visible = !mirrored && k.mid.fill > 0; }
  };
  /** For the reflection every plant, near or far, is an impostor. */
  group.userData.mirror = on => { mirrored = on; everything.value = on ? 1 : 0; plane.instanceCount = on ? all : far; for (const k of kinds) { k.full.visible = !on && k.full.fill > 0; k.mid.visible = !on && k.mid.fill > 0; } };
  /** All plants at their cheapest, to be drawn once into the shadow map of the whole world. Dispose them afterwards. */
  group.userData.casters = () => kinds.filter(k => !k.low).map(k => { const m = new THREE.InstancedMesh(k.models[0], k.rock || depth, k.items.length); m.instanceMatrix.array.set(k.matrix); m.instanceMatrix.needsUpdate = true; m.castShadow = true; m.frustumCulled = false; if (!k.rock) m.customDepthMaterial = depth; return m; });
  group.userData.dispose = () => { for (const s of shots) s.dispose(); map.userData.target?.dispose(); depth.dispose(); for (const k of kinds) for (const g of k.models) g.dispose(); };
  group.userData.stats = () => ({ plants: total, far, full: kinds.reduce((a, k) => a + k.full.fill * k.models[2].index.count / 3, 0), mid: kinds.reduce((a, k) => a + k.mid.fill * k.models[1].index.count / 3, 0) });
  return group;
}
