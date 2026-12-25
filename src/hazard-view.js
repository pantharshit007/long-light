import * as THREE from 'three';
import { atmos } from './atmos.js';
import { LOG, logAt, logHeight, logKick } from './logs.js';
import { box, canvasTex, cyl, merge, paint, rng } from './util.js';
import { propMat } from './road.js';
import { RAMP_LENGTH, RAMP_HALF_WIDTH, rampRise } from './hazards.js';

function ramp(track, p) {
  const { bank } = p, dark = track.course.dark;
  // Twist the deck from a level entry to a raised outer lip. The rails and
  // chevrons follow the same surface so the driver can read the bank at speed.
  const deck = paint(new THREE.BoxGeometry(2 * RAMP_HALF_WIDTH, 0.2, RAMP_LENGTH, 6, 1, 12).translate(0, -0.1, RAMP_LENGTH / 2),
    bank ? '#542047' : '#26364b');
  const edge = bank ? new THREE.Color(4, 0.15, 1.8) : dark ? new THREE.Color(1.6, 3.4, 3.3) : '#26f4ee';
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

function barrel(dark) {
  const parts = [cyl(0.44, 0.52, 1.25, 12, '#ff5314', 0, 0.64), box(1.1, 0.14, 1.1, '#292937', 0, 0.07)];
  for (const y of [0.52, 0.99]) parts.push(cyl(0.54 - y * 0.064, 0.55 - y * 0.064, 0.21, 12, '#fff8da', 0, y));
  parts.push(cyl(0.47, 0.47, 0.09, 12, '#eb4610', 0, 1.25));
  if (dark) parts.push(cyl(0.1, 0.12, 0.16, 8, new THREE.Color(9, 3.6, 0.35), 0, 1.36)); // a warning lamp, where there is no other light
  return merge(parts);
}

/** Two bare trunks and a beam, tall enough for the log to swing nearly level. Local +x is the left of the road. */
function gallows(track, p) {
  const r = rng(p.f), E = track.edge + 2.7, top = LOG.low + LOG.radius + LOG.rope, g = [], bark = '#7b6a55', wood = '#5d4a35', rope = '#b79a62';
  for (const s of [-1, 1]) {
    const trunk = new THREE.CylinderGeometry(0.52, 0.98, top + 8, 11, 9), P = trunk.attributes.position; // it widens into roots at the foot
    for (let i = 0; i < P.count; i++) { const y = P.getY(i) + (top + 8) / 2 - 7, a = Math.atan2(P.getZ(i), P.getX(i)), flare = 1 + 1.25 * Math.exp(-Math.max(0, y + 1.2) * 0.42) * (0.55 + 0.45 * Math.cos(a * 5)), lean = Math.sin(y * 0.16 + p.f + s) * 0.22; P.setXYZ(i, s * E + P.getX(i) * flare + lean, y, P.getZ(i) * flare); }
    trunk.computeVertexNormals(); g.push(paint(trunk, bark, (x, y, z) => (y < 3.2 ? 0.62 : 0.86) + 0.26 * Math.sin(y * 2.3 + x * 3 + z * 5) * 0.5));
    for (const [y, c] of [[2.6, '#d8361f'], [3.25, '#fff3d8'], [3.9, '#d8361f']]) g.push(cyl(0.86 - y * 0.012, 0.88 - y * 0.012, 0.65, 11, c, s * E + Math.sin(y * 0.16 + p.f + s) * 0.22, y));
    for (let k = 0; k < 5; k++) g.push(cyl(0.6, 0.6, 0.11, 10, rope, s * E + Math.sin(top * 0.16 + p.f + s) * 0.22, top - 0.5 + k * 0.2));
    for (let k = 0; k < 4; k++) { const len = 4 + r() * 9; g.push(cyl(0.028, 0.02, len, 5, '#41582a', s * (E - 0.7 - r() * 1.6), top - len / 2, (r() - 0.5) * 0.6)); } // vines, clear of the road
  }
  g.push(paint(new THREE.CylinderGeometry(0.34, 0.42, E * 2 + 3.4, 10).rotateZ(Math.PI / 2).translate(0, top + 0.12, 0), wood, x => 0.86 + 0.2 * Math.sin(x * 1.7)));
  for (const x of [-1.35, 1.35]) for (let k = 0; k < 4; k++) g.push(paint(new THREE.TorusGeometry(0.42, 0.055, 4, 10).rotateY(Math.PI / 2).translate(x + (k - 1.5) * 0.1, top + 0.12, 0), rope));
  for (let k = -5; k <= 5; k++) { const x = k * 1.62, f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute([x - 0.42, top - 0.3, 0, x + 0.42, top - 0.3, 0, x, top - 1.5, 0], 3)); f.computeVertexNormals(); g.push(paint(f, k % 2 ? '#fff0cf' : '#e23a20')); }
  return merge(g);
}
function trunk() {
  const L = LOG.half * 2, R = LOG.radius, g = [], body = new THREE.CylinderGeometry(R, R, L, 16, 36).rotateZ(Math.PI / 2);
  g.push(paint(body, '#7a5a3c', (x, y, z) => { const a = Math.atan2(z, y), band = Math.abs(x) > 0.62; return band && Math.abs(x) < LOG.half - 0.01 ? Math.floor((Math.abs(x) - 0.62) / 0.32) % 2 ? new THREE.Color('#ffffff') : new THREE.Color(1.6, 0.13, 0.03) /* over 1.5 it glows, so haze and rain can't hide it */ : Math.abs(x) >= LOG.half - 0.01 ? new THREE.Color('#d9b27a') : 0.72 + 0.34 * Math.abs(Math.sin(a * 6 + x * 2)); }));
  for (const s of [-1, 1]) for (const [r, c] of [[0.4, '#c99f66'], [0.27, '#e6c48e'], [0.13, '#b98a52']]) g.push(paint(new THREE.CircleGeometry(r, 16).rotateY(s * Math.PI / 2).translate(s * (LOG.half + 0.004 + (0.4 - r) * 0.02), 0, 0), c));
  for (const x of [-1.35, 1.35]) for (let k = 0; k < 3; k++) g.push(paint(new THREE.TorusGeometry(R + 0.02, 0.05, 5, 14).rotateY(Math.PI / 2).translate(x + (k - 1) * 0.1, 0, 0), '#b79a62'));
  return merge(g);
}
function warning(track, p, dark) {
  const tex = canvasTex(256, 256, c => {
    c.translate(128, 128); c.rotate(Math.PI / 4); c.fillStyle = '#14110a'; c.fillRect(-88, -88, 176, 176); c.fillStyle = '#ffc61e'; c.fillRect(-81, -81, 162, 162); c.rotate(-Math.PI / 4);
    c.strokeStyle = c.fillStyle = '#14110a'; c.lineCap = 'round'; c.lineWidth = 7; c.beginPath(); c.moveTo(-16, -78); c.lineTo(22, 6); c.moveTo(16, -78); c.lineTo(54, 6); c.stroke(); c.lineWidth = 30; c.beginPath(); c.moveTo(14, 18); c.lineTo(62, 18); c.stroke(); // a log on two ropes
    c.lineWidth = 9; c.beginPath(); c.arc(0, -60, 108, Math.PI * 0.62, Math.PI * 0.82); c.stroke(); c.beginPath(); c.moveTo(-68, 26); c.lineTo(-74, 60 - 8); c.lineTo(-46, 40); c.fill();
  }), E = track.edge + 1.5, f = p.f - 92 / track.ds; let sd = 1; if (track.gap(f, sd)) sd = -1;
  const q = track.pos(f, sd * E, {}), g = new THREE.Group(), face = new THREE.Mesh(new THREE.CircleGeometry(1.32, 4), atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: dark ? 0.6 : 0.16, roughness: 0.6 }), { key: 'logsign' }));
  // the square of a four-sided circle stands on its corner, so its texture only needs to fit the same diamond
  const uv = face.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 0.972, 0.5 + (uv.getY(i) - 0.5) * 0.972);
  face.position.y = 2.55; face.rotation.y = Math.PI; const pole = new THREE.Mesh(box(0.11, 3.6, 0.09, '#6b6258', 0, 0.9, 0.07), propMat()); g.add(face, pole); g.position.set(q.px, q.py, q.pz); g.rotation.y = q.yaw; return g;
}

export class HazardView {
  constructor(hazards) {
    this.group = new THREE.Group(); this.hazards = hazards;
    this.items = hazards.items;
    const { track } = hazards, dark = track.course.dark, drum = barrel(dark), mat = propMat(), both = propMat({ side: THREE.DoubleSide }), log = hazards.logs.length && trunk(), rope = log && paint(new THREE.CylinderGeometry(0.075, 0.075, LOG.rope, 6, 24).translate(0, -LOG.rope / 2, 0), '#c9ab70', (x, y) => 0.75 + 0.3 * Math.sin(y * 22));
    for (const p of this.items) {
      if (p.kind === 'log') {
        const g = new THREE.Group(), frame = new THREE.Mesh(gallows(track, p), both), swing = new THREE.Group(), hung = [new THREE.Mesh(rope, mat), new THREE.Mesh(rope, mat)], beam = new THREE.Mesh(log, both); g.position.set(p.x, p.y, p.z); g.rotation.y = p.yaw; swing.position.y = LOG.low + LOG.radius + LOG.rope;
        for (const m of [frame, ...hung, beam]) m.castShadow = m.receiveShadow = true; hung.forEach((m, i) => { m.position.x = i ? 1.35 : -1.35; }); swing.add(...hung, beam); g.add(frame, swing); g.userData.swing = [swing, ...hung, beam]; this.group.add(g); continue;
      }
      const mesh = new THREE.Mesh(p.kind === 'ramp' ? ramp(track, p) : drum, mat);
      if (p.kind !== 'ramp') {
        mesh.position.set(p.x, p.y, p.z);
        mesh.rotation.set(-Math.atan(p.grade), p.yaw, -Math.atan(p.slope), 'YXZ');
      }
      this.group.add(mesh);
    }
    for (const p of hazards.logs) this.group.add(warning(track, p, dark));
    this.update();
  }
  update() {
    const { time } = this.hazards;
    this.items.forEach((p, i) => {
      const o = this.group.children[i]; o.visible = !p.gone; if (p.kind !== 'log') return;
      const x = logAt(p, time), a = Math.asin(x / LOG.rope), [swing, l, r, log] = o.userData.swing; swing.rotation.x = -logKick(p, time); l.rotation.z = r.rotation.z = -a; // across the road, `lat` runs against local x
      log.position.set(-x, logHeight(x) - LOG.low - LOG.rope + x * p.slope, 0);
    });
  }
}
