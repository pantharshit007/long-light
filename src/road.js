import * as THREE from 'three';
import { clamp, mod, smooth, makeNoise, box, cyl, merge, paint, canvasTex, rng } from './util.js';
import { atmos } from './atmos.js';
import { ASPHALT, GROUND } from './ground.js';
import { tarTexture } from './tar.js';

export const LOOK = {
  dawn: { a: '#46474a', b: '#616265', edge: '#f4e9e2', mid: '#f1c14e', drift: '#e8a3b0', driftAmt: 0.55, kerbA: '#c8352b', kerbB: '#f3e8e0' },
  noon: { a: '#514f4e', b: '#6d6a67', edge: '#fff6e2', mid: '#ffb21a', drift: '#c47a45', driftAmt: 0.6, kerbA: '#d8432a', kerbB: '#fff3dc' },
  dusk: { a: '#4d4c4e', b: '#686668', edge: '#fff0da', mid: '#fff0da', drift: '#b58f62', driftAmt: 0.35, kerbA: '#1f5fa8', kerbB: '#fdf0dd' },
  night: { a: '#3a4654', b: '#5c6c7c', edge: '#ffb13d', mid: '#cfe0ee', drift: '#dfeaf6', driftAmt: 1.6, kerbA: '#d8372f', kerbB: '#eef6ff' },
  jungle: { a: '#454646', b: '#61625f', edge: '#f1efdc', mid: '#f2c230', drift: '#8c4122', driftAmt: 0.8, kerbA: '#d8402b', kerbB: '#f4efdc' },
  dark: { a: '#2b2c30', b: '#45474c', edge: '#f4f4ee', mid: '#f4f4ee', drift: '#33291d', driftAmt: 0.4, kerbA: '#c9332a', kerbB: '#f0f0ea' },
};
export const LAMP_GAP = 64;
/** Signs that only shine when your headlights are on them. */
export const RETRO = 'totalEmissiveRadiance *= .015 + 1.15*min(beamAt(vWPos), 1.);';
// and its print hardly answers the lamps in any other way, or the whole board burns out white
export const MATTE = 'material.diffuseColor *= .1; material.specularColor = vec3(.001); material.roughness = 1.;';

/** Sweep a cross-section [[lateral, height], ...] along part of the track. */
export function sweep(t, from, count, section, opts = {}) {
  const P = [], uv = [], I = [], n = section.length, step = opts.step || 1, rows = Math.floor(count / step) + 1;
  for (let r = 0; r < rows; r++) {
    const i = mod(from + r * step, t.N), s = (from + r * step) * t.ds;
    section.forEach(([l, h], k) => {
      const jag = opts.jag ? opts.jag(i, k) : 0, ll = l + jag * Math.sign(l) * 0.5, cl = clamp(ll, -t.edge - 1, t.edge + 1);
      P.push(t.x[i] + t.rx[i] * ll, t.y[i] + cl * t.slope[i] + h + jag, t.z[i] + t.rz[i] * ll); uv.push(opts.wall ? h + 4 + Math.abs(l) : ll, s);
    });
  }
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < n - 1; k++) { const a = r * n + k, b = a + 1, c = a + n, d = c + 1; I.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I);
  if (opts.flat) g = g.toNonIndexed(); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
const chunks = (t, n, fn) => { for (let c = 0; c < n; c++) { const a = Math.floor(c * t.N / n), b = Math.floor((c + 1) * t.N / n); fn(a, b - a); } };

/* Every painted thing gets the pores and scuffs of a scanned surface, read from the side it faces most. */
const WORN = `{ vec3 fn = cross(dFdx(vWPos), dFdy(vWPos)), a = abs(fn); float gk = smoothstep(75., 8., length(vWPos - cameraPosition)); bool up = a.y > max(a.x, a.z), sideways = a.x > a.z; vec2 u = up ? vWPos.xz : sideways ? vWPos.zy : vWPos.xy;
    vec4 d = vec4(dFdx(u), dFdy(u)); wear = scan(u, 3., d, .42); vec4 big = scan(u.yx, 3., d.yxwz, .09); wear.r = mix(big.r, wear.r*.7 + big.r*.3, gk); vec2 l = (wear.gb - .5)*gk; pore = up ? vec3(l.x, 0., l.y) : sideways ? vec3(0., l.y, l.x) : vec3(l.x, l.y, 0.); }`;
const PORE = k => `normal = normalize(normal + (viewMatrix*vec4(pore, 0.)).xyz*${k});`;
export const propMat = (o = {}) => atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, envMapIntensity: 0.5, ...o }), {
  key: 'prop' + (o.metalness || 0) + (o.side || 0), fPars: GROUND,
  fColor: `bool lit = vColor.r > 1.5; if (lit) diffuseColor.rgb = vec3(0.); vec4 wear; vec3 pore; ${WORN} if (!lit) diffuseColor.rgb *= ${o.metalness ? '.80 + .40*wear.r' : '.58 + .84*wear.r'};`,
  fRough: `roughnessFactor = clamp(roughnessFactor + (.5 - wear.r)*${o.metalness ? '.5' : '.3'}, .12, 1.);`,
  fNormal: PORE(o.metalness ? '.12' : '.55'), fEmissive: 'if (lit) totalEmissiveRadiance = vColor.rgb;',
});
/** Dressed stone in courses. The sweep's first texture coordinate is the height up the wall and the second runs along it. */
const masonry = () => atmos(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, envMapIntensity: 0.5, side: THREE.DoubleSide }), {
  key: 'masonry', vPars: 'varying vec2 vB;', vMain: 'vB = uv;', fPars: `varying vec2 vB; ${GROUND} float hs(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }`,
  fColor: `vec4 wear; vec3 pore; ${WORN} float row = floor(vB.x/.235), len = .42 + .3*hs(vec2(row, 3.)), bx = vB.y/len + hs(vec2(row, 7.)), id = floor(bx); vec2 q = vec2(fract(bx)*len, fract(vB.x/.235)*.235), m = min(q, vec2(len, .235) - q) + (wear.a - .5)*.02; float pxm = fwidth(vB.y) + fwidth(vB.x), joint = smoothstep(.006 - pxm*.5, .026 + pxm, min(m.x, m.y)), fade = smoothstep(.16, .04, pxm), one = hs(vec2(id, row));
    diffuseColor.rgb *= mix(vec3(1.), mix(vec3(1.06, .98, .88), vec3(.80, .82, .86), one)*(.72 + .5*hs(vec2(row, id))), fade)*(.55 + .9*wear.r)*mix(1., .40 + .60*joint, fade); pore *= 1.5;`,
  fRough: 'roughnessFactor = clamp(.92 - (wear.r - .5)*.3, .3, 1.);', fNormal: PORE('.6'),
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
  const info = new Float32Array(t.N * 8), sf = t.surface; for (let i = 0; i < t.N; i++) { info[i * 4] = t.line[i]; info[i * 4 + 1] = t.k[i] * 40; info[i * 4 + 2] = t.gallery[i]; info[i * 4 + 3] = t.bridge[i]; info.set([sf.mid[i], sf.half[i], sf.amt[i], 0], (t.N + i) * 4); }
  const infoTex = new THREE.DataTexture(info, t.N, 2, THREE.RGBAFormat, THREE.FloatType); infoTex.wrapS = THREE.RepeatWrapping; infoTex.needsUpdate = true;
  const mat = atmos(new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, envMapIntensity: 0.8 }), {
    uniforms: {
      tInfo: { value: infoTex }, tTar: { value: tarTexture() }, uLen: { value: t.length }, uW: { value: W }, uE: { value: E }, uA: { value: C(L.a) }, uB: { value: C(L.b) }, uEdge: { value: C(L.edge) }, uMidC: { value: C(L.mid) },
      uDrift: { value: C(L.drift) }, uRd: { value: new THREE.Vector4(L.driftAmt, sf.kind?.id || 0, course.lamps ? lampGap : 0, course.id === 'night' ? 1 : 0) }, uKA: { value: C(L.kerbA) }, uKB: { value: C(L.kerbB) },
    },
    dryRoad: true, vPars: 'varying vec2 vR; varying vec3 vN0;', vMain: 'vR = uv; vN0 = normal;',
    fPars: `varying vec2 vR; varying vec3 vN0; uniform sampler2D tInfo; uniform float uLen, uW, uE; uniform vec3 uA, uB, uEdge, uMidC, uDrift, uKA, uKB; uniform vec4 uRd;
      uniform sampler2D tTar; ${GROUND}
      float band(float x, float c, float w){ float a = fwidth(x) + .004; return smoothstep(w + a, w - a, abs(x - c)); }
      vec4 info(float s, int row){ float n = float(textureSize(tInfo, 0).x), f = s/uLen*n - .5, i = floor(f); vec4 a = texelFetch(tInfo, ivec2(int(mod(i, n)), row), 0), b = texelFetch(tInfo, ivec2(int(mod(i + 1., n)), row), 0); return mix(a, b, f - i); }`,
    fColor: `float x = vR.x, s = vR.y, ax = abs(x); vec4 inf = info(s, 0); vec2 wp = vWPos.xz; float px = fwidth(s) + fwidth(x), gd = length(vWPos - cameraPosition), gk = smoothstep(60., 9., gd);
      vec4 N1 = nz(wp*.021), N2 = nz(wp*.13); float n1 = N1.r, n2 = N2.g, n3 = nz(vec2(x*.09, s*.006)).a; vec3 gN = normalize(vN0);
      float off = smoothstep(uW - .15, uW + .35, ax + (n2 - .5)*.7), snowy = uRd.w; vec4 d = vec4(dFdx(wp), dFdy(wp)); vec4 gr = scan(wp, snowy > .5 ? 6. : ${ASPHALT}., d, .47), gw = scan(wp.yx, ${ASPHALT}., d.yxwz, .113), mac = vec4(0.), fl = vec4(0., 0., .5, .5);
      if (off > 0. || uRd.x > 0.) { mac = macro(vWPos); if (off > 0.) fl = land(vWPos, mac.a, 1., gk); } vec3 dirt = mac.rgb*(.30 + 1.4*fl.z);
      // Asphalt: stones worn pale on top and dark between, long patches from old repairs, tar run into the cracks, and rubber along the racing line.
      vec3 tar = mix(uA, uB, clamp(n1*.8 + n2*.4, 0., 1.))*(.80 + .40*gw.r)*mix(1., .46 + 1.08*gr.r, gk*.85 + .1);
      vec4 T = texture(tTar, vec2(x/(2.*uW + 2.) + .5, s/36.), -.5); float some = smoothstep(.40, .56, N1.a), seal = T.r*mix(.12, 1., some)*(1. - snowy), fix = (T.g - .5)*2.*(1. - some*.6);
      tar *= 1. + fix*.34; float seam = band(x, uW*.5*sign(x), .025)*.22 + band(fract(s/31.) - .5, 0., .0012)*.3; tar *= 1. - seam;
      float rub = exp(-pow((x - inf.x)/2.1, 2.))*(.35 + .65*n3); tar *= 1. - rub*.40*(1. - snowy); tar *= 1. - T.b*.45; tar = mix(tar, vec3(.010, .010, .012), seal*.86);
      float edge = band(ax, uW - .45, .09); float P = uLen/floor(uLen/12.); float dash = smoothstep(.02, .0, abs(fract(s/P) - .5) - .22), worn = smoothstep(.12, .42, gr.a*gk + (1. - gk)*.5 + (n2 - .5)*.7 + (gw.a - .5)*.35 + .02), wear = .30 + .70*worn;
      float center = band(ax, 0., .08)*dash; wear *= 1. - seal*.8; tar = mix(tar, uEdge*(.80 + .3*gw.r), edge*wear*.92); tar = mix(tar, uMidC*(.80 + .3*gw.r), center*wear*.9);
      float kIn = smoothstep(.24, .43, abs(inf.y)); float kb = smoothstep(uW - .1, uW, ax)*smoothstep(uW + 1.05, uW + .95, ax)*kIn;
      vec3 kerb = mix(uKA, uKB, smoothstep(-.02, .02, sin(s*2.1)/max(px*3., 1.)))*(.55 + .3*n2 + .4*gw.r);
      float drift = clamp(snowy > .5 ? uRd.x*(smoothstep(uW*.35, uW, ax + (n1 - .5)*4.)*smoothstep(.46, .66, n2*.55 + n1*.5 + (gw.a - .5)*.25) + off*.35) : uRd.x*smoothstep(uW*.72, uW + .1, ax + (n1 - .5)*2.6)*smoothstep(.40, .72, n2*.4 + n1*.35 + (1. - gr.a)*.28), 0., 1.); // blown to the sides, lying between the stones
      vec3 col = tar; float rgh = clamp(mix(.80, .60, rub) - (gr.r - .5)*.30*gk - (gw.r - .5)*.10 - max(edge, center)*wear*.16 - fix*.10, .3, 1.); rgh = mix(rgh, .62, seal); float fine = gr.r;
      if (uRd.w > .5) { // packed snow with two worn ruts along the racing line
        float rut = exp(-pow((abs(x - inf.x) - 1.05)/.75, 2.)); float pack = clamp(1. - rut*(.55 + .5*n3) , 0., 1.)*(1. - inf.z*.85);
        vec3 snow = uDrift*(.62 + .32*n1 + .12*fine); col = mix(col, snow, pack*.93); col = mix(col, uEdge, edge*.55*(1. - inf.z*.3)); rgh = mix(.38, .82, pack); drift *= 1. - inf.z*.8; }
      col = mix(col, uDrift*(.55 + .5*n2)*(.7 + .6*gw.r), drift*(1. - edge*.4)*(1. - off)*.75); col = mix(col, dirt, off*(1. - inf.w)); rgh = mix(rgh, .95, off);
      col = mix(col, kerb, kb);
      // Paired tyre lines in corners, with gaps where the rubber wears thin.
      float tyre = band(abs(x - inf.x + (n3 - .5)*.6), .84, .17);
      col *= 1. - tyre*kIn*wear*.24*(1. - uRd.w);
      ${course.tunnel ? 'col *= 1. - inf.z*.46;' : ''}
      float chk = step(abs(mod(s + 2., uLen) - 2.), 1.6)*step(ax, uW - .1);
      if (chk > .5) { vec2 cq = floor(vec2(x*1.25 + 40., s*1.25 + 40.)); col = mix(vec3(.03), vec3(.85), mod(cq.x + cq.y, 2.)); }
      float grd = mod(s - uLen, uLen) - uLen; float gs = -grd; if (gs > 3. && gs < 78.) { float gx = abs(ax - uW*.42); float slot = fract((gs - 4.)/9.); col = mix(col, uEdge, step(gx, 1.35)*step(slot, .025)*.9 + step(abs(gx - 1.3), .06)*step(slot, .22)*.9); }
      /* what lies on the road today: the same shapes the tyres feel, with ragged edges */
      float damp = 0., film = 0., cov = 0.;
      if (uRd.y > .5) {
        vec4 pt = info(s, 1); float ragged = (n2 - .5)*1.5 + (gw.a - .5)*1.0, w = pt.y*uThaw, d = abs(x - pt.x) + ragged; float e = .16 + px*.6;
        cov = pt.z*smoothstep(w + e, w - e, d)*clamp(uThaw*4., 0., 1.)*step(.02, pt.z); cov = smoothstep(.12, .6, cov); float rim = cov*smoothstep(w - .75, w, d);
        if (uRd.y < 1.5) { damp = (1. - inf.z)*(.75 + .25*n1); film = cov; col *= mix(1., .58, damp); col = mix(col, col*.42 + vec3(.012, .016, .022), film); rgh = mix(mix(rgh, rgh*.52, damp), .035, film); }
        else if (uRd.y < 2.5) {
          float vein = smoothstep(.10, .02, abs(nz(wp*.21).r - .5)) + smoothstep(.08, .02, abs(nz(wp*.47 + .3).a - .5))*.6;
          vec3 ice = mix(mix(vec3(.50, .66, .80), vec3(.13, .30, .46), uRd.w), vec3(.86, .94, 1.), clamp(vein*.35 + rim*.75, 0., 1.)); col = mix(col, ice*(.85 + .3*n1), cov*.92); rgh = mix(rgh, .07 + vein*.12, cov); film = cov*.8; }
        else { float rip = sin(s*3.1 + x*1.7 + n1*14. + n2*4.)*.5 + .5; vec3 sand = mix(dirt, uDrift, .55)*(.80 + .30*rip*clamp(1. - px*1.5, 0., 1.) + .15*n2); col = mix(col, sand, cov*.96); rgh = mix(rgh, .96, cov); }
      }
      diffuseColor.rgb = col;`,
    fRough: 'roughnessFactor = rgh;',
    fOut: `if (uMirror.y > 0. && damp + film > 0.) { vec3 vd = normalize(cameraPosition - vWPos), wn = normalize((vec4(normal, 0.)*viewMatrix).xyz); float m = max(film, damp*.62), fr = .03 + .97*pow(1. - clamp(dot(vd, wn), 0., 1.), 5.);
      vec4 mr = mirrored(vWPos, wn.xz*.05, mix(.55, .03, film)); outgoingLight = mix(outgoingLight, mr.rgb, clamp(mr.a*fr*m*uMirror.y, 0., 1.)); }`,
    fNormal: 'normal = normalize((viewMatrix*vec4(gN + (vec3(gr.g - .5, 0., gr.b - .5)*mix(.25, .9, gk) + vec3(gw.b - .5, 0., gw.g - .5)*.35)*(1. - film*.97)*(1. - damp*.5)*(1. - seal*.8)*(1. - off) + vec3(fl.x, 0., fl.y)*off, 0.)).xyz);',
    fEmissive: `${course.tunnel ? 'totalEmissiveRadiance += inf.z*vec3(1., .52, .16)*(.05 + .04*cos(s*.785))*smoothstep(1., uW, ax);' : ''}
      if (uRd.z > 0.) { float cell = s/uRd.z, side = mod(floor(cell), 2.)*2. - 1.; vec2 q = vec2(x - side*(uE - 2.), (fract(cell) - .5)*uRd.z);
        float pool = exp(-dot(q, q)*.0085) + inf.z*.55*(.7 + .3*cos(s*1.047)); totalEmissiveRadiance += diffuseColor.rgb*vec3(1., .62, .28)*pool*.5; }${course.dark ? `
      totalEmissiveRadiance += (uEdge*edge + uMidC*center)*wear*beamAt(vWPos)*.5*exp(-length(vWPos - uBeamP.xyz)*.011); // painted lines have glass beads in them` : ''}`,
  });
  const X = [-E - 4.5, -E - 0.2, -W - 0.5, -W, -W * 0.5, 0, W * 0.5, W, W + 0.5, E + 0.2, E + 4.5], H = [-3, -0.1, -0.03, 0.02, 0.04, 0.06, 0.04, 0.02, -0.03, -0.1, -3];
  chunks(t, 14, (a, n) => { const m = new THREE.Mesh(sweep(t, a, n, X.map((x, i) => [x, H[i]])), mat); m.receiveShadow = true; group.add(m); });
  group.userData.roadMat = mat; group.userData.info = infoTex;

  /* barriers */
  const solid = propMat({ side: THREE.DoubleSide }), metal = propMat({ metalness: 0.75, roughness: 0.38, envMapIntensity: 1, side: THREE.DoubleSide });
  const runs = (sd, a, n) => { const out = []; let from = null; for (let i = a; i <= a + n; i++) { const shut = i < a + n && !t.gap(i, sd); if (shut) from ??= i; else if (from != null) { out.push([from, i - from]); from = null; } } return out; }; // side roads leave through gaps
  const strip = (sec, color, m, o = {}) => chunks(t, 12, (a0, n0) => { for (const sd of [-1, 1]) for (const [a, n] of runs(sd, a0, n0)) { const g = paint(sweep(t, a, n, sec.map(([l, h]) => [sd * (E + l), h]), o), color, o.shade); const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; group.add(x); } });
  const each = (gap, off, fn) => { const list = []; const n = Math.round(t.length / gap); for (let i = 0; i < n; i++) for (const sd of [-1, 1]) { const f = i * t.N / n, p = t.pos(f, sd * (E + off), {}); if (!t.gap(f, sd) && (!fn || fn(f, sd))) list.push([p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), 1]); } return list; };
  const B = course.barrier;
  if (B === 'stone') {
    strip([[0.05, -0.4], [0, 0.72], [0.42, 0.72], [0.42, -1.6]], '#cdb698', masonry(), { flat: true, wall: true, step: 2, shade: (x, y, z) => 0.92 + 0.2 * noise(x * 0.07, z * 0.07) });
    strip([[-0.07, 0.7], [-0.07, 0.86], [0.49, 0.86], [0.49, 0.7]], '#f3e6d0', solid, { flat: true, step: 2 });
    group.add(...instanced(box(0.7, 1.15, 0.7, '#f3e6d0', 0, 0.45, 0), solid, each(22, 0.2), true, 4));
  } else if (B === 'rail') {
    strip([[0.06, 0.42], [-0.04, 0.48], [0.04, 0.58], [-0.04, 0.7], [0.06, 0.78]], '#b9bcc0', metal, { flat: true });
    group.add(...instanced(merge([box(0.12, 1.1, 0.16, '#77706a', 0, 0.2, 0), box(0.02, 0.1, 0.1, '#ff5a28', 0.09, 0.62, 0)]), solid, each(5, 0.16), true, 4));
  } else if (B === 'post') { // a dull rail on white marker posts
    strip([[0.06, 0.40], [-0.04, 0.46], [0.04, 0.55], [-0.04, 0.66], [0.06, 0.73]], '#6d7176', metal, { flat: true });
    group.add(...instanced(merge([box(0.14, 1.15, 0.12, '#e4e4dc', 0, 0.3, 0), box(0.146, 0.2, 0.126, '#16171a', 0, 0.72, 0)]), solid, each(9, 0.14), true, 4));
  } else if (B === 'bamboo') { // three thick canes lashed to posts
    const cane = y => [0, 1, 2, 3, 4, 5, 6].map(k => [0.1 + Math.cos(k * Math.PI / 3) * 0.072, y + Math.sin(k * Math.PI / 3) * 0.072]), knot = (x, y, z) => { const k = noise(x * 0.35, z * 0.35 + y * 7); return (Math.abs(k) < 0.045 ? 0.62 : 0.92) + 0.22 * noise(x * 0.05, z * 0.05 + y * 3); };
    for (const [y, c] of [[0.34, '#a88b45'], [0.63, '#c4a553'], [0.91, '#b59a4c']]) strip(cane(y), c, solid, { shade: knot });
    group.add(...instanced(merge([cyl(0.1, 0.12, 1.5, 6, '#8f7a3c', 0, 0.45, 0), ...[0.34, 0.63, 0.91].map(y => box(0.27, 0.11, 0.24, '#4d3a22', 0.02, y, 0))]), solid, each(3.6, 0.22), true, 4));
  } else if (B === 'lacquer') {
    strip([[0, 0.72], [0, 0.88], [0.14, 0.88], [0.14, 0.72]], '#c3321f', solid, { flat: true, step: 2 });
    strip([[0.03, 0.34], [0.03, 0.46], [0.11, 0.46], [0.11, 0.34]], '#a52a1c', solid, { flat: true, step: 2 });
    group.add(...instanced(merge([box(0.2, 1.4, 0.2, '#b32c1c', 0, 0.35, 0), cyl(0.05, 0.17, 0.14, 4, '#33262b', 0, 1.12, 0)]), solid, each(4, 0.08), true, 4));
  } else {
    strip([[-0.55, -0.2], [-0.3, 0.42], [0.1, 0.85], [0.75, 0.95], [1.5, 0.55], [2.4, -0.8]], '#dfeaf7', solid, { step: 1, jag: (i, k) => (k > 0 && k < 5 ? noise(i * 0.21, k * 0.6) * 0.3 : 0) });
    group.add(...instanced(merge([cyl(0.05, 0.05, 2.1, 6, '#e8552a', 0, 0.95, 0), cyl(0.055, 0.055, 0.22, 6, '#ffffff', 0, 1.55, 0), box(0.07, 0.16, 0.07, new THREE.Color(5, 1.6, 0.4), 0.02, 1.86, 0)]), solid, each(16, 0.5), true, 4));
  }

  // Bank-side guide boards. A row starts before the apex and faces the
  // approach. Leave actual turn-offs open, including on reversed days.
  for (const dir of [-1, 1]) {
    const list = [];
    for (let i = 0; i < t.N; i++) {
      const severity = Math.max(t.k[i] * dir, t.k[(i + 8) % t.N] * dir);
      if (severity < 0.008 || t.gallery[i] || t.gap(i, -dir) || t.gap(i + 2, -dir)) continue;
      const p = t.pos(i, -dir * (E + 0.88), {});
      list.push([p.px, p.py + 2.05, p.pz, p.yaw + Math.PI + dir * 0.62, 1]);
      i += severity > 0.012 ? 4 : 7;
    }
    if (!list.length) continue;
    const tex = canvasTex(512, 256, (c, w, h) => {
      if (dir < 0) { c.translate(w, 0); c.scale(-1, 1); }
      c.fillStyle = '#071624'; c.fillRect(0, 0, w, h);
      const light = c.createLinearGradient(0, 16, 0, 240);
      light.addColorStop(0, '#109ce5'); light.addColorStop(0.48, '#7cffff'); light.addColorStop(1, '#05a7cd');
      c.strokeStyle = '#cbffff'; c.lineWidth = 6; c.fillStyle = light;
      for (const x of [30, 252]) {
        c.beginPath(); c.moveTo(x, 22); c.lineTo(x + 100, 22); c.lineTo(x + 212, 128);
        c.lineTo(x + 100, 234); c.lineTo(x, 234); c.lineTo(x + 110, 128); c.closePath();
        c.fill(); c.stroke();
      }
    });
    const sm = atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: course.beams ? 0.95 : 1.45, roughness: 0.6 }), { key: 'chev' + !!course.dark, fEmissive: course.dark ? RETRO : '', fLights: course.dark ? MATTE : '' });
    group.add(...instanced(new THREE.BoxGeometry(3.2, 1.6, 0.1), sm, list));
    group.add(...instanced(merge([-1, 1].map(side => box(0.12, 2.1, 0.12, '#3b4250', side, -1.66, -0.12))), solid, list));
  }

  /* bridge: deck sides, arches and piers down to the sea bed */
  for (let i0 = 0; i0 < t.N; i0++) {
    if (!t.bridge[i0] || t.bridge[mod(i0 - 1, t.N)]) continue;
    const parts = [];
    let n = 0; while (t.bridge[(i0 + n) % t.N]) n++;
    const cream = { jungle: '#8f8e74', dark: '#56585c' }[course.id] || '#e9d3b2', sh = (x, y, z) => 0.82 + 0.3 * noise(x * 0.4, z * 0.4 + y * 0.5);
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
    if (course.tunnel) {
      group.add(tunnel(t, i, n, solid));
      continue;
    }
    const mid = (i + n / 2) | 0, L0 = t.pos(mid, -E - 25, {}), R0 = t.pos(mid, E + 25, {}), hill = terrain.at(L0.px, L0.pz) > terrain.at(R0.px, R0.pz) ? -1 : 1, H0 = 6.6;
    const roof = sweep(t, i, n, [[hill * (E + 5), -2], [hill * (E + 1.4), H0], [-hill * (E + 1.3), H0], [-hill * (E + 1.6), H0 + 0.1], [-hill * (E + 1.6), H0 + 0.9], [hill * (E + 9), H0 + 3.6], [hill * (E + 16), H0 + 1]], { flat: true });
    const g = [paint(roof, '#66707c', (x, y, z, k) => { const v = (Math.floor(k / 6) % 6); return v >= 4 ? new THREE.Color('#dce8f5') : v === 0 ? 0.6 : 1; })];
    for (let c = 0; c <= n; c += 4) { const p = t.pos(i + c, -hill * (E + 1.25), {}); g.push(box(0.8, H0 + 2, 0.9, '#7a848f', p.px, p.py + H0 / 2 - 1, p.pz, p.yaw)); const q = t.pos(i + c, hill * (E - 1.5), {}); g.push(box(0.28, 0.1, 3.4, new THREE.Color(6, 3.4, 1.4), q.px, q.py + H0 - 0.08, q.pz, q.yaw)); }
    const m = new THREE.Mesh(merge(g), solid); m.castShadow = m.receiveShadow = true; group.add(m);
  }

  /* road lamps */
  if (course.lamps) {
    const list = [], n = Math.round(t.length / lampGap); group.userData.lamps = [];
    for (let i = 0; i < n; i++) { const sd = i % 2 ? 1 : -1, f = (i + 0.5) * t.N / n, p = t.pos(f, sd * (E + 0.6), {}); if (t.gallery[Math.floor(f)] || t.gap(f, sd)) continue; list.push([p.px, p.py, p.pz, p.yaw + (sd > 0 ? Math.PI : 0), 1]); const q = t.pos(f, sd * (E - 2), {}); group.userData.lamps.push([q.px, q.py + 6.6, q.pz]); }
    group.add(...instanced(merge([cyl(0.07, 0.12, 7.4, 8, '#3a4450', 0, 3.3, 0), box(2.6, 0.1, 0.12, '#3a4450', -1.2, 7, 0), box(0.9, 0.12, 0.34, '#3a4450', -2.3, 6.95, 0), box(0.76, 0.05, 0.26, new THREE.Color(16, 8.6, 3.6), -2.3, 6.87, 0)]), solid, list, true, 3));
    const cone = new THREE.ConeGeometry(4.6, 7, 24, 1, true); cone.translate(-2.3, 3.4, 0);
    const cm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, side: THREE.DoubleSide, vertexShader: 'varying float h; varying float f; void main(){ h = position.y/7.; vec4 w = modelMatrix*instanceMatrix*vec4(position, 1.); vec3 n = normalize(mat3(instanceMatrix)*normal); f = abs(dot(n, normalize(cameraPosition - w.xyz))); f *= smoothstep(260., 60., distance(cameraPosition, w.xyz)); gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: 'varying float h; varying float f; void main(){ gl_FragColor = vec4(vec3(1., .62, .3)*pow(max(h, 0.), 2.2)*f*f*.32, 0.); }' });
    group.add(...instanced(cone, cm, list, false));
  }
  group.add(...gantry(course, t, solid));
  return group;
}

/** Follow the road's bank and grade throughout the bore. The two mouths
    have the same trim, so the tunnel also reads well in the other direction. */
function tunnel(t, start, n, solid) {
  const E = t.edge + 1.5, parts = [];
  const lining = [[E, -1], [E, 4.6], [E - 1.2, 6.8], [E - 4, 8.2],
    [4, 8.8], [-4, 8.8], [4 - E, 8.2], [1.2 - E, 6.8], [-E, 4.6], [-E, -1]];
  const strip = (section, color, offset = 0, length = n) => parts.push(paint(sweep(t, start + offset, length, section, { flat: true }), color));
  strip(lining, '#3b4251');
  const outside = lining.map(([x, y]) => [x * 1.14, y * 1.2]);
  strip([...outside].reverse(), '#706e70');
  // Join the two shells with solid portal rings.
  for (const end of [0, n]) {
    const p = t.pos(start + end, 0, {});
    const trim = [];
    for (const side of [-1, 1]) {
      const x = side * (E + 0.85), y = -x * p.slope;
      trim.push(box(2.5, 10, 3.4, '#655f61', x, y + 0.8),
        box(2.9, 0.45, 3.8, '#bcb4a7', x, y + 5.7),
        box(1.3, 4.7, 3.55, '#191c29', x, y + 2.65));
      for (let j = 0; j < 5; j++) {
        const stripe = box(1.15, 0.38, 3.6, '#ffb32e');
        stripe.rotateZ(side * 0.43).translate(x, y + 1 + j * 0.83, 0);
        trim.push(stripe);
      }
      // An illuminated down arrow over each lane at the portal.
      const center = side * t.W * 0.5, top = 8.9 - center * p.slope;
      trim.push(box(3.6, 1.75, 1.3, '#151d27', center, top, 0));
      for (const arm of [-1, 1]) {
        const bar = box(0.94, 0.28, 1.42, new THREE.Color(1.7, 7, 4));
        bar.rotateZ(arm * 0.65).translate(center + arm * 0.35, top, 0);
        trim.push(bar);
      }
    }
    parts.push(merge(trim).rotateY(p.yaw).translate(p.x, p.y0, p.z));
    for (let j = 1; j < lining.length; j++) {
      const [a, b] = lining[j - 1], [x, y] = lining[j];
      const points = [[a,b], [x,y], outside[j], outside[j - 1]];
      const face = new THREE.BufferGeometry();
      face.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap(([u,v]) =>
        [p.x + p.rx*u, p.y0 + v + clamp(u, -t.edge - 1, t.edge + 1)*p.slope, p.z + p.rz*u]), 3));
      face.setIndex(end ? [0,2,1,0,3,2] : [0,1,2,0,2,3]);
      face.computeVertexNormals();
      parts.push(paint(face, '#c4bbaa'));
    }
  }
  for (const side of [-1, 1]) {
    const rail = (shape, color, offset, count) => {
      const profile = shape.map(([x,y]) => [(E - x) * side, y]);
      strip(side > 0 ? profile : profile.reverse(), color, offset, count);
    };
    rail([[0.5, 5], [0.6, 5.15]], '#a09c92');
    rail([[0.1, 1.4], [0.1, 1.58]], new THREE.Color(3, 0.6, 0.09));
    rail([[0.1, 1.62], [0.1, 2.26]], '#c9ccd1');
    for (let j = 0; j < n; j += 4) {
      rail([[1.35, 6.78], [2.25, 7.23]], '#141a23', j, Math.min(3, n - j));
      rail([[1.5, 6.8], [2.08, 7.08]], new THREE.Color(8, 5.1, 2.6), j, Math.min(2, n - j));
      rail([[0.11, 2.3], [0.11, 4.6], [1.33, 6.71]], '#222734', j, 1);
    }
  }
  const mesh = new THREE.Mesh(merge(parts), solid);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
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
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.2, 2.2), atmos(new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#fff', emissiveIntensity: course.beams ? 0.55 : 0.08, roughness: 0.7 }), { key: 'banner' }));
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
