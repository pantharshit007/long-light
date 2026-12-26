import * as THREE from 'three';
import { makeNoise, rng } from './util.js';
import { softenShadows, FAR_SHADOW } from './shadows.js';

/* One set of light, sky and haze uniforms shared by every material in the world, so the
   road, the trees and the horizon always agree about what time of day it is. */

function noiseTexture() {
  const S = 256, d = new Uint8Array(S * S * 4), a = makeNoise(5), b = makeNoise(91), r = rng(4);
  const cells = 16, pts = [...Array(cells * cells)].map(() => [r(), r()]);
  const oct = (n, x, y, f, o) => { let s = 0, w = 0.5; for (let i = 0; i < o; i++) { s += n(x * f, y * f, f) * w; w *= 0.5; f *= 2; } return s; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, i = (y * S + x) * 4;
    d[i] = 255 * Math.min(1, Math.max(0, 0.5 + oct(a, u, v, 4, 5) * 0.72));
    d[i + 1] = 255 * Math.min(1, Math.max(0, 0.5 + oct(b, u, v, 32, 3) * 0.7));
    let m = 9; const cx = u * cells, cy = v * cells, ix = Math.floor(cx), iy = Math.floor(cy);
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const p = pts[((iy + oy + cells) % cells) * cells + ((ix + ox + cells) % cells)];
      m = Math.min(m, Math.hypot(ix + ox + p[0] - cx, iy + oy + p[1] - cy));
    }
    d[i + 2] = 255 * Math.min(1, m);
    d[i + 3] = 255 * Math.min(1, Math.max(0, 0.5 + oct(b, u + 0.37, v + 0.11, 6, 4) * 0.8));
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Tiling close-up detail for every surface: a map of small bumps (rg), roughness (b) and grime in the gaps (a). */
function grainTexture() {
  const S = 256, h = new Float32Array(S * S), low = new Float32Array(S * S), d = new Uint8Array(S * S * 4), a = makeNoise(17), r = rng(8), cells = 36, pts = Array.from({ length: cells * cells }, () => [r(), r(), 0.45 + r() * 0.55]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const cx = x / S * cells, cy = y / S * cells, ix = Math.floor(cx), iy = Math.floor(cy); let m = 9, tall = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) { const p = pts[((iy + oy + cells) % cells) * cells + ((ix + ox + cells) % cells)], q = Math.hypot(ix + ox + p[0] - cx, iy + oy + p[1] - cy); if (q < m) { m = q; tall = p[2]; } }
    const i = y * S + x; low[i] = a(x / S * 5, y / S * 5, 5) * 0.6 + a(x / S * 13, y / S * 13, 13) * 0.4;
    h[i] = Math.max(0, 1 - m * m * 2.4) * tall + a(x / S * 60, y / S * 60, 60) * 0.12 + low[i] * 0.25;
  }
  const at = (x, y) => h[((y + S) % S) * S + ((x + S) % S)], byte = v => 255 * Math.min(1, Math.max(0, v));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; d[i * 4] = byte(0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.6); d[i * 4 + 1] = byte(0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.6); d[i * 4 + 2] = byte(0.62 - h[i] * 0.34 + low[i] * 0.45); d[i * 4 + 3] = byte(0.35 + h[i] * 0.75); }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;

export const U = {
  uTime: { value: 0 }, tNoise: { value: null }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() },
  uZenith: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() },
  uSkyK: { value: new THREE.Vector2(5, 1.5) }, uFogP: { value: new THREE.Vector4() }, uCloudShadow: { value: 0.5 },
  tBake: { value: white }, uBakeP: { value: new THREE.Vector3(0, 0, 1) },
  uCloud: { value: 0.5 }, uCloudScale: { value: 0.6 }, uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
  uStars: { value: 0 }, uAurora: { value: 0 }, uMoon: { value: 0 }, uWet: { value: 0 }, uThaw: { value: 1 }, uMist: { value: 0 },
  tGrain: { value: null }, tAurora: { value: white }, tMirror: { value: white }, uMirror: { value: new THREE.Vector2() }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorP: { value: new THREE.Vector4(0, 1, 0, 0) },
  tGround: { value: null }, tMacro: { value: white }, tKind: { value: white }, uMacroP: { value: new THREE.Vector3(0, 0, 1) }, uLand: { value: new THREE.Vector4() }, uLod: { value: 1 }, uFrame: { value: 0 }, // see ground.js
  tFar: { value: null }, uFarM: { value: new THREE.Matrix4() }, uFarK: { value: new THREE.Vector4() }, uNearM: { value: new THREE.Matrix4() }, // the shadow of everything that never moves: see shadows.js
  uDark: { value: 0 }, uBeamP: { value: new THREE.Vector4() }, uBeamD: { value: new THREE.Vector4(0, 0, 1, 1) }, // your headlights: where they are and how strong, where they point and how far
};
export const initAtmos = () => { U.tNoise.value = noiseTexture(); U.tGrain.value = grainTexture(); softenShadows(); };

export function setCourseLight(c) {
  const el = THREE.MathUtils.degToRad(c.sun.el), az = THREE.MathUtils.degToRad(c.sun.az), s = c.sky;
  U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  U.uSunCol.value.set(c.sun.color); U.uZenith.value.set(s.zenith); U.uMid.value.set(s.mid); U.uHorizon.value.set(s.horizon); U.uGlow.value.set(s.glow);
  U.uSkyK.value.set(...s.k); U.uFogP.value.set(...c.fog); U.uCloud.value = s.cloud; U.uCloudScale.value = s.cloudScale;
  U.uCloudLit.value.set(s.cloudLit); U.uCloudShade.value.set(s.cloudShade); U.uStars.value = s.stars || 0; U.uAurora.value = s.aurora || 0;
  U.uMoon.value = c.moon ? 1 : 0; U.uDark.value = c.dark ? 1 : 0; U.uCloudShadow.value = c.moon ? 0.15 : 0.55;
}

export const PARS = `
uniform float uTime, uCloudShadow, uCloud, uCloudScale, uStars, uAurora, uMoon;
uniform sampler2D tNoise, tBake, tGrain, tMirror, tAurora; uniform float uWet, uThaw; uniform vec2 uMirror; uniform mat4 uMirrorM; uniform vec4 uMirrorP;
uniform vec3 uSunDir, uSunCol, uZenith, uMid, uHorizon, uGlow, uBakeP, uCloudLit, uCloudShade;
uniform vec2 uSkyK; uniform vec4 uFogP; uniform float uDark; uniform vec4 uBeamP, uBeamD;
#define nz(p) texture2D(tNoise, p)
/* How much of your headlights falls on a point, before anything stands in the way. */
// 1 on the car the beam belongs to: its own hood and roof sit right behind the lamps and must not shine.
float ownCar(vec3 p){ vec3 d = p - uBeamP.xyz; vec2 f = normalize(uBeamD.xz + vec2(0., 1e-5)); float a = dot(d.xz, f); return step(-1.95, d.y)*step(a, .5)*step(-5.6, a)*step(abs(d.x*f.y - d.z*f.x), 1.75); }
float beamAt(vec3 p){ vec3 d = p - uBeamP.xyz; float l = length(d), c = dot(d, uBeamD.xyz)/max(l, .01); return uBeamP.w*smoothstep(.80, .985, c)*smoothstep(uBeamD.w*2.7, uBeamD.w*.6, l)*smoothstep(.2, 2., l); }
vec3 skyBase(vec3 rd){
  float h = max(rd.y, 0.);
  vec3 c = mix(uHorizon, uMid, 1. - exp(-h*uSkyK.x));
  c = mix(c, uZenith, smoothstep(0., 1., 1. - exp(-h*uSkyK.y*1.6)));
  float s = max(dot(rd, uSunDir), 0.);
  c += uGlow * (pow(s, 5.)*.30*exp(-h*2.6) + pow(s, 40.)*.55) * (1. - uMoon*.75);
  return c;
}
vec3 haze(vec3 col, vec3 wp){
  vec3 d = wp - cameraPosition; float dist = length(d); vec3 rd = d/max(dist, 1e-4);
  float far = pow(dist*uFogP.x, 1.6);
  float k = uFogP.z, e = rd.y*k; e = abs(e) < 1e-5 ? 1e-5 : e;
  float hf = uFogP.w * exp(-max(cameraPosition.y - uFogP.y, -30.)*k) * (1. - exp(-clamp(dist*e, -40., 40.)))/e;
  vec3 f = 1. - exp(-(far + max(hf, 0.))*vec3(.74, 1., 1.30)); // air scatters blue first, so hills go blue before they fade
  return mix(col, skyBase(normalize(vec3(rd.x, max(rd.y, 0.)*.5 + .02, rd.z))), clamp(f, 0., 1.));
}
float cloudShade(vec3 wp){
  vec2 q = (wp.xz + uSunDir.xz/max(uSunDir.y, .25)*(180. - wp.y))*.0011 + uTime*vec2(.0022, .0011);
  return 1. - uCloudShadow*smoothstep(.5, .66, nz(q).r);
}
// Bumps, roughness and grime for a surface facing any way, taken from the side it faces most.
vec4 grain(vec3 p, vec3 n, float k){ vec3 a = abs(n); return texture2D(tGrain, (a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy)*k); }
// The mirrored world at a point on a wet surface. Smears towards the viewer as the surface gets rougher.
vec4 mirrored(vec3 wp, vec2 tilt, float rough){
  vec4 q = uMirrorM*vec4(wp, 1.); vec2 u = q.xy/q.w + tilt; float l = rough*5.; vec4 c = vec4(0.);
  for (int i = 0; i < 4; i++) c += textureLod(tMirror, u + vec2(0., (float(i) - 1.5)*rough*.05), l);
  vec2 e = smoothstep(vec2(0.), vec2(.04), u)*smoothstep(vec2(1.), vec2(.96), u); return vec4(c.rgb/max(c.a, 1e-3), c.a*.25*e.x*e.y*smoothstep(1.1, .3, abs(dot(vec4(wp, 1.), uMirrorP))));
}
vec2 baked(vec3 wp){
  vec2 q = (wp.xz - uBakeP.xy)*uBakeP.z;
  vec2 b = texture2D(tBake, q).rg; vec2 e = step(vec2(0.), q)*step(q, vec2(1.));
  return mix(vec2(1.), b, e.x*e.y);
}${FAR_SHADOW}`;

const VERT_WP = `
vec4 awp = vec4(transformed, 1.);
#ifdef USE_INSTANCING
awp = instanceMatrix * awp;
#endif
vWPos = (modelMatrix * awp).xyz;`;

let uid = 0;
/** Teach a built-in lit material about haze, cloud shadow and baked hill shadow. `o` adds shader snippets. */
export function atmos(mat, o = {}) {
  const id = 'atm' + (o.key || ++uid);
  mat.customProgramCacheKey = () => id;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U, o.uniforms || {});
    let v = sh.vertexShader, f = sh.fragmentShader;
    v = v.replace('#include <common>', `#include <common>\nvarying vec3 vWPos; uniform float uTime;\n${o.vPars || ''}`);
    if (o.vNormal) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vNormal);
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vMain || ''));
    v = v.replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_WP + (o.vEnd || ''));
    f = f.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${PARS}\n${o.fPars || ''}`);
    if (o.map) f = f.replace('#include <map_fragment>', o.map);
    f = f.replace('#include <color_fragment>', '#include <color_fragment>\nvec2 bk = baked(vWPos);\n' + (o.fColor || ''));
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (o.dryRoad ? '' : 'if (uWet > 0.) { diffuseColor.rgb *= mix(1., .74, uWet); roughnessFactor *= mix(1., .55, uWet); }'));
    if (o.fRough) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + o.fRough);
    if (o.flatNormal) f = f.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    if (o.fNormal) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + o.fNormal);
    if (o.fLights) f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + o.fLights);
    if (o.fEmissive) f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + o.fEmissive);
    f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float cs = uDark > .5 ? 1. : bk.x * cloudShade(vWPos) * farShadow(vWPos); ${o.noShade ? 'cs = 1.;' : ''}
        if (uDark > .5) { // what the lamps scatter around the car itself, without a shine of its own
          vec3 q = uBeamP.xyz + vec3(0., 1., 0.) - vWPos; float l = length(q); reflectedLight.directDiffuse += diffuseColor.rgb*vec3(1., .91, .78)*uBeamP.w*.24*(.4 + .6*max(dot(normal, normalize((viewMatrix*vec4(q, 0.)).xyz)), 0.))/(1. + l*l*.012)*smoothstep(30., 8., l)*(1. - .88*ownCar(vWPos)*smoothstep(.6, .95, dot(normal, viewMatrix[1].xyz))); }
        if (uDark > .5) reflectedLight.directDiffuse *= 1. + 3.4*smoothstep(.55, .95, dot(normal, viewMatrix[1].xyz)); // rough ground throws a low beam back far better than plain shading says
        reflectedLight.directDiffuse *= mix(1., cs, ${o.shadeMix || '1.'}); reflectedLight.directSpecular *= cs;
        reflectedLight.indirectDiffuse *= mix(.45, 1., bk.y); reflectedLight.indirectSpecular *= mix(.35, 1., bk.y); }`);
    f = f.replace('#include <opaque_fragment>', (o.fOut || '') + '\n#include <opaque_fragment>');
    f = f.replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vWPos);');
    sh.vertexShader = v; sh.fragmentShader = f;
  };
  return mat;
}

/* ---------- sky ---------- */
export const SKY = `
vec4 clouds(vec3 rd, int oct){
  if (rd.y < .005) return vec4(0.);
  vec2 q = rd.xz/(rd.y + .13)*.16*uCloudScale + uTime*vec2(.0009, .0004);
  vec2 warp = (nz(q*.7 + .3).ra - .5)*.11;
  vec2 p = (q + warp)*vec2(1., 1.35);
  float d = nz(p).r*.62 + nz(p*2.7 + .1).a*.25 + nz(p*7.1).r*.13;
  vec2 l = p + normalize(uSunDir.xz + 1e-4)*.030;
  float dl = nz(l).r*.62 + nz(l*2.7 + .1).a*.25 + nz(l*7.1).r*.13;
  float th = mix(.66, .40, uCloud);
  float a = smoothstep(th, th + .20, d);
  float lit = clamp(.5 + (d - dl)*4.5, 0., 1.)*mix(1., .55, smoothstep(th + .1, th + .4, d));
  float s = max(dot(rd, uSunDir), 0.);
  vec3 c = mix(uCloudShade, uCloudLit, lit) + uGlow*pow(s, 12.)*(1. - a*.6)*1.4*(1. - uMoon);
  c = mix(skyBase(normalize(vec3(rd.x, .03, rd.z))), c, smoothstep(.0, .20, rd.y));
  return vec4(c, a*smoothstep(.005, .07, rd.y));
}
vec3 aurora(vec3 rd){ return rd.y < .02 ? vec3(0.) : textureLod(tAurora, vec2(atan(rd.z, rd.x)/6.2831853 + .5, sqrt(rd.y)), 0.).rgb; } // drawn in aurora.js
vec3 skyFull(vec3 rd, bool disc){
  vec3 c = skyBase(rd);
  if (uStars > 0. && disc){
    vec3 g = rd*190.; vec3 ip = floor(g), fp = fract(g) - .5;
    float h = fract(sin(dot(ip, vec3(127.1, 311.7, 74.7)))*43758.5453);
    float tw = .6 + .4*sin(uTime*2.5 + h*90.);
    c += step(.988, h)*smoothstep(.34, .0, length(fp))*tw*vec3(.8, .9, 1.)*1.5*uStars*smoothstep(.02, .3, rd.y);
  }
  if (uAurora > 0.) c += aurora(rd);
  float s = dot(rd, uSunDir);
  if (disc){
    if (uDark > .5) { /* a new moon: nothing up there */ }
    else if (uMoon > .5){
      float r = acos(clamp(s, -1., 1.))/.034;
      c = mix(c, vec3(2.4, 2.6, 2.8)*(.72 + .5*nz(rd.xy*2.3).r), smoothstep(1., .93, r)); c += vec3(.25, .4, .55)*exp(-r*.55)*.5;
    } else c += uSunCol*smoothstep(.99945, .9997, s)*26.;
  }
  vec4 k = clouds(rd, 3);
  return mix(c, k.rgb, k.a*.94);
}`;

export function makeSky() {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; ${PARS} ${SKY}
      void main(){ vec3 rd = normalize(vD); if (rd.y < 0.) rd = normalize(vec3(rd.x, 0., rd.z)); gl_FragColor = vec4(skyFull(rd, true), 0.); }`, // alpha 0 marks "sky" for the light shafts
  }));
  m.frustumCulled = false; m.renderOrder = 10; return m;
}
/** Small sky dome used to bake the reflection environment. */
export function envScene(ground) {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { ...U, uGroundC: { value: new THREE.Color(ground) } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; uniform vec3 uGroundC; ${PARS} ${SKY}
      void main(){ vec3 rd = normalize(vD); vec3 c = skyFull(normalize(vec3(rd.x, abs(rd.y), rd.z)), false);
        float s = max(dot(rd, uSunDir), 0.); c += uSunCol*pow(s, 220.)*(uMoon > .5 ? 3. : 9.);
        vec3 g = uGroundC*(.35 + .4*uHorizon); gl_FragColor = vec4(mix(g, c, smoothstep(-.06, .03, rd.y)), 1.); }`,
  })));
  return s;
}

/* ---------- water ---------- */
export function makeWater(level, heightTex, bakeP) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...U, tHeight: { value: heightTex }, uLevel: { value: level }, uHP: { value: bakeP } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D tHeight; uniform float uLevel; uniform vec3 uHP; ${PARS} ${SKY}
      void main(){
        vec3 v = vW - cameraPosition; float dist = length(v); vec3 rd = v/dist; float t = uTime;
        vec2 p = vW.xz; float far = clamp(1. - dist/900., .12, 1.);
        vec2 n = (nz(p*.013 + t*vec2(.006, .003)).ra - .5)*.9 + (nz(p*.047 + t*vec2(-.011, .014)).gr - .5)*.7 + (nz(p*.17 + t*vec2(.03, -.02)).gr - .5)*.42;
        vec3 N = normalize(vec3(n.x*.20*far, 1., n.y*.20*far));
        vec2 q = (p - uHP.xy)*uHP.z; float in01 = step(0., q.x)*step(q.x, 1.)*step(0., q.y)*step(q.y, 1.);
        float depth = mix(26., uLevel - texture2D(tHeight, q).r, in01);
        float fr = .025 + .975*pow(1. - max(dot(-rd, N), 0.), 5.);
        vec3 r = reflect(rd, N); r.y = abs(r.y) + .01; vec3 refl = skyFull(normalize(r), false);
        if (uMirror.x > 0.) { vec4 mr = mirrored(vW, N.xz*vec2(.22, .45)*min(1., 30./dist + .12), .10); refl = mix(refl, mr.rgb, mr.a*uMirror.x); }
        vec3 deep = mix(uZenith*.16 + vec3(0., .018, .03), uHorizon*.10, .3), shal = mix(vec3(.05, .34, .33), uMid, .25)*(.25 + .75*(1. - uMoon*.85));
        vec3 body = mix(shal, deep, 1. - exp(-max(depth, 0.)*.16));
        vec2 b = baked(vec3(vW.x, uLevel, vW.z)); body *= mix(.6, 1., b.x); if (uDark > .5) body *= .03 + .5*beamAt(vW)*exp(-length(vW - uBeamP.xyz)*.02);
        vec3 c = mix(body, refl, fr);
        float sp = pow(max(dot(normalize(r), uSunDir), 0.), 420.); c += uSunCol*sp*22.*b.x*(1. - uMoon*.7);
        float wave = sin(depth*2.3 - t*1.1 + nz(p*.03).r*9.)*.5 + .5;
        float foam = smoothstep(2.6, .0, depth)*smoothstep(.42, .75, nz(p*.11 + t*.01).g*.7 + wave*.5) + smoothstep(.45, .0, depth)*.8;
        c = mix(c, (uHorizon*.6 + uSunCol*.35*b.x)*(1. - uMoon*.7), clamp(foam, 0., 1.)*(uDark > .5 ? .12 : .75)*in01);
        gl_FragColor = vec4(haze(c, vW), 1.);
      }`,
  }));
  m.position.y = level; return m;
}
