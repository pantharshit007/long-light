import * as THREE from 'three';
import { U, PARS } from './atmos.js';
import { rng } from './util.js';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const PREMUL = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export class Particles {
  constructor(max = 1100) {
    this.max = max; this.n = 0; this.p = []; const g = quad(); this.a = new Float32Array(max * 4); this.c = new Float32Array(max * 4); this.d = new Float32Array(max * 4);
    for (const [k, v] of [['aP', this.a], ['aC', this.c], ['aD', this.d]]) { const b = new THREE.InstancedBufferAttribute(v, 4); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); }
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...PREMUL, uniforms: U,
      vertexShader: `attribute vec4 aP, aC, aD; varying vec2 v; varying vec4 vC; varying vec3 vW; varying vec3 vK, vF; varying vec2 vR; void main(){ v = position.xy; vC = aC; vK = aD.xyz; float s = sin(aD.x), c = cos(aD.x); vR = vec2(c, s); vec4 e = viewMatrix*vec4(aP.xyz, 1.); vec2 q = position.xy; vec2 st = vec2(1.);
        if (aD.w > 0.) { vec4 e2 = viewMatrix*vec4(aP.xyz + vec3(0., 0., 0.), 1.); st = vec2(aD.w, 1.); }
        q *= st; e.xy += mat2(c, s, -s, c)*q*aP.w; vW = aP.xyz; vF = transpose(mat3(viewMatrix))*(e.xyz - viewMatrix[3].xyz); gl_Position = projectionMatrix*e; }`,
      fragmentShader: `varying vec2 v; varying vec4 vC; varying vec3 vW; varying vec3 vK, vF; varying vec2 vR; uniform sampler2D tLand; ${PARS} void main(){ float r = length(v); if (r > 1.) discard; float a;
        if (vK.y > .5) { a = pow(1. - r, 2.)*vC.a; gl_FragColor = vec4(vC.rgb*a, 0.); return; }
        // Billows: a coarse shape eaten into by a finer one that turns inside out as the puff ages, lit from the sun's side.
        vec2 nv = v*.11 + vK.z*vec2(7.3, 3.1); float n1 = nz(nv).r, n2 = nz(nv*2.7 + n1*.12).g, n3 = nz(nv*6.1 - n2*.07).a, n = n1*.52 + n2*.31 + n3*.17, thick = 1. - r*r + (n - .5)*2.3; a = smoothstep(.12, .95, thick)*smoothstep(1., .62, r)*vC.a; a *= smoothstep(.42, 1.1, vF.y - texture2D(tLand, (vF.xz - uBakeP.xy)*uBakeP.z).r); /* a puff thins out where it meets the ground instead of being cut by it; the land lies half a metre under the road */ vec2 sl = (viewMatrix*vec4(uSunDir, 0.)).xy; sl = vec2(vR.x*sl.x + vR.y*sl.y, vR.x*sl.y - vR.y*sl.x); float sh = .70 + .55*smoothstep(-.9, 1.1, dot(v, sl) + (n - .5)*1.6) - .18*smoothstep(.4, 1.2, thick); vec3 c = haze(vC.rgb*sh*(uDark > .5 ? .05 + 1.1*beamAt(vW) : 1.), vW); gl_FragColor = vec4(c*a, a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20;
  }
  add(o) { if (this.p.length >= this.max) this.p.shift(); this.p.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0.5, grow: 1, life: 1, r: 1, g: 1, b: 1, a: 0.5, drag: 1.5, grav: 0, add: 0, st: 1, rot: Math.random() * 6, seed: Math.random(), t: 0, ...o }); }
  update(dt) {
    let k = 0; const P = this.p;
    for (let i = 0; i < P.length; i++) {
      const q = P[i]; q.t += dt; if (q.t >= q.life) continue; P[k] = q; const d = Math.exp(-q.drag * dt); q.vx *= d; q.vz *= d; q.vy = q.vy * d - q.grav * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const u = q.t / q.life, fade = Math.min(1, u * 8) * (1 - u) * (1 - u * 0.3), j = k * 4;
      this.a[j] = q.x; this.a[j + 1] = q.y; this.a[j + 2] = q.z; this.a[j + 3] = q.s + q.grow * u; this.c[j] = q.r; this.c[j + 1] = q.g; this.c[j + 2] = q.b; this.c[j + 3] = q.a * fade; this.d[j] = q.rot; this.d[j + 1] = q.add; this.d[j + 2] = q.seed; this.d[j + 3] = q.st; k++;
    }
    P.length = k; const g = this.mesh.geometry; g.instanceCount = k; for (const n of ['aP', 'aC', 'aD']) { const b = g.attributes[n]; b.clearUpdateRanges(); b.addUpdateRange(0, k * 4); b.needsUpdate = true; } this.mesh.visible = k > 0;
  }
  clear() { this.p.length = 0; }
}

/** Falling or drifting things that wrap around the camera, stretched by relative speed. */
export function makeWeather(type, count) {
  const K = { petal: { box: [46, 22, 46], vel: [1.6, -1.1, 0.7], size: 0.055, col: ['#ffc9d6', '#fff0f0'], st: 0.35, swirl: 1.6 }, dust: { box: [60, 16, 60], vel: [3.2, 0.1, 1.2], size: 0.035, col: ['#ffdfb0', '#e8b27a'], st: 0.6, swirl: 0.8 }, mote: { box: [40, 14, 40], vel: [0.6, 0.12, 0.3], size: 0.03, col: ['#ffd9a0', '#ffb870'], st: 0.4, swirl: 1.2 }, snow: { box: [44, 24, 44], vel: [1.8, -2.8, 0.9], size: 0.042, col: ['#eaf4ff', '#cfe0f5'], st: 1, swirl: 0.9 }, rain: { box: [34, 18, 34], vel: [2.4, -25, 1.2], size: 0.03, col: ['#c9d8ec', '#eaf2ff'], st: 2.6, swirl: 0.15 }, leaf: { box: [42, 20, 42], vel: [0.9, -1.0, 0.5], size: 0.05, col: ['#9fbf4a', '#e0c25a'], st: 0.3, swirl: 2 }, sand: { box: [60, 12, 60], vel: [13, -0.4, 5], size: 0.03, col: ['#ffd9a2', '#d9a066'], st: 1.7, swirl: 1.4 } }[type], r = rng(2), g = quad(), a = new Float32Array(count * 4);
  for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = count; const cv = { value: new THREE.Vector3() };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...PREMUL, uniforms: { ...U, uBox: { value: new THREE.Vector3(...K.box) }, uVel: { value: new THREE.Vector3(...K.vel) }, uCV: cv, uCa: { value: new THREE.Color(K.col[0]) }, uCb: { value: new THREE.Color(K.col[1]) }, uK: { value: new THREE.Vector3(K.size, K.st, K.swirl) }, uGlowy: { value: type === 'mote' || type === 'dust' ? 1 : 0 } },
    vertexShader: `attribute vec4 aS; uniform float uTime; uniform vec3 uBox, uVel, uCV, uK; varying vec2 v; varying float vA, vS; varying vec3 vW; void main(){ v = position.xy; vS = aS.w; vec3 p = aS.xyz*uBox + uVel*uTime*(.7 + .6*aS.w); p += vec3(sin(uTime*1.3 + aS.x*40.), sin(uTime*.9 + aS.y*50.)*.4, cos(uTime*1.1 + aS.z*60.))*uK.z*.5; p = mod(p - cameraPosition + uBox*.5, uBox) - uBox*.5; float d = length(p); vA = smoothstep(uBox.x*.5, uBox.x*.28, d)*smoothstep(1.2, 3.5, d); vW = p + cameraPosition;
      vec4 a = projectionMatrix*viewMatrix*vec4(vW, 1.), b = projectionMatrix*viewMatrix*vec4(vW + (uCV - uVel)*.0085*uK.y, 1.); vec2 asp = vec2(projectionMatrix[1][1]/projectionMatrix[0][0], 1.); vec2 dir = (b.xy/b.w - a.xy/a.w)*asp; float L = length(dir); float sz = uK.x*(.6 + .8*aS.w)*projectionMatrix[1][1]/a.w; if (a.w < .5 || b.w < .5) { gl_Position = vec4(2., 2., 2., 1.); return; } L = min(L, .25); vec2 u = L > 1e-4 ? normalize(dir) : vec2(1., 0.), n = vec2(-u.y, u.x); vA *= sz/(sz + L*.35); float tw = uGl(aS.w, uTime); vec2 o = u*position.x*(sz + L*.5) + n*position.y*sz*tw; gl_Position = vec4(a.xy + o/asp*a.w, a.z, a.w); }`.replace('void main', 'float uGl(float s, float t){ return .45 + .55*abs(sin(t*(2. + s*3.) + s*30.)); } void main'),
    fragmentShader: `varying vec2 v; varying float vA, vS; varying vec3 vW; uniform vec3 uCa, uCb; uniform float uGlowy; ${PARS} void main(){ float r = dot(v, v); if (r > 1.) discard; float a = smoothstep(1., .45, r)*vA; vec3 rd = normalize(vW - cameraPosition); float th = pow(max(dot(rd, uSunDir), 0.), 4.); vec3 c = mix(uCa, uCb, vS)*(uSunCol*(.35 + 1.4*th)*(1. - uMoon) + mix(uMid, uHorizon, .6)*.8 + vec3(.55, .65, .75)*uMoon); if (uDark > .5) c *= .02 + 2.2*beamAt(vW)/(1. + .02*dot(vW - uBeamP.xyz, vW - uBeamP.xyz)); a *= mix(.9, .25 + th, uGlowy); gl_FragColor = vec4(c*a, a*(1. - uGlowy)); }` }));
  m.frustumCulled = false; m.renderOrder = 21; m.userData.cv = cv.value; return m;
}

export class Skids {
  constructor(color, max = 1500) {
    this.max = max; this.i = 0; this.P = new Float32Array(max * 12); this.B = new Float32Array(max * 8).fill(-99); const I = new Uint32Array(max * 6); for (let i = 0; i < max; i++) I.set([0, 1, 2, 2, 1, 3].map(k => k + i * 4), i * 6);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aB', new THREE.BufferAttribute(this.B, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(I, 1));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { ...U, uC: { value: new THREE.Color(color) } }, vertexShader: 'attribute vec2 aB; varying float a; varying vec3 vW; uniform float uTime; void main(){ a = aB.y*smoothstep(24., 10., uTime - aB.x); vW = position; gl_Position = projectionMatrix*viewMatrix*vec4(position, 1.); }', fragmentShader: `varying float a; varying vec3 vW; uniform vec3 uC; ${PARS} void main(){ if (a < .01) discard; gl_FragColor = vec4(haze(uC, vW), a); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.last = new Map();
  }
  mark(key, x, y, z, rx, rz, w, a, t) {
    const l = this.last.get(key), n = [x - rx * w, y, z - rz * w, x + rx * w, y, z + rz * w]; if (l && t - l.t < 0.2) { const d = Math.hypot(x - l.x, z - l.z); if (d < 0.35) return; if (d < 6) { const k = this.i; this.P.set([...l.n, ...n], k * 12); this.B.set([l.t, l.a, l.t, l.a, t, a, t, a], k * 8); this.i = (k + 1) % this.max; const g = this.mesh.geometry.attributes; g.position.addUpdateRange(k * 12, 12); g.aB.addUpdateRange(k * 8, 8); g.position.needsUpdate = g.aB.needsUpdate = true; } } this.last.set(key, { x, z, n, t, a });
  }
  endFrame() { const g = this.mesh.geometry.attributes; if (this.flush) { g.position.clearUpdateRanges(); g.aB.clearUpdateRanges(); } this.flush = true; }
}


/** Two ribbons of light left by the tail lamps while boost burns. */
export class Trails {
  constructor(n = 30) {
    this.n = n; this.len = 0; this.k = 0; this.P = new Float32Array(n * 4 * 3); this.A = new Float32Array(n * 4 * 2); const I = [], g = new THREE.BufferGeometry();
    for (let r = 0; r < 2; r++) for (let i = 0; i < n - 1; i++) { const a = r * n * 2 + i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) this.A.set([1 - i / (n - 1), -1, 1 - i / (n - 1), 1], (r * n + i) * 4);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aU', new THREE.BufferAttribute(this.A, 2)); g.setIndex(I); this.col = new THREE.Color();
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { uC: { value: this.col }, uK: { value: 0 }, uAway: { value: 0 } }, vertexShader: 'attribute vec2 aU; varying vec2 u; varying float d; void main(){ u = aU; vec4 p = viewMatrix*vec4(position, 1.); d = -p.z; gl_Position = projectionMatrix*p; }', fragmentShader: 'varying vec2 u; varying float d; uniform vec3 uC; uniform float uK, uAway; void main(){ float e = max(1. - u.y*u.y, 0.), a = (e*e*e + .35*e)*pow(max(u.x, 0.), 3.2)*uK*smoothstep(uAway, uAway*2.4 + .5, d); gl_FragColor = vec4(uC*a, 0.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 18; this.mesh.visible = false; this.h = [[], []];
  }
  reset() { this.h = [[], []]; this.k = 0; this.mesh.visible = false; }
  /** pts: the two lamp positions; right: the car's right vector. */
  update(pts, rx, rz, on, col, dt, away = 0) { // `away`: metres from the camera within which it fades, so that nobody drives through someone else's lines
    if (dt <= 0) return; this.k += ((on ? 1 : 0) - this.k) * (1 - Math.exp(-(on ? 9 : 4) * dt)); const show = this.mesh.visible = this.k > 0.02; if (!show) { this.h = [[], []]; return; } if (on) this.col.setRGB(...col); this.mesh.material.uniforms.uK.value = this.k * 0.24; this.mesh.material.uniforms.uAway.value = away; const n = this.n;
    pts.forEach((p, r) => { const h = this.h[r]; h.unshift([p[0], p[1], p[2], rx, rz]); if (h.length > n) h.pop(); for (let i = 0; i < n; i++) { const q = h[Math.min(i, h.length - 1)], w = 0.085 * (1 - i / n * 0.6); this.P.set([q[0] - q[3] * w, q[1], q[2] - q[4] * w, q[0] + q[3] * w, q[1], q[2] + q[4] * w], (r * n + i) * 6); } }); this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
