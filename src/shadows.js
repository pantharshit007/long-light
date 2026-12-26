import * as THREE from 'three';
import { U } from './atmos.js';

/* Sun shadows come from two maps. The far one covers the whole course but holds only what never moves, so it is drawn once
   while the course loads. The near one follows you and is drawn every frame, but only has to reach the next bend. */
export const REACH = 62; // metres towards the sun that the near map covers. Anything taller or farther is the far map's job
const DEPTH = 2 * REACH + 46;

/* Contact edges stay crisp while shadows from things well above the ground, such as arches and bridges, spread out as they
   would under a real sky. The map can only answer "is anything nearer than this?", so asking twice at two depths tells near
   blockers from far ones. The pattern turns every frame and the temporal filter averages it. */
const NEAR = `(2.6/${DEPTH}.)`;
const TAPS = `
  bool soft = shadowRadius > 3.; float small = 0., high = 0., wide = 0., phi = fract( interleavedGradientNoise( gl_FragCoord.xy ) + uFrame ) * 6.2832;
  for ( int i = 0; i < 4; i ++ ) small += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 4, phi ) * 1.7 * texelSize, shadowCoord.z ) );
  shadow = small * .25;
  if ( soft ) {
    for ( int i = 0; i < 3; i ++ ) high += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 3, phi ) * 1.7 * texelSize, shadowCoord.z - ${NEAR} ) );
    for ( int i = 0; i < 5; i ++ ) wide += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 5, phi ) * shadowRadius * texelSize, shadowCoord.z - ${NEAR} ) );
    shadow = wide * .2 * ( 1. - clamp( high / 3. - shadow, 0., 1. ) );
  }
  vec2 rim = abs( shadowCoord.xy - .5 ); shadow = mix( shadow, 1., max( smoothstep( .43, .5, max( rim.x, rim.y ) ), smoothstep( .93, 1., shadowCoord.z ) ) );`;

/** For atmos.js: how much sun gets past everything that never moves. Close by it skips what the near map already has. */
export const FAR_SHADOW = `
uniform highp sampler2DShadow tFar; uniform mat4 uFarM, uNearM; uniform vec4 uFarK; uniform float uFrame;
float farShadow(vec3 wp){
  if (uFarK.x <= 0.) return 1.; vec3 q = (uFarM*vec4(wp, 1.)).xyz, n = (uNearM*vec4(wp, 1.)).xyz; vec2 e = abs(q.xy - .5); if (max(e.x, e.y) > .498) return 1.;
  e = abs(n.xy - .5); q.z -= uFarK.y + uFarK.z*(1. - max(smoothstep(.43, .5, max(e.x, e.y)), smoothstep(.93, 1., n.z)))*clamp(n.z, 0., 1.);
  float a = fract(fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) + uFrame)*6.2832, s = 0.; vec2 px = 1.1/vec2(textureSize(tFar, 0));
  for (int i = 0; i < 4; i++) { float t = a + float(i)*2.39996; s += texture(tFar, vec3(q.xy + vec2(cos(t), sin(t))*sqrt((float(i) + .5)/4.)*px*uFarK.w, q.z)); } return s*.25;
}`;

export function softenShadows() {
  const C = THREE.ShaderChunk, src = C.shadowmap_pars_fragment, a = src.indexOf('vec2 radius = shadowRadius * texelSize;'), b = src.indexOf('* 0.2;', a);
  if (src.includes('bool soft')) return;
  if (a < 0 || b < 0) { console.warn('Shadow shader changed; keeping the standard filter.'); return; }
  C.shadowmap_pars_fragment = src.slice(0, a) + TAPS + src.slice(b + 6);
}

/** The sun and the map that follows you. */
export function sunShadow(light, D) {
  const R = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), D).normalize(), Up = new THREE.Vector3().crossVectors(D, R), c = new THREE.Vector3(), sh = light.shadow; let texel = 1, span = 1;
  light.castShadow = true; Object.assign(sh.camera, { near: 0.5, far: DEPTH + 0.5 }); sh.bias = -0.0009; sh.normalBias = 0.035;
  return {
    size(px, half, soft) { if (sh.map && sh.mapSize.x !== px) { sh.dispose(); sh.map = null; } sh.mapSize.setScalar(px); sh.radius = soft || 2; span = half; Object.assign(sh.camera, { left: -half, right: half, top: half, bottom: -half }); sh.camera.updateProjectionMatrix(); texel = 2 * half / px; },
    /** Move in whole texels so edges do not crawl. */
    follow(p) { c.set(0, 0, 0).addScaledVector(R, Math.round(p.dot(R) / texel) * texel).addScaledVector(Up, Math.round(p.dot(Up) / texel) * texel).addScaledVector(D, Math.round(p.dot(D))); light.target.position.copy(c); light.position.copy(c).addScaledVector(D, REACH + 40); light.updateMatrixWorld(); light.target.updateMatrixWorld(); sh.updateMatrices(light); U.uNearM.value.copy(sh.matrix); },
    get span() { return span; },
  };
}

/** Draw every still thing in `casters` once, as the sun sees it. */
export function farShadow(renderer, casters, track, D, most) {
  const cam = new THREE.OrthographicCamera(), R = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), D).normalize(), Up = new THREE.Vector3().crossVectors(D, R), box = new THREE.Box3(), p = new THREE.Vector3(), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < track.N; i += 4) for (const dx of [-85, 85]) for (const dz of [-85, 85]) for (const dy of [-12, 34]) { p.set(track.x[i] + dx, track.y[i] + dy, track.z[i] + dz); [p.dot(R), p.dot(Up), p.dot(D)].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); }
  const w = hi[0] - lo[0], h = hi[1] - lo[1], px = most / Math.max(w, h), W = Math.round(w * px), H = Math.round(h * px), depth = hi[2] - lo[2] + 160, at = new THREE.Vector3().addScaledVector(R, (lo[0] + hi[0]) / 2).addScaledVector(Up, (lo[1] + hi[1]) / 2).addScaledVector(D, hi[2] + 150);
  Object.assign(cam, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 1, far: depth }); cam.position.copy(at); cam.up.copy(Up); cam.lookAt(p.copy(at).sub(D)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const map = new THREE.WebGLRenderTarget(W, H, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), d = map.depthTexture = new THREE.DepthTexture(W, H, THREE.UnsignedShortType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
  const flat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 }), scene = new THREE.Scene(), put = [];
  for (const root of casters) { root.updateMatrixWorld(true); root.traverse(o => { if (!o.isMesh || !(o.castShadow || root.userData.still)) return; const m = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, o.customDepthMaterial || flat, 0) : new THREE.Mesh(o.geometry, o.customDepthMaterial || flat); if (o.isInstancedMesh) { m.instanceMatrix = o.instanceMatrix; m.count = o.count; } m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; m.matrixWorld.copy(o.matrixWorld); m.frustumCulled = false; scene.add(m); put.push(m); }); }
  scene.matrixWorldAutoUpdate = false; const was = renderer.getRenderTarget(); renderer.setRenderTarget(map); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(was); flat.dispose();
  U.tFar.value = d; U.uFarM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); U.uFarK.value.set(1, 0.7 / depth, DEPTH / depth, 1.6);
  return map;
}
export const noFarShadow = () => { U.uFarK.value.set(0, 0, 0, 0); U.tFar.value = null; };
