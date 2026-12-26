import * as THREE from 'three';
import { U, PARS } from './atmos.js';
import { FAR_SHADOW } from './shadows.js';
import { mod, rng } from './util.js';

/* Things that throw your own light straight back: studs in the road, plates on the marker posts and the eyes of whatever is
   watching. They show long before the road itself does, so on a dark road they are how you read the next bend: white down
   the middle, red along the left edge, amber along the right, and green across the mouth of a side road. */
const WHITE = [1, 0.96, 0.86], RED = [1, 0.10, 0.05], AMBER = [1, 0.52, 0.07], GREEN = [0.12, 1, 0.35], EYES = [[0.75, 1, 0.42], [1, 0.85, 0.35], [0.5, 1, 0.75]];

export function reflectors(track, terrain) {
  const at = [], tint = [], t = track, N = t.N, r = rng(t.course.seed + 401), put = (x, y, z, size, c, kind = 0) => { at.push(x, y, z, size); tint.push(...c, kind); }, n = Math.round(t.length / 9);
  for (let i = 0; i < n; i++) {
    const f = i * N / n, tight = Math.abs(t.k[Math.floor(f)]) > 0.009;
    if (i % 2 === 0) { const p = t.pos(f, 0, {}); put(p.px, p.py + 0.09, p.pz, 0.055, WHITE); }
    for (const sd of [-1, 1]) {
      const gap = t.gap(f, sd), p = t.pos(f, sd * (t.W - 0.12), {}); if (i % 2 === 0 || tight || gap) put(p.px, p.py + 0.09, p.pz, 0.055, gap ? GREEN : sd < 0 ? RED : AMBER);
      if (!gap && (i % 3 === 0 || (tight && t.k[Math.floor(f)] * sd < 0))) { const q = t.pos(f, sd * (t.edge + 0.02), {}); put(q.px, q.py + 0.78, q.pz, 0.075, sd < 0 ? RED : AMBER); } // on the posts, closer together outside a bend
    }
  }
  for (const road of t.trails) for (let s = 14; s < road.length - 14; s += 13) for (const sd of [-1, 1]) { const f = road.start + s / road.ds, p = road.pos(f, sd * (road.edgeAt(f) + 0.3), {}); if (terrain.mainRoadDist(p.px, p.pz) > t.edge + 1.5) put(p.px, p.py + 0.98, p.pz, 0.06, GREEN); }
  for (let i = 0, tries = 0; i < 70 && tries < 900; tries++) { // two eyes, a hand apart, looking at the road
    const f = r() * N, sd = r() < 0.5 ? -1 : 1, p = t.pos(f, sd * (t.edge + 3 + r() * 17), {}), y = terrain.at(p.px, p.pz); if (y < (t.course.water ?? -99) + 0.6 || terrain.roadDist(p.px, p.pz) < t.edge + 2.4 || Math.abs(y - p.py) > 6) continue;
    const c = EYES[Math.floor(r() * 3)], seed = 1 + r() * 0.98, h = 0.35 + r() * 0.75, w = 0.045 + r() * 0.05; for (const s of [-1, 1]) put(p.px + p.rx * w * s, y + h, p.pz + p.rz * w * s, 0.036, c, seed); i++;
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Float32Array(at), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(tint), 4)); g.instanceCount = at.length / 4;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, uniforms: U,
    vertexShader: `attribute vec4 aP, aC; varying vec2 v; varying vec3 vC; ${PARS.replace(FAR_SHADOW, '')} void main(){ // that part only works in a fragment shader
      v = position.xy; vec4 e = viewMatrix*vec4(aP.xyz, 1.); float d = max(-e.z, .1), one = aP.w, shown = max(one, d*.00125); // never smaller than about a pixel, so they do not crawl
      float back = max(beamAt(aP.xyz), .16*min(1., uBeamP.w)*smoothstep(120., 40., d)), /* a little of the light goes everywhere, so a bend shows even past the edge of the beam */ near = 1.; if (aC.w > .5) { float s = fract(aC.w)*37.; near = smoothstep(13., 26., d)*step(.06, fract(uTime*(.17 + s*.004) + s)); } // eyes blink, and are gone before you get there
      vC = aC.rgb*back*near*min(1., 1.25*one/shown + .35)*exp(-d*uFogP.x*1.1)*9.; if (vC.r + vC.g + vC.b < .012) { gl_Position = vec4(2., 2., 2., 1.); return; }
      e.xy += v*shown*1.9; e.z += .12 + d*.004; gl_Position = projectionMatrix*e; }`,
    fragmentShader: 'varying vec2 v; varying vec3 vC; void main(){ float r = length(v); gl_FragColor = vec4(vC*(smoothstep(.62, .30, r) + .16*pow(max(0., 1. - r), 2.)), 0.); }' }));
  m.frustumCulled = false; m.renderOrder = 7; return m;
}
