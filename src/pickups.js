import * as THREE from 'three';
import { U, PARS } from './atmos.js';
import art from './art/nitro.webp'; // blue bottle on the left half, gold on the right

import { createPickups, collectPickups, PICKUP_RADIUS } from './charges.js';
export { layPickups, SMALL, BACK } from './charges.js';

let tex; const bottles = () => { if (!tex) { tex = new THREE.TextureLoader().load(art); tex.premultiplyAlpha = true; tex.anisotropy = 4; tex.userData.shared = true; } return tex; };

/** The bottles are pictures of tinted glass that always face the camera, and you can see the road through them. They sway a little, and a glint runs across them. */
function sprites(list) {
  const g = new THREE.InstancedBufferGeometry(), n = list.length; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(p => [p.big ? 1 : 0, p.spin])), 2)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...U, tCan: { value: bottles() } },
    vertexShader: `attribute vec4 aP; attribute vec2 aK; uniform float uTime; varying vec2 v, vK; varying vec3 vW; void main(){ vK = aK; v = position.xy; float h = mix(1.12, 1.5, aK.x)*aP.w, a = sin(uTime*1.7 + aK.y)*.13; vec2 q = vec2(v.x*h*${(200 / 512).toFixed(4)}, v.y*h); q = mat2(cos(a), sin(a), -sin(a), cos(a))*q;
      vec3 r = normalize(vec3(viewMatrix[0][0], 0., viewMatrix[2][0])); vW = aP.xyz + r*q.x + vec3(0., q.y, 0.); gl_Position = projectionMatrix*viewMatrix*vec4(vW, 1.); }`,
    fragmentShader: `varying vec2 v, vK; varying vec3 vW; uniform sampler2D tCan; ${PARS} void main(){ vec4 t = texture2D(tCan, vec2((v.x*.5 + .5 + vK.x)*.5, v.y*.5 + .5)); if (t.a < .02) discard; vec3 c = pow(t.rgb/t.a, vec3(2.2)); // still sRGB, so soft edges keep their colour
      float run = fract(uTime*.38 + vK.y*.16)*6. - 1.6; c *= .92 + .4*smoothstep(.8, 1., min(c.r, min(c.g, c.b))); c += (.05 + c)*exp(-pow((v.x*.4 + v.y - run)*5., 2.))*.45; gl_FragColor = vec4(haze(c, vW)*t.a, t.a); }` }));
  m.frustumCulled = false; m.renderOrder = 7; return m;
}

export class Pickups {
  constructor(course, track) {
    this.t = track; this.list = createPickups(track, course.seed);
    this.group = new THREE.Group(); this.cans = sprites(this.list); this.group.add(this.cans);
    /* a soft light on the road and in the air, so they read from far away */
    const n = this.list.length, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new Float32Array(n * 2 * 4); this.b = new Float32Array(n * 2 * 4); this.list.forEach((p, i) => { const c = new THREE.Color(p.big ? '#ffb02a' : '#3aa8ff'); for (const k of [0, 1]) { this.a.set([p.x, p.y + (k ? 0.13 : p.big ? 1.65 : 1.35), p.z, 1], (i * 2 + k) * 4); this.b.set([c.r, c.g, c.b, k], (i * 2 + k) * 4); } });
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(this.b, 4)); g.instanceCount = n * 2;
    this.glow = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: U,
      vertexShader: `attribute vec4 aP, aC; varying vec2 v; varying vec4 c; varying vec3 vW; void main(){ v = position.xy; c = vec4(aC.rgb*aP.w, aC.a); vec4 e = viewMatrix*vec4(aP.xyz, 1.); if (aC.a > .5) e = viewMatrix*vec4(aP.xyz + vec3(position.x, 0., position.y)*${PICKUP_RADIUS.toFixed(2)}, 1.); else e.xy += position.xy*vec2(2.3, 2.6); vW = aP.xyz; gl_Position = projectionMatrix*e; }`,
      fragmentShader: `varying vec2 v; varying vec4 c; varying vec3 vW; ${PARS} void main(){ float r = length(v); if (r > 1.) discard; float a = c.a > .5 ? smoothstep(1., .92, r)*(smoothstep(.72, .82, r)*.9 + .22) : pow(1. - r, 1.7)*.5; float f = exp(-distance(vW, cameraPosition)*.004); gl_FragColor = vec4(c.rgb*a*f*1.5, a*f*.75*step(.001, c.r + c.g + c.b)); }` }));
    this.glow.frustumCulled = false; this.glow.renderOrder = 6; this.group.add(this.glow); this.update(0, 0);
  }
  reset() { for (const p of this.list) { p.gone = 0; p.s = 1; } }
  collect(cars, onTake) { collectPickups(this.list, cars, onTake); }
  update(time, dt) {
    const P = this.cans.geometry.attributes.aP;
    this.list.forEach((p, i) => { p.gone = Math.max(0, p.gone - dt); p.s = p.gone > 0 ? Math.max(0, p.s - dt * 9) : Math.min(1, p.s + dt * 2.5); this.a[i * 8 + 3] = this.a[i * 8 + 7] = p.s; P.setXYZW(i, p.x, p.y + (p.big ? 1.75 : 1.4) + Math.sin(time * 2.6 + p.spin) * 0.07, p.z, p.s); }); P.needsUpdate = true;
    this.glow.geometry.attributes.aP.needsUpdate = true;
  }
}
