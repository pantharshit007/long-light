import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, PARS } from './atmos.js';
import { FAR_SHADOW } from './shadows.js';

/* The world is drawn small, about 45% of the pixels you see, and shifted by a fraction of a pixel every frame. Adding up the
   last few frames, each moved to where its surface is now, gives a picture that is sharper and calmer than drawing it full
   size once, for well under half the work.

   scene (small) -> occlusion, mist, shafts, motion -> temporal upscale (full size) -> bloom -> motion blur, grade, tone curve
   Sparks, rain, glows and flames have no surface to follow, so they are drawn apart (layer FX) and laid on top at the end. */
export const FX = 2;
/** Sort the glows and sprays inside `o` into the effects layer. */
export const effects = o => { o.traverse(x => { const m = x.material; if (m?.isShaderMaterial && m.transparent && !m.depthWrite && (m.blending === THREE.AdditiveBlending || m.blending === THREE.CustomBlending)) { x.layers.disable(0); x.layers.enable(FX); } }); return o; };

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...o });
const v2 = () => ({ value: new THREE.Vector2() }), m4 = () => ({ value: new THREE.Matrix4() }), tx = () => ({ value: null });

/* Depth back to metres from the eye, and to a point in view space. */
const DEPTH = `uniform highp sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNF;
  float eye(vec2 u){ float d = texture2D(tDepth, u).r; return uNF.x*uNF.y/(uNF.y - d*(uNF.y - uNF.x)); }
  vec3 at(vec2 u, float z){ return vec3(((u*2. - 1.) + uProj.zw)*uProj.xy*z, -z); }`;
const IGN = 'float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }';
/* The upscaler works on squeezed colours, so one glaring pixel cannot outvote its neighbours. */
const SQUEEZE = 'vec3 squeeze(vec3 c){ return c/(1. + max(c.r, max(c.g, c.b))); } vec3 loosen(vec3 c){ return c/max(1. - max(c.r, max(c.g, c.b)), .012); }';
const MOVERS = 8;
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

/* The order in which the 24 sub-pixel spots are visited. Taken in turn they climb by a third of a pixel a frame, and anything
   drifting at that speed would show the same rows for ever. This order was searched for: no speed comes close to that. */
const ORDER = [8, 1, 5, 2, 4, 6, 3, 7, 11, 14, 15, 12, 10, 9, 16, 13, 24, 19, 20, 18, 22, 21, 23, 17];
export class Post {
  constructor(renderer, mobile = false) {
    this.mobile = mobile; this.r = renderer; this.fsq = new FullScreenQuad(); this.down = []; this.up = []; this.frame = 0; this.movers = []; this.was = new WeakMap(); this.shutter = 0;
    const depth = this.depth = { tDepth: tx(), uProj: { value: new THREE.Vector4() }, uNF: v2() };
    this.mPre = mat(`${SQUEEZE} uniform sampler2D t, tFx; uniform vec2 px, uFj; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++){ vec2 u = vUv + (vec2(float(i & 1), float(i >> 1))*2. - 1.)*px; vec4 f = texture2D(tFx, u + uFj); vec3 c = min(loosen(texture2D(t, u).rgb)*(1. - min(f.a, 1.)) + f.rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = 1./(1. + l); s += c*max(l - 1.05, 0.)/max(l, 1e-3)*k; w += k; } gl_FragColor = vec4(s/w, 1.); }`, { t: tx(), tFx: tx(), px: v2(), uFj: v2() });
    this.mDown = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb*4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + px*vec2(1., -1.)).rgb + texture2D(t, vUv - px*vec2(1., -1.)).rgb; gl_FragColor = vec4(c/8., 1.); }`, { t: tx(), px: v2() });
    this.mUp = mat(`uniform sampler2D t, tLow; uniform vec2 px; uniform float k; void main(){ vec3 c = texture2D(tLow, vUv).rgb*4.; for (int i = 0; i < 4; i++) { vec2 o = vec2(float(i & 1), float(i >> 1))*2. - 1.; c += texture2D(tLow, vUv + o*px).rgb*2. + texture2D(tLow, vUv + vec2(i < 2 ? o.x : 0., i < 2 ? 0. : o.x)*px*1.4).rgb; } gl_FragColor = vec4(texture2D(t, vUv).rgb + c/16.*k, 1.); }`, { t: tx(), tLow: tx(), px: v2(), k: { value: 0.85 } });
    /* Light shafts: how much open sky lies between a point and the sun. */
    this.mShaft = mat(`${IGN} uniform sampler2D t; uniform vec2 sun; uniform float amt, uFrame; void main(){ vec2 d = (sun - vUv)/14.; float j = fract(ign(gl_FragCoord.xy) + uFrame), w = 1.; vec2 p = vUv + d*j; vec3 s = vec3(0.); for (int i = 0; i < 14; i++){ vec4 c = texture2D(t, clamp(p, 0., 1.)); s += min(max(c.rgb, 0.), vec3(3.))*step(c.a, .5)*w; w *= .912; p += d; } float r = length((sun - vUv)*vec2(1.6, 1.)); gl_FragColor = vec4(s/14.*amt*smoothstep(1.25, .0, r), 1.); }`, { t: tx(), sun: v2(), amt: { value: 0 }, uFrame: U.uFrame });
    /* Ambient occlusion: how much of the open air above each point is blocked by its surroundings. */
    this.mAO = mat(`${DEPTH} ${IGN} uniform vec2 px; uniform float uPix, uFrame; uniform int uTaps; void main(){
      float z = eye(vUv); if (z > 190.) { gl_FragColor = vec4(1., z, 0., 1.); return; } vec3 P = at(vUv, z);
      vec2 dx = vec2(px.x, 0.), dy = vec2(0., px.y); vec3 l = P - at(vUv - dx, eye(vUv - dx)), r = at(vUv + dx, eye(vUv + dx)) - P, d = P - at(vUv - dy, eye(vUv - dy)), u = at(vUv + dy, eye(vUv + dy)) - P;
      vec3 N = cross(vUv.x > px.x*1.5 && (abs(l.z) < abs(r.z) || vUv.x > 1. - px.x*1.5) ? l : r, vUv.y > px.y*1.5 && (abs(d.z) < abs(u.z) || vUv.y > 1. - px.y*1.5) ? d : u); N /= max(length(N), 1e-12);
      float R = clamp(z*.05, .75, 3.), rp = min(R*uPix/z, .16), phi = fract(ign(gl_FragCoord.xy) + uFrame)*6.2832, s = 0.;
      for (int i = 0; i < uTaps; i++) { float a = (float(i) + .5)/float(uTaps), t = phi + float(i)*2.39996; vec2 q = vUv + vec2(cos(t)*px.x/px.y, sin(t))*a*rp; vec3 v = at(q, eye(q)) - P; float vv = dot(v, v), f = max(1. - vv/(R*R), 0.); s += f*max(dot(v, N) - .02 - z*.0016, 0.)/sqrt(vv + .02); }
      gl_FragColor = vec4(clamp(1. - s*3.4/float(uTaps), 0., 1.), z, 0., 1.); }`, { ...depth, px: v2(), uPix: { value: 1 }, uTaps: { value: 5 }, uFrame: U.uFrame });
    /* Mist: walk along each ray through a layer that hugs the ground, asking the shadow maps where sun gets in. */
    this.mFog = mat(`${PARS} ${FAR_SHADOW} ${DEPTH} ${IGN} uniform highp sampler2DShadow tShadow; uniform mat4 uShadowM, uCamW; uniform sampler2D tGround0; uniform float uMist, uSunK; uniform int uSteps; uniform vec3 uAir; uniform highp sampler2DShadow tBeam; uniform mat4 uBeamM; void main(){
      float z = eye(vUv); vec3 v = at(vUv, 1.), rd = normalize(mat3(uCamW)*v); float len = min(z*length(v), 150.), j = fract(ign(gl_FragCoord.xy) + uFrame), n = float(uSteps); vec3 s = vec3(0.);
      float mu = max(dot(rd, uSunDir), 0.), ph = .10 + .36/pow(1.36 - 1.2*mu, 1.5)*.32;
      for (int i = 0; i < uSteps; i++) {
        float a = (float(i) + j)/n, d = len*a*a, st = len*(2.*a)/n; vec3 p = uCamW[3].xyz + rd*d; /* cameraPosition is the flat full-screen camera here */ vec2 g = (p.xz - uBakeP.xy)*uBakeP.z;
        float up = p.y - texture2D(tGround0, g).r, den = exp(-max(up, 0.)*.16)*(.35 + 1.3*nz(p.xz*.009 + uTime*vec2(.006, .003)).r*nz(p.xz*.03 - uTime*vec2(.004, .009) + p.y*.02).a*2.);
        vec3 q = (uShadowM*vec4(p, 1.)).xyz; vec2 e = abs(q.xy - .5); float lit = max(e.x, e.y) < .5 && q.z < 1. && q.z > 0. ? texture(tShadow, q) : 1.; lit *= baked(p).x*farShadow(p);
        vec3 air = uSunCol*uSunK*ph*lit + uAir;
        if (uDark > .5) { // your own beam in the mist, cut up by whatever stands in it
          float b = beamAt(p); if (b > .002) { vec3 away = p - uBeamP.xyz; float l = length(away); vec4 h = uBeamM*vec4(p, 1.); vec3 k = h.xyz/h.w; float seen = h.w > 0. && max(abs(k.x - .5), abs(k.y - .5)) < .5 ? texture(tBeam, k) : 1.; air += vec3(1., .93, .78)*b*seen*(1.1/(1. + l*.10))*(.55 + .45*max(dot(rd, -away/max(l, .1)), 0.)); } }
        s += den*st*exp(-d*.008)*air;
      }
      gl_FragColor = vec4(s*uMist, z); }`, { ...U, ...depth, tShadow: tx(), uShadowM: m4(), tBeam: tx(), uBeamM: m4(), uCamW: m4(), tGround0: tx(), uSunK: { value: 1 }, uSteps: { value: 8 }, uAir: { value: new THREE.Color() } });
    /* Both are drawn small, so smooth them without letting them leak across the outline of a car or a tree. */
    this.mSoft = mat(`uniform sampler2D t; uniform vec2 px; uniform int uZ; void main(){ vec4 c = texture2D(t, vUv); float z = uZ == 1 ? c.g : c.a, w = 1.; vec4 s = c; for (int i = -2; i <= 2; i++) { if (i == 0) continue; vec4 q = texture2D(t, vUv + px*float(i)); float k = exp(-float(i*i)*.22)*max(0., 1. - abs((uZ == 1 ? q.g : q.a) - z)/(z*.04 + .15)); s += q*k; w += k; } s /= w; gl_FragColor = uZ == 1 ? vec4(s.r, z, 0., 1.) : vec4(s.rgb, z); }`, { t: tx(), px: v2(), uZ: { value: 1 } });
    /* Shade and mist go on at the small size. The second output says how far each point moved since the last frame: from its
       depth if it stands still, or from the car it is part of. */
    this.mMix = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: THREE.NoBlending, defines: { MOVERS },
      vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `in vec2 vUv; layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oV; ${DEPTH} uniform sampler2D t, tAO, tFog, tShaft; uniform vec3 uFx; uniform vec2 pxA, pxF, uJit; uniform mat4 uPrev, uCamW, uBoxI[MOVERS], uBoxP[MOVERS]; uniform vec3 uSunDir; uniform int uMovers;
      // Pick the small-picture samples that lie at the same distance as this pixel.
      vec4 near4(sampler2D s, vec2 px, float z, bool g){ vec4 a = vec4(0.); float w = 1e-4; for (int i = 0; i < 4; i++) { vec4 q = texture(s, vUv + px*(vec2(float(i & 1), float(i >> 1)) - .5)); float k = 1./(.02 + abs((g ? q.g : q.a) - z)/z); a += q*k; w += k; } return a/w; }
      void main(){
        vec4 c = texture(t, vUv); vec3 col = c.rgb; if (!(col.r >= 0. && col.g >= 0. && col.b >= 0.) || col.r + col.g + col.b > 3e4) col = max(min(vec3(isnan(col.r) ? 0. : col.r, isnan(col.g) ? 0. : col.g, isnan(col.b) ? 0. : col.b), vec3(200.)), 0.);
        bool sky = c.a < .001; float z = eye(vUv);
        // Shade only the light that comes from all around: bright, sunlit and glowing pixels keep theirs.
        if (uFx.x > 0. && z < 190.) { float ao = near4(tAO, pxA, z, true).r, y = dot(col, vec3(.2126, .7152, .0722)); ao = mix(ao, 1., max(smoothstep(.5, 2.6, y)*.75, smoothstep(50., 190., z))); col *= mix(vec3(1.), mix(vec3(ao), vec3(1.), (1. - ao)*col/(col + .6)*.35), uFx.x); }
        if (uFx.y > 0.) col += near4(tFog, pxF, z, false).rgb*uFx.y;
        if (uFx.z > 0.) col += texture(tShaft, vUv).rgb;
        vec3 p = mat3(uCamW)*at(vUv, z); vec4 b = uPrev*vec4(p, 1.); float fresh = 0.;
        // A car's shadow travels over the road, so what was seen there a moment ago is worth little. Look from the ground towards the sun and see whether a car is in the way.
        if (z < 170.) for (int i = 0; i < uMovers; i++) { vec3 o = (uBoxI[i]*vec4(p, 1.)).xyz, q = abs(o); if (max(q.x, max(q.y, q.z)) < 1.) { b = uBoxP[i]*vec4(p, 1.); fresh = 0.; break; }
          if (z < 45. && q.x < 9. && q.z < 4.5) { vec3 d = mat3(uBoxI[i])*uSunDir, g = (vec3(1.08) - o*sign(d))/max(abs(d), 1e-4), e = (vec3(-1.08) - o*sign(d))/max(abs(d), 1e-4); if (min(g.x, min(g.y, g.z)) > max(max(e.x, max(e.y, e.z)), 0.)) fresh = .5; } }
        vec2 v = b.w > .01 ? vUv - uJit - (b.xy/b.w*.5 + .5) : vec2(0.);
        oC = vec4(col, z); oV = vec4(v, z, sky ? 1. : fresh);
      }`, uniforms: { ...depth, uSunDir: U.uSunDir, t: tx(), tAO: tx(), tFog: tx(), tShaft: tx(), uFx: { value: new THREE.Vector3() }, pxA: v2(), pxF: v2(), uJit: v2(), uPrev: m4(), uCamW: m4(), uBoxI: { value: Array.from({ length: MOVERS }, () => new THREE.Matrix4()) }, uBoxP: { value: Array.from({ length: MOVERS }, () => new THREE.Matrix4()) }, uMovers: { value: 0 } } });
    /* The upscaler. History is kept in alpha as a weight, so a point just uncovered starts afresh and settles in a few frames. */
    this.mTaa = mat(`${SQUEEZE} uniform sampler2D tC, tV, tH; uniform vec2 uIn, uOut, uJit; uniform float uKeep;
      vec3 ycc(vec3 c){ return vec3(dot(c, vec3(.25, .5, .25)), c.r*.5 - c.b*.5, dot(c, vec3(-.25, .5, -.25))); } vec3 rgb(vec3 c){ float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
      vec4 past(vec2 u){ // Catmull-Rom in five reads: keeps edges sharp however often a frame is moved along
        vec2 p = u*uOut, c = floor(p - .5) + .5, f = p - c, f2 = f*f, f3 = f2*f, w0 = f2 - .5*(f3 + f), w1 = 1.5*f3 - 2.5*f2 + 1., w3 = .5*(f3 - f2), w2 = 1. - w0 - w1 - w3, w12 = w1 + w2, a = (c - 1.)/uOut, b = (c + w2/w12)/uOut, d = (c + 2.)/uOut;
        vec4 m = texture2D(tH, b); vec4 s = m*w12.x*w12.y + texture2D(tH, vec2(b.x, a.y))*w12.x*w0.y + texture2D(tH, vec2(a.x, b.y))*w0.x*w12.y + texture2D(tH, vec2(d.x, b.y))*w3.x*w12.y + texture2D(tH, vec2(b.x, d.y))*w12.x*w3.y;
        return vec4(max(s.rgb/(w12.x*w12.y + w12.x*w0.y + w0.x*w12.y + w3.x*w12.y + w12.x*w3.y), 0.), m.a); }
      void main(){
        vec2 p = vUv*uIn + uJit, up = uOut/uIn; ivec2 c = ivec2(floor(p)), hi = ivec2(uIn) - 1, nq = c; vec3 s = vec3(0.), m = vec3(0.), mm = vec3(0.), lo = vec3(9.), top = vec3(-9.); float w = 0., best = 0., z = 1e9;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { ivec2 q = clamp(c + ivec2(x, y), ivec2(0), hi); vec4 t = texelFetch(tC, q, 0); vec3 k = ycc(squeeze(t.rgb)); vec2 d = (vec2(q) + .5 - p)*up; float g = exp(-1.7*dot(d, d)); s += k*g; w += g; best = max(best, g); m += k; mm += k*k; lo = min(lo, k); top = max(top, k); if (t.a < z) { z = t.a; nq = q; } }
        s /= max(w, 1e-4); m /= 9.; vec3 sd = sqrt(max(mm/9. - m*m, 0.)); vec4 V = texelFetch(tV, nq, 0); vec2 v = V.xy, u = vUv - v; float fast = length(v*uOut), old = 0.; vec3 h = s;
        if (uKeep > 0. && all(greaterThan(u, vec2(0.))) && all(lessThan(u, vec2(1.)))) {
          vec4 e = past(u); h = ycc(e.rgb); old = min(e.a, V.w > .2 && V.w < .8 ? 1.6 : mix(9., 5., smoothstep(2., 24., fast)));
          vec3 r = sd*mix(1.35, 1., smoothstep(0., 6., fast)) + .0015, a = max(m - r, lo), b = min(m + r, top), mid = (a + b)*.5, half_ = max((b - a)*.5, 1e-4), o = (h - mid)/half_; float far = max(abs(o.x), max(abs(o.y), abs(o.z))); if (far > 1.) { h = mid + (h - mid)/far; old *= mix(1., .55, clamp((far - 1.)*.35, 0., 1.)); }
        }
        float now = max(best, .04), k = now/(old + now); gl_FragColor = vec4(clamp(rgb(mix(h, s, k)), 0., .9999), old + now); }`, { tC: tx(), tV: tx(), tH: tx(), uIn: v2(), uOut: v2(), uJit: v2(), uKeep: { value: 0 } });
    this.u = { t: tx(), tV: tx(), tFx: tx(), uFj: v2(), uShut: { value: 0 }, uSharp: { value: 0.35 }, px: v2(), tBloom: tx(), tNoise: U.tNoise, uTime: U.uTime, bloom: { value: 0.12 }, ca: { value: 0 }, exposure: { value: 1 }, iris: { value: 1 }, lift: { value: new THREE.Color() }, liftAmt: { value: 0 }, gain: { value: new THREE.Color(1, 1, 1) }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0.32 }, flash: { value: 0 }, grey: { value: 0 }, bCol: { value: new THREE.Color() }, bAmt: { value: 0 }, wet: { value: 0 }, tWet: tx(), film: { value: new THREE.Vector3() }, mud: { value: new THREE.Color() } };
    const taps = mobile ? 4 : 7;
    this.mOut = mat(`${SQUEEZE} ${IGN} uniform sampler2D t, tV, tFx, tBloom, tNoise; uniform vec2 uFj, px; uniform float uTime, uShut, uSharp, bloom, ca, exposure, iris, liftAmt, sat, con, vig, flash, grey; uniform vec3 lift, gain, bCol; uniform float bAmt, wet; uniform vec3 mud; uniform sampler2D tWet; uniform vec3 film;
      vec3 pic(vec2 u){ return loosen(texture2D(t, u).rgb); }
      // Water over the whole windscreen, thick and thin, dragged up the glass by the wind. film: how much, how far it has run, the shape of the picture.
      float water(vec2 p){ return textureLod(tNoise, p*vec2(.62, .27) - vec2(film.y*.37, film.y*.13), 2.6).r*.72 + textureLod(tNoise, p*vec2(.21, .07) - vec2(-film.y*.21, film.y*.07), 1.2).g*.28; }
      vec3 aces(vec3 x){ x = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777)*x; vec3 a = x*(x + .0245786) - .000090537, b = x*(.983729*x + .4329510) + .238081; x = a/b; return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602)*x, 0., 1.); }
      vec3 srgb(vec3 x){ return mix(x*12.92, 1.055*pow(max(x, vec3(1e-5)), vec3(1./2.4)) - .055, step(.0031308, x)); }
      void main(){
        vec2 c = vUv - vec2(.5, .53); float l = length(c*vec2(1.15, 1.)); float m = smoothstep(.16, .85, l); vec3 col; vec2 uv = vUv, n = vec2(0.); float dirt = 0.;
        // Drops on the windscreen: each one is a lens that shows the view behind it upside down.
        if (wet > 0.) { vec3 w = texture2D(tWet, vUv).rgb; n = (w.rg - .50196)*2.; n *= smoothstep(.02, .06, length(n)); dirt = w.b; uv = clamp(vUv - n*vec2(.12, .2), .002, .998); }
        float j = texture2D(tNoise, gl_FragCoord.xy/256. + fract(uTime*7.13)*vec2(1., .7)).g;
        // Motion blur: smear each point along its own path across the lens. Your car keeps pace with the camera, so it stays sharp and nothing behind it picks up its colour.
        vec4 mv = texture2D(tV, uv); vec2 v = mv.xy*uShut; float go = length(v/px); v *= min(1., .055/max(length(v), 1e-5));
        if (go > 1.6) { float q = fract(ign(gl_FragCoord.xy) + uTime*.61), sum = 0.; col = vec3(0.); for (int i = 0; i < ${taps}; i++) { vec2 s = clamp(uv + v*((float(i) + q)/${taps}. - .5), .001, .999); vec4 o = texture2D(tV, s); float k = o.z < mv.z*.92 && dot(o.xy, o.xy) < dot(mv.xy, mv.xy)*.35 ? .001 : 1.; col += pic(s)*k; sum += k; } col /= sum; }
        else { vec3 a = texture2D(t, uv).rgb, N = texture2D(t, uv + vec2(0., px.y)).rgb, S = texture2D(t, uv - vec2(0., px.y)).rgb, E = texture2D(t, uv + vec2(px.x, 0.)).rgb, W = texture2D(t, uv - vec2(px.x, 0.)).rgb; col = loosen(clamp(a + (a*4. - N - S - E - W)*uSharp*.5, min(a, min(min(N, S), min(E, W))), max(a, max(max(N, S), max(E, W))))); }
        if (ca > .001) { vec2 o = c*m*ca*.012; col.r = mix(col.r, pic(uv - o).r, .7); col.b = mix(col.b, pic(uv + o).b, .7); }
        vec4 fx = texture2D(tFx, uv + uFj); col = col*(1. - min(fx.a, 1.)) + max(fx.rgb, 0.);
        col += texture2D(tBloom, vUv).rgb*bloom; if (bAmt > .003) { float an = atan(c.y, c.x)/6.28318; float s = texture2D(tNoise, vec2(an*3., uTime*.5 - l*.22)).r*.6 + texture2D(tNoise, vec2(an*7., uTime*.8 - l*.3)).g*.4; col += bCol*bAmt*m*(.012 + .20*smoothstep(.52, .8, s)*m); } if (film.x > 0.) {
          vec2 p = vec2(vUv.x*film.z, vUv.y), e = vec2(.012, 0.); float h = water(p), mid = 1. - smoothstep(.08, .6, length((vUv - vec2(.5, .47))*vec2(1., 1.3))); // the middle of the road comes back first
          float edge = mix(.66, .465, film.x) + mid*.05, k = smoothstep(edge - .02, edge + .035, h), thin = film.x*film.x*.55; // whole water, and the thin wet film between it
          vec2 g = vec2(water(p + e.xy) - h, water(p + e.yx) - h)/e.x, at = vUv - g*mix(.012, .06, k); vec3 w = vec3(0.); float far = mix(.012, .05, k), sum = 0.;
          for (int i = 0; i < 10; i++) { float a = (float(i) + j)*2.39996, r = sqrt((float(i) + .5)/10.)*far; vec3 s = pic(clamp(at + vec2(cos(a)/film.z, sin(a))*r, .002, .998)); float q = 1./(1. + 3.*max(s.r, max(s.g, s.b))); w += s*q; sum += q; } w /= sum; // a small bright lamp must not speckle
          float lum = mud.g*6.06, rim = k*(1. - k)*4.; vec3 grey = vec3(.30, .33, .35)*lum; w = mix(w, grey, .30*k); w += grey*1.5*smoothstep(.5, 2.2, dot(g, vec2(-.5, .866)))*k; w *= 1. - .25*rim*smoothstep(0., 1.5, dot(g, vec2(.4, -.9)));
          col = mix(col, w, max(k, thin)*.95*smoothstep(0., .12, film.x)); }
        if (wet > 0.) { float e = length(n); col = mix(col, col*.92 + mud*.5, smoothstep(.0, .3, e)); col *= 1. - .22*smoothstep(.6, 1., e); col += mud*3.5*smoothstep(.35, .6, e)*smoothstep(.95, .7, e)*smoothstep(.8, .97, dot(n/max(e, .01), vec2(-.5, .866))); col = mix(col, mud*(.8 + .4*j), dirt*.92); } col *= exposure*iris*1.28;
        col = srgb(aces(col));
        float y = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(y), col, sat*(1. - grey*.75)); col = (col - .5)*con + .5; col = mix(col, col*(1. - liftAmt*2.) + lift*2.4*liftAmt, 1. - smoothstep(0., .55, y)); col *= gain;
        col *= 1. - vig*smoothstep(.35, 1.05, l); col += (j - .5)*.012; col = mix(col, vec3(1., .97, .92), flash); gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
      }`, this.u);
    const gl = renderer.getContext(); this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.asked = []; this.gpu = 0;
    this.now = new THREE.Matrix4(); this.then = new THREE.Matrix4(); this.eye = new THREE.Vector3(1e9, 0, 0); this.A = new THREE.Matrix4(); this.B = new THREE.Matrix4(); this.v = new THREE.Vector3();
  }
  /** Which of the depth-based effects to draw. Turning one off frees its buffers at the next resize. */
  effects(q) { if (this.fx?.ao === q.ao && this.fx.fog === q.fog) return; this.fx = { ao: q.ao, fog: q.fog }; this.w = 0; }
  /** The picture is W by H. The world is drawn at `scale` of that. Changing only the scale keeps the history, so nobody sees it happen. */
  size(W, H, scale) {
    const w = Math.max(2, Math.round(W * scale)), h = Math.max(2, Math.round(H * scale)), rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(Math.max(2, a), Math.max(2, b), { type: THREE.HalfFloatType, depthBuffer: false, ...o }), pair = (on, a, b) => on ? [rt(a, b), rt(a, b)] : [null, null], drop = l => { for (const t of l) t?.dispose(); };
    if (this.W !== W || this.H !== H) {
      this.W = W; this.H = H; drop([this.old, this.new, ...this.down, ...this.up]); this.old = rt(W, H); this.new = rt(W, H); this.keep = false; this.down = []; this.up = []; let a = this.mobile ? W >> 1 : W, b = this.mobile ? H >> 1 : H; const levels = this.mobile ? 4 : 6; // phones start bloom at quarter size
      for (let i = 0; i < levels; i++) { a >>= 1; b >>= 1; this.down.push(rt(a, b)); if (i < levels - 1) this.up.push(rt(a, b)); }
    }
    if (this.w === w && this.h === h && this.main) return; this.w = w; this.h = h; const fx = this.fx || {};
    if (this.main) { this.main.depthTexture?.dispose(); this.main.depthTexture = this.sprays.depthTexture = null; } drop([this.main, this.sprays, this.mix, this.ao, this.ao2, this.fog, this.fog2, this.shaft]);
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main = rt(w, h, { depthBuffer: true, depthTexture: d }); this.sprays = rt(w, h, { depthBuffer: true, depthTexture: d }); this.mix = rt(w, h, { count: 2 }); this.mix.textures[1].minFilter = this.mix.textures[1].magFilter = THREE.NearestFilter;
    [this.ao, this.ao2] = pair(fx.ao, w >> 1, h >> 1); [this.fog, this.fog2] = pair(fx.fog, w >> 2, h >> 2); this.shaft = rt(w >> 2, h >> 2);
  }
  pass(m, target) { this.fsq.material = m; this.r.setRenderTarget(target); this.fsq.render(this.r); }
  smoothOut(a, b, isAO) { const u = this.mSoft.uniforms; u.uZ.value = isAO ? 1 : 0; u.t.value = a.texture; u.px.value.set(1 / a.width, 0); this.pass(this.mSoft, b); u.t.value = b.texture; u.px.value.set(0, 1 / a.height); this.pass(this.mSoft, a); }
  /** Milliseconds the graphics chip spent on a recent frame, or 0 where the browser will not say. */
  #clock(start) {
    const T = this.timer, gl = this.r.getContext(); if (!T) return;
    if (!start) { if (this.open) { gl.endQuery(T.TIME_ELAPSED_EXT); this.asked.push(this.open); this.open = null; } return; }
    while (this.asked.length && gl.getQueryParameter(this.asked[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.asked.shift(); if (!gl.getParameter(T.GPU_DISJOINT_EXT)) this.gpu = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(q); }
    if (this.asked.length < 4) { this.open = gl.createQuery(); gl.beginQuery(T.TIME_ELAPSED_EXT, this.open); }
  }
  /** `movers` are the things that travel by themselves: { object, x, y, z } with half sizes, y counted from the ground up. */
  render(scene, camera, sun, world, cut) {
    this.#clock(true); const r = this.r, P = camera.projectionMatrix, pe = P.elements, D = this.depth, key = world?.caster, dark = key !== world?.sun, { w, h, W, H, v } = this;
    // Reprojection first, from the steady camera. Positions are taken from the eye, or a phone's floats would shake.
    this.now.multiplyMatrices(P, camera.matrixWorldInverse); if (cut || !this.keep || v.copy(camera.position).sub(this.eye).length() > 14) { this.keep = false; this.then.copy(this.now); } this.eye.copy(camera.position);
    const eye = this.B.makeTranslation(camera.position.x, camera.position.y, camera.position.z), M = this.mMix.uniforms; M.uPrev.value.multiplyMatrices(this.then, eye); let n = 0;
    for (const { object, x, y, z } of this.movers) { if (n >= MOVERS) break; const m = object.matrixWorld, last = this.was.get(object), before = last?.frame === this.frame ? last : null, inv = this.A.copy(m).invert().multiply(eye); M.uBoxI.value[n].makeScale(1 / x, 2 / y, 1 / z).setPosition(0, -1, 0).multiply(inv); M.uBoxP.value[n].multiplyMatrices(this.then, before && this.keep ? before.m : m).multiply(inv); if (last) { last.m.copy(m); last.frame = (this.frame + 1) % 720; } else this.was.set(object, { m: m.clone(), frame: (this.frame + 1) % 720 }); n++; } M.uMovers.value = n;
    const i = this.frame = (this.frame + 1) % 720, jx = halton(ORDER[i % 24], 2) - 0.5, jy = halton(ORDER[i % 24], 3) - 0.5, e8 = pe[8], e9 = pe[9]; pe[8] -= 2 * jx / w; pe[9] -= 2 * jy / h; camera.projectionMatrixInverse.copy(P).invert(); U.uFrame.value = i * 0.61803 % 1; U.uLod.value = Math.max(0.5, w / W * 0.95);
    D.tDepth.value = null; r.setRenderTarget(this.main); r.render(scene, camera);
    const auto = r.shadowMap.autoUpdate, mw = scene.matrixWorldAutoUpdate, mask = camera.layers.mask, ca = r.getClearAlpha(); r.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; r.autoClear = false; r.setClearAlpha(0); camera.layers.set(FX); r.setRenderTarget(this.sprays); r.clear(true, false, false); r.render(scene, camera); camera.layers.mask = mask; r.setClearAlpha(ca); r.autoClear = true; scene.matrixWorldAutoUpdate = mw; r.shadowMap.autoUpdate = auto;
    D.tDepth.value = this.main.depthTexture; D.uProj.value.set(1 / pe[0], 1 / pe[5], pe[8], pe[9]); D.uNF.value.set(camera.near, camera.far);
    const shadow = key?.shadow.map?.depthTexture; M.uFx.value.set(this.ao ? 1 : 0, this.fog && shadow && U.uMist.value > 0 ? 1 : 0, 0);
    if (this.ao) { const u = this.mAO.uniforms; u.px.value.set(1 / this.ao.width, 1 / this.ao.height); u.uPix.value = pe[5] / 2; u.uTaps.value = this.fx.ao; this.pass(this.mAO, this.ao); this.smoothOut(this.ao, this.ao2, true); M.tAO.value = this.ao.texture; M.pxA.value.copy(u.px.value); }
    if (M.uFx.value.y) { const u = this.mFog.uniforms; u.tShadow.value = u.tBeam.value = shadow; if (dark) { u.uShadowM.value.makeScale(0, 0, 0).setPosition(9, 9, 9); u.uBeamM.value.copy(key.shadow.matrix); } else u.uShadowM.value.copy(world.sun.shadow.matrix); u.uCamW.value.copy(camera.matrixWorld); u.tGround0.value = world.terrain.heightTex; u.uSunK.value = world.sun.intensity; u.uAir.value.copy(U.uHorizon.value).lerp(U.uMid.value, 0.4).multiplyScalar(0.22); u.uSteps.value = this.fx.fog; this.pass(this.mFog, this.fog); this.smoothOut(this.fog, this.fog2, false); M.tFog.value = this.fog.texture; M.pxF.value.set(1 / this.fog.width, 1 / this.fog.height); }
    /* The eye closes a little when it looks into a low sun and opens again with the light behind it. */
    { const D3 = U.uSunDir.value, low = dark || U.uMoon.value > 0.5 ? 0 : Math.max(0, 1 - D3.y * 1.7), k = Math.min(1, Math.max(0, (camera.getWorldDirection(v).dot(D3) - 0.3) / 0.7)), to = 1 + low * (0.1 - 0.36 * k * k * (3 - 2 * k)); this.u.iris.value = cut ? to : this.u.iris.value + (to - this.u.iris.value) * 0.05; }
    v.copy(U.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera); const front = v.z < 1, e = Math.max(Math.abs(v.x), Math.abs(v.y)), amt = front ? sun * Math.max(0, 1 - Math.max(0, e - 0.9) / 0.7) : 0;
    if (amt > 0) { const u = this.mShaft.uniforms; u.amt.value = amt; u.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); u.t.value = this.main.texture; this.pass(this.mShaft, this.shaft); M.tShaft.value = this.shaft.texture; M.uFx.value.z = 1; }
    M.t.value = this.main.texture; M.uJit.value.set(jx / w, jy / h); M.uCamW.value.copy(camera.matrixWorld); this.pass(this.mMix, this.mix);
    { const u = this.mTaa.uniforms; u.tC.value = this.mix.textures[0]; u.tV.value = this.mix.textures[1]; u.tH.value = this.old.texture; u.uIn.value.set(w, h); u.uOut.value.set(W, H); u.uJit.value.set(jx, jy); u.uKeep.value = this.keep ? 1 : 0; this.pass(this.mTaa, this.new); }
    const done = this.new; this.new = this.old; this.old = done; this.keep = true; this.then.copy(this.now); pe[8] = e8; pe[9] = e9; camera.projectionMatrixInverse.copy(P).invert();
    { const u = this.mPre.uniforms; u.t.value = done.texture; u.tFx.value = this.sprays.texture; u.px.value.set((this.mobile ? 1 : 0.5) / W, (this.mobile ? 1 : 0.5) / H); u.uFj.value.set(jx / w, jy / h); this.pass(this.mPre, this.down[0]); }
    const levels = this.down.length;
    for (let i = 1; i < levels; i++) { const s = this.down[i - 1]; this.mDown.uniforms.t.value = s.texture; this.mDown.uniforms.px.value.set(1 / s.width, 1 / s.height); this.pass(this.mDown, this.down[i]); }
    let low = this.down[levels - 1]; for (let i = levels - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = this.down[i].texture; u.tLow.value = low.texture; u.px.value.set(1 / low.width, 1 / low.height); this.pass(this.mUp, this.up[i]); low = this.up[i]; }
    const u = this.u; u.t.value = done.texture; u.tV.value = this.mix.textures[1]; u.tFx.value = this.sprays.texture; u.uFj.value.set(jx / w, jy / h); u.uShut.value = this.shutter; u.px.value.set(1 / W, 1 / H); u.tBloom.value = low.texture; this.pass(this.mOut, null); this.#clock(false);
  }
}
