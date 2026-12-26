import * as THREE from 'three';
import { atmos } from './atmos.js';
import { groundShadow, levelAt, shadowOnly, TRIM } from './car.js';
import { trafficShape } from './traffic-body.js';
import { reflective } from './mirror.js';

/* The other people on the road: a small hatchback, a delivery van and a truck, in six colours. */
const PAINT = ['#a5281d', '#d4cfc2', '#25626a', '#c98a1e', '#4c5663', '#26426f'], LIGHTS = { hatch: [0.62, 0.69, 1.9], van: [0.74, 0.87, 2.36], truck: [0.83, 0.82, 3.06] };
/** One material per colour: the mesh marks what is paint and carries the rest itself. */
const material = c => atmos(new THREE.MeshStandardMaterial({ envMapIntensity: 1.1 }), { key: 'traffic', uniforms: { uBody: { value: new THREE.Color(c) } }, vPars: TRIM.vPars, vMain: TRIM.vMain, fPars: TRIM.fPars + 'uniform vec3 uBody;',
  fColor: 'float id = floor(vM.w*255./32. + .5); diffuseColor.rgb = id > .5 ? vec3(0.) : vC.a > .5 ? uBody*(1. - .35*smoothstep(.7, .3, vO.y)) : vC.rgb*vC.rgb;', fRough: 'roughnessFactor = (vC.a > .5 ? .30 : vM.x)*mix(1., .7, uWet);', fNormal: 'metalnessFactor = vC.a > .5 ? .12 : vM.y;',
  fEmissive: 'if (id > .5) totalEmissiveRadiance += id < 1.5 ? vec3(9., 8., 6.2) : id < 2.5 ? vec3(3.2, .12, .06) : vec3(1.6, .55, .04);', fOut: TRIM.fOut });

const nose = new THREE.Vector3();
export class TrafficView {
  constructor(traffic, dark) {
    this.traffic = traffic; this.group = new THREE.Group(); this.mats = PAINT.map(material); const n = traffic.list.length;
    this.cars = traffic.list.map(v => {
      const m = new THREE.Group(), blob = m.blob = new THREE.Mesh(new THREE.PlaneGeometry(v.kind.hw * 2 + 0.9, v.kind.L + 1).rotateX(-Math.PI / 2), groundShadow()), far = trafficShape(v.kind.id, true); m.level = 1;
      m.shapes = [trafficShape(v.kind.id, false), far].map((g, i) => { const x = new THREE.Mesh(g, this.mats[v.colour]); x.receiveShadow = true; x.visible = i === 1; m.add(x); return x; }); m.add(shadowOnly(far)); m.rotation.order = 'YXZ'; blob.position.y = 0.035; m.add(blob); this.group.add(m); return m;
    });
    /* Headlights: a soft flare on each lamp, so you see them coming from far off. */
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n * 3; // and an amber one that blinks while a car makes way
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 12), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.at);
    this.flare = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: { k: { value: dark ? 1 : 0.34 } },
      vertexShader: 'attribute vec4 aP; varying vec2 v; varying float a, amber; void main(){ v = position.xy; amber = step(1.5, aP.w); vec4 e = viewMatrix*vec4(aP.xyz, 1.); float d = -e.z; e.xy += v*(.42 + d*.0085)*step(.001, aP.w); e.z += .3; a = min(aP.w, 1.6)*smoothstep(2., 14., d)*exp(-d*.0016); gl_Position = projectionMatrix*e; }',
      fragmentShader: 'varying vec2 v; varying float a, amber; uniform float k; void main(){ float r = length(v), c = max(0., 1. - r); gl_FragColor = vec4(mix(vec3(1., .93, .78), vec3(1.6, .55, .04), amber)*(pow(c, 2.4)*1.6 + pow(c, 9.)*6.)*a*k, 0.); }' }));
    this.flare.frustumCulled = false; this.flare.renderOrder = 6; this.group.add(this.flare); reflective(this.group);
  }
  /** `scene` is a car to keep clear, so nobody is parked in the middle of an arrest. */
  update(eye, scene) {
    this.traffic.list.forEach((v, i) => {
      const m = this.cars[i], K = v.kind, T = v.tumble || 0, [lx, ly, lz] = LIGHTS[K.id]; m.visible = !scene || Math.hypot(v.x - scene.x, v.z - scene.z) > 45; m.position.set(v.x, v.y, v.z); const l = Math.min(1, levelAt(m.position.distanceTo(eye) * 0.7, m.level)); if (l !== m.level) { m.level = l; m.shapes.forEach((x, i) => { x.visible = i === l; }); }
      if (T) m.position.y += Math.max(0, ...[-1, 1].flatMap(s => [0, K.H].map(h => -(s * K.hw * Math.sin(T) + h * Math.cos(T))))); // rests on whichever side is down
      m.rotation.set(v.pitch, v.yaw, v.roll + T); m.blob.visible = !T; m.updateMatrixWorld(true);
      for (const j of [0, 1]) { nose.set(j ? lx : -lx, ly, lz + 0.05).applyMatrix4(m.matrixWorld); const dx = eye.x - nose.x, dz = eye.z - nose.z, face = (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) / (Math.hypot(dx, dz) || 1); this.at.setXYZW(i * 3 + j, nose.x, nose.y, nose.z, v.tossed || !m.visible ? 0 : Math.max(0, face) ** 1.5); }
      const out = Math.cos(v.yaw) * v.r.rx - Math.sin(v.yaw) * v.r.rz > 0 ? -1 : 1; nose.set(out * (K.hw - 0.06), ly + 0.1, lz - 0.1).applyMatrix4(m.matrixWorld); this.at.setXYZW(i * 3 + 2, nose.x, nose.y, nose.z, v.heard > 0 && v.heard % 0.6 < 0.36 && !v.tossed && m.visible ? 2 : 0);
    });
    this.at.needsUpdate = true;
  }
  dispose() { for (const m of this.cars) m.blob.geometry.dispose(); this.flare.geometry.dispose(); this.flare.material.dispose(); for (const m of this.mats) m.dispose(); }
}
