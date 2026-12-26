import * as THREE from 'three';
import { beams } from './headlights.js';
import { clamp } from './util.js';
import { atmos, U, SKY } from './atmos.js';
import { frame, buildCar, PART_ORDER } from './car-body.js';
import { unfold, gaps, livery } from './car-paint.js';
import { WheelSet, wheelShape, TRACK } from './car-wheels.js';
import { join, weld } from './skin.js';

/* The four cars and everything that draws one. The numbers here are what the physics and cameras read; the shapes are in
   car-body.js and car-details.js, the paint in car-paint.js. z is forward. */
export const CARS = [
  { id: 'kite', look: 0, name: 'Kite', kind: 'Rally hatch', blurb: 'Turns in the moment you ask.', stats: { speed: 0.55, accel: 0.85, grip: 0.95, drift: 0.7 },
    vmax: 71.5, acc: 25, lat: 29.5, slide: 40, L: 4.0, hw: 0.94, wb: 2.56, R: 0.352, sill: 0.2, roofY: 1.36, cowl: 0.94, rf: 0.22, rr: -1.24, deck: -1.9, B: -0.5, roofHW: 0.57 },
  { id: 'corso', look: 1, name: 'Corso', kind: 'Grand tourer', blurb: 'Long nose, even temper, good at everything.', stats: { speed: 0.72, accel: 0.7, grip: 0.75, drift: 0.75 },
    vmax: 73.5, acc: 23.4, lat: 28, slide: 41, L: 4.55, hw: 0.96, wb: 2.72, R: 0.362, sill: 0.17, roofY: 1.2, cowl: 0.56, rf: -0.18, rr: -0.92, deck: -2.02, B: -0.86, roofHW: 0.5 },
  { id: 'falco', look: 2, name: 'Falco', kind: 'Mid-engine wedge', blurb: 'Fastest on the straights, wide in the corners.', stats: { speed: 0.96, accel: 0.75, grip: 0.65, drift: 0.55 },
    vmax: 76.5, acc: 23.8, lat: 27, slide: 38.5, L: 4.55, hw: 1.0, wb: 2.68, R: 0.362, sill: 0.15, roofY: 1.08, cowl: 1.22, rf: 0.2, rr: -0.42, deck: -1.78, B: -0.5, roofHW: 0.5 },
  { id: 'bruto', look: 3, name: 'Bruto', kind: 'Heavy coupe', blurb: 'All launch and sideways. Loves a long drift.', stats: { speed: 0.8, accel: 0.95, grip: 0.5, drift: 1 },
    vmax: 74.5, acc: 26.2, lat: 26.2, slide: 43.5, L: 4.75, hw: 0.99, wb: 2.86, R: 0.375, sill: 0.2, roofY: 1.29, cowl: 0.56, rf: -0.12, rr: -0.96, deck: -1.7, B: -0.8, roofHW: 0.55 },
];
export const LIVERIES = [
  { name: 'Ember', c: ['#c2161a', '#fff1dc', '#1b1420'], pat: 0, num: '7' }, { name: 'Tide', c: ['#0e5f7c', '#ffb45c', '#0b1f2c'], pat: 1, num: '23' },
  { name: 'Bone', c: ['#efe3cc', '#c4371f', '#203050'], pat: 2, num: '4' }, { name: 'Saffron', c: ['#f2a30f', '#25202c', '#fff4dd'], pat: 3, num: '51' },
  { name: 'Moss', c: ['#1f4a34', '#e8d9a6', '#0e1c16'], pat: 0, num: '12' }, { name: 'Violet', c: ['#4b2a7b', '#ff9aa8', '#150b26'], pat: 1, num: '88' },
  { name: 'Ice', c: ['#bcd7e6', '#17324f', '#ff6a3d'], pat: 2, num: '30' }, { name: 'Ink', c: ['#17171d', '#ff7a2f', '#f2e6d2'], pat: 3, num: '66' },
  // Earned with suns. Looks only: every car and road is open from the start.
  { name: 'First Light', c: ['#f6b7a0', '#5b3f8c', '#fff4e8'], pat: 1, num: '3', suns: 3 }, { name: 'High Noon', c: ['#f7f1e1', '#e8a21c', '#c23a1e'], pat: 0, num: '12', suns: 8 },
  { name: 'Last Ember', c: ['#5a1024', '#ff8f3a', '#1a0b12'], pat: 2, num: '19', suns: 14 }, { name: 'Long Light', c: ['#0d2b3a', '#7df5c8', '#f4c95d'], pat: 3, num: '24', suns: 21 },
];

/* Parts that come off, first to go listed last. They sit at the end of the trim, so drawing less of it hides them.
   `loose` and `gone` are the health at which each starts to rattle and falls off; `hang` is how it sags. */
export const PARTS = [
  { name: 'wing', loose: 38, gone: 20, hang: [0.1, 0.05, 0.2], shake: 0.05 }, { name: 'mirrorR', loose: 60, gone: 46, hang: [0.3, 0, 0.75], shake: 0.14 },
  { name: 'lip', loose: 70, gone: 52, hang: [0.03, 0.03, 0.055], shake: 0.012 }, { name: 'mirrorL', loose: 90, gone: 80, hang: [0.3, 0, -0.75], shake: 0.14 },
];

const cache = {}, sub = (g, start = 0, n = Infinity) => { const v = new THREE.BufferGeometry(); for (const k in g.attributes) v.setAttribute(k, g.attributes[k]); v.setIndex(g.index); v.boundingSphere = g.boundingSphere; v.setDrawRange(start, n); return v; };
/** Everything cars of one model share: the skin at three levels of detail, the picture of its panel gaps, and where its parts hang. */
function model(c) {
  if (cache[c.id]) return cache[c.id];
  const F = frame(c), A = unfold(F), near = buildCar(c, 0, A), v = new THREE.Vector3(), trim = weld(near.T);
  const parts = PARTS.map((p, i) => {
    const start = near.starts[p.name], n = (near.starts[PARTS[i + 1]?.name] ?? near.end) - start, geo = sub(trim, start, n), box = new THREE.Box3();
    for (let j = start; j < start + n; j++) box.expandByPoint(v.fromBufferAttribute(trim.attributes.position, trim.index.array[j])); geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); const mid = box.getCenter(new THREE.Vector3());
    if (p.name.startsWith('mirror')) mid.x = mid.x > 0 ? box.min.x : box.max.x; if (p.name === 'lip') mid.x = box.min.x; if (p.name === 'wing') mid.set(box.min.x * 0.6, box.min.y, mid.z); // where it still holds on
    return { ...p, geo, start, pivot: mid };
  });
  /* The simpler levels are one mesh each, parts last again. `at` says where each part starts in every level. */
  const levels = [{ geo: trim, at: parts.map(p => p.start), whole: near.end }], simple = q => { const b = buildCar(c, q, A), body = [b.P, b.G, ...(q === 2 ? [parked(c)] : [])], n = body.reduce((s, g) => s + g.attributes.position.count, 0); levels.push({ geo: weld(join([...body, b.T])), at: PARTS.map(p => n + b.starts[p.name]), whole: n + b.end }); }; simple(1); simple(2);
  const { E } = near; return (cache[c.id] = { F, A, paint: weld(near.P), glass: weld(near.G), trim, parts, levels, spare: [], gaps: gaps(F, A), liveries: new Map(), tailAt: E.tailAt, exhaust: E.exhaust, pipeR: E.pipeR });
}
/* Painted pictures are kept while a car wears them, and the last few after that, so flicking through the showroom is quick. */
const idle = [];
function wear(b, l) { let t = b.liveries.get(l.name); if (!t) b.liveries.set(l.name, t = { tex: livery(b.F, b.A, l), users: 0, drop: () => { t.tex.dispose(); b.liveries.delete(l.name); } }); if (!t.users++) { const i = idle.indexOf(t); if (i >= 0) idle.splice(i, 1); } return t; }
function shed(t) { if (--t.users) return; idle.push(t); if (idle.length > 4) idle.shift().drop(); }

/* ---------- materials ---------- */
const VERT = 'attribute vec4 aC, aM; varying vec4 vC, vM; varying vec2 vU; varying vec3 vO, vON;', PASS = 'vO = position; vON = normal; vC = aC; vM = aM; vU = uv;', FRAG = 'varying vec4 vC, vM; varying vec2 vU; varying vec3 vO, vON;';
/** Baked shade in the arches, under the sills and behind the grilles. */
const SHADE = 'outgoingLight = totalEmissiveRadiance + max(outgoingLight - totalEmissiveRadiance, 0.)*vM.z;';
const LAMPS = `float id = floor(vM.w*255./32. + .5), dead = step(.38, uWear)*step(0., vO.x*uDead), dead2 = step(.62, uWear)*step(vO.x*uDead, 0.);
  vec3 lampCol = id < 1.5 ? uHead*(1. - dead*.97) : id < 2.5 ? uTail*(1. - dead2*.95) : id < 3.5 ? uStop*(1. - dead2*.95) : id < 4.5 ? uHead*.22*(1. - dead*.97) : vec3(1.6, .55, .04);`;
/* Dents push the skin in, most at the corners, and a hard enough life buckles the bonnet. */
const DENTS = `if (uWear > .004) {
    float e = smoothstep(.5, 1., abs(position.z)/uDim.x), low = smoothstep(uDim.w + .06, uDim.w + .2, position.y); vec3 c = sin(position*vec3(5.3, 8.1, 4.7) + uSeed*vec3(9., 5., 7.));
    float in1 = max(c.x*c.y + c.z*.6, 0.)*low; transformed -= normalize(vec3(position.x, position.y*.25, position.z*.5) + 1e-4)*in1*uWear*(.022 + .13*e); transformed.y += c.y*c.z*uWear*.045*e*low;
    float buckle = exp(-25.*(position.z - uDim.y - .52)*(position.z - uDim.y - .52))*smoothstep(uDim.z - .10, uDim.z - .03, position.y)*smoothstep(.35, .85, uWear); transformed.y += .15*buckle*(1. - .35*abs(position.x)); }`;
/* The livery, the gaps between panels and the wear. Long scratches first, then paint worn to primer and bare metal where cars get hit, then soot. */
const PAINT = `vec3 pc = texture2D(tLivery, vU).rgb, on = normalize(vON); float far = length(vWPos - cameraPosition), gap = texture2D(tGap, vU).r, gw = fwidth(gap)*.8 + .02, line = smoothstep(.2 + gw, .2 - gw*.5, gap)*(1. - .55*smoothstep(8., 24., far)), bare = 0., rough = 0.;
  pc *= (1. - .9*line)*(.72 + .28*smoothstep(.1, .85, gap));
  if (uWear > .004) {
    float sd = step(.55, abs(on.x)); vec2 sp = (abs(on.y) > .6 ? vO.xz : sd > .5 ? vO.zy : vO.xy) + uSeed*vec2(3.7, 1.9); vec4 a = nz(sp*.31), b = nz(sp.yx*vec2(.09, .9) + .37), c = nz(sp*.85 + .11);
    float ends = smoothstep(.55, 1., abs(vO.z)/uDim.x), low = smoothstep(.85, .25, vO.y), hot = clamp(ends*.8 + sd*(.35 + .4*low) + .12, 0., 1.), w = uWear*(.35 + .75*hot);
    float line2 = smoothstep(.022, .0, abs(b.r - .5) - .010*w)*smoothstep(.62 - w*.5, .72 - w*.5, a.g), m = a.r*.78 + c.g*.22;
    float chip = smoothstep(.70 - w*.30, .73 - w*.30, m), core = smoothstep(.76 - w*.30, .79 - w*.30, m); bare = max(core, line2*.7); rough = max(chip, line2);
    pc = mix(pc, vec3(.21, .20, .19), rough); pc = mix(pc, vec3(.52, .52, .54), bare*.85);
    float soot = smoothstep(.45, 1.1, uWear + ends*.25 + (c.a - .5)*.5)*smoothstep(-.2, .9, vO.z/uDim.x + (a.b - .5)); pc *= 1. - .78*soot; pc = mix(pc, vec3(.17, .12, .08), .55*uWear*low*smoothstep(.35, .7, c.r)); rough = max(rough, max(soot, uWear*.35));
  }
  diffuseColor.rgb = pc;`;
/* Metal flakes that only show up close, and the rolled edge of each panel gap. */
const FLAKE = `if (far < 9.) { vec3 fa = abs(on); vec2 fq = (fa.y > max(fa.x, fa.z) ? vO.xz : fa.x > fa.z ? vO.zy : vO.xy)*11.; vec3 fl = vec3(nz(fq).g, nz(fq + .37).g, .5) - .5; normal = normalize(normal + fl*.22*smoothstep(9., 2.5, far)); }
  if (far < 14. && gap < .9) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, nonPerturbedNormal), r2 = cross(nonPerturbedNormal, sx); float det = dot(sx, r1), k = smoothstep(.9, .3, gap)*.011*smoothstep(14., 8., far); vec3 gr = sign(det)*(dFdx(gap)*r1 + dFdy(gap)*r2); vec3 t = abs(det)*nonPerturbedNormal - k*gr; float tl = length(t); if (tl > 1e-12) nonPerturbedNormal = t/tl; }
  if (uWear > .004) { vec3 facet = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); normal = normalize(mix(normal, facet, clamp(uWear*1.5, 0., .9))); nonPerturbedNormal = normal; }`;
/* Strong colours are candy over metal, which keeps them deep. White and grey stay solid. */
const SOLID = 'float hi = max(max(pc.r, pc.g), max(pc.b, 1e-3)), sat = (hi - min(min(pc.r, pc.g), pc.b))/hi; metalnessFactor = mix(.12, .68, smoothstep(.25, .8, sat))*(1. - .5*rough);';
/* The clear coat, with our own sharp picture in place of the soft one. */
const LACQUER = `if (material.clearcoat > .01) { float f; vec3 r = mirrorOf(nonPerturbedNormal, f); outgoingLight = max(outgoingLight - clearcoatSpecularIndirect*material.clearcoat*vM.z, 0.); outgoingLight = mix(outgoingLight, shine(r, vWPos, uWear*.3)*mix(.3, 1., bk.y), (.075 + .92*f)*material.clearcoat*smoothstep(.12, .6, vM.z)); }`;
/* Behind the glass: seats, a driver, the steering wheel and a roll cage, worked out as flat cut-outs along the line of sight, and
   the world showing dimly through the windows on the other side. There is no cabin to draw and nothing see-through to sort. */
const CABIN = `float sdR(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
  vec3 cabin(vec3 o, vec3 d, vec3 rd, float px){
    float tx = ((d.x > 0. ? uCab.w : -uCab.w) - o.x)/(abs(d.x) < 1e-4 ? 1e-4 : d.x), ty = ((d.y > 0. ? uRoof - .06 : uCab.z - .12) - o.y)/(abs(d.y) < 1e-4 ? 1e-4 : d.y), rk = d.z > 0. ? uRake.x : -uRake.y, dz = d.z + rk*d.y, tz = ((d.z > 0. ? uCab.x : uCab.y) - o.z - rk*(o.y - uCab.z))/(abs(dz) < 1e-4 ? 1e-4 : dz); if (tz < 0.) tz = 9.; // the screens lean
    float t = max(min(max(tx, 0.), min(max(ty, 0.), max(tz, 0.))), 0.); vec3 e = o + d*t, air = uHorizon*.35 + uMid*.15; vec3 c = air*.03;
    float up = smoothstep(uCab.z + .02, uCab.z + .05, e.y)*smoothstep(uRoof - .07, uRoof - .11, e.y), hole = t == tx ? smoothstep(.10, .16, uCab.x - e.z - uRake.x*(e.y - uCab.z))*smoothstep(.40, .46, e.z - uCab.y - uRake.y*(e.y - uCab.z)) : smoothstep(.02, -.03, abs(e.x) - uCab.w*.92 + .25*(e.y - uCab.z));
    vec3 world = mix(uHorizon*.16 + uMid*.03, skyBase(vec3(rd.x, max(rd.y, 0.), rd.z)), smoothstep(-.015, .03, rd.y)); c = mix(c, world*.42, up*hole*step(ty, 1e3)*(t == ty ? 0. : 1.));
    if (abs(d.x) > .8) { // from the side they would be edge on: the seats and the driver in profile instead
      for (int i = 0; i < 2; i++) { float x = (i == 0) == (d.x > 0.) ? .36 : -.36, q = (x - o.x)/d.x; if (q < 0.) continue; vec2 p = o.zy + d.zy*q - vec2(uSeat, uCab.z); float f = min(sdR(p + vec2(.02 + p.y*.25, .1), vec2(.055, .26), .05), sdR(p + vec2(.03 + p.y*.2, -.17), vec2(.045, .08), .04)), h = x > 0. ? length(p - vec2(.06, .19)) - .125 : 1., w = px*1.5 + .003; c = mix(c, air*.045, smoothstep(w, -w, f)); c = mix(c, uHelm*air*(.10 + .2*smoothstep(-.02, .12, p.y - .12)), smoothstep(w, -w, h)); }
      return c; }
    // The cut-outs stand at three depths: wheel, seats, cage. Take them from the far one to the near one.
    float zw = uSeat + .52, zs = uSeat, zc = uSeat - .34, s = d.z > 0. ? 1. : -1.; vec3 lit = air*(.10 + .10*uSunDir.y);
    for (int i = 0; i < 3; i++) {
      float z = i == 1 ? zs : (i == 0) == (s > 0.) ? zw : zc, tt = (z - o.z)/(abs(d.z) < 1e-4 ? 1e-4*s : d.z); if (tt < 0. || tt > t + .25) continue;
      vec2 p = o.xy + d.xy*tt; float y0 = uCab.z, f, w = px*(1. + tt) + .003; vec3 k = lit;
      if (z == zw) f = abs(length((p - vec2(.36, y0 + .02))*vec2(1., 1.12)) - .165) - .014;
      else if (z == zs) { vec2 q = vec2(abs(p.x) - .36, p.y); f = min(sdR(q - vec2(0., y0 - .13), vec2(.235, .22), .09), sdR(q - vec2(0., y0 + .165), vec2(.12, .085), .05)); f = max(f, -sdR(q - vec2(0., y0 + .065), vec2(.075, .018), .015)); float hd = length((p - vec2(.36, y0 + .19))*vec2(1., .9)) - .118; if (hd < f) { k = uHelm*(.10 + .22*smoothstep(-.02, .12, p.y - y0 - .12))*air*(1. - .7*smoothstep(.02, .0, abs(p.y - y0 - .2) - .012)); f = hd; } }
      else { f = abs(sdR(p - vec2(0., y0 - .1), vec2(uCab.w - .13, uRoof - y0 + .01), .16)) - .018; f = min(f, abs(dot(p - vec2(.05, y0 + .1), vec2(.62, .78))) - .014); k = lit*1.7; }
      c = mix(c, k, smoothstep(w, -w, f)*step(abs(p.x), uCab.w)); }
    return c; }`;
/* Cracks spread from two hits, front and back. */
const CRACK = `if (uWear > .2) { vec2 p = vO.xy - vec2((fract(uSeed*5.) - .5)*.6, uRoof - .2); float r = length(p), w = max(.0035, fwidth(r)*.55), g = (atan(p.y, p.x)/6.2832 + .5)*13. + .025*sin(r*9. + uSeed*20.), id = floor(g), h1 = fract(sin(id*12.99 + uSeed*78.)*43758.5), side = abs(fract(g) - .5);
    float ray = smoothstep(w*1.6, w*.4, (.5 - side)*r*.483)*step(.03, r)*(1. - smoothstep(.16 + .30*h1, .22 + .42*h1, r)), q = r*(1. + .3*(side - .25)) + h1*.05, web = smoothstep(w*1.4, w*.3, abs(fract(q/.15) - .5)*.15)*step(.45, h1), k = max(ray, web*.75)*smoothstep(uWear*1.1, uWear*.5, r)*smoothstep(.12, .3, abs(normalize(vON).z));
    k = max(k, smoothstep(.035, .012, r)*.8); totalEmissiveRadiance += (uHorizon*.35 + .03)*k; }`;
/* What lacquer and glass mirror, sharp where the environment map is soft: the sky with its clouds, a line of dark land that slides past
   as you drive, and the road. The hard edge at the horizon is what makes paint look wet. */
const SHINE = SKY + `
  vec3 shine(vec3 r, vec3 p, float soft){
    vec2 a = normalize(r.xz + vec2(1e-4, 0.)); float w = fwidth(r.y) + .012 + soft, land = .035 + .16*max(textureLod(tNoise, (p.xz + a*46.)*.0045, 0.).r - .28, 0.), day = max(uSunDir.y, 0.);
    vec3 sky = skyMap(normalize(vec3(r.x, max(r.y, .004), r.z))), far = uHorizon*.13 + uMid*.07, road = (uHorizon*.30 + uMid*.18 + uSunCol*day*.16)*vec3(.20, .19, .185);
    if (uDark > .5) { // on the road without a moon, what paint mirrors is the pool of light ahead and the red one behind
      float on = dot(a, normalize(uBeamD.xz + vec2(0., 1e-5))); vec3 pool = vec3(1., .92, .78)*uBeamP.w*.42*pow(max(on, 0.), 5.)*exp(-abs(r.y + .03)*7.) + vec3(1., .06, .03)*.05*max(-on, 0.)*smoothstep(.1, -.5, r.y); road += pool; far += pool; sky += pool; }
    return mix(mix(road, far, smoothstep(-.10, .0, r.y)), sky, smoothstep(land - w, land + w, r.y)); }
  vec3 mirrorOf(vec3 n, out float f){ vec3 e = normalize(vViewPosition); float c = clamp(dot(n, e), 0., 1.); f = 1. - c; f *= f*f*f*f; return inverseTransformDirection(reflect(-e, n), viewMatrix); }`;
const CAR = 'uniform float uWear, uSeed, uDead, uRoof, uSeat; uniform vec2 uRake; uniform vec4 uDim, uCab; uniform vec3 uHead, uTail, uStop, uHelm;';

let trimMat, blobMat, beamMat, flameGeo;
/** Black plastic, rubber, chrome: each corner of the mesh says how rough and how metallic it is. Shared by every car and wheel. */
export const TRIM = { vPars: VERT, vMain: PASS, fPars: FRAG, fOut: SHADE };
export const trimMaterial = () => trimMat ||= atmos(new THREE.MeshStandardMaterial({ envMapIntensity: 0.9 }), { key: 'trim', vPars: VERT, vMain: PASS, fPars: FRAG, fColor: 'diffuseColor.rgb = vC.rgb*vC.rgb;', fRough: 'roughnessFactor = vM.x*mix(1., .7, uWet);', fNormal: 'metalnessFactor = vM.y;', fOut: SHADE });
/** One plain material for a whole car that is some way off. */
const farMaterial = u => atmos(new THREE.MeshStandardMaterial({ envMapIntensity: 1.25 }), { key: 'carfar', uniforms: u, vPars: VERT, vMain: PASS, fPars: FRAG + CAR + 'uniform sampler2D tLivery;', fColor: LAMPS + 'diffuseColor.rgb = id > .5 ? vec3(0.) : vC.a > .5 ? texture2D(tLivery, vU).rgb*(1. - .5*uWear) : vC.rgb*vC.rgb;', fRough: 'roughnessFactor = vC.a > .5 ? .24 + .4*uWear : vM.x;', fNormal: 'metalnessFactor = vC.a > .5 ? .3 : vM.y;', fEmissive: 'if (id > .5) totalEmissiveRadiance += lampCol;', fOut: SHADE });
/** The dark patch under a car. */
export const groundShadow = () => blobMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, vertexShader: 'varying vec2 v; void main(){ v = uv*2. - 1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; void main(){ vec2 q = max(abs(v) - vec2(.52, .70), 0.)/vec2(.48, .30); vec2 w = (abs(v) - vec2(.62, .50))/vec2(.17, .13); float t = max(1. - dot(w, w), 0.); gl_FragColor = vec4(0., 0., 0., max(.72*pow(max(1. - length(q), 0.), 1.4), .92*t)); }' });

/** A mesh that throws a shadow and is never drawn itself. The renderer walks the scene in order and tells every LOD which camera is
    looking, which it does not do for shadows, so one on each side of the mesh hides it for just that moment. */
export function shadowOnly(geo) {
  const g = new THREE.Group(), m = new THREE.Mesh(geo, casterMat ||= new THREE.MeshBasicMaterial()), gate = on => { const o = new THREE.Object3D(); o.isLOD = o.autoUpdate = true; o.update = () => { m.visible = on; }; return o; };
  m.castShadow = true; g.add(gate(false), m, gate(true)); g.caster = m; return g;
}
let casterMat;

/** The distances, in metres, at which a car gets simpler. */
const STEPS = [25, 70];
/** The next level for something `d` metres away: it has to be clearly past the line before it changes, so it never flickers. */
export const levelAt = (d, was) => { let l = 0; for (let i = 0; i < 2; i++) if (d > STEPS[i] * (was > i ? 0.93 : 1.07)) l = i + 1; return l; };
export class CarView extends THREE.Group {
  constructor(spec, l, night) {
    super(); this.spec = spec; const b = this.body = model(spec), F = b.F, cab = F.d.cab; this.shell = new THREE.Group(); this.add(this.shell); this.livery = wear(b, l); this.level = 0;
    const seed = Math.random(); this.uniforms = { tLivery: { value: this.livery.tex }, tGap: { value: b.gaps }, uHead: { value: new THREE.Color('#fff0d8').multiplyScalar(night ? 9 : 3.4) }, uTail: { value: new THREE.Color(1, 0.05, 0.03) }, uStop: { value: new THREE.Color(0.2, 0.01, 0.006) }, uHelm: { value: new THREE.Color(l.c[1]) }, uWear: { value: 0 }, uSeed: { value: seed }, uDead: { value: 0 }, uRoof: { value: spec.roofY }, uSeat: { value: (spec.rf + spec.rr) / 2 + (spec.look === 2 ? 0.18 : -0.02) },
      uDim: { value: new THREE.Vector4(F.h, spec.cowl, F.edge(F.h - 0.3), spec.sill) }, uCab: { value: new THREE.Vector4(cab.front - 0.12, cab.rear + 0.1, F.edge((spec.rf + spec.rr) / 2), cab.low - 0.10) }, uRake: { value: new THREE.Vector2(cab.front - cab.rf, cab.rr - cab.rear).divideScalar(spec.roofY - F.edge(0)) } };
    this.deadSide = this.uniforms.uDead.value = seed * 7 % 1 > 0.5 ? 1 : -1; this.wear = 0; this.fallen = PARTS.map(() => 0);
    this.paintMat = atmos(new THREE.MeshPhysicalMaterial({ roughness: 0.34, metalness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.45 }), {
      key: 'paint', uniforms: this.uniforms, vPars: VERT + CAR, vMain: PASS + DENTS, fPars: FRAG + CAR + SHINE + 'uniform sampler2D tLivery, tGap;', fColor: PAINT,
      fRough: 'roughnessFactor = mix(roughnessFactor, .7 - .25*bare, rough);', fLights: 'material.clearcoat *= (1. - rough)*(1. - line)*smoothstep(.15, .5, vM.z);', fNormal: FLAKE + SOLID, fOut: SHADE + 'if (uDark > .5) outgoingLight += diffuseColor.rgb*vec3(.030, .036, .048)*(.45 + .55*dot(normal, viewMatrix[1].xyz))*vM.z;' + LACQUER, // a breath of night sky, or the body is a hole in the picture
     
    });
    this.glassMat = atmos(new THREE.MeshStandardMaterial({ color: '#000', roughness: 0.04, envMapIntensity: 0 }), { key: 'glass', uniforms: this.uniforms, vPars: VERT + 'varying vec3 vEye;', vMain: PASS + 'vEye = (cameraPosition - modelMatrix[3].xyz)*mat3(modelMatrix);', fPars: FRAG + CAR + SHINE + 'varying vec3 vEye;' + CABIN, fRough: LAMPS,
      fEmissive: `if (id > .5) totalEmissiveRadiance += lampCol; else { vec3 d = normalize(vO - vEye); totalEmissiveRadiance += cabin(vO, d, normalize(vWPos - cameraPosition), length(vViewPosition)*.0012); ${CRACK} }`, fOut: 'if (id > .5) outgoingLight = totalEmissiveRadiance; else { float f; vec3 r = mirrorOf(normal, f); outgoingLight = mix(outgoingLight, shine(r, vWPos, 0.)*mix(.3, 1., bk.y), .10 + .90*f); }' });
    this.farMat = farMaterial(this.uniforms);
    // Its own view of the shared meshes, so each car can lose its own parts. Handed back in `dispose`.
    const own = this.own = b.spare.pop() || b.levels.map(l => sub(l.geo)); own.forEach((g, i) => g.setDrawRange(0, b.levels[i].whole)); this.trim = own[0];
    this.near = [[b.paint, this.paintMat], [b.glass, this.glassMat], [own[0], trimMaterial()]].map(([g, m]) => { const x = new THREE.Mesh(g, m); x.receiveShadow = true; this.shell.add(x); return x; });
    this.simple = [own[1], own[2]].map(g => { const x = new THREE.Mesh(g, this.farMat); x.receiveShadow = true; x.visible = false; this.shell.add(x); return x; }); this.shell.add(shadowOnly(own[2]));
    /* exhaust flames: two crossed cones of light per side, driven by the boost level */
    flameGeo ||= (() => { const g = new THREE.CylinderGeometry(1, 0.35, 1, 14, 8, true); g.rotateX(Math.PI / 2); g.translate(0, 0, -0.5); return g; })();
    this.fl = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uK: { value: new THREE.Vector2(0, Math.random() * 9) }, uTime: U.uTime }; this.flameMat = new THREE.ShaderMaterial({ uniforms: this.fl, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      vertexShader: 'uniform vec2 uK; uniform float uTime; varying float z; varying vec3 N, E, X; void main(){ z = -position.z; X = normalize(normalMatrix*vec3(0., 0., 1.)); float w = sin(uTime*71. + uK.y + z*9.)*.10 + sin(uTime*43. + z*15.)*.08; vec3 p = position; p.xy *= mix(1., .16, pow(max(z, 0.), .8))*(1. + w*z); p.z *= 1. + w*.8; vec4 e = modelViewMatrix*vec4(p, 1.); E = -normalize(e.xyz); N = normalize(normalMatrix*vec3(normal.xy, 0.)); gl_Position = projectionMatrix*e; }',
      fragmentShader: 'uniform vec3 uA, uB; uniform vec2 uK; varying float z; varying vec3 N, E, X; void main(){ vec3 e = normalize(E), q = e - X*dot(e, X); float l = length(q), f = mix(.55, pow(abs(dot(normalize(N), q/max(l, 1e-4))), 1.6), smoothstep(.05, .45, l)), a = f*pow(max(1. - z, 0.), 1.3)*smoothstep(0., .04, z); float dia = .75 + .45*sin(z*34.)*(1. - z); vec3 c = mix(uA, uB, smoothstep(0., .22, z)); gl_FragColor = vec4(c*a*dia*uK.x, 0.); }' });
    this.flames = [-1, 1].map(s => { const m = new THREE.Mesh(flameGeo, this.flameMat); m.position.set(b.exhaust[0] * s, b.exhaust[1], b.exhaust[2]); m.renderOrder = 19; m.visible = false; m.frustumCulled = false; this.shell.add(m); return m; });
    const bl = this.blob = new THREE.Mesh(new THREE.PlaneGeometry(spec.hw * 2 + 0.9, spec.L + 1).rotateX(-Math.PI / 2), groundShadow()); bl.position.y = 0.035; this.add(bl);
    if (night) {
      beamMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; void main(){ float z = v.y, w = mix(.16, 1., z), x = (v.x*2. - 1.)/w; float a = exp(-x*x*3.4)*smoothstep(0., .10, z)*pow(max(1. - z, 0.), 1.7)*smoothstep(1., .9, abs(v.x*2. - 1.)); gl_FragColor = vec4(vec3(1., .88, .66)*a*.2, 0.); }' });
      if (night === 'dark') this.add(this.cones = beams(spec));
      const bm = this.beam = new THREE.Mesh(new THREE.PlaneGeometry(13, 30, 1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.16, spec.L / 2 + 15), beamMat); this.add(bm);
    }
  }
  /** Pick the level of detail for a camera `d` metres away. */
  lod(d) { const l = levelAt(d, this.level); if (l === this.level) return; this.level = l; for (const m of this.near) m.visible = !l; this.simple.forEach((m, i) => { m.visible = l === i + 1; }); this.rattle?.forEach((g, i) => { g.visible = !l && this.fallen[i] === 1; }); }
  setLivery(l) { const was = this.livery; this.livery = wear(this.body, l); shed(was); this.uniforms.tLivery.value = this.livery.tex; this.uniforms.uHelm.value.set(l.c[1]); }
  /** Show how battered the car is. `health` is 0 to 100 and `fast` 0 to 1. `drop(part)` hears about each part that falls off. */
  damage(health, fast, time, drop) {
    const wear = 1 - health / 100, u = this.uniforms; if (wear === 0 && this.wear === 0) return; u.uWear.value = wear > this.wear && this.wear > 0 ? this.wear + (wear - this.wear) * 0.35 : wear; this.wear = u.uWear.value; if (Math.abs(this.wear - wear) < 0.003) this.wear = u.uWear.value = wear;
    let end = PARTS.length; const P = this.body.parts;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i], was = this.fallen[i], now = health <= p.gone ? 2 : health <= p.loose ? 1 : 0; if (now) end = i;
      if (now !== was) { this.fallen[i] = now; if (now === 2) drop?.(p); if (now === 1 && !this.rattle?.[i]) { const m = new THREE.Mesh(p.geo, trimMaterial()); m.position.copy(p.pivot).negate(); m.castShadow = m.receiveShadow = true; m.layers.mask = this.shell.children[0].layers.mask; const g = new THREE.Group(); g.position.copy(p.pivot); g.add(m); this.shell.add(g); (this.rattle ||= [])[i] = g; } if (this.rattle?.[i]) this.rattle[i].visible = now === 1 && !this.level; }
      if (now === 1) { const s = p.shake * (0.15 + fast), k = clamp((p.loose - health) / (p.loose - p.gone)) * 0.6 + 0.4; this.rattle[i].rotation.set(p.hang[0] * k + Math.sin(time * 41 + i) * s, p.hang[1] * k, p.hang[2] * k + Math.sin(time * 53 + i * 2) * s); }
    }
    this.own.forEach((g, i) => { const l = this.body.levels[i]; g.setDrawRange(0, l.at[end] ?? l.whole); });
  }
  brake(on, night) { this.uniforms.uTail.value.setRGB(on ? 7 : night ? 4.4 : 3, on ? 0.3 : 0.12, on ? 0.18 : 0.07); this.uniforms.uStop.value.setRGB(on ? 14 : night ? 0.5 : 0.3, on ? 0.6 : 0.02, on ? 0.35 : 0.012); }
  /** k is 0 to 1 and lets the flame grow and die instead of popping. */
  flame(k, col) { const on = k > 0.02; if (on) { this.fl.uA.value.setRGB(...col.core).multiplyScalar(0.3); this.fl.uB.value.setRGB(...col.edge).multiplyScalar(0.34); this.fl.uK.value.x = k; } for (const m of this.flames) { m.visible = on; if (on) { const r = Math.min(this.body.pipeR, 0.085) * (1 + col.size * 0.35); m.scale.set(r, r, (0.45 + col.size * 1.15) * k); } } }
  dispose() { if (!this.own) return; this.paintMat.dispose(); this.glassMat.dispose(); this.farMat.dispose(); shed(this.livery); this.flameMat.dispose(); this.blob.geometry.dispose(); this.beam?.geometry.dispose(); this.body.spare.push(this.own); this.own = this.trim = null; }
}

/** Parts that have come off, tumbling down the road behind the car. */
export class Debris {
  constructor(n = 10) { this.group = new THREE.Group(); this.list = Array.from({ length: n }, () => { const g = new THREE.Group(), m = new THREE.Mesh(); m.castShadow = true; g.add(m); g.visible = false; this.group.add(g); return { g, m, v: new THREE.Vector3(), w: new THREE.Vector3(), t: 0, r: {} }; }); this.i = 0; }
  drop(view, p, car) {
    const d = this.list[this.i = (this.i + 1) % this.list.length], side = Math.sign(p.pivot.x) || (Math.random() < 0.5 ? -1 : 1); d.m.geometry = p.geo; d.m.material = trimMaterial(); d.m.position.copy(p.pivot).negate(); view.shell.localToWorld(d.g.position.copy(p.pivot)); d.g.quaternion.copy(view.quaternion); d.g.visible = true; d.t = 0; d.f = car.f; d.road = car.road;
    d.v.set(Math.sin(car.dir) * car.v * 0.6 + Math.cos(car.yaw) * side * 3, 3.2 + Math.random() * 2, Math.cos(car.dir) * car.v * 0.6 - Math.sin(car.yaw) * side * 3); d.w.set(4 + Math.random() * 7, Math.random() * 6 - 3, Math.random() * 10 - 5);
  }
  update(dt) {
    for (const d of this.list) {
      if (!d.g.visible) continue; if ((d.t += dt) > 6) { d.g.visible = false; continue; }
      const p = d.g.position; d.v.y -= 20 * dt; p.addScaledVector(d.v, dt); d.g.rotateX(d.w.x * dt); d.g.rotateZ(d.w.z * dt); d.road.locate(p.x, p.z, d.f, d.r, 6); d.f = d.r.f; const y = d.r.y0 + d.r.lat * d.r.slope + 0.12;
      if (p.y < y) { p.y = y; d.v.y = d.v.y < -1.5 ? -d.v.y * 0.38 : 0; const k = Math.exp(-(d.v.y ? 3 : 5) * Math.min(dt * 6, 0.12)); d.v.x *= k; d.v.z *= k; d.w.multiplyScalar(k); }
    }
  }
  clear() { for (const d of this.list) d.g.visible = false; }
}


/** Four wheels standing still, for the mesh of a car far away. */
const parked = c => { const g = wheelShape(0, true).toNonIndexed(); return join([0, 1, 2, 3].map(i => { const w = g.clone(), side = i & 1 ? 1 : -1; w.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(side * (c.hw - TRACK), c.R, (i < 2 ? 1 : -1) * c.wb / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, side > 0 ? 0 : Math.PI, 0)), new THREE.Vector3().setScalar(c.R))); w.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(w.attributes.position.count * 2), 2)); return w; })); };
export class Wheels extends WheelSet { constructor(n) { super(n, trimMaterial()); } }
