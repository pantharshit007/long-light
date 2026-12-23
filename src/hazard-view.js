import * as THREE from 'three';
import { box, cyl, merge, paint } from './util.js';
import { propMat } from './road.js';
import { RAMP_LENGTH, RAMP_HALF_WIDTH, rampRise } from './hazards.js';

function ramp(track, p) {
  const { bank } = p;
  // Twist the deck from a level entry to a raised outer lip. The rails and
  // chevrons follow the same surface so the driver can read the bank at speed.
  const deck = paint(new THREE.BoxGeometry(2 * RAMP_HALF_WIDTH, 0.2, RAMP_LENGTH, 6, 1, 12).translate(0, -0.1, RAMP_LENGTH / 2),
    bank ? '#542047' : '#26364b');
  const edge = bank ? new THREE.Color(4, 0.15, 1.8) : '#26f4ee';
  const parts = [deck];
  for (const s of [-1, 1]) {
    parts.push(paint(new THREE.BoxGeometry(0.19, 0.1, RAMP_LENGTH, 1, 1, 12)
      .translate(s * (RAMP_HALF_WIDTH - 0.15), 0.03, RAMP_LENGTH / 2), edge));
    for (const z of [1.5, 4.3, 7.1]) parts.push(box(1.98, 0.045, 0.55, '#ebffff', s * 0.8, 0.04, z, s * 0.6));
  }
  const shape = merge(parts), pos = shape.attributes.position, q = {};
  for (let i = 0; i < pos.count; i++) {
    // Sample the same curved, banked road as the tyres. Local +X is road left.
    const lat = -pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    track.pos(p.f + (z - RAMP_LENGTH) / track.ds, p.lat + lat, q);
    const lift = y < -0.1 ? 0 : 0.06 + z / RAMP_LENGTH * rampRise(bank, lat);
    pos.setXYZ(i, q.px, q.py + y + lift, q.pz);
  }
  shape.computeVertexNormals();
  shape.computeBoundingSphere();
  return shape;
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
    const drum = barrel(), mat = propMat();
    for (const p of this.items) {
      const mesh = new THREE.Mesh(p.kind === 'ramp' ? ramp(hazards.track, p) : drum, mat);
      if (p.kind !== 'ramp') {
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.set(-Math.atan(p.grade), p.yaw, -Math.atan(p.slope), 'YXZ');
      }
      this.group.add(mesh);
    }
    this.update();
  }
  update() {
    this.items.forEach((p, i) => { this.group.children[i].visible = !p.gone; });
  }
}
