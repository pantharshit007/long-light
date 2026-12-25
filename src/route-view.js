import * as THREE from 'three';
import { box, canvasTex, merge, paint } from './util.js';
import { propMat, sweep } from './road.js';

const gold = new THREE.Color(3, 1.65, 0.12);

function sign(track, route) {
  const texture = canvasTex(768, 192, (c, w, h) => {
    c.fillStyle = '#151923'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffc639'; c.fillRect(0, 0, 162, h);
    c.fillRect(0, h - 9, w, 9);
    c.fillStyle = '#151923'; c.font = '900 120px sans-serif'; c.textAlign = 'center';
    c.fillText(route.side > 0 ? '↗' : '↖', 80, 135);
    c.textAlign = 'left'; c.fillStyle = '#ffc639'; c.font = '800 40px sans-serif';
    c.fillText('SHORTCUT', 196, 62);
    c.fillStyle = '#fff'; c.font = '800 64px sans-serif';
    c.fillText(route.name, 192, 143, 550);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 2), new THREE.MeshBasicMaterial({ map: texture }));
  const p = track.pos(route.start - 52 / track.ds, route.side * (track.edge - 1), {});
  mesh.position.set(p.px - p.tx * 0.25, p.py + 5.6, p.pz - p.tz * 0.25);
  mesh.rotation.y = p.yaw + Math.PI;
  return mesh;
}

export function routeView(track, terrain) {
  const group = new THREE.Group(), material = propMat({ side: THREE.DoubleSide });
  for (const r of track.routes) {
    if (r.trail) continue;
    const parts = [];
    const strip = (section, color) => parts.push(paint(sweep(r, r.lip, r.end - r.lip, section, { flat: true }), color));
    strip([[-6, 0.04], [6, 0.04]], '#344254');
    strip([[6, 0.03], [6, -0.9], [-6, -0.9], [-6, 0.03]], '#243244');
    for (const side of [-1, 1]) {
      strip([[5.22 * side, 0.06], [5.45 * side, 0.06]], '#f7c44e');
      strip([[5.9 * side, 0], [5.9 * side, 0.75], [6.16 * side, 0.75], [6.16 * side, -0.9]], '#657784');
      strip([[5.86 * side, 0.65], [5.86 * side, 0.81], [6.18 * side, 0.81]], gold);
    }
    for (let i = r.lip; i < r.end - 3; i += 7) {
      const { x, z, y0, yaw, grade } = r.sample(i);
      parts.push(box(0.14, 0.025, 4, '#e4ecff').rotateX(-Math.atan(grade)).rotateY(yaw).translate(x, y0 + 0.065, z));
      for (const side of [-1, 1]) {
        const p = r.pos(i, side * 6, {});
        parts.push(box(0.22, 1.1, 0.24, '#243244', p.px, p.py + 0.55, p.pz, yaw));
        parts.push(box(0.24, 0.22, 0.26, gold, p.px, p.py + 1.1, p.pz, yaw));
      }
      // Leave clearance over the main road at both ends and at any crossings.
      if ((i - r.lip) % 21 || terrain.mainRoadDist(x, z) < track.edge + 9) continue;
      const bottom = terrain.at(x, z) - 4, height = y0 - bottom - 0.9;
      parts.push(box(3, height, 2.4, '#96a1aa', x, bottom + height / 2, z, yaw));
      parts.push(box(11, 1, 3, '#56617c', x, y0 - 1.4, z, yaw));
    }
    // A string of gold chevrons marks the takeoff lane before the ramp.
    for (let d = 8; d <= 68; d += 10) {
      const p = track.pos(r.start - d / track.ds, r.lat, {});
      for (const side of [-1, 1]) {
        const stripe = box(2.15, 0.035, 0.6, gold, side * 0.86, 0.1, 0, side * 0.6);
        stripe.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.atan(p.grade), p.yaw, -Math.atan(p.slope), 'YXZ')));
        parts.push(stripe.translate(p.px, p.py, p.pz));
      }
    }
    const pole = track.pos(r.start - 52 / track.ds, r.side * (track.edge + 0.65), {});
    parts.push(box(0.22, 6.6, 0.22, '#202b40', pole.px, pole.py + 3.2, pole.pz, pole.yaw));
    const bridge = new THREE.Mesh(merge(parts), material);
    bridge.castShadow = bridge.receiveShadow = true;
    group.add(bridge, sign(track, r));
  }
  return group;
}
