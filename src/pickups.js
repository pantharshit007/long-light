import * as THREE from 'three';
import { U, PARS } from './atmos.js';
import { propMat } from './road.js';
import { cyl, merge, paint } from './util.js';

import { createPickups, collectPickups, PICKUP_RADIUS } from './charges.js';
export { layPickups, SMALL, BACK } from './charges.js';

function canister(body, glow) {
  const lit = new THREE.Color(glow).multiplyScalar(3.2); lit.r = Math.max(lit.r, 1.6); // red above 1.5 marks a lit surface
  const band = (h, y) => paint(new THREE.CylinderGeometry(0.315, 0.315, h, 16), '#fff', () => lit);
  const g = [cyl(0.3, 0.3, 0.86, 16, body), cyl(0.13, 0.3, 0.17, 16, body, 0, 0.515), cyl(0.3, 0.22, 0.08, 16, body, 0, -0.47), cyl(0.08, 0.08, 0.16, 10, '#d8d2c8', 0, 0.66), cyl(0.15, 0.15, 0.06, 10, '#d8d2c8', 0, 0.75)];
  for (const y of [-0.24, 0.24]) { const b = band(0.16); b.translate(0, y, 0); g.push(b); }
  return merge(g);
}

export class Pickups {
  constructor(course, track) {
    this.t = track; this.list = createPickups(track, course.seed);
    this.group = new THREE.Group(); const mat = propMat({ roughness: 0.35 }), small = this.list.filter(p => !p.big), big = this.list.filter(p => p.big);
    this.sets = [[small, canister('#1c4f9c', '#3fb4ff')], [big, canister('#8a5410', '#ffb52e')]].map(([list, geo]) => { const m = new THREE.InstancedMesh(geo, mat, list.length); m.castShadow = true; m.frustumCulled = false; this.group.add(m); return { list, m }; });
    /* a soft light on the road and in the air, so they read from far away */
    const n = this.list.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(n * 2 * 4); this.b = new Float32Array(n * 2 * 4); this.list.forEach((p, i) => { const c = new THREE.Color(p.big ? '#ffb02a' : '#3aa8ff'); for (const k of [0, 1]) { this.a.set([p.x, p.y + (k ? 0.13 : p.big ? 1.65 : 1.35), p.z, 1], (i * 2 + k) * 4); this.b.set([c.r, c.g, c.b, k], (i * 2 + k) * 4); } });
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(this.b, 4)); g.instanceCount = n * 2;
    this.glow = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: U,
      vertexShader: `attribute vec4 aP, aC; varying vec2 v; varying vec4 c; varying vec3 vW; void main(){ v = position.xy; c = vec4(aC.rgb*aP.w, aC.a); vec4 e = viewMatrix*vec4(aP.xyz, 1.); if (aC.a > .5) e = viewMatrix*vec4(aP.xyz + vec3(position.x, 0., position.y)*${PICKUP_RADIUS.toFixed(2)}, 1.); else e.xy += position.xy*vec2(2.3, 2.6); vW = aP.xyz; gl_Position = projectionMatrix*e; }`,
      fragmentShader: `varying vec2 v; varying vec4 c; varying vec3 vW; ${PARS} void main(){ float r = length(v); if (r > 1.) discard; float a = c.a > .5 ? smoothstep(1., .92, r)*(smoothstep(.72, .82, r)*.9 + .22) : pow(1. - r, 1.7)*.85; float f = exp(-distance(vW, cameraPosition)*.004); gl_FragColor = vec4(c.rgb*a*f*1.5, a*f*.75*step(.001, c.r + c.g + c.b)); }` }));
    this.glow.frustumCulled = false; this.glow.renderOrder = 6; this.group.add(this.glow); this.m4 = new THREE.Matrix4(); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.k = new THREE.Vector3(); this.update(0, 0);
  }
  reset() { for (const p of this.list) { p.gone = 0; p.s = 1; } }
  collect(cars, onTake) { collectPickups(this.list, cars, onTake); }
  update(time, dt) {
    this.list.forEach((p, i) => { p.gone = Math.max(0, p.gone - dt); p.s = p.gone > 0 ? Math.max(0, p.s - dt * 9) : Math.min(1, p.s + dt * 2.5); this.a[i * 8 + 3] = this.a[i * 8 + 7] = p.s; });
    for (const { list, m } of this.sets) { list.forEach((p, i) => { const s = p.s * (p.big ? 2.1 : 1.6); this.e.set(0.22, time * 2.4 + p.spin, 0.12); m.setMatrixAt(i, this.m4.compose(this.v.set(p.x, p.y + (p.big ? 1.6 : 1.3) + Math.sin(time * 2.6 + p.spin) * 0.07, p.z), this.q.setFromEuler(this.e), this.k.setScalar(Math.max(s, 1e-4)))); }); m.instanceMatrix.needsUpdate = true; }
    this.glow.geometry.attributes.aP.needsUpdate = true;
  }
}
