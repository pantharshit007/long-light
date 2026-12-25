import * as THREE from 'three';
import { box, cyl, merge, paint } from './util.js';
import { propMat } from './road.js';
import { groundShadow } from './car.js';
import { reflective } from './mirror.js';
import { KINDS } from './traffic.js';

/* The other people on the road: a small hatchback, a delivery van and a truck, in six colours. */
const PAINT = ['#b23a2e', '#d9d3c4', '#2f6f73', '#d79a2b', '#5a6472', '#34507e'], GLASS = '#10161f', TRIM = '#17181d', LAMP = new THREE.Color(9, 8, 6.2), TAIL = new THREE.Color(3.2, 0.12, 0.06);
/** A side view, [z, y] points going round, as wide as the car. */
const slab = (points, hw, colour, x = 0) => {
  const s = new THREE.Shape(points.map(p => new THREE.Vector2(...p))), b = 0.045, g = new THREE.ExtrudeGeometry(s, { depth: (hw - b) * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 1 });
  g.translate(0, 0, -(hw - b)); g.rotateY(-Math.PI / 2); g.translate(x, 0, 0); return paint(g, colour);
};
const wheel = (x, z, r) => [paint(new THREE.CylinderGeometry(r, r, 0.24, 14).rotateZ(Math.PI / 2).translate(x, r, z), '#0c0c0f'), paint(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.26, 10).rotateZ(Math.PI / 2).translate(x, r, z), '#8d9096')];
const wheels = (hw, zs, r) => zs.flatMap(z => [...wheel(hw - 0.13, z, r), ...wheel(0.13 - hw, z, r)]);
const pair = (w, h, d, c, x, y, z) => [box(w, h, d, c, x, y, z), box(w, h, d, c, -x, y, z)];
const LIGHTS = { hatch: [0.62, 0.74, 1.93], van: [0.74, 0.82, 2.38], truck: [0.82, 0.82, 3.08] };
const BUILD = {
  hatch: c => [
    slab([[-1.93, 0.3], [1.93, 0.3], [1.95, 0.62], [1.8, 0.82], [0.95, 0.94], [-1.85, 0.98], [-1.95, 0.7]], 0.88, c),
    slab([[1.0, 0.92], [0.25, 1.4], [-1.45, 1.4], [-1.84, 0.95]], 0.75, GLASS), slab([[0.3, 1.37], [0.16, 1.46], [-1.38, 1.46], [-1.54, 1.37]], 0.72, c),
    ...pair(0.05, 0.5, 0.09, c, 0.75, 1.15, -0.55), box(1.3, 0.2, 0.06, TRIM, 0, 0.52, 1.94), box(1.7, 0.14, 0.1, TRIM, 0, 0.36, -1.93), box(0.46, 0.11, 0.03, '#e8e4d6', 0, 0.5, -1.97), ...pair(0.2, 0.12, 0.16, c, 0.93, 1.0, 0.62),
    ...pair(0.3, 0.17, 0.06, LAMP, 0.62, 0.74, 1.9), ...pair(0.22, 0.2, 0.05, TAIL, 0.68, 0.78, -1.94), ...wheels(0.88, [1.22, -1.2], 0.33)],
  van: c => [
    slab([[-2.38, 0.34], [2.38, 0.34], [2.4, 0.86], [2.05, 1.12], [1.35, 2.0], [1.15, 2.1], [-2.34, 2.1], [-2.4, 1.98]], 0.98, c),
    slab([[2.07, 1.14], [1.4, 1.95], [1.34, 1.93], [1.98, 1.12]].map(([z, y]) => [z + 0.03, y + 0.02]), 0.86, GLASS), ...pair(0.04, 0.56, 0.9, GLASS, 0.97, 1.5, 0.95), ...pair(0.03, 0.09, 4.2, TRIM, 0.985, 0.72, -0.1),
    box(1.5, 0.2, 0.06, TRIM, 0, 0.62, 2.39), box(1.86, 0.18, 0.12, TRIM, 0, 0.4, 2.36), box(1.86, 0.18, 0.12, TRIM, 0, 0.4, -2.38), box(0.03, 1.5, 0.03, TRIM, 0, 1.3, -2.4), ...pair(0.62, 0.5, 0.03, GLASS, 0.44, 1.62, -2.4), ...pair(0.16, 0.28, 0.12, TRIM, 1.06, 1.35, 1.5),
    ...pair(0.3, 0.22, 0.06, LAMP, 0.74, 0.82, 2.36), ...pair(0.14, 0.42, 0.05, TAIL, 0.86, 1.02, -2.39), ...wheels(0.98, [1.52, -1.5], 0.37)],
  truck: c => [
    slab([[1.3, 0.5], [3.06, 0.5], [3.1, 1.3], [2.92, 2.22], [2.7, 2.36], [1.3, 2.36]], 1.04, c), slab([[3.1, 1.36], [2.95, 2.1], [2.88, 2.1], [3.03, 1.36]].map(([z, y]) => [z + 0.03, y]), 0.92, GLASS), ...pair(0.04, 0.6, 0.72, GLASS, 1.03, 1.72, 2.3),
    slab([[-3.08, 0.82], [1.16, 0.82], [1.16, 2.75], [-3.08, 2.75]], 1.08, '#cfc9bb'), ...pair(0.03, 0.26, 4.1, c, 1.085, 1.2, -0.96), box(1.0, 0.24, 4.4, TRIM, 0, 0.66, -0.9), ...[-2.4, -1.4, -0.4, 0.5].flatMap(z => pair(0.03, 1.86, 0.05, '#a9a498', 1.085, 1.78, z)),
    box(1.7, 0.34, 0.06, TRIM, 0, 0.98, 3.1), box(2.08, 0.24, 0.16, TRIM, 0, 0.56, 3.06), box(2.0, 0.2, 0.1, TRIM, 0, 0.62, -3.06), ...pair(0.14, 0.4, 0.14, TRIM, 1.14, 1.75, 2.75),
    ...pair(0.32, 0.2, 0.06, LAMP, 0.82, 0.82, 3.08), ...pair(0.3, 0.16, 0.05, TAIL, 0.84, 0.7, -3.1), ...wheels(1.06, [2.2, -1.7, -2.5], 0.45)],
};
const shapes = new Map(); // built once and kept: there are at most eighteen
const shape = (id, colour) => { const k = id + colour; if (!shapes.has(k)) shapes.set(k, merge(BUILD[id](PAINT[colour]))); return shapes.get(k); };

const nose = new THREE.Vector3();
export class TrafficView {
  constructor(traffic, dark) {
    this.traffic = traffic; this.group = new THREE.Group(); this.mat = propMat({ roughness: 0.5, envMapIntensity: 0.9 }); const n = traffic.list.length;
    this.cars = traffic.list.map(v => {
      const m = new THREE.Mesh(shape(v.kind.id, v.colour), this.mat), blob = m.blob = new THREE.Mesh(new THREE.PlaneGeometry(v.kind.hw * 2 + 0.9, v.kind.L + 1).rotateX(-Math.PI / 2), groundShadow()); m.castShadow = m.receiveShadow = true; m.rotation.order = 'YXZ'; blob.position.y = 0.035; m.add(blob); this.group.add(m); return m;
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
      const m = this.cars[i], K = v.kind, T = v.tumble || 0, [lx, ly, lz] = LIGHTS[K.id]; m.visible = !scene || Math.hypot(v.x - scene.x, v.z - scene.z) > 45; m.position.set(v.x, v.y, v.z);
      if (T) m.position.y += Math.max(0, ...[-1, 1].flatMap(s => [0, K.H].map(h => -(s * K.hw * Math.sin(T) + h * Math.cos(T))))); // rests on whichever side is down
      m.rotation.set(v.pitch, v.yaw, v.roll + T); m.blob.visible = !T; m.updateMatrixWorld(true);
      for (const j of [0, 1]) { nose.set(j ? lx : -lx, ly, lz + 0.05).applyMatrix4(m.matrixWorld); const dx = eye.x - nose.x, dz = eye.z - nose.z, face = (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw)) / (Math.hypot(dx, dz) || 1); this.at.setXYZW(i * 3 + j, nose.x, nose.y, nose.z, v.tossed || !m.visible ? 0 : Math.max(0, face) ** 1.5); }
      const out = Math.cos(v.yaw) * v.r.rx - Math.sin(v.yaw) * v.r.rz > 0 ? -1 : 1; nose.set(out * (K.hw - 0.06), ly + 0.1, lz - 0.1).applyMatrix4(m.matrixWorld); this.at.setXYZW(i * 3 + 2, nose.x, nose.y, nose.z, v.heard > 0 && v.heard % 0.6 < 0.36 && !v.tossed && m.visible ? 2 : 0);
    });
    this.at.needsUpdate = true;
  }
  dispose() { for (const m of this.cars) m.blob.geometry.dispose(); this.flare.geometry.dispose(); this.flare.material.dispose(); this.mat.dispose(); }
}
