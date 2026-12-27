import * as THREE from 'three';
import { clamp, mod } from './util.js';
import { atmos } from './atmos.js';
import { ASPHALT, GROUND } from './ground.js';
import { tarTexture } from './tar.js';
import { furnish } from './furniture.js';
export { setStartLights } from './furniture.js';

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
      if (opts.shape) [l, h] = opts.shape(i, k, l, h); const jag = opts.jag ? opts.jag(i, k) : 0, ll = l + jag * Math.sign(l) * 0.5, cl = clamp(ll, -t.edge - 1, t.edge + 1);
      P.push(t.x[i] + t.rx[i] * ll, t.y[i] + cl * t.slope[i] + h + jag, t.z[i] + t.rz[i] * ll); uv.push(opts.wall ? h + 4 + Math.abs(l) : ll, s);
    });
  }
  for (let r = 0; r < rows - 1; r++) for (let k = 0; k < n - 1; k++) { const a = r * n + k, b = a + 1, c = a + n, d = c + 1; I.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(I);
  if (opts.flat) g = g.toNonIndexed(); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
export const chunks = (t, n, fn) => { for (let c = 0; c < n; c++) { const a = Math.floor(c * t.N / n), b = Math.floor((c + 1) * t.N / n); fn(a, b - a); } };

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
  const group = new THREE.Group(), L = LOOK[course.id], W = t.W, E = t.edge, C = c => new THREE.Color(c);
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
  chunks(t, 14, (a, n) => { const m = new THREE.Mesh(sweep(t, a, n, X.map((x, i) => [x, H[i]]), { shape: (i, k, l, h) => (t.bridge[i] && (k === 0 || k === 10) ? [Math.sign(l) * (E + 0.5), -0.3] : [l, h]) }), mat); m.receiveShadow = true; group.add(m); });
  group.userData.roadMat = mat; group.userData.info = infoTex;

  furnish(course, t, terrain, group, lampGap);
  return group;
}
