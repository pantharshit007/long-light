import * as THREE from 'three';
import { TAU } from './util.js';
import { atmos } from './atmos.js';
import { GROUND, ASPHALT } from './ground.js';

/* Everything built by people is made of the same few stuffs, drawn by one shader. A corner stores its colour, which stuff it is,
   and where it lies on its own surface in metres. So a whole village or a stretch of roadside is a single mesh and one draw call,
   and the bricks, tiles and planks are patterns that fade out before they are too small to see. */
const NAMES = ['PAINT', 'PLASTER', 'TILE', 'RUBBLE', 'WOOD', 'TIN', 'GLASS', 'LIT', 'CONCRETE', 'SNOW', 'THATCH', 'METAL', 'GLOW', 'OLD', 'LOG', 'COPE', 'CANE', 'CHEVRON', 'TAR', 'SHOJI', 'LINING'];
export const K = Object.fromEntries(NAMES.map((n, i) => [n, i]));

const FN = `flat varying int vK; varying vec3 vC; varying vec2 vS; uniform vec2 uShine; ${GROUND}
  float hs(vec2 p){ p = fract(p*vec2(.1031, .1130) + .137); p += dot(p, p.yx + 33.33); return fract((p.x + p.y)*p.x + p.y*7.13); }
  // Stones laid in uneven courses, some of them split in two. Gives how far inside its stone a point is (m), a number for the stone, and the slope at its worn edge.
  float stones(vec2 p, vec2 size, float rad, out float one, out vec2 lean){
    vec2 q = p/size; float r = floor(q.y), a = r + .36*(hs(vec2(r, 3.)) - .5), b = r + 1. + .36*(hs(vec2(r + 1., 3.)) - .5); if (q.y < a) { b = a; r -= 1.; a = r + .36*(hs(vec2(r, 3.)) - .5); } else if (q.y > b) { a = b; r += 1.; b = r + 1. + .36*(hs(vec2(r + 1., 3.)) - .5); }
    float x = q.x + hs(vec2(r, 9.))*5.; float c = floor(x), l = c + .56*(hs(vec2(c, r)) - .5), m = c + 1. + .56*(hs(vec2(c + 1., r)) - .5); if (x < l) { m = l; c -= 1.; l = c + .56*(hs(vec2(c, r)) - .5); } else if (x > m) { l = m; c += 1.; m = c + 1. + .56*(hs(vec2(c + 1., r)) - .5); }
    one = hs(vec2(c + 40., r + 17.)); if (one > .70) { float s = mix(a, b, .35 + .3*fract(one*37.)); if (q.y < s) b = s; else { a = s; one = fract(one*91.); } }
    vec2 lo = vec2(l, a)*size, hi = vec2(m, b)*size, o = vec2(x, q.y)*size - (lo + hi)*.5, d = abs(o) - (hi - lo)*.5 + rad, e = max(d, 0.); float len = length(e);
    lean = sign(o)*(len > 1e-4 ? e/len : d.x > d.y ? vec2(1., 0.) : vec2(0., 1.)); return rad - len - min(max(d.x, d.y), 0.); }
  float soft(float x, float at, float w){ return smoothstep(at + w, at, abs(x)); }`;

const LOOK = `vec4 wear; vec3 pore; vec2 lean = vec2(0.); vec3 glow = vec3(0.); float shiny = .84, metal = 0., px, gk; {
  vec3 dx = dFdx(vWPos), dy = dFdy(vWPos), fn = cross(dx, dy), a = abs(fn); vec2 sx = dFdx(vS), sy = dFdy(vS); px = length(sx) + length(sy); gk = smoothstep(75., 8., length(vWPos - cameraPosition));
  bool up = a.y > max(a.x, a.z), sideways = a.x > a.z; vec2 u = up ? vWPos.xz : sideways ? vWPos.zy : vWPos.xy; vec4 d = vec4(dFdx(u), dFdy(u)); float ly = vK == ${K.SNOW} ? 6. : vK == ${K.TAR} ? ${ASPHALT}. : vK == ${K.OLD} || vK == ${K.RUBBLE} || vK == ${K.COPE} ? 4. : 3.;
  vec4 big = scan(u.yx, ly, d.yxwz, .09); wear = big; if (gk > 0.) { wear = scan(u, ly, d, .42); wear.r = mix(big.r, wear.r*.7 + big.r*.3, gk); } vec2 l = (wear.gb - .5)*gk; pore = (up ? vec3(l.x, 0., l.y) : sideways ? vec3(0., l.y, l.x) : vec3(l.x, l.y, 0.))*.5;
  vec3 c = vC; vec4 n1 = nz(vS*.045 + .1), n2 = vK == ${K.CONCRETE} || vK == ${K.LINING} || vK == ${K.TAR} || vK == ${K.SNOW} ? n1.gbar : nz(vS*.31); float foot = 0.;
  if (vK == ${K.PLASTER}) { // limewash: clouds of old repairs, rain stains running down, and stone showing where a patch has dropped off
    float run = nz(vec2(vS.x*.19, vS.y*.012)).g*.6 + nz(vec2(vS.x*.045, vS.y*.02)).r*.4, off = smoothstep(.60, .68, n1.a*.62 + n2.r*.30 + .12*smoothstep(1.4, 0., vS.y)) ; c *= (.80 + .34*n1.r)*(.88 + .26*wear.r)*(1. - .30*smoothstep(.48, .74, run)*smoothstep(-.5, 2.5, vS.y)); c = mix(c, vC*vec3(.60, .52, .44)*(.55 + .8*wear.r), off*.85); foot = 1.; pore *= .5; }
  else if (vK == ${K.TILE}) { // half-round clay tiles in overlapping rows
    float w = .23, x = vS.x/w, id = floor(x + .5), y = vS.y/.36 + .22*hs(vec2(id, 5.)), r = floor(y), f = y - r, one = hs(vec2(id, r)), far = smoothstep(.05, .20, px); float roll = cos(x*6.2832);
    vec3 t = c*mix(vec3(.74, .66, .62), vec3(1.22, 1.14, 1.02), one); t = mix(t, c*vec3(.62, .66, .58), smoothstep(.55, .75, n2.a)*.6); c = mix(t*(.42 + .58*smoothstep(-.9, .5, roll))*(1. - .55*smoothstep(.80, 1., f))*(1. + .18*smoothstep(.10, .0, f)), c*.70, far)*(.72 + .5*wear.r)*(.82 + .36*n1.r); lean = vec2(-1.05*sin(x*6.2832), -.16)*(1. - far); shiny = .78; }
  else if (vK == ${K.RUBBLE} || vK == ${K.OLD}) {
    bool old = vK == ${K.OLD}; vec2 p = vS + (nz(vS*.21).ra - .5)*(old ? .05 : .16) + (nz(vS*.9).gr - .5)*.030; float one, e = stones(p, old ? vec2(1.05, .52) : vec2(.40, .215), old ? .03 : .055, one, lean), show = smoothstep(.17, .05, px*(old ? .5 : 1.)), in0 = smoothstep(.0, .020 + px, e - (wear.a - .5)*.012);
    vec3 s = vC*mix(vec3(1.10, .95, .78), vec3(.74, .78, .84), fract(one*13.))*(.62 + .72*one); s = mix(vC*.93, s, show)*(.50 + .95*wear.r); vec3 mortar = vC*vec3(.50, .47, .43)*(.7 + .5*wear.r); c = mix(mix(s, mortar, old ? .6 : .45), s, mix(old ? .92 : .80, in0, show)); c *= mix(1., .72 + .28*smoothstep(0., .07, e), show); lean *= -.75*smoothstep(.07, .0, e)*show; pore *= 1.6; shiny = .92; foot = 1.;
    if (old) { float wet = nz(vec2(vS.x*.32, vS.y*.03 + .3)).a; c *= 1. - .45*smoothstep(.46, .74, wet); c = mix(c, vec3(.045, .075, .018)*(.6 + 1.1*wear.r), smoothstep(.50, .66, n1.r*.55 + n2.a*.35 + (up ? .20 : 0.) + .10*(1. - in0))*.88); } }
  else if (vK == ${K.COPE}) { // one row of rounded stones along the top of a wall
    float x = vS.y/.52 + (n2.r - .5)*.1, i = floor(x), a0 = i + .4*(hs(vec2(i, 2.)) - .5), b0 = i + 1. + .4*(hs(vec2(i + 1., 2.)) - .5); if (x < a0) { b0 = a0; i -= 1.; a0 = i + .4*(hs(vec2(i, 2.)) - .5); } else if (x > b0) { a0 = b0; i += 1.; b0 = i + 1. + .4*(hs(vec2(i + 1., 2.)) - .5); }
    float one = hs(vec2(i, 6.)), e = min(x - a0, b0 - x)*.52, show = smoothstep(.22, .06, px); c *= mix(.95, (.68 + .56*one), show)*mix(vec3(1.05, .97, .86), vec3(.86, .88, .90), fract(one*17.))*(.50 + .95*wear.r)*mix(1., .50 + .50*smoothstep(.0, .030 + px, e), show); lean = vec2(0., (x - a0 < b0 - x ? 1. : -1.)*.8*smoothstep(.09, .0, e)*show); pore *= 1.6; shiny = .92; }
  else if (vK == ${K.WOOD}) { float w = .17, x = vS.x/w, i = floor(x), f = fract(x) - .5, one = hs(vec2(i, 1.)), show = smoothstep(.12, .03, px); vec4 gr = nz(vec2(vS.x*1.3 + one*3., vS.y*.05 + one)); c *= mix(1., (.70 + .55*one)*(.35 + .65*soft(f, .40, .09)), show)*(.62 + .5*gr.g + .3*n1.r)*(.75 + .45*wear.r); lean = vec2(-sign(f)*.5*smoothstep(.40, .5, abs(f))*show, 0.); pore *= .7; foot = .6; }
  else if (vK == ${K.LOG}) { float y = vS.y/.27, i = floor(y), f = (y - i)*2. - 1., one = hs(vec2(i, 4.)), show = smoothstep(.20, .05, px); c *= mix(.72, (.72 + .5*one)*(.26 + .74*sqrt(max(0., 1. - f*f*.98))), show)*(.62 + .6*nz(vec2(vS.x*.05 + one, y*.35)).g)*(.75 + .45*wear.r); lean = vec2(0., -1.3*f*show); }
  else if (vK == ${K.TIN}) { float x = vS.x/.19*6.2832, show = smoothstep(.14, .03, px); float rust = smoothstep(.50, .68, n1.a*.6 + nz(vec2(vS.x*.4, vS.y*.05)).r*.45); c *= (.78 + .34*wear.r)*(1. - .28*soft(fract(vS.y/2.4) - .5, .0, .015 + px*.2))*mix(1., .80 + .20*cos(x), show); c = mix(c, vec3(.20, .072, .030)*(.6 + .8*wear.r), rust*.8); lean = vec2(.62*sin(x)*show, 0.); shiny = mix(.46, .9, rust); metal = .35*(1. - rust); }
  else if (vK == ${K.GLASS} || vK == ${K.LIT} || vK == ${K.SHOJI}) { // panes: one unit is one pane, the colour is the frame's
    bool paper = vK == ${K.SHOJI}; vec2 f = abs(fract(vS) - .5), w = vec2(paper ? .045 : .075), s2 = fwidth(vS); float bar = max(smoothstep(.5 - w.x - s2.x, .5 - w.x + s2.x*.5, f.x), smoothstep(.5 - w.y - s2.y, .5 - w.y + s2.y*.5, f.y)); vec3 frame = c*(.7 + .5*wear.r); pore *= .15; float one = hs(floor(vWPos.xz*.37 + vWPos.y*.21));
    if (vK == ${K.GLASS}) { c = mix(vec3(.018, .022, .026)*(.6 + 1.2*n1.r), frame, bar); c = mix(c, vec3(.32, .29, .24)*.5, (1. - bar)*step(.62, one)*.7); shiny = mix(.09, .8, bar); }
    else { float in1 = paper ? .75 + .25*n1.r : .45 + .75*smoothstep(1.3, .1, length(vec2(fract(one*7.)*1.4 + .3, 1.1) - vS*.7)); glow = vec3(1., .56, .22)*in1*(1. - bar)*(paper ? .9 : 1.5)*uShine.x; c = mix(vec3(.3, .22, .14), frame, bar); shiny = .7; } }
  else if (vK == ${K.CONCRETE} || vK == ${K.LINING}) { // cast in panels, with tie holes, a weathered face and rain marks
    vec2 q = vS/vec2(2.7, 1.35), f = (fract(q) - .5)*vec2(2.7, 1.35), i = floor(q); float show = smoothstep(.16, .03, px), j = max(soft(abs(f.x) - 1.35, .008, .010 + px), soft(abs(f.y) - .675, .006, .010 + px)), hole = smoothstep(.034 + px, .026, length(abs(f) - vec2(.75, .36))); float run = nz(vec2(vS.x*.42, vS.y*.022)).a, run2 = n1.g;
    c *= (.90 + .16*mix(.5, hs(i), show))*(1. - (j*.42 + hole*.35)*show)*(.66 + .60*wear.r)*(.80 + .4*n1.r)*(1. - (up ? .12 : .42)*smoothstep(.50, .74, run*.7 + run2*.3)); foot = 1.; shiny = .9;
    if (vK == ${K.LINING}) { glow = c*vec3(1., .70, .42)*(.72 + .28*cos(vS.x*.785))*.55; foot = 0.; } } // the lamps of a tunnel or gallery wash its walls
  else if (vK == ${K.SNOW}) { c *= .80 + .26*wear.r + .10*n1.r; pore *= 1.3; shiny = .72; }
  else if (vK == ${K.THATCH}) { float s = nz(vec2(vS.x*1.7, vS.y*.10)).g, t = nz(vec2(vS.x*.6, vS.y*.035)).a; c *= (.45 + .8*s)*(.6 + .8*t)*(.86 + .14*smoothstep(.0, .2, fract(vS.y/1.1 + n1.r))); c = mix(c, vec3(.075, .105, .03), smoothstep(.52, .68, n1.a)*.55); lean = vec2((s - .5)*1.4*gk, 0.); shiny = .95; }
  else if (vK == ${K.METAL}) { float s = nz(vec2(vS.x*2.2, vS.y*.03)).g, rust = smoothstep(.62, .76, n2.a*.55 + n1.r*.5); c *= (.72 + .42*wear.r)*(.82 + .36*s); c = mix(c, vec3(.17, .075, .035), rust*.55); shiny = .52 - (wear.r - .5)*.4 + rust*.3; metal = .72*(1. - rust); pore *= .3; }
  else if (vK == ${K.GLOW}) { glow = c*uShine.y; c = vec3(0.); }
  else if (vK == ${K.CANE}) { float x = vS.y/.42 + hs(vec2(floor(vS.x), 3.)), f = fract(x), one = hs(vec2(floor(x*.12), floor(vS.x))), show = smoothstep(.2, .04, px); c *= (.74 + .5*one)*mix(.95, 1. - .55*soft(f - .5, .012, .03) + .25*soft(f - .56, .01, .05), show)*(.8 + .4*wear.r); shiny = .5; pore *= .3; }
  else if (vK == ${K.CHEVRON}) { // arrows on a road sign: x runs along the board, one arrow a unit
    float k = vS.x + abs(vS.y - .5)*.62, x = fract(k - .22), aa = fwidth(k) + .002, on = smoothstep(.16 - aa, .16 + aa, x)*smoothstep(.70 + aa, .70 - aa, x), rim = step(abs(vS.y - .5), .46); vec3 ink = dot(vC, vec3(1.)) > .8 ? vec3(.012) : vec3(.86); c = mix(vC, ink, on*rim)*(.86 + .22*wear.r); glow = c*(uDark > .5 ? .015 + 1.15*min(beamAt(vWPos), 1.) : uShine.x*.30 + .05); shiny = .5; pore *= .1; if (uDark > .5) { c *= .06; shiny = 1.; } } // in the dark all it does is throw your own light back, or the board burns out white
  else if (vK == ${K.TAR}) { c *= (.55 + .9*wear.r)*(.8 + .4*n1.r); shiny = .82; }
  else { c *= (.62 + .76*wear.r)*(.88 + .24*n1.r); foot = .4; }
  if (foot > 0. && vS.y < .9 && !up) { float dirt = smoothstep(.75, -.05, vS.y + (n2.r - .5)*.7)*foot; c = mix(c, macro(vWPos).rgb*(.45 + .7*wear.r), dirt*.62); } // the ground splashes up what stands on it
  diffuseColor.rgb = max(c, 0.);
  if (dot(lean, lean) > 1e-6) { float det = sx.x*sy.y - sy.x*sx.y; if (abs(det) > 1e-9) { vec3 T = (dx*sy.y - dy*sx.y)/det, B = (dy*sx.x - dx*sy.x)/det; pore -= (T/max(length(T), 1e-3)*lean.x + B/max(length(B), 1e-3)*lean.y); } } }`;

const SHINE = new THREE.Vector2(1, 1), LIGHTS = { dusk: [0.55, 9], dawn: [0.5, 5], haku: [0.25, 3], night: [1.7, 12], dark: [1.5, 9] }; // how bright lit windows and lamps are at each hour
/** Which road this is, also for the ones that borrow another's look. Sets its lights. */
export function roadId(course) { const id = { 'Marea Keys': 'keys', 'Sol Basin': 'sol', 'Haku Sound': 'haku' }[course.name] || course.id; SHINE.set(...(LIGHTS[id] || [0.12, 4])); return id; }
/** A lamp of exactly this brightness, whatever the hour. */
export const glow = c => c.map(v => v / SHINE.y);
export const archMat = () => atmos(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.6, side: THREE.DoubleSide }), {
  key: 'arch', uniforms: { uShine: { value: SHINE } }, vPars: 'attribute vec4 aC; attribute vec2 aS; flat varying int vK; varying vec3 vC; varying vec2 vS;', vMain: 'vK = int(aC.a*255. + .5); vC = aC.rgb*aC.rgb; vS = aS;',
  fPars: FN, fColor: LOOK, fRough: 'roughnessFactor = clamp(shiny + (.5 - wear.r)*.25, .06, 1.);', fNormal: 'metalnessFactor = metal; normal = normalize(normal + (viewMatrix*vec4(pore, 0.)).xyz);', fEmissive: 'totalEmissiveRadiance = glow;',
});

/* ---------- the builder ---------- */
const _c = new THREE.Color(), _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), seen = new Map();
const rgb = c => { if (Array.isArray(c)) return c; let v = seen.get(c); if (!v) { _c.set(c); seen.set(c, v = [_c.r, _c.g, _c.b]); } return v; };
/** A colour made lighter or darker, or leaned towards another. */
export const tone = (c, k, to, t = 0) => { const a = rgb(c), b = to ? rgb(to) : a; return a.map((v, i) => (v + (b[i] - v) * t) * k); };

/** Collects flat faces into one mesh. Faces made inside near() are only drawn close by, those inside far() only from a distance. */
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.sets = [[], [], []]; this.i = this.sets[1]; this.m = new THREE.Matrix4(); this.map = null; }
  /** Work in a frame of its own: moved, turned and scaled. */
  at(x, y, z, ry, fn, s = 1, rx = 0, rz = 0) { const was = this.m; this.m = was.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); fn(this); this.m = was; return this; }
  /** Let the pattern run straight across several faces: `map` gives a point's place on it. */
  over(map, fn) { const was = this.map; this.map = map; fn(this); this.map = was; return this; }
  near(fn) { const was = this.i; this.i = this.sets[2]; fn(this); this.i = was; return this; }
  far(fn) { const was = this.i; this.i = this.sets[0]; fn(this); this.i = was; return this; }
  put(p, n, k, c, s, t) { _v.set(p[0], p[1], p[2]).applyMatrix4(this.m); this.p.push(_v.x, _v.y, _v.z); this.n.push(n.x, n.y, n.z); this.c.push(c[0], c[1], c[2], k); this.s.push(s, t); return this.p.length / 3 - 1; }
  /** A flat convex face, corners anticlockwise from outside. Its first edge is its foot: the pattern runs along that edge and up from it. */
  face(pts, k, color, u0 = 0, v0 = 0, su = 1, sv = 1) {
    const c = rgb(color), o = pts[0]; _a.set(pts[1][0] - o[0], pts[1][1] - o[1], pts[1][2] - o[2]).normalize(); const q = pts[pts.length - 1]; _b.set(q[0] - o[0], q[1] - o[1], q[2] - o[2]); _n.crossVectors(_a, _b).normalize(); _b.crossVectors(_n, _a);
    const ax = _a.x, ay = _a.y, az = _a.z, bx = _b.x, by = _b.y, bz = _b.z, n = _n.clone().transformDirection(this.m), id = pts.map(p => { const x = p[0] - o[0], y = p[1] - o[1], z = p[2] - o[2]; if (this.map) return this.put(p, n, k, c, ...this.map(p)); return this.put(p, n, k, c, u0 + (x * ax + y * ay + z * az) * su, v0 + (x * bx + y * by + z * bz) * sv); });
    for (let i = 2; i < id.length; i++) this.i.push(id[0], id[i - 1], id[i]); return this;
  }
  /** A box standing on (x, y, z). `b` cuts its edges back; `skip` leaves out faces nobody sees ('b' below, 't' above). */
  box(x, y, z, w, h, d, k, c, { b = 0, skip = 'b', v0 = 0, top } = {}) {
    const X = w / 2, Z = d / 2, t = y + h, B = b, side = (ax, az, bx, bz) => this.face([[ax, y, az], [bx, y, bz], [bx, t - B, bz], [ax, t - B, az]], k, c, ax + az, v0);
    const e = B; // corner cuts on the four uprights
    if (B) { for (const [ax, az, bx, bz] of [[x - X, z + Z - e, x - X + e, z + Z], [x + X - e, z + Z, x + X, z + Z - e], [x + X, z - Z + e, x + X - e, z - Z], [x - X + e, z - Z, x - X, z - Z + e]]) side(ax, az, bx, bz); }
    side(x - X + e, z + Z, x + X - e, z + Z); side(x + X, z + Z - e, x + X, z - Z + e); side(x + X - e, z - Z, x - X + e, z - Z); side(x - X, z - Z + e, x - X, z + Z - e);
    const tk = top?.[0] ?? k, tc = top?.[1] ?? c, i = e; if (B) { const q = t - B; for (const f of [[[x - X + e, q, z + Z], [x + X - e, q, z + Z], [x + X - i, t, z + Z - i], [x - X + i, t, z + Z - i]], [[x + X, q, z + Z - e], [x + X, q, z - Z + e], [x + X - i, t, z - Z + i], [x + X - i, t, z + Z - i]], [[x + X - e, q, z - Z], [x - X + e, q, z - Z], [x - X + i, t, z - Z + i], [x + X - i, t, z - Z + i]], [[x - X, q, z - Z + e], [x - X, q, z + Z - e], [x - X + i, t, z + Z - i], [x - X + i, t, z - Z + i]], [[x - X, q, z + Z - e], [x - X + e, q, z + Z], [x - X + i, t, z + Z - i]], [[x + X - e, q, z + Z], [x + X, q, z + Z - e], [x + X - i, t, z + Z - i]], [[x + X, q, z - Z + e], [x + X - e, q, z - Z], [x + X - i, t, z - Z + i]], [[x - X + e, q, z - Z], [x - X, q, z - Z + e], [x - X + i, t, z - Z + i]]]) this.face(f, tk, tc, 0, 1); }
    if (!skip.includes('t')) this.face([[x - X + i, t, z + Z - i], [x + X - i, t, z + Z - i], [x + X - i, t, z - Z + i], [x - X + i, t, z - Z + i]], tk, tc, 0, 1);
    if (!skip.includes('b')) this.face([[x - X, y, z - Z], [x + X, y, z - Z], [x + X, y, z + Z], [x - X, y, z + Z]], k, c, 0, 1); return this;
  }
  /** Turn an outline [[radius, height], ...] about the upright axis. */
  lathe(x, y, z, line, seg, k, c, { turn = 0 } = {}) {
    const col = rgb(c); let v = 0; for (let j = 0; j + 1 < line.length; j++) {
      const [r0, h0] = line[j], [r1, h1] = line[j + 1], len = Math.hypot(r1 - r0, h1 - h0) || 1, ny = (r0 - r1) / len, nr = (h1 - h0) / len, id = [];
      for (let i = 0; i <= seg; i++) { const a = turn + i * TAU / seg; for (const [r, h, q] of [[r0, h0, v], [r1, h1, v + len]]) id.push(this.put([x + Math.sin(a) * r, y + h, z + Math.cos(a) * r], _n.set(Math.sin(a) * nr, ny, Math.cos(a) * nr).transformDirection(this.m), k, col, i * TAU / seg * Math.max(r0, r1, 0.02), q)); }
      for (let i = 0; i < seg; i++) { const q = i * 2; if (r0 > 1e-4) this.i.push(id[q], id[q + 2], id[q + 1]); if (r1 > 1e-4) this.i.push(id[q + 1], id[q + 2], id[q + 3]); } v += len;
    }
    return this;
  }
  rod(a, b, r, seg, k, c, r1 = r) { // a round bar between two points
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const len = _a.length(), was = this.m; this.m = was.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(_b.set(0, 1, 0), _a.normalize()), new THREE.Vector3(1, 1, 1))); this.lathe(0, 0, 0, [[r, 0], [r1, len]], seg, k, c); this.m = was; return this;
  }
  /** A smooth sheet through a grid of points: at(i, j) for i along its foot and j up from it. */
  sheet(nu, nv, at, k, c) {
    const g = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) g.push(at(i, j)); const w = nu + 1, col = rgb(c), id = [], sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = g[j * w + i], a = sub(g[j * w + Math.min(nu, i + 1)], g[j * w + Math.max(0, i - 1)]), b = sub(g[Math.min(nv, j + 1) * w + i], g[Math.max(0, j - 1) * w + i]); _n.crossVectors(_a.set(...a), _b.set(...b)); if (_n.lengthSq() < 1e-12) _n.set(0, 1, 0); let s = p[3], t = p[4]; id.push(this.put(p, _n.normalize().transformDirection(this.m), k, col, s, t)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = id[j * w + i], b = id[j * w + i + 1], d = id[(j + 1) * w + i], e = id[(j + 1) * w + i + 1]; this.i.push(a, b, e, a, e, d); } return this;
  }
  /** Sweep an outline [[lateral, height], ...] along part of the road. `lift` is how far its foot stands above the mud. */
  sweep(t, from, count, line, k, c, { step = 1, jag, flip, id: one = 0, lift = 0.35 } = {}) {
    const rows = Math.max(1, Math.round(count / step)), col = rgb(c), n = line.length, E = t.edge + 1; let across = 0;
    // Snow has no folds: a corner of its outline leans halfway between the two sides that meet there, and follows the lumps.
    const side = q => { const a = line[Math.max(0, Math.min(n - 2, q))], b = line[Math.max(0, Math.min(n - 2, q)) + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = flip ? -1 : 1; return [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w]; }, soft = k === K.SNOW;
    for (let q = 0; q + 1 < n; q++) {
      const a = line[q], b = line[q + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nl = -(b[1] - a[1]) / len * (flip ? -1 : 1), nh = (b[0] - a[0]) / len * (flip ? -1 : 1), id = [];
      for (let r = 0; r <= rows; r++) { const f = from + r * count / rows, i = ((Math.round(f) % t.N) + t.N) % t.N, s = f * t.ds; [a, b].forEach(([l, h], e) => { const j = jag ? jag(f, q + e) : 0, L = l + Math.sign(l) * j * 0.5, cl = Math.max(-E, Math.min(E, L)); id.push(this.put([t.x[i] + t.rx[i] * L, t.y[i] + cl * t.slope[i] + h + j, t.z[i] + t.rz[i] * L], (soft ? (([p, g], [u, v], tilt) => { const L = p + u, H = g + v; return _n.set(t.rx[i] * L - t.tx[i] * tilt * H, H, t.rz[i] * L - t.tz[i] * tilt * H).normalize(); })(side(q + e - 1), side(q + e), jag ? (jag(f + 1, q + e) - jag(f - 1, q + e)) / (2 * t.ds) : 0) : _n.set(t.rx[i] * nl, nh, t.rz[i] * nl)), k, col, k === K.CANE ? one + 0.5 : k === K.COPE || k === K.METAL || k === K.WOOD ? across + e * len : s, k === K.COPE || k === K.METAL || k === K.CANE || k === K.WOOD ? s : k === K.TAR || k === K.SNOW || k === K.LINING ? across + e * len : h + lift)); }); }
      for (let r = 0; r < rows; r++) { const o = r * 2; if (flip) this.i.push(id[o], id[o + 3], id[o + 1], id[o], id[o + 2], id[o + 3]); else this.i.push(id[o], id[o + 1], id[o + 3], id[o], id[o + 3], id[o + 2]); } across += len;
    }
    return this;
  }
  /** Take in a ready-made shape. */
  geo(g, k, c) { const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, col = rgb(c), o = this.p.length / 3; for (let i = 0; i < P.count; i++) this.put([P.getX(i), P.getY(i), P.getZ(i)], _n.fromBufferAttribute(N, i).transformDirection(this.m), k, col, T ? T.getX(i) : 0, T ? T.getY(i) : 0); if (g.index) for (const i of g.index.array) this.i.push(o + i); else for (let i = 0; i < P.count; i++) this.i.push(o + i); return this; }
  get empty() { return !this.p.length; }
  mesh(mat, cast = true, change = 90) {
    const g = new THREE.BufferGeometry(), n = this.p.length / 3, N = new Int8Array(n * 4), C = new Uint8Array(n * 4), [f, b, d] = this.sets, all = [...f, ...b, ...d];
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { N[i * 4 + j] = Math.round(this.n[i * 3 + j] * 127); C[i * 4 + j] = Math.min(255, Math.round(Math.sqrt(Math.max(0, this.c[i * 4 + j])) * 255)); } C[i * 4 + 3] = this.c[i * 4 + 3]; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.s, 2)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = true; const cut = f.length, full = f.length + b.length;
    m.userData.detail = camera => { const s = g.boundingSphere, near = Math.hypot(s.center.x - camera.x, s.center.y - camera.y, s.center.z - camera.z) - s.radius < change; if (near) g.setDrawRange(cut, all.length - cut); else g.setDrawRange(0, full); }; g.setDrawRange(cut, all.length - cut); return m;
  }
}
