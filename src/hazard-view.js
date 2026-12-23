import * as THREE from 'three';
import { box, cyl, merge } from './util.js';
import { propMat } from './road.js';

function ramp() {
  const deck = box(4.3, 1.3, 9, '#26364b', 0, 0.55, 4.5);
  const pos = deck.attributes.position;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0) pos.setY(i, 0.04 + pos.getZ(i) * 1.16 / 9);
  deck.computeVertexNormals();
  const trim = [];
  for (const s of [-1, 1]) {
    trim.push(box(0.19, 0.1, 9, '#26f4ee', s * 2, 0, 4.5));
    for (const z of [1.5, 4.3, 7.1]) trim.push(box(1.98, 0.045, 0.55, '#ebffff', s * 0.8, 0, z, s * 0.6));
  }
  return merge([deck, merge(trim).rotateX(-Math.atan(1.16 / 9)).translate(0, 0.06, 0)]);
}

function barrel() {
  const parts = [cyl(0.44, 0.52, 1.25, 12, '#ff5314', 0, 0.64), box(1.1, 0.14, 1.1, '#292937', 0, 0.07)];
  for (const y of [0.52, 0.99]) parts.push(cyl(0.54 - y * 0.064, 0.55 - y * 0.064, 0.21, 12, '#fff8da', 0, y));
  parts.push(cyl(0.47, 0.47, 0.09, 12, '#eb4610', 0, 1.25));
  return merge(parts);
}

export class HazardView {
  constructor(hazards) {
    this.group = new THREE.Group();
    this.items = hazards.items;
    const shapes = { ramp: ramp(), barrel: barrel() }, mat = propMat();
    for (const p of this.items) {
      const mesh = new THREE.Mesh(shapes[p.kind], mat);
      mesh.position.set(p.x, p.y, p.z);
      mesh.rotation.set(-Math.atan(p.grade), p.yaw, -Math.atan(p.slope), 'YXZ');
      this.group.add(mesh);
    }
    this.update();
  }
  update() {
    this.items.forEach((p, i) => { this.group.children[i].visible = !p.gone; });
  }
}
