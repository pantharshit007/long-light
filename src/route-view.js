import * as THREE from 'three';
import { box, canvasTex, merge, paint } from './util.js';
import { LOOK, propMat, sweep } from './road.js';
import { atmos } from './atmos.js';
import { ASPHALT, GROUND } from './ground.js';

const gold = new THREE.Color(3, 1.65, 0.12);
/** Fresh tarmac on a concrete deck: the same stones as the road below, with fewer cars on it, and a steel joint at every pier. */
const deckMat = (L, from, gap) => atmos(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, envMapIntensity: 0.7 }), {
  key: 'deck', uniforms: { uA: { value: new THREE.Color(L.a) }, uB: { value: new THREE.Color(L.b) }, uJoint: { value: new THREE.Vector2(from, gap) } }, vPars: 'varying vec2 vR;', vMain: 'vR = uv;',
  fPars: `varying vec2 vR; uniform vec3 uA, uB; uniform vec2 uJoint; ${GROUND} float line(float x, float w){ float a = fwidth(x) + .004; return smoothstep(w + a, w - a, abs(x)); }`,
  fColor: `vec2 wp = vWPos.xz; float x = vR.x, ax = abs(x), gk = smoothstep(60., 9., length(vWPos - cameraPosition)); vec4 d = vec4(dFdx(wp), dFdy(wp)), g = scan(wp, ${ASPHALT}., d, .47), w = scan(wp.yx, ${ASPHALT}., d.yxwz, .113); float n = nz(wp*.03).r, m = nz(vec2(x*.09, vR.y*.006)).a;
    vec3 c = mix(uA, uB, n)*.92*(.80 + .40*w.r)*mix(1., .46 + 1.08*g.r, gk*.85 + .1); float rub = exp(-pow((ax - 1.0)/.55, 2.))*(.35 + .65*m); c *= 1. - rub*.30;
    float grime = smoothstep(4.6, 6., ax + (nz(wp*.13).g - .5)*1.1); c = mix(c, c*vec3(1.35, 1.28, 1.15) + .012, grime*.6);
    float wear = .55 + .45*smoothstep(.2, .5, g.a*gk + (1. - gk)*.5 + (n - .5)*.5), edge = line(ax - 5.34, .10), P = 12., dash = smoothstep(.02, .0, abs(fract(vR.y/P) - .5) - .2)*line(x, .07);
    c = mix(c, vec3(.62, .40, .07)*(.7 + .4*w.r), edge*wear); c = mix(c, vec3(.62)*(.75 + .35*w.r), dash*wear);
    float j = abs(fract((vR.y - uJoint.x)/uJoint.y) - .5)*uJoint.y; j = uJoint.y*.5 - j; float gap = line(j, .16), slot = line(j, .035); c = mix(c, vec3(.13, .13, .135)*(.7 + .6*w.r), gap); c = mix(c, vec3(.004), slot); diffuseColor.rgb = c;`,
  fRough: 'roughnessFactor = clamp(mix(.80, .62, rub) - (g.r - .5)*.3*gk - max(edge, dash)*.15, .3, 1.); roughnessFactor = mix(roughnessFactor, .42, gap); roughnessFactor *= mix(1., .5, uWet);',
  fNormal: 'normal = normalize(normal + (viewMatrix*vec4(vec3(g.g - .5, 0., g.b - .5)*mix(.25, .9, gk)*(1. - gap), 0.)).xyz);',
});
/** A pier with chamfered corners and a head that spreads out under the deck. */
function pier(parts, x, y, z, yaw, height) {
  const shaft = new THREE.CylinderGeometry(1, 1.14, height, 8).rotateY(Math.PI / 8).scale(1.45, 1, 1.05), S = new THREE.Shape([[-4.9, 0], [4.9, 0], [4.9, -0.5], [1.7, -1.9], [-1.7, -1.9], [-4.9, -0.5]].map(p => new THREE.Vector2(...p)));
  const head = new THREE.ExtrudeGeometry(S, { depth: 2, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1 }).translate(0, 0, -1);
  for (const [g, c, h] of [[shaft, '#a5a199', y - 1.7 - height / 2], [head, '#aeaaa2', y]]) parts.push(paint((g.index ? g.toNonIndexed() : g).rotateY(yaw).translate(x, h, z), c));
}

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

export function routeView(track, terrain, look) {
  const group = new THREE.Group(), material = propMat({ side: THREE.DoubleSide });
  for (const r of track.routes) {
    if (r.trail) continue;
    const parts = [];
    const strip = (section, color) => parts.push(paint(sweep(r, r.lip, r.end - r.lip, section, { flat: true }), color));
    // A box girder with wings, and a parapet each side with a coping. The gold line in it is what tells you from afar that this is the short way.
    strip([[6.2, -0.05], [6.2, -0.5], [3.1, -0.72], [2.5, -1.75], [-2.5, -1.75], [-3.1, -0.72], [-6.2, -0.5], [-6.2, -0.05]], '#9b978f');
    for (const side of [-1, 1]) {
      strip([[5.72 * side, 0.02], [5.82 * side, 0.3], [5.9 * side, 0.82]], '#a8a49b');
      strip([[5.84 * side, 0.82], [5.84 * side, 0.94], [6.3 * side, 0.94], [6.3 * side, 0.82], [6.2 * side, 0.8], [6.2 * side, -0.1]], '#b9b5ab');
      strip([[5.855 * side, 0.60], [5.872 * side, 0.70]], gold); strip([[6.215 * side, 0.50], [6.215 * side, 0.58]], gold);
    }
    const deck = new THREE.Mesh(sweep(r, r.lip, r.end - r.lip, [[-5.75, 0.04], [0, 0.04], [5.75, 0.04]]), deckMat(look, r.lip * r.ds, 21 * r.ds)); deck.receiveShadow = true; group.add(deck);
    for (let i = r.lip; i < r.end - 3; i += 7) {
      const { x, z, y0, yaw } = r.sample(i);
      for (const side of [-1, 1]) { const p = r.pos(i, side * 6.07, {}); parts.push(box(0.12, 0.34, 0.12, '#3a3f45', p.px, p.py + 1.1, p.pz, yaw), box(0.17, 0.07, 0.17, gold, p.px, p.py + 1.29, p.pz, yaw)); }
      // Leave clearance over the main road at both ends and at any crossings.
      if ((i - r.lip) % 21 || terrain.mainRoadDist(x, z) < track.edge + 9) continue;
      const bottom = terrain.at(x, z) - 4; pier(parts, x, y0 - 1.7, z, yaw, y0 - bottom - 3.4);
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
