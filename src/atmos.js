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
  tBake: { value: white }, tLand: { value: null }, uBakeP: { value: new THREE.Vector3(0, 0, 1) },
  uSunAz: { value: new THREE.Vector4() }, uSkyL: { value: new THREE.Vector3() }, uSkyQ: { value: new THREE.Vector3() }, uGlowK: { value: new THREE.Vector3(1, 1, 0) }, // see skyBase
  tSky: { value: null }, tSky2: { value: null }, uSkyT: { value: new THREE.Vector3() }, // two finished panoramas: how far the fade has come, and the seconds each one is behind (see sky.js)
  uCov: { value: new THREE.Vector4(4e-5, 0.4, 0.6, 1500) }, uWind: { value: new THREE.Vector2(6, 3) }, // where clouds stand: size of the pattern, clear and full, height above the ground
  uCloudLit: { value: new THREE.Color() }, uCloudShade: { value: new THREE.Color() },
  uStars: { value: 0 }, uAurora: { value: 0 }, uMoon: { value: 0 }, uWet: { value: 0 }, uThaw: { value: 1 }, uMist: { value: 0 },
  tGrain: { value: null }, tAurora: { value: white }, tMirror: { value: white }, uMirror: { value: new THREE.Vector2() }, uMirrorM: { value: new THREE.Matrix4() }, uMirrorP: { value: new THREE.Vector4(0, 1, 0, 0) },
  tGround: { value: null }, tMacro: { value: white }, tKind: { value: white }, uMacroP: { value: new THREE.Vector3(0, 0, 1) }, uLand: { value: new THREE.Vector4() }, uLod: { value: 1 }, uFrame: { value: 0 }, // see ground.js
  tFar: { value: null }, uFarM: { value: new THREE.Matrix4() }, uFarK: { value: new THREE.Vector4() }, uNearM: { value: new THREE.Matrix4() }, // the shadow of everything that never moves: see shadows.js
  uDark: { value: 0 }, uBeamP: { value: new THREE.Vector4() }, uBeamD: { value: new THREE.Vector4(0, 0, 1, 1) }, // your headlights: where they are and how strong, where they point and how far
};
export const initAtmos = () => { U.tNoise.value = noiseTexture(); U.tGrain.value = grainTexture(); softenShadows(); };

/* How sunlight scatters in clean air (Rayleigh), dust (Mie) and ozone along one line of sight, as a colour. The
   shader only needs a few ratios of it: how the horizon towards, beside and away from the sun compare. */
const RAY = [5.8e-3, 13.5e-3, 33.1e-3], OZONE = [0.65e-3, 1.88e-3, 0.085e-3], MIE = 5e-3, EARTH = 6360;
function depths(h, y) { // air, dust and ozone (in km of sea-level air) from height h out to space
  let a = 0, m = 0, o = 0; const R = EARTH + h, top = EARTH + 60, L = -R * y + Math.sqrt(Math.max(0, R * R * (y * y - 1) + top * top)), N = 24;
  for (let i = 0; i < N; i++) { const u = (i + 0.5) / N, t = L * u * u, dt = L * 2 * u / N, z = Math.sqrt(R * R + t * t + 2 * R * t * y) - EARTH; if (z < 0) return null; a += Math.exp(-z / 8) * dt; m += Math.exp(-z / 1.2) * dt; o += Math.max(0, 1 - Math.abs(z - 25) / 15) * dt; }
  return [a, m, o];
}
function scatter(d, sun) {
  const mu = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], pr = 0.0597 * (1 + mu * mu), g = 0.76, pm = 0.0796 * (1 - g * g) / (1 + g * g - 2 * g * mu) ** 1.5, c = [0, 0, 0], N = 32; let a = 0, m = 0, o = 0;
  const L = -EARTH * d[1] + Math.sqrt(EARTH * EARTH * (d[1] * d[1] - 1) + (EARTH + 60) ** 2);
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, t = L * u * u, dt = L * 2 * u / N, x = d[0] * t, y = d[1] * t + EARTH, z = d[2] * t, r = Math.hypot(x, y, z), h = r - EARTH, da = Math.exp(-h / 8) * dt, dm = Math.exp(-h / 1.2) * dt; a += da; m += dm; o += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
    const s = depths(h, (x * sun[0] + y * sun[1] + z * sun[2]) / r); if (s) for (let k = 0; k < 3; k++) c[k] += (RAY[k] * pr * da + MIE * pm * dm) * Math.exp(-RAY[k] * (a + s[0]) - MIE * 1.1 * (m + s[1]) - OZONE[k] * (o + s[2]));
  }
  return c;
}

export function setCourseLight(c) {
  const el = THREE.MathUtils.degToRad(c.sun.el), az = THREE.MathUtils.degToRad(c.sun.az), s = c.sky;
  U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  U.uSunCol.value.set(c.sun.color); U.uZenith.value.set(s.zenith); U.uMid.value.set(s.mid); U.uHorizon.value.set(s.horizon); U.uGlow.value.set(s.glow);
  U.uSkyK.value.set(...s.k); U.uFogP.value.set(...c.fog);
  U.uCloudLit.value.set(s.cloudLit); U.uCloudShade.value.set(s.cloudShade); U.uStars.value = s.stars || 0; U.uAurora.value = s.aurora || 0;
  U.uMoon.value = c.moon ? 1 : 0; U.uDark.value = c.dark ? 1 : 0; U.uCloudShadow.value = c.moon ? 0.15 : c.day?.sky === 'rain' ? 0.25 : 0.55; // a full deck has no edges to cast
  // The course picks the colours; the physics says how they change around the horizon. Under a deck of rain cloud no side is special.
  const veil = c.day?.sky === 'rain' ? 0.25 : 1, k = (c.dark ? 0 : c.moon ? 0.35 : 0.62) * veil, sun = [0, Math.sin(el), Math.cos(el)], y = 0.05, h = Math.sqrt(1 - y * y), [to, by, off] = [[0, y, h], [h, y, 0], [0, y, -h]].map(d => scatter(d, sun)), L = [], Q = [];
  for (let i = 0; i < 3; i++) { const f = v => Math.min(1.75, Math.max(0.5, (v[i] / by[i]) ** k)), a = f(to), b = f(off); L.push((a - b) / 2); Q.push((a + b) / 2 - 1); }
  U.uSkyL.value.set(...L); U.uSkyQ.value.set(...Q); U.uSunAz.value.set(Math.sin(az), Math.cos(az), U.uSunAz.value.z, U.uSunAz.value.w); // zw: which part of the cloud pattern this road has, set in sky.js
  U.uGlowK.value.set(c.moon ? 0.25 : veil, c.moon ? 0 : veil * 0.16, c.moon ? 0 : veil * THREE.MathUtils.smoothstep(16 - c.sun.el, 0, 9)); // dust glow, clean-air phase, earth shadow
}

export const PARS = `
uniform float uTime, uCloudShadow, uStars, uAurora, uMoon;
uniform sampler2D tNoise, tBake, tGrain, tMirror, tAurora; uniform float uWet, uThaw; uniform vec2 uMirror; uniform mat4 uMirrorM; uniform vec4 uMirrorP;
uniform vec3 uSunDir, uSunCol, uZenith, uMid, uHorizon, uGlow, uBakeP, uCloudLit, uCloudShade;
uniform vec2 uSkyK, uWind; uniform vec3 uSkyL, uSkyQ, uGlowK; uniform vec4 uSunAz, uCov; uniform vec4 uFogP; uniform float uDark; uniform vec4 uBeamP, uBeamD;
#define nz(p) texture2D(tNoise, p)
/* How much of your headlights falls on a point, before anything stands in the way. */
// 1 on the car the beam belongs to: its own hood and roof sit right behind the lamps and must not shine.
float ownCar(vec3 p){ vec3 d = p - uBeamP.xyz; vec2 f = normalize(uBeamD.xz + vec2(0., 1e-5)); float a = dot(d.xz, f); return smoothstep(-1.80, -1.50, d.y)*step(a, .5)*step(-5.6, a)*step(abs(d.x*f.y - d.z*f.x), 1.75); }
float beamAt(vec3 p){ vec3 d = p - uBeamP.xyz; float l = length(d), c = dot(d, uBeamD.xyz)/max(l, .01); return uBeamP.w*smoothstep(.80, .985, c)*smoothstep(uBeamD.w*2.7, uBeamD.w*.6, l)*smoothstep(.2, 2., l); }
// The clear sky. The panorama starts from this very function, so haze on far hills always meets the same colour behind them.
vec3 skyBase(vec3 rd){
  float h = max(rd.y, 0.), x = dot(rd.xz, uSunAz.xy), mu = dot(rd, uSunDir), low = exp(-h*uSkyK.x);
  vec3 c = mix(uMid, uHorizon, low);
  c = mix(c, uZenith, smoothstep(0., 1., 1. - exp(-h*uSkyK.y*1.6)));
  c *= 1. + (uSkyL*x + uSkyQ*x*x)*exp(-h*2.6);                 // round the horizon, towards and away from the sun
  c *= 1. + uGlowK.y*(mu*mu - .35)*(1. - low);                   // clean air: darkest at a right angle to the sun
  float away = max(-x, 0.)*uGlowK.z; away *= away;               // opposite a low sun the earth's own shadow, and a pink belt above it
  c = mix(c, c*vec3(.70, .78, 1.02), away*exp(-h*h*160.)); c = mix(c, c*vec3(1.16, .95, 1.02), away*exp(-(h - .17)*(h - .17)*70.));
  float a = 1./(1.5625 - 1.5*mu*.8333), b = 1./(1.9025 - 1.9*mu); // dust throws light forwards: a wide lobe and a tight one
  return c + uGlow*uGlowK.x*(a*sqrt(a)*.062*exp(-h*2.2) + b*sqrt(b)*.0010);
}
/* How much cloud stands over a point (metres, at cloud height). The panorama grows its clouds from this and the ground takes its shade from it. */
float overcast(vec2 p, float t){ return smoothstep(uCov.y, uCov.z, textureLod(tNoise, (p - uWind*t)*uCov.x + uSunAz.zw, 0.).r); }
vec3 haze(vec3 col, vec3 wp){
  vec3 d = wp - cameraPosition; float dist = length(d); vec3 rd = d/max(dist, 1e-4);
  float far = pow(dist*uFogP.x, 1.6);
  float k = uFogP.z, e = rd.y*k; e = abs(e) < 1e-5 ? 1e-5 : e;
  float hf = uFogP.w * exp(-max(cameraPosition.y - uFogP.y, -30.)*k) * (1. - exp(-clamp(dist*e, -40., 40.)))/e;
  vec3 f = 1. - exp(-(far + max(hf, 0.))*vec3(.74, 1., 1.30)); // air scatters blue first, so hills go blue before they fade
  return mix(col, skyBase(normalize(vec3(rd.x, max(rd.y, 0.)*.5 + .02, rd.z))), clamp(f, 0., 1.));
}
float cloudShade(vec3 wp){
  return 1. - uCloudShadow*smoothstep(.12, .62, overcast(wp.xz + uSunDir.xz/max(uSunDir.y, .12)*(uCov.w - wp.y), uTime));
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
}`;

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
    f = f.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${PARS}\n${FAR_SHADOW}\n${o.fPars || ''}`);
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
          vec3 q = uBeamP.xyz + vec3(0., 1., 0.) - vWPos; float l = length(q); reflectedLight.directDiffuse += diffuseColor.rgb*vec3(1., .91, .78)*uBeamP.w*.24*(.4 + .6*max(dot(normal, normalize((viewMatrix*vec4(q, 0.)).xyz)), 0.))/(1. + l*l*.012)*smoothstep(30., 8., l)*(1. - .88*ownCar(vWPos)*smoothstep(.6, .95, dot(normal, viewMatrix[1].xyz))); 
          vec2 bf = normalize(uBeamD.xz + vec2(0., 1e-5)); float behind = -dot(q.xz, bf) + 4.6, aside = q.x*bf.y - q.z*bf.x; if (behind < 0.) reflectedLight.directDiffuse += diffuseColor.rgb*vec3(1., .055, .03)*uBeamP.w*.26*exp(behind*.34 - aside*aside*.30)*smoothstep(0., -.6, behind); } // and the tail lamps on the road behind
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
/* The sky is a panorama drawn by sky.js: round the horizon in u, and from two degrees below it to straight up in v, with
   most rows low down. Colour is light that reaches the eye; alpha is how much of what lies behind still shows through. */
export const PANO = `
vec2 panoUV(vec3 rd){ float x = asin(clamp(rd.y, -1., 1.))*.63662, s = x < 0. ? x/.6 : (sqrt(.36 + 1.6*x) - .6)/.8; return vec2(atan(rd.z, rd.x)/6.2831853 + .5, .05 + .95*s); }
vec3 panoDir(vec2 uv){ float s = (uv.y - .05)/.95, e = (s < 0. ? s*.6 : s*(.6 + .4*s))*1.5707963, a = (uv.x - .5)*6.2831853; return vec3(cos(a)*cos(e), sin(e), sin(a)*cos(e)); }`;
export const SKY = `
uniform sampler2D tSky, tSky2; uniform vec3 uSkyT; ${PANO}
// Slide a picture along with the wind from the moment it was drawn for. The nearer overhead, the faster it goes by.
vec4 skyAt(sampler2D t, vec3 rd, float age){ vec2 w = uWind*age/uCov.w*max(rd.y, 0.); return textureLod(t, panoUV(normalize(rd - vec3(w.x, 0., w.y))), 0.); }
vec4 skyPano(vec3 rd){ vec4 c = skyAt(tSky, rd, uSkyT.y); return uSkyT.x > 0. ? mix(c, skyAt(tSky2, rd, uSkyT.z), uSkyT.x) : c; }
vec3 aurora(vec3 rd){ return rd.y < .02 ? vec3(0.) : textureLod(tAurora, vec2(atan(rd.z, rd.x)/6.2831853 + .5, sqrt(rd.y)), 0.).rgb; } // drawn in aurora.js
// The sky with its clouds, without sun, moon or stars.
vec3 skyMap(vec3 rd){ vec4 c = skyPano(rd); return uAurora > 0. ? c.rgb + aurora(rd)*c.a : c.rgb; }`;
const LIGHTS = `
float h31(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y)*p.z); }
vec3 stars(vec3 rd){
  vec3 c = vec3(0.);
  for (int i = 0; i < 2; i++) { // a few bright ones, many faint ones
    vec3 g = rd*(i == 0 ? 95. : 210.), ip = floor(g); float h = h31(ip); if (h < (i == 0 ? .985 : .955)) continue;
    vec3 o = vec3(h31(ip + 7.), h31(ip + 19.), h31(ip + 43.)); float r = length(fract(g) - .3 - .4*o), m = fract(h*977.);
    c += mix(vec3(1., .82, .62), vec3(.68, .82, 1.), o.x)*smoothstep(i == 0 ? .16 : .26, .02, r)*(i == 0 ? .7 + 2.6*m*m : .25 + .5*m)*(.8 + .2*sin(uTime*(1.5 + o.y*2.) + h*900.));
  }
  return c*smoothstep(.01, .28, rd.y);
}
vec3 moon(vec3 rd, float mu, out float solid){
  vec3 r = normalize(cross(vec3(0., 1., 0.), uSunDir)), u = cross(uSunDir, r); vec2 p = vec2(dot(rd, r), dot(rd, u))/.026; float d = length(p); solid = mu > 0. ? smoothstep(1.015, .975, d) : 0.;
  float a = acos(clamp(mu, -1., 1.)); vec3 halo = vec3(.30, .46, .62)*(.42*exp(-a*17.) + .085*exp(-a*4.5)); // moonlight in thin ice
  if (solid <= 0.) return halo;
  vec2 q = mat2(.88, .47, -.47, .88)*p; float z = sqrt(max(1. - min(d*d, 1.), 0.));
  float sea = smoothstep(.36, .54, textureLod(tNoise, q*.085 + vec2(.31, .62), 0.).r*.72 + textureLod(tNoise, q*.21 + .17, 0.).r*.28 + .13*smoothstep(.75, .1, length(q - vec2(-.28, .28))) - .16*smoothstep(-.1, -.7, q.y));
  float rays = smoothstep(.55, .0, length(q - vec2(.12, -.68)))*.16, rough = textureLod(tNoise, q*.5, 0.).g - .5;
  return mix(halo, vec3(1.02, 1.0, .94)*1.15*(mix(1., .34, sea) + rays + rough*.16)*(.72 + .28*z), solid);
}`;

export function makeSky() {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: U,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*vec4(mat3(viewMatrix)*position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; ${PARS} ${SKY} ${LIGHTS}
      void main(){ vec3 rd = normalize(vD); vec4 k = skyPano(rd); vec3 c = vec3(0.); float mu = dot(rd, uSunDir), solid = 0.;
        if (uDark > .5) { /* a new moon: nothing up there */ }
        else if (uMoon > .5) c += moon(rd, mu, solid);
        else { float a = acos(clamp(mu, -1., 1.))/.0125; c += uSunCol*(22.*smoothstep(1.06, .94, a)*(.55 + .45*sqrt(max(1. - a*a, 0.))) + 1.1*exp(-a*.75))*uGlowK.x; } // darker at its rim, with the glare of the eye
        if (uStars > 0.) c += stars(rd)*uStars*(1. - solid);
        if (uAurora > 0.) c += aurora(rd)*(1. - solid);
        gl_FragColor = vec4(k.rgb + c*k.a, 0.); }`, // alpha 0 marks "sky" for the light shafts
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
      void main(){ vec3 rd = normalize(vD); vec3 up = normalize(vec3(rd.x, max(rd.y, .002), rd.z)), c = skyMap(up);
        float s = max(dot(rd, uSunDir), 0.); c += uSunCol*pow(s, 220.)*(uMoon > .5 ? 3. : 9.)*skyPano(up).a;
        // The ground: lit by the sun and the open sky, and lost in haze towards the horizon.
        vec3 g = uGroundC*(.16 + .35*uHorizon + .18*uMid + uSunCol*max(uSunDir.y, 0.)*(uMoon > .5 ? .04 : .3)); g = mix(g, skyBase(vec3(up.x, .02, up.z)), .6*exp(-max(-rd.y, 0.)*9.));
        gl_FragColor = vec4(mix(g, c, smoothstep(-.03, .02, rd.y)), 1.); }`,
  })));
  return s;
}

/* ---------- water ---------- */
export function makeWater(level, heightTex, bakeP, sea = level ? [0.6, 7] : [1, 16]) { // how rough, and the longest wave in metres: lakes are calmer than the sea
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { ...U, tHeight: { value: heightTex }, uLevel: { value: level }, uHP: { value: bakeP }, uPx: { value: 0.0018 }, uSea: { value: new THREE.Vector2(...sea) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; uniform sampler2D tHeight; uniform float uLevel, uPx; uniform vec2 uSea; uniform vec3 uHP; ${PARS} ${SKY}
      void main(){
        vec3 v = vW - cameraPosition; float dist = length(v); vec3 rd = v/dist; float t = uTime;
        /* A dozen waves running roughly with the wind, each a little shorter than the last and pushed along by the ones before, which
           sharpens the crests. A wave too small for this pixel is left out and counted as roughness, so far water never shimmers. */
        vec2 p = vW.xz, wp = p, g = vec2(0.); float px = dist*uPx/max(-rd.y, .02), fq = 6.2832/uSea.y, am = 1., lost = 0., hi = 0., an = 0.;
        float gust = uSea.x*mix(.35, 1.25, smoothstep(.30, .70, nz(p*.0023 + t*vec2(.0011, .0007)).r)); // wind lands in patches
        for (int i = 0; i < 12; i++) {
          vec2 d = normalize(normalize(uWind + 1e-4)*1.3 + vec2(sin(an), cos(an))); float x = dot(d, wp)*fq + t*sqrt(9.8*fq)*.8 + an, w = exp(sin(x) - 1.), dx = w*cos(x), k = smoothstep(1.7, .45, fq*min(px, dist*uPx*6.)), sl = .088*am;
          g += d*dx*sl*k; lost += sl*sl*.12*(1. - k*k); hi += w*am; wp += d*dx*am*.22/fq; an += 4.31; fq *= 1.34; am *= .93; }
        g *= gust; lost = lost*gust*gust + .00035; hi *= .16;
        vec3 N = normalize(vec3(-g.x, 1., -g.y));
        vec2 q = (p - uHP.xy)*uHP.z; float in01 = step(0., q.x)*step(q.x, 1.)*step(0., q.y)*step(q.y, 1.);
        float depth = mix(26., uLevel - texture2D(tHeight, q).r, in01);
        float sg = sqrt(lost), fr = .02 + .98*pow(1. - max(dot(-rd, N), 0.), 5.*exp(-2.69*sg))/(1. + 22.7*pow(sg, 1.5));
        vec3 r = reflect(rd, N); r.y = abs(r.y) + .01; vec3 refl = skyMap(normalize(r));
        if (uMirror.x > 0.) { vec4 mr = mirrored(vW, N.xz*vec2(.35, .8)*min(1., 26./dist + .06), .05 + sg*.9); refl = mix(refl, mr.rgb, mr.a*uMirror.x); }
        vec3 deep = mix(uZenith*.16 + vec3(0., .018, .03), uHorizon*.10, .3), shal = mix(vec3(.05, .34, .33), uMid, .25)*(.25 + .75*(1. - uMoon*.85));
        vec3 body = mix(shal, deep, 1. - exp(-max(depth, 0.)*.16));
        vec2 b = baked(vec3(vW.x, uLevel, vW.z)); body *= mix(.6, 1., b.x); if (uDark > .5) body *= .03 + .5*beamAt(vW)*exp(-length(vW - uBeamP.xyz)*.02);
        vec3 c = mix(body, refl, fr);
        c += shal*(uMid*.5 + uSunCol*b.x*.12)*smoothstep(.55, 1.05, hi*uSea.x)*.35*(1. - fr); // light through the crests
        vec3 hv = normalize(uSunDir - rd); vec2 sd = hv.xz/hv.y + g; float s2 = lost + .0009, sp = exp(-dot(sd, sd)/(2.*s2))/(25.*s2)*(.02 + .98*pow(1. - max(dot(hv, -rd), 0.), 5.)); c += min(uSunCol*sp/max(-rd.y, .08)*b.x*(uDark > .5 ? 0. : 1.), vec3(60.));
        float wave = sin(depth*2.3 - t*1.1 + nz(p*.03).r*9.)*.5 + .5;
        float foam = smoothstep(2.6, .0, depth)*smoothstep(.42, .75, nz(p*.11 + t*.01).g*.7 + wave*.5) + smoothstep(.45, .0, depth)*.8;
        c = mix(c, (uHorizon*.6 + uSunCol*.35*b.x)*(1. - uMoon*.7), clamp(foam, 0., 1.)*(uDark > .5 ? .12 : .75)*in01);
        gl_FragColor = vec4(haze(c, vW), 1.);
      }`,
  }));
  m.position.y = level; return m;
}
