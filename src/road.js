import * as THREE from 'three';
import { clamp, mod, smooth, makeNoise, box, cyl, merge, paint, canvasTex, rng } from './util.js';
import { atmos } from './atmos.js';
import { GROUND_FN, BUMP } from './terrain.js';

const LOOK = {
  dawn: { a: '#3a3a42', b: '#55525a', edge: '#f4e9e2', mid: '#f1c14e', drift: '#e8a3b0', driftAmt: 0.55, wet: 0.45, kerbA: '#c8352b', kerbB: '#f3e8e0' },
  noon: { a: '#5b5350', b: '#7a6d66', edge: '#fff6e2', mid: '#ffb21a', drift: '#c47a45', driftAmt: 0.6, wet: 0, kerbA: '#d8432a', kerbB: '#fff3dc' },
  dusk: { a: '#4a4346', b: '#6a5f60', edge: '#fff0da', mid: '#fff0da', drift: '#b58f62', driftAmt: 0.35, wet: 0.1, kerbA: '#1f5fa8', kerbB: '#fdf0dd' },
  night: { a: '#3a4654', b: '#5c6c7c', edge: '#ffb13d', mid: '#cfe0ee', drift: '#dfeaf6', driftAmt: 1.6, wet: 0.35, kerbA: '#d8372f', kerbB: '#eef6ff' },
};
export const LAMP_GAP = 64;

/** Sweep a cross-section [[lateral, height], ...] along part of the track. */
function sweep(t, from, count, section, opts = {}) {
  const P = [], uv = [], I = [], n = section.length, step = opts.step || 1, rows = Math.floor(count / step) + 1;
  for (let r = 0; r < rows; r++) {
    const i = mod(from + r * step, t.N), s = (from + r * step) * t.ds;
    section.forEach(([l, h], k) => {
      const jag = opts.jag ? opts.jag(i, k) : 0, ll = l + jag * Math.sign(l) * 0.5, cl = clamp(ll, -t.edge - 1, t.edge + 1);
      P.push(t.x[i] + t.rx[i] * ll, t.y[i] + cl * t.slope[i] + h + jag, t.z[i] + t.rz[i] * ll); uv.push(ll, s);
    });
  }
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < n - 1; k++) { const a = r * n + k, b = a + 1, c = a + n, d = c + 1; I.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I);
  if (opts.flat) g = g.toNonIndexed(); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
const chunks = (t, n, fn) => { for (let c = 0; c < n; c++) { const a = Math.floor(c * t.N / n), b = Math.floor((c + 1) * t.N / n); fn(a, b - a); } };

export const propMat = (o = {}) => atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.5, ...o }), {
  key: 'prop' + (o.metalness || 0) + (o.side || 0),
  fColor: 'bool lit = vColor.r > 1.5; if (lit) diffuseColor.rgb = vec3(0.);', fEmissive: 'if (lit) totalEmissiveRadiance = vColor.rgb;',
});
export function place(mesh, list) { // list of [x,y,z,ry,s,sy?]
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  list.forEach((a, i) => { e.set(a[6] || 0, a[3], a[7] || 0); m.compose(p.set(a[0], a[1], a[2]), q.setFromEuler(e), s.set(a[4], a[5] ?? a[4], a[4])); mesh.setMatrixAt(i, m); });
  mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); return mesh;
}
export function instanced(geo, mat, list, cast = true, cells = 1, color) {
  const out = [], b = new Map();
  for (const a of list) { const k = cells === 1 ? 0 : Math.floor((a[0] + 900) / 1800 * cells) * 64 + Math.floor((a[2] + 900) / 1800 * cells); (b.get(k) || b.set(k, []).get(k)).push(a); }
  for (const l of b.values()) {
    const m = new THREE.InstancedMesh(geo, mat, l.length); m.castShadow = cast; m.receiveShadow = true; place(m, l);
    if (color) l.forEach((a, i) => m.setColorAt(i, color(a, i))); out.push(m);
  }
  return out;
}

export function buildRoad(course, t, terrain) {
  const group = new THREE.Group(), L = LOOK[course.id], W = t.W, E = t.edge, C = c => new THREE.Color(c), noise = makeNoise(course.seed + 5);
  const lampGap = t.length / Math.round(t.length / LAMP_GAP);
  const info = new Float32Array(t.N * 4); for (let i = 0; i < t.N; i++) { info[i * 4] = t.line[i]; info[i * 4 + 1] = t.k[i] * 40; info[i * 4 + 2] = t.gallery[i]; info[i * 4 + 3] = t.bridge[i]; }
  const infoTex = new THREE.DataTexture(info, t.N, 1, THREE.RGBAFormat, THREE.FloatType); infoTex.wrapS = THREE.RepeatWrapping; infoTex.needsUpdate = true;
  const mat = atmos(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, envMapIntensity: 0.8 }), {
    uniforms: {
      tInfo: { value: infoTex }, uLen: { value: t.length }, uW: { value: W }, uE: { value: E }, uA: { value: C(L.a) }, uB: { value: C(L.b) }, uEdge: { value: C(L.edge) }, uMidC: { value: C(L.mid) },
      uDrift: { value: C(L.drift) }, uRd: { value: new THREE.Vector4(L.driftAmt, L.wet, course.lamps ? lampGap : 0, course.id === 'night' ? 1 : 0) }, uKA: { value: C(L.kerbA) }, uKB: { value: C(L.kerbB) },
    },
    vPars: 'varying vec2 vR; varying vec3 vN0;', vMain: 'vR = uv; vN0 = normal;',
    fPars: `varying vec2 vR; varying vec3 vN0; uniform sampler2D tInfo; uniform float uLen, uW, uE; uniform vec3 uA, uB, uEdge, uMidC, uDrift, uKA, uKB; uniform vec4 uRd;
      ${GROUND_FN(course)} ${BUMP}
      float band(float x, float c, float w){ float a = fwidth(x) + .004; return smoothstep(w + a, w - a, abs(x - c)); }
      vec4 info(float s){ float n = float(textureSize(tInfo, 0).x), f = s/uLen*n - .5, i = floor(f); vec4 a = texelFetch(tInfo, ivec2(int(mod(i, n)), 0), 0), b = texelFetch(tInfo, ivec2(int(mod(i + 1., n)), 0), 0); return mix(a, b, f - i); }`,
    fColor: `float x = vR.x, s = vR.y, ax = abs(x); vec4 inf = info(s); vec2 wp = vWPos.xz; float px = fwidth(s) + fwidth(x);
      float n1 = nz(wp*.021).r, n2 = nz(wp*.13).g, n3 = nz(vec2(x*.09, s*.006)).a, fine = nz(wp*.71).g;
      float gRough; vec3 gN = normalize(vN0); vec3 dirt = groundCol(vWPos, vec3(0., 1., 0.), gRough);
      vec3 tar = mix(uA, uB, n1*.8 + n2*.4) * mix(1., .72 + fine*.56, clamp(1. - px*2., 0., 1.));
      float seam = band(x, uW*.5*sign(x), .03)*.25 + band(fract(s/31.) - .5, 0., .0012)*.3; tar *= 1. - seam;
      float patchy = smoothstep(.64, .66, nz(vec2(x*.018 + 3., s*.0035)).a)*.22; tar *= 1. - patchy;
      float rub = exp(-pow((x - inf.x)/2.1, 2.))*(.35 + .65*n3); tar *= 1. - rub*.42*(1. - uRd.w);
      float wear = .55 + .45*smoothstep(.3, .55, n2 + n1*.3);
      float edge = band(ax, uW - .45, .09); float P = uLen/floor(uLen/12.); float dash = smoothstep(.02, .0, abs(fract(s/P) - .5) - .22);
      float center = band(ax, 0., .08)*dash; tar = mix(tar, uEdge, edge*wear*.9); tar = mix(tar, uMidC, center*wear*.85);
      float kIn = smoothstep(.55, .8, abs(inf.y)); float kb = smoothstep(uW - .1, uW, ax)*smoothstep(uW + 1.05, uW + .95, ax)*kIn;
      vec3 kerb = mix(uKA, uKB, smoothstep(-.02, .02, sin(s*2.1)/max(px*3., 1.)))*(.7 + .3*n2);
      float off = smoothstep(uW - .15, uW + .35, ax + (n2 - .5)*.7);
      float drift = clamp(uRd.x*(smoothstep(uW*.35, uW, ax + (n1 - .5)*4.)*smoothstep(.46, .66, n2*.55 + n1*.5) + off*.35), 0., 1.);
      vec3 col = tar; float rgh = mix(.86, .62, rub);
      if (uRd.w > .5) { // packed snow with two worn ruts along the racing line
        float rut = exp(-pow((abs(x - inf.x) - 1.05)/.75, 2.)); float pack = clamp(1. - rut*(.55 + .5*n3) , 0., 1.)*(1. - inf.z*.85);
        vec3 snow = uDrift*(.62 + .32*n1 + .12*fine); col = mix(col, snow, pack*.93); col = mix(col, uEdge, edge*.55*(1. - inf.z*.3)); rgh = mix(.38, .82, pack); drift *= 1. - inf.z*.8; }
      col = mix(col, mix(dirt, uDrift*(.6 + .5*n2), .35 + .4*uRd.w), max(drift*(1. - edge*.4), off*(1. - inf.w)));
      col = mix(col, kerb, kb);
      float chk = step(abs(mod(s + 2., uLen) - 2.), 1.6)*step(ax, uW - .1);
      if (chk > .5) { vec2 cq = floor(vec2(x*1.25 + 40., s*1.25 + 40.)); col = mix(vec3(.03), vec3(.85), mod(cq.x + cq.y, 2.)); }
      float grd = mod(s - uLen, uLen) - uLen; float gs = -grd; if (gs > 3. && gs < 78.) { float gx = abs(ax - uW*.42); float slot = fract((gs - 4.)/9.); col = mix(col, uEdge, step(gx, 1.35)*step(slot, .025)*.9 + step(abs(gx - 1.3), .06)*step(slot, .22)*.9); }
      rgh = mix(rgh, .18, uRd.y*smoothstep(.52, .7, nz(wp*.017 + .4).r)*(1. - off)*(1. - drift));
      diffuseColor.rgb = col;`,
    fRough: 'roughnessFactor = rgh;',
    fNormal: 'normal = normalize((viewMatrix*vec4(bump(gN, vWPos, mix(.35, 1.8, off)*clamp(1. - px*.8, 0., 1.)), 0.)).xyz);',
    fEmissive: `if (uRd.z > 0.) { float cell = s/uRd.z, side = mod(floor(cell), 2.)*2. - 1.; vec2 q = vec2(x - side*(uE - 2.), (fract(cell) - .5)*uRd.z);
        float pool = exp(-dot(q, q)*.0085) + inf.z*.55*(.7 + .3*cos(s*1.047)); totalEmissiveRadiance += diffuseColor.rgb*vec3(1., .62, .28)*pool*.5; }`,
  });
  const X = [-E - 4.5, -E - 0.2, -W - 0.5, -W, -W * 0.5, 0, W * 0.5, W, W + 0.5, E + 0.2, E + 4.5], H = [-3, -0.1, -0.03, 0.02, 0.04, 0.06, 0.04, 0.02, -0.03, -0.1, -3];
  chunks(t, 14, (a, n) => { const m = new THREE.Mesh(sweep(t, a, n, X.map((x, i) => [x, H[i]])), mat); m.receiveShadow = true; group.add(m); });
  group.userData.roadMat = mat;

  /* barriers */
  const solid = propMat({ side: THREE.DoubleSide }), metal = propMat({ metalness: 0.75, roughness: 0.38, envMapIntensity: 1, side: THREE.DoubleSide });
  const strip = (sec, color, m, o = {}) => chunks(t, 12, (a, n) => { for (const sd of [-1, 1]) { const g = paint(sweep(t, a, n, sec.map(([l, h]) => [sd * (E + l), h]), o), color, o.shade); const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; group.add(x); } });
  const each = (gap, off, fn) => { const list = []; const n = Math.round(t.length / gap); for (let i = 0; i < n; i++) for (const sd of [-1, 1]) { const f = i * t.N / n, p = t.pos(f, sd * (E + off), {}); if (!fn || fn(f, sd)) list.push([p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), 1]); } return list; };
  const B = course.barrier;
  if (B === 'stone') {
    strip([[0.05, -0.4], [0, 0.72], [0.42, 0.72], [0.42, -1.6]], '#cdb698', solid, { flat: true, step: 2, shade: (x, y, z) => 0.8 + 0.35 * noise(x * 0.7, z * 0.7 + y * 2) });
    strip([[-0.07, 0.7], [-0.07, 0.86], [0.49, 0.86], [0.49, 0.7]], '#f3e6d0', solid, { flat: true, step: 2 });
    group.add(...instanced(box(0.7, 1.15, 0.7, '#f3e6d0', 0, 0.45, 0), solid, each(22, 0.2), true, 4));
  } else if (B === 'rail') {
    strip([[0.06, 0.42], [-0.04, 0.48], [0.04, 0.58], [-0.04, 0.7], [0.06, 0.78]], '#b9bcc0', metal, { flat: true });
    group.add(...instanced(merge([box(0.12, 1.1, 0.16, '#77706a', 0, 0.2, 0), box(0.02, 0.1, 0.1, '#ff5a28', 0.09, 0.62, 0)]), solid, each(5, 0.16), true, 4));
  } else if (B === 'lacquer') {
    strip([[0, 0.72], [0, 0.88], [0.14, 0.88], [0.14, 0.72]], '#c3321f', solid, { flat: true, step: 2 });
    strip([[0.03, 0.34], [0.03, 0.46], [0.11, 0.46], [0.11, 0.34]], '#a52a1c', solid, { flat: true, step: 2 });
    group.add(...instanced(merge([box(0.2, 1.4, 0.2, '#b32c1c', 0, 0.35, 0), cyl(0.05, 0.17, 0.14, 4, '#33262b', 0, 1.12, 0)]), solid, each(4, 0.08), true, 4));
  } else {
    strip([[-0.55, -0.2], [-0.3, 0.42], [0.1, 0.85], [0.75, 0.95], [1.5, 0.55], [2.4, -0.8]], '#dfeaf7', solid, { step: 1, jag: (i, k) => (k > 0 && k < 5 ? noise(i * 0.21, k * 0.6) * 0.3 : 0) });
    group.add(...instanced(merge([cyl(0.05, 0.05, 2.1, 6, '#e8552a', 0, 0.95, 0), cyl(0.055, 0.055, 0.22, 6, '#ffffff', 0, 1.55, 0), box(0.07, 0.16, 0.07, new THREE.Color(5, 1.6, 0.4), 0.02, 1.86, 0)]), solid, each(16, 0.5), true, 4));
  }

  /* chevrons on the outside of tight bends */
  const arrow = dir => canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = '#17131a'; c.fillRect(0, 0, w, h); c.fillStyle = course.id === 'noon' ? '#ffd23f' : '#fff6ea'; if (dir < 0) { c.translate(w, 0); c.scale(-1, 1); }
    for (let i = 0; i < 2; i++) { const x = 40 + i * 96; c.beginPath(); c.moveTo(x, 14); c.lineTo(x + 40, 14); c.lineTo(x + 86, 64); c.lineTo(x + 40, 114); c.lineTo(x, 114); c.lineTo(x + 46, 64); c.fill(); }
  });
  for (const dir of [-1, 1]) {
    const list = []; let last = -99;
    for (let i = 0; i < t.N; i++) if (t.k[i] * dir > 0.0125 && i - last > 7 && !t.gallery[i]) { last = i; const p = t.pos(i, -dir * (E + 1.1), {}); list.push([p.px, p.py + 1.55, p.pz, p.yaw + Math.PI - dir * 0.35, 1]); }
    if (!list.length) continue;
    const tex = arrow(dir), sm = atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: course.lamps ? 0.8 : 0.12, roughness: 0.6 }), { key: 'chev' });
    group.add(...instanced(new THREE.BoxGeometry(1.9, 0.95, 0.07), sm, list)); group.add(...instanced(box(0.09, 1.6, 0.09, '#5a5457', 0, -1.1, -0.06), solid, list));
  }

  /* bridge: deck sides, arches and piers down to the sea bed */
  let i0 = -1; const parts = [];
  for (let i = 0; i < t.N; i++) if (t.bridge[i] && !t.bridge[mod(i - 1, t.N)]) i0 = i;
  if (i0 >= 0) {
    let n = 0; while (t.bridge[(i0 + n) % t.N]) n++;
    const cream = '#e9d3b2', sh = (x, y, z) => 0.82 + 0.3 * noise(x * 0.4, z * 0.4 + y * 0.5);
    parts.push(paint(sweep(t, i0 - 6, n + 12, [[-E - 0.9, 0.05], [-E - 0.9, -1.5], [-E + 0.4, -2.1], [E - 0.4, -2.1], [E + 0.9, -1.5], [E + 0.9, 0.05]], { flat: true }), cream, sh));
    const span = 11, bays = Math.floor(n / span);
    for (let b = 0; b <= bays; b++) {
      const p = t.pos(i0 + b * span, 0, {}), g = new THREE.BoxGeometry(2 * E + 0.4, 70, 2.6, 1, 14, 1); g.translate(0, -37, 0); g.rotateY(p.yaw); g.translate(p.x, p.y0, p.z); parts.push(paint(g, cream, sh));
      if (b === bays) break;
      const a = t.pos(i0 + b * span + span / 2, 0, {}), half = span * t.ds / 2 - 1, s = new THREE.Shape(); // spandrel wall with a round arch cut away
      s.moveTo(-half - 1.2, -1.4); s.lineTo(half + 1.2, -1.4); s.lineTo(half + 1.2, -half - 4); s.lineTo(half, -half - 4); s.absarc(0, -half - 4, half, 0, Math.PI, false); s.lineTo(-half - 1.2, -half - 4); s.closePath();
      const e = new THREE.ExtrudeGeometry(s, { depth: 2 * E + 0.2, bevelEnabled: false, curveSegments: 14 }); e.translate(0, 0, -E - 0.1); e.rotateY(a.yaw + Math.PI / 2); e.translate(a.x, a.y0, a.z); parts.push(paint(e, cream, sh));
    }
    const m = new THREE.Mesh(merge(parts), solid); m.castShadow = m.receiveShadow = true; group.add(m);
  }

  /* avalanche galleries: open on the valley side, columns and warm strip lamps */
  for (let i = 0; i < t.N; i++) if (t.gallery[i] && !t.gallery[mod(i - 1, t.N)]) {
    let n = 0; while (t.gallery[(i + n) % t.N]) n++;
    const mid = (i + n / 2) | 0, L0 = t.pos(mid, -E - 25, {}), R0 = t.pos(mid, E + 25, {}), hill = terrain.at(L0.px, L0.pz) > terrain.at(R0.px, R0.pz) ? -1 : 1, H0 = 6.6;
    const roof = sweep(t, i, n, [[hill * (E + 5), -2], [hill * (E + 1.4), H0], [-hill * (E + 1.3), H0], [-hill * (E + 1.6), H0 + 0.1], [-hill * (E + 1.6), H0 + 0.9], [hill * (E + 9), H0 + 3.6], [hill * (E + 16), H0 + 1]], { flat: true });
    const g = [paint(roof, '#66707c', (x, y, z, k) => { const v = (Math.floor(k / 6) % 6); return v >= 4 ? new THREE.Color('#dce8f5') : v === 0 ? 0.6 : 1; })];
    for (let c = 0; c <= n; c += 4) { const p = t.pos(i + c, -hill * (E + 1.25), {}); g.push(box(0.8, H0 + 2, 0.9, '#7a848f', p.px, p.py + H0 / 2 - 1, p.pz, p.yaw)); const q = t.pos(i + c, hill * (E - 1.5), {}); g.push(box(0.28, 0.1, 3.4, new THREE.Color(6, 3.4, 1.4), q.px, q.py + H0 - 0.08, q.pz, q.yaw)); }
    const m = new THREE.Mesh(merge(g), solid); m.castShadow = m.receiveShadow = true; group.add(m);
  }

  /* road lamps */
  if (course.lamps) {
    const list = [], n = Math.round(t.length / lampGap); group.userData.lamps = [];
    for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, f = (i + 0.5) * t.N / n, p = t.pos(f, sd * (E + 0.6), {}); if (t.gallery[Math.floor(f)]) continue; list.push([p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), 1]); const q = t.pos(f, sd * (E - 2), {}); group.userData.lamps.push([q.px, q.py + 6.6, q.pz]); }
    group.add(...instanced(merge([cyl(0.07, 0.12, 7.4, 8, '#3a4450', 0, 3.3, 0), box(2.6, 0.1, 0.12, '#3a4450', -1.2, 7, 0), box(0.9, 0.12, 0.34, '#3a4450', -2.3, 6.95, 0), box(0.76, 0.05, 0.26, new THREE.Color(16, 8.6, 3.6), -2.3, 6.87, 0)]), solid, list, true, 3));
    const cone = new THREE.ConeGeometry(4.6, 7, 24, 1, true); cone.translate(-2.3, 3.4, 0);
    const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, vertexShader: 'varying float h; varying float f; void main(){ h = position.y/7.; vec4 w = modelMatrix*instanceMatrix*vec4(position, 1.); vec3 n = normalize(mat3(instanceMatrix)*normal); f = abs(dot(n, normalize(cameraPosition - w.xyz))); f *= smoothstep(260., 60., distance(cameraPosition, w.xyz)); gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float h; varying float f; void main(){ gl_FragColor = vec4(vec3(1., .62, .3)*pow(max(h, 0.), 2.2)*f*f*.32, 0.); }' });
    group.add(...instanced(cone, cm, list, false));
  }
  group.add(...gantry(course, t, solid));
  return group;
}

const CD = { value: 0 };
export const setStartLights = v => { CD.value = v; };
function gantry(course, t, solid) {
  const E = t.edge, p = t.pos(0, 0, {}), out = [], g = new THREE.Group(); g.position.set(p.x, p.y0, p.z); g.rotation.y = p.yaw;
  const w = 2 * E + 3.2, dark = '#231c26', geo = [];
  for (const s of [-1, 1]) { for (const [dx, dz] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) geo.push(box(0.14, 9.2, 0.14, dark, s * w / 2 + dx, 4.2, dz)); for (let i = 0; i < 8; i++) geo.push(box(1.1, 0.07, 1.1, dark, s * w / 2, 0.6 + i * 1.15, 0)); geo.push(box(1.6, 0.8, 1.6, '#8d8790', s * w / 2, 0, 0)); }
  for (const [y, z] of [[6.2, 0.5], [6.2, -0.5], [8.6, 0.5], [8.6, -0.5]]) geo.push(box(w, 0.14, 0.14, dark, 0, y, z));
  const m = new THREE.Mesh(merge(geo), solid); m.castShadow = true; g.add(m);
  const tex = canvasTex(2048, 256, (c, W, H) => {
    c.fillStyle = course.accent; c.fillRect(0, 0, W, H); c.fillStyle = course.ink; c.textBaseline = 'middle'; c.fontKerning = 'normal';
    c.font = '800 190px "Archivo", sans-serif'; c.fillText(course.name, 60, 142); const a = c.measureText(course.name).width;
    c.font = '500 96px "Archivo", sans-serif'; c.textAlign = 'right'; c.fillText('Long Light, ' + course.hour, W - 60, 146); if (a > 1100) c.clearRect(0, 0, 0, 0);
    c.fillRect(0, H - 14, W, 14);
  });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.2, 2.2), atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: course.lamps ? 0.55 : 0.08, roughness: 0.7 }), { key: 'banner' }));
    b.position.set(0, 7.4, s * 0.62); if (s < 0) b.rotation.y = Math.PI; g.add(b);
  }
  const lights = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 20).rotateX(Math.PI / 2), new THREE.ShaderMaterial({
    uniforms: { uCD: CD }, vertexShader: 'varying float id; void main(){ id = float(gl_InstanceID); gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position, 1.); }',
    fragmentShader: 'varying float id; uniform float uCD; void main(){ float k = floor(id + .5); vec3 c = vec3(.05, .02, .02); if (uCD > 3.5) c = vec3(.4, 9., 2.); else if (k < uCD) c = vec3(9., .5, .15); gl_FragColor = vec4(c, 1.); }',
  }), 3); lights.frustumCulled = false;
  place(lights, [-1, 0, 1].map(i => [i * -0.85, 5.72, -0.6, 0, 1])); g.add(lights); g.add(new THREE.Mesh(box(3, 0.74, 0.3, '#141015', 0, 5.72, -0.42), solid));
  out.push(g);
  /* banners and a crowd either side of the grid */
  const ads = [['Sundial Tyres', '#f4ead7', '#22304f'], ['Meridian Fuel', '#d8402b', '#fff2dc'], ['Long Light', course.accent, course.ink], ['Fathom Radio', '#1d3b3a', '#f2e3b4']];
  ads.forEach(([txt, bg, fg], k) => {
    const tx = canvasTex(1024, 160, (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); c.fillStyle = fg; c.font = '800 118px "Archivo", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, W / 2, H / 2 + 8); });
    const list = []; for (let i = 0; i < 6; i++) for (const sd of [-1, 1]) { const q = t.pos(mod(-46 + (i * 4 + k + (sd > 0 ? 2 : 0)) * 4.1, t.N), sd * (E - 0.12), {}); list.push([q.px, q.py + 0.52, q.pz, q.yaw + sd * Math.PI / 2, 1]); }
    out.push(...instanced(new THREE.PlaneGeometry(7.6, 1.05), atmos(new THREE.MeshStandardMaterial({ map: tx, roughness: 0.8, side: THREE.DoubleSide }), { key: 'ad' }), list, false));
  });
  const r = rng(9), people = [], cols = ['#e4572e', '#f3a712', '#a8c686', '#669bbc', '#f4ead7', '#29335c', '#c8553d', '#efc7c2'].map(c => new THREE.Color(c));
  for (let i = 0; i < 260; i++) { const sd = r() < 0.5 ? -1 : 1, q = t.pos(mod(-55 + r() * 100, t.N), sd * (E + 1.5 + r() * 3.2 + (course.barrier === 'snow' ? 1.6 : 0)), {}); people.push([q.px, q.py - 0.15, q.pz, q.yaw + r() * 0.8 - sd * 1.5, 0.9 + r() * 0.2]); }
  const body = new THREE.CapsuleGeometry(0.22, 0.62, 3, 8); body.translate(0, 1.05, 0); const legs = new THREE.CylinderGeometry(0.17, 0.13, 0.75, 6); legs.translate(0, 0.38, 0); const head = new THREE.SphereGeometry(0.15, 8, 6); head.translate(0, 1.72, 0);
  const pm = atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { key: 'crowd', vMain: 'float ph = instanceMatrix[3].x*3.7 + instanceMatrix[3].z*2.1; transformed.y += abs(sin(uTime*(3.2 + fract(ph)*2.) + ph))*.16*step(.5, position.y); transformed.x += sin(uTime*2. + ph)*.04*position.y;' });
  out.push(...instanced(merge([paint(body, '#ffffff'), paint(legs, '#3a3440'), paint(head, '#c98f6b')]), pm, people, false, 1, (a, i) => cols[i % cols.length]));
  return out;
}
