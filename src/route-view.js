import * as THREE from 'three';
import { canvasTex } from './util.js';
import { K, Kit, archMat, glow, roadId, tone } from './arch.js';

const { PAINT, OLD, CONCRETE, TAR, GLOW, METAL } = K;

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
  const group = new THREE.Group(), id = roadId(track.course), mat = archMat(), gold = glow([2.6, 1.45, 0.12]), old = id === 'jungle', c = { jungle: '#8f8d78', dusk: '#b9a88e', keys: '#c9c5b8', noon: '#b49a80', sol: '#b49a80', dark: '#74767a', night: '#8b9197' }[id] || '#aeaca4', kind = old ? OLD : CONCRETE;
  for (const r of track.routes) {
    if (r.trail) continue;
    // Built in lengths, so only what is in front of you is drawn. The road's surface, a rounded edge beam, a box girder under it and a parapet with a lit line on top.
    for (let from = r.lip; from < r.end; from += 40) {
      const k = new Kit(), n = Math.min(40, r.end - from), strip = (line, kind, c, flip) => k.sweep(r, from, n, line, kind, c, { flip, lift: 40 });
      strip([[-6, 0.04], [6, 0.04]].reverse(), TAR, '#35373b', true); strip([[-3.2, -1.75], [3.2, -1.75]], CONCRETE, tone(c, 1.05));
      for (const s of [-1, 1]) {
        const f = s < 0, side = (line, kind, c) => strip(line.map(([l, h]) => [l * s, h]), kind, c, f);
        side([[5.22, 0.055], [5.42, 0.055]], PAINT, '#d9b04a'); side([[5.88, 0], [5.94, 0.70], [6.0, 0.76], [6.12, 0.76], [6.18, 0.70], [6.24, -0.02], [6.34, -0.08], [6.34, -0.62], [6.2, -0.72], [3.9, -0.86], [3.2, -1.75]], kind, c); side([[5.92, 0.60], [5.90, 0.60], [5.92, 0.69]], GLOW, gold);
      }
      for (let i = from; i < from + n && i < r.end - 3; i += 7) {
        const { x, z, y0, yaw, grade } = r.sample(i);
        k.at(x, y0, z, yaw, () => { k.at(0, 0, 0, 0, () => k.face([[-0.07, 0.06, 2], [0.07, 0.06, 2], [0.07, 0.06, -2], [-0.07, 0.06, -2]], PAINT, '#d5d8dc'), 1, -Math.atan(grade)); });
        if ((i - r.lip) % 14 === 0) for (const s of [-1, 1]) { const p = r.pos(i, s * 6.06, {}); k.at(p.px, p.py, p.pz, yaw, () => k.box(0, 0.76, 0, 0.1, 0.12, 0.3, GLOW, gold)).near(() => k.at(p.px, p.py, p.pz, yaw, () => k.box(s * 0.285, -0.62, 0, 0.012, 1.3, 0.04, PAINT, '#22211f', { skip: '' }))); }
        // Leave clearance over the main road at both ends and at any crossings.
        if ((i - r.lip) % 21 || terrain.mainRoadDist(x, z) < track.edge + 9) continue;
        const down = Math.min(terrain.at(x, z), y0 - 4) - 3, H = y0 - down;
        k.at(x, y0, z, yaw, () => { for (const [z0, ry] of [[1.1, 0], [-1.1, Math.PI]]) k.at(0, 0, z0, ry, () => k.face([[-1.3, -4.6, 0], [1.3, -4.6, 0], [4.4, -2.5, 0], [4.4, -1.95, 0], [-4.4, -1.95, 0], [-4.4, -2.5, 0]], kind, c, 0, 1)); for (const s of [0, Math.PI]) k.at(0, 0, 0, s, () => k.face([[1.3, -4.6, 1.1], [1.3, -4.6, -1.1], [4.4, -2.5, -1.1], [4.4, -2.5, 1.1]], kind, tone(c, 0.85), 0, 1).face([[4.4, -2.5, 1.1], [4.4, -2.5, -1.1], [4.4, -1.95, -1.1], [4.4, -1.95, 1.1]], kind, c, 0, 1)); k.face([[-4.4, -1.95, 1.1], [4.4, -1.95, 1.1], [4.4, -1.95, -1.1], [-4.4, -1.95, -1.1]], kind, c, 0, 1);
          k.box(0, -H, 0, 2.6, H - 4.55, 2.2, kind, c, { b: 0.45, v0: 0, skip: 'bt' }); k.near(() => { for (const x of [-2.4, 2.4]) k.box(x, -1.95, 0, 0.8, 0.2, 0.7, PAINT, '#2c2c2a', { skip: '' }); }); });
      }
      if (from === r.lip) { // a string of gold chevrons marks the takeoff lane before the ramp
        for (let d = 8; d <= 68; d += 10) { const p = track.pos(r.start - d / track.ds, r.lat, {}); k.at(p.px, p.py + 0.08, p.pz, p.yaw, () => { for (const s of [-1, 1]) k.at(s * 0.86, 0.03, 0, s * 0.6, () => k.face([[-1.07, 0, 0.3], [1.07, 0, 0.3], [1.07, 0, -0.3], [-1.07, 0, -0.3]], GLOW, gold)); }, 1, -Math.atan(p.grade), -Math.atan(p.slope)); }
        const p = track.pos(r.start - 52 / track.ds, r.side * (track.edge + 0.65), {}); k.at(p.px, p.py, p.pz, p.yaw, () => { k.lathe(0, -0.6, 0, [[0.2, 0], [0.2, 0.9], [0.13, 1], [0.1, 7.2]], 10, METAL, '#6c7276'); for (const y of [4.95, 6.2]) k.rod([0, y, 0], [-r.side * 5.6, y, 0], 0.05, 6, METAL, '#6c7276'); });
      }
      const m = k.mesh(mat, true, 70); m.onBeforeRender = (_, __, camera) => m.userData.detail(camera.position); group.add(m);
    }
    group.add(sign(track, r));
  }
  return group;
}
