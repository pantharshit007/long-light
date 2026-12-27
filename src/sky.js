import * as THREE from 'three';
import { U, PARS, PANO } from './atmos.js';

/* The sky with its clouds, marched once into a panorama that the dome, the water and the reflections then only look
   up. Three pictures take turns: two finished ones fade into each other while the third is drawn a small tile at a
   time, each for the moment it will be seen. The lookup slides them along with the wind in between (see skyAt). */

const VOL = 96, NOISE = `
uvec3 pcg(uvec3 v){ v = v*1664525u + 1013904223u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; v ^= v >> 16u; v.x += v.y*v.z; v.y += v.z*v.x; v.z += v.x*v.y; return v; }
vec3 h3(ivec3 p, int n, uint k){ p = ((p % n) + n) % n; return vec3(pcg(uvec3(p) + uvec3(k, k*7u, k*13u)) >> 8u)/16777216.; }
float worley(vec3 p, int n, uint k){ p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float m = 1.; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec3 o = ivec3(x, y, z); vec3 d = vec3(o) + h3(i + o, n, k) - f; m = min(m, dot(d, d)); } return 1. - sqrt(m); }
float grad(ivec3 i, vec3 f, ivec3 o, int n, uint k){ return dot(normalize(h3(i + o, n, k) - .4999), f - vec3(o)); }
float perlin(vec3 p, int n, uint k){ p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p), u = f*f*f*(f*(f*6. - 15.) + 10.); ivec2 e = ivec2(0, 1);
  return mix(mix(mix(grad(i, f, e.xxx, n, k), grad(i, f, e.yxx, n, k), u.x), mix(grad(i, f, e.xyx, n, k), grad(i, f, e.yyx, n, k), u.x), u.y), mix(mix(grad(i, f, e.xxy, n, k), grad(i, f, e.yxy, n, k), u.x), mix(grad(i, f, e.xyy, n, k), grad(i, f, e.yyy, n, k), u.x), u.y), u.z); }`;
/* Tiling noise. r: billows (Perlin swelled by Worley cells), g: small curls that eat into the edges. */
const VOLUME = `varying vec2 v; uniform float uZ; ${NOISE}
void main(){ vec3 p = vec3(v, uZ);
  float a = perlin(p, 4, 3u) + perlin(p, 8, 5u)*.5 + perlin(p, 16, 9u)*.25, w = worley(p, 4, 11u)*.6 + worley(p, 9, 17u)*.28 + worley(p, 18, 23u)*.12;
  float c = worley(p, 8, 31u)*.56 + worley(p, 16, 37u)*.29 + worley(p, 27, 41u)*.15;
  gl_FragColor = vec4(clamp((a*.62 + .5)*.42 + w*.78 - .02, 0., 1.), c, 0., 1.); }`;

const MARCH = `varying vec2 v; precision highp sampler3D; uniform sampler3D tVol; uniform float uAt; uniform int uSteps; uniform vec4 uDeck, uForm, uHigh; uniform vec3 uLamp, uLitK; ${PARS} ${PANO}
/* uDeck: base, top (m), density per m, how far clouds stay clear of haze. uForm: size of the billows (1/m), how much towers lean on
   coverage, how ragged the edges are, how far the gaps are filled in. uHigh: ice cloud amount, stretch, turn, height. uLamp: where light falls on the clouds from. */
const float R = 9e5; // a smaller earth, so the deck dips under the horizon within the haze
float shell(float y, float h){ return (2.*R*h + h*h)/(R*y + sqrt(R*R*y*y + 2.*R*h + h*h)); }
float raw; // the shape before its edges are eaten away
float body(vec3 p, float h, bool fine){ raw = 0.;
  float f = (h - uDeck.x)/(uDeck.y - uDeck.x); if (f <= 0. || f >= 1.) return 0.;
  float cov = overcast(p.xz, uAt); if (cov <= .01) return 0.;
  vec3 q = vec3(p.x - uWind.x*uAt, h*1.25, p.z - uWind.y*uAt)*uForm.x; q.xz += f*.05; // tops are ahead of their bases
  float top = mix(1., .16 + .84*cov, uForm.y), shape = smoothstep(0., .09, f)*smoothstep(top, top*.35, f);
  float d = textureLod(tVol, q, 0.).r - 1. + cov*(.30 + .33*shape)*step(.001, shape) - .30*(1. - shape) + uForm.w*shape; raw = d; if (d <= 0.) return 0.;
  if (fine) { vec2 e = vec2(textureLod(tVol, q*3.1 + .37, 0.).g, textureLod(tVol, q*9.7 + vec3(0., uAt*.0006, .11), 0.).g); float curl = e.x*.62 + e.y*.38; d -= uForm.z*mix(curl, 1. - curl, smoothstep(.0, .35, f))*(1. - smoothstep(.0, .42, d))*.36; }
  return max(d, 0.)*(.55 + .9*f);
}
float hg(float mu, float g){ float a = 1. + g*g - 2.*g*mu; return (1. - g*g)/(a*sqrt(a)); } // 1 when even
vec3 high(vec3 rd, float mu, out float k){ // thin ice cloud, combed out by the wind up there
  k = 0.; if (uHigh.x <= 0. || rd.y < .015) return vec3(0.); float t = shell(rd.y, uHigh.w); vec2 p = (rd.xz*t - uWind*uAt*uHigh.w/uCov.w)/1000.; p = mat2(cos(uHigh.z), sin(uHigh.z), -sin(uHigh.z), cos(uHigh.z))*p;
  vec2 bend = vec2(textureLod(tNoise, p*.0052, 0.).r, textureLod(tNoise, p*.0052 + .4, 0.).a) - .5; vec2 s = vec2(p.x/uHigh.y, p.y) + bend*vec2(3., 7.);
  float where = smoothstep(.42, .70, textureLod(tNoise, p*vec2(.007, .010) + .13, 0.).r), hair = textureLod(tNoise, s*.041, 0.).r*.46 + textureLod(tNoise, s*.11 + bend*.12, 0.).a*.28 + textureLod(tNoise, vec2(s.x*.6, s.y)*.31, 0.).r*.16 + textureLod(tNoise, s*.23, 0.).g*.10;
  k = uHigh.x*where*smoothstep(.36, .80, hair)*smoothstep(.015, .16, rd.y); return uCloudLit*uLitK.z*(.75 + .10*min(hg(mu, .80), 9.));
}
void main(){
  vec3 rd = panoDir(v), up = normalize(vec3(rd.x, max(rd.y, 0.), rd.z)), clear = skyBase(up), c = clear; float mu = dot(up, uSunDir), k;
  vec3 ice = high(up, mu, k); c = mix(c, ice, k); float through = 1. - k*.8;
  float y = max(up.y, .001), t0 = shell(y, uDeck.x), t1 = min(shell(y, uDeck.y), t0 + 14000.), T = 1.; vec3 L = vec3(0.);
  float fine = max((t1 - t0)/float(uSteps), (uDeck.y - uDeck.x)/float(uSteps)*.8), t = t0;
  float phase[3]; float g = 1.; for (int i = 0; i < 3; i++) { phase[i] = mix(hg(mu, -.22*g), hg(mu, .78*g), .58); g *= .55; } phase[0] = min(phase[0], 7.);
  vec3 airTop = mix(uZenith, uMid, .55)*uLitK.y, airLow = uCloudShade*uLitK.y;
  int near = 0; float deep = 0., st = 0.;
  for (int i = 0; i < uSteps*5/2; i++) { // long strides through clear air, a step back and short ones where a cloud begins
    if (t > t1 || T < .012) break; vec3 p = up*t; float h = p.y + t*t*(1. - y*y)/(2.*R), d = body(p, h, near > 0); bool inside = raw > 0.;
    if (!inside && near == 0) { t += fine*1.6; continue; }
    if (near == 0) { near = 6; deep = 0.; t = max(t - fine*1.45, t0); continue; }
    near = inside ? 6 : near - 1; st = fine*(d > 0. ? min(.2 + deep*.09, 1.) : .4); if (d > 0.) deep++; // finest at the surface, where all the detail is
    if (d > 0.) {
      float s = d*uDeck.z, od = 0., lt = (uDeck.y - uDeck.x)*.045, at = 0.;
      for (int j = 0; j < 4; j++) { at += lt*(j == 0 ? .5 : 1.); vec3 q = p + uLamp*at; od += body(q, h + uLamp.y*at, j < 1)*lt; at += lt*.5; lt *= 2.; } od *= uDeck.z;
      float e = 0., a = 1., w = 1.; for (int j = 0; j < 3; j++) { e += w*phase[j]*exp(-od*a); a *= .32; w *= .52; } // light that bounced on its way out goes deeper and spreads wider
      float f = clamp((h - uDeck.x)/(uDeck.y - uDeck.x), 0., 1.), powder = 1. - .55*exp(-s*260.)*(1. - .5*max(mu, 0.));
      vec3 lit = uCloudLit*uLitK.x*e*powder + mix(airLow, airTop, f*f*.7 + .1)*(.62 + .38*f);
      float keep = exp(-s*st), air = 1. - exp(-t/uDeck.w); L += T*(1. - keep)*mix(lit, clear, air); T *= keep;
    }
    t += st;
  }
  float edge = smoothstep(.0, .035, up.y); L = mix(clear*(1. - T), L, edge); // the last clouds melt into the horizon
  gl_FragColor = vec4(c*T + L, through*T*smoothstep(-.012, .004, rd.y));
}`;

/* Cloudscapes. `cover` is how much of the sky they fill and `size` the width of a billow in metres; the rest is explained at MARCH.
   A soft closed deck costs most, since every ray runs through it, and shows least, so it gets fewer `steps` and smaller tiles. */
const FAIR = { steps: 1, at: [0, 0], fill: 0, high: 0, stretch: 3, turn: 0, air: 1, iceLit: 0.8 };
const RAIN = { steps: 0.36, base: 650, top: 1900, cover: 1.2, fill: 0.24, size: 3000, cell: 9000, dens: 0.015, tower: 0.35, ragged: 1.1, high: 0, lit: 0.6, air: 0.72, far: 9000, wind: 8, under: null };
export const cloudsOf = c => ({ ...FAIR, ...c.sky.clouds, ...(c.day?.sky === 'rain' ? RAIN : null), ...(c.day?.sky === 'sand' && { high: 0.2, dens: 0.012, far: 9000 }) });

export class Sky {
  /** From the picture settings: `sky` is the width of the panorama, and `still` stops the clouds: no work after loading, and no drift. */
  constructor(renderer, course, { mobile = false, still = false, sky = mobile ? 1536 : 2560 } = {}) {
    this.r = renderer; this.still = still; const w = this.w = sky, h = this.h = sky / 4;
    const k = cloudsOf(course), steps = Math.round((mobile ? 48 : 72) * k.steps), a = THREE.MathUtils.degToRad(k.turn);
    U.uCov.value.set(1 / k.cell, 0.70 - k.cover * 0.5, 0.86 - k.cover * 0.5, (k.base + k.top) / 2); U.uWind.value.set(Math.cos(a), Math.sin(a)).multiplyScalar(k.wind);
    [U.uSunAz.value.z, U.uSunAz.value.w] = k.at; const lamp = U.uSunDir.value.clone(); if (k.under != null) lamp.setY(k.under).normalize();
    this.uniforms = { ...U, tVol: { value: null }, uAt: { value: 0 }, uSteps: { value: steps }, uDeck: { value: new THREE.Vector4(k.base, k.top, k.dens, k.far) }, uForm: { value: new THREE.Vector4(1 / k.size, k.tower, k.ragged, k.fill) }, uHigh: { value: new THREE.Vector4(k.high, k.stretch, a, 7500) }, uLamp: { value: lamp }, uLitK: { value: new THREE.Vector3(k.lit, k.air, k.iceLit) } };
    this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mat = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending });
    this.mVol = mat(VOLUME, { uZ: { value: 0 } }); this.mat = mat(MARCH, this.uniforms);
    this.vol = new THREE.WebGL3DRenderTarget(VOL, VOL, VOL, { format: THREE.RGFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }); this.vol.texture.wrapR = THREE.RepeatWrapping; this.uniforms.tVol.value = this.vol.texture;
    this.rts = []; this.room(still ? 1 : 3); this.at = [0, 0, 0]; this.th = k.steps < 1 ? 32 : 64;
  }
  room(n) { while (this.rts.length < n) this.rts.push(new THREE.WebGLRenderTarget(this.w, this.h, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping })); }
  /** Let the clouds drift, or stop them where they are. They keep their own `clock`, so they carry on from there without a jump. */
  run(on) { if (on !== this.still) return; this.still = !on; if (on) this.room(3); }
  pass(m, target, layer) { const r = this.r, was = r.getRenderTarget(), clear = r.autoClear; r.autoClear = false; this.quad.material = m; r.setRenderTarget(target, layer); r.render(this.scene, this.cam); r.setRenderTarget(was); r.autoClear = clear; }
  tile(i, tw, th) { const t = this.rts[i], n = this.n++, cols = this.w / tw; t.scissorTest = true; t.scissor.set((n % cols) * tw, Math.floor(n / cols) * th, tw, th); this.uniforms.uAt.value = this.at[i]; this.pass(this.mat, t); return this.n >= cols * this.h / th; }
  /** Draw the first pictures while the loading screen is up. `breathe` lets the browser draw in between. */
  async first(breathe, time = U.uTime.value) {
    for (let z = 0; z < VOL; z++) { this.mVol.uniforms.uZ.value = (z + 0.5) / VOL; this.pass(this.mVol, this.vol, z); if (z % 32 === 31) await breathe(); }
    this.n = 0; this.at[0] = time; while (!this.tile(0, this.w / 8, this.h / 4)) await breathe();
    // The second picture starts out as the same one, and the third is on its way.
    this.a = 0; this.b = 0; this.c = 1; this.n = 0; this.last = this.clock = time; this.wait = 0; this.show(time, 0); this.plan(time);
  }
  get tiles() { return (this.w / 64) * (this.h / this.th); }
  plan(time) { this.at[this.c] = time + 2 * this.tiles / 60; } // it fades in one round from now and is at its strongest two rounds from now
  show(time, k) { U.tSky.value = this.rts[this.a].texture; U.tSky2.value = this.rts[this.b].texture; U.uSkyT.value.set(this.a === this.b ? 0 : k, time - this.at[this.a], time - this.at[this.b]); }
  /** One small tile at most sixty times a second. */
  update(time) {
    const dt = time - this.last; this.last = time; if (this.still) return; this.wait += Math.min(0.1, dt); time = this.clock += dt;
    if (this.wait > 0.0155) { this.wait = Math.min(this.wait - 0.0155, 0.0155); if (this.tile(this.c, 64, this.th)) { this.a = this.b; this.b = this.c; this.c = [0, 1, 2].find(i => i !== this.a && i !== this.b); this.n = 0; this.plan(time); } }
    const k = this.n / this.tiles; this.show(time, k * k * (3 - 2 * k));
  }
  dispose() { for (const t of this.rts) t.dispose(); this.vol.dispose(); this.mVol.dispose(); this.mat.dispose(); this.quad.geometry.dispose(); U.tSky.value = U.tSky2.value = null; }
}
