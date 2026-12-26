import * as THREE from 'three';
import { atmos } from './atmos.js';
import { GROUND_FN, BUMP } from './terrain.js';
import { box, canvasTex, cyl, merge } from './util.js';
import { RETRO, instanced, propMat } from './road.js';

/* Side roads: a dirt ribbon laid on the land, a post-and-rail fence, and a signpost where each one leaves the road. */
const DIRT = { dawn: ['#6b5138', '#3f2f22'], noon: ['#d29a68', '#9a5a36'], dusk: ['#b8935f', '#7d5c3a'], night: ['#b9cadb', '#5f7183'], jungle: ['#8a4526', '#4a2114'], dark: ['#4b3b2c', '#241b14'] };

function ribbon(r) {
  const P = [], uv = [], I = [], X = [-1.95, -1.05, -0.72, -0.4, 0, 0.4, 0.72, 1.05, 1.95], n = X.length;
  for (let i = r.start; i <= r.end; i++) {
    const e = r.edgeAt(i), row = (i - r.start) * n; // the outer edge of the skirt dips under the ground
    X.forEach((k, j) => { const l = k * e, c = Math.max(-e - 1, Math.min(e + 1, l)), side = j === 0 || j === n - 1; P.push(r.x[i] + r.rx[i] * l, r.y[i] + c * r.slope[i] - (side ? 2.6 : Math.abs(k) > 1 ? 0.12 : 0), r.z[i] + r.rz[i] * l); uv.push(k * r.edge, (i - r.start) * r.ds); }); // the dirt spreads with the road where it flares
    if (i < r.end) for (let j = 0; j < n - 1; j++) I.push(row + j, row + j + 1, row + j + n, row + j + 1, row + j + n + 1, row + j + n);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

function dirtMaterial(course) {
  const [a, b] = DIRT[course.id].map(c => new THREE.Color(c));
  return atmos(new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, envMapIntensity: 0.4 }), {
    uniforms: { uDa: { value: a }, uDb: { value: b } }, vPars: 'varying vec2 vR; varying vec3 vN0;', vMain: 'vR = uv; vN0 = normal;',
    fPars: `varying vec2 vR; varying vec3 vN0; uniform vec3 uDa, uDb; ${GROUND_FN(course)} ${BUMP}`,
    fColor: `float ax = abs(vR.x), gRough; vec3 gN = normalize(vN0), land = groundCol(vWPos, vec3(0., 1., 0.), gRough); vec2 wp = vWPos.xz; vec4 na = nz(wp*.13), nb = nz(wp*.031), gr = texture2D(tGrain, wp*.74); float gk = smoothstep(110., 8., length(vWPos - cameraPosition));
      float path = smoothstep(4.5, 3.1, ax + (na.g - .5)*2.6 + (nb.r - .5)*1.4), rut = exp(-pow((ax - 1.0 - (nb.g - .5)*.5)/.46, 2.)), crown = smoothstep(.62, .1, ax)*smoothstep(.38, .62, na.r);
      vec3 dirt = mix(uDa, uDb, clamp(rut*.75 + (na.a - .5)*.7, 0., 1.))*mix(1., .78 + .32*gr.a, gk*.9); dirt = mix(dirt, land, crown*.7);
      diffuseColor.rgb = mix(land, dirt, path)*(uWet > 0. ? .72 : 1.);`,
    fRough: 'roughnessFactor = clamp(.95 - (uWet > 0. ? .45*rut : 0.) + (gr.b - .56)*.5, .2, 1.);',
    fNormal: 'normal = normalize((viewMatrix*vec4(bump(gN, vWPos, 2.4*gk) + vec3(gr.r - .5, 0., gr.g - .5)*.34*gk, 0.)).xyz);', key: 'trail' + course.id,
  });
}

function sign(track, r) {
  const board = canvasTex(768, 192, (c, w, h) => {
    c.fillStyle = '#6e4a2c'; c.fillRect(0, 0, w, h); c.strokeStyle = '#4e321c'; c.lineWidth = 3; for (let y = 20; y < h; y += 26) { c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + 9, w * 0.6, y - 9, w, y + 3); c.stroke(); }
    c.strokeStyle = '#f4e6cb'; c.lineWidth = 8; c.strokeRect(12, 12, w - 24, h - 24); c.fillStyle = '#f7ead0'; c.textBaseline = 'middle'; c.font = '900 118px sans-serif'; c.textAlign = 'center'; c.fillText(r.side > 0 ? '↗' : '↖', r.side > 0 ? w - 92 : 92, h / 2 + 6);
    c.font = '800 66px sans-serif'; c.textAlign = r.side > 0 ? 'left' : 'right'; c.fillText(r.name, r.side > 0 ? 44 : w - 44, h / 2 + 4, w - 210);
  });
  const p = track.pos(r.start - 16 / track.ds, r.side * (track.edge + 2.4), {}), g = new THREE.Group(); g.position.set(p.px, p.py, p.pz); g.rotation.y = p.yaw;
  const b = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.25), atmos(new THREE.MeshStandardMaterial({ map: board, emissiveMap: board, emissive: '#fff', emissiveIntensity: track.course.beams ? 0.55 : 0.1, roughness: 0.85 }), { key: 'trailsign' + !!track.course.dark, fEmissive: track.course.dark ? RETRO : '' })); b.position.set(0, 2.7, -0.12); b.rotation.y = Math.PI;
  const posts = new THREE.Mesh(merge([box(0.18, 4.4, 0.18, '#5a3c24', -1.9, 1.3, 0), box(0.18, 4.4, 0.18, '#5a3c24', 1.9, 1.3, 0), box(5.1, 1.35, 0.1, '#5a3c24', 0, 2.7, 0)]), propMat()); posts.castShadow = true; g.add(posts, b); return g;
}

export function trailView(course, track) {
  const group = new THREE.Group(), mat = dirtMaterial(course), wood = propMat(), posts = [], rails = [], buoys = [], night = course.id === 'night' || course.dark;
  for (const r of track.trails) {
    const m = new THREE.Mesh(ribbon(r), mat); m.receiveShadow = true; group.add(m, sign(track, r));
    for (const sd of [-1, 1]) {
      let last = null; for (let s = 0; s < r.length; s += 5.5) {
        const f = r.start + s / r.ds, p = r.pos(f, sd * (r.edgeAt(f) + 0.35), {}), q = r.near[Math.round(f)] && track.locate(p.px, p.pz, r.near[Math.round(f)].f, {}, 12);
        if (q && Math.abs(q.lat) < track.edge + 1.2 && Math.min(s, r.length - s) < 120) { last = null; continue; } // open where it joins the main road
        posts.push([p.px, p.py, p.pz, p.yaw, 1]);
        if (last) { const dx = p.px - last.px, dz = p.pz - last.pz, dy = p.py - last.py, L = Math.hypot(dx, dz); for (const h of [0.42, 0.82]) rails.push(box(0.07, 0.13, 1, '#7a5636').scale(1, 1, L).rotateX(-Math.atan2(dy, L)).rotateY(Math.atan2(dx, dz)).translate((p.px + last.px) / 2, (p.py + last.py) / 2 + h, (p.pz + last.pz) / 2)); }
        last = p;
      }
    }
  }
  /* striped drums where the barrier stops and starts again */
  for (const sd of [-1, 1]) for (const k of track.gaps[sd].keys()) for (const o of [-1, 1]) if (!track.gaps[sd].has(k + o)) { const p = track.pos(k + o * 1.2, sd * (track.edge + 0.5), {}); buoys.push([p.px, p.py - 0.1, p.pz, p.yaw, 1]); }
  if (posts.length) group.add(...instanced(merge([cyl(0.09, 0.11, 1.5, 7, '#5f4128', 0, 0.35), cyl(0.1, 0.1, 0.1, 7, night ? new THREE.Color(5, 1.9, 0.4) : '#f3e3c3', 0, 0.98)]), wood, posts, true, 4));
  if (rails.length) { const m = new THREE.Mesh(merge(rails), wood); m.castShadow = m.receiveShadow = true; group.add(m); }
  if (buoys.length) group.add(...instanced(merge([cyl(0.4, 0.46, 1.15, 12, '#ffb21a', 0, 0.55), cyl(0.435, 0.445, 0.24, 12, '#1a1720', 0, 0.42), cyl(0.42, 0.43, 0.24, 12, '#1a1720', 0, 0.86)]), wood, buoys));
  return group;
}
