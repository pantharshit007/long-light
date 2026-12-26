import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, PARS } from './atmos.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms, depthTest: false, depthWrite: false, ...o });

/* Depth back to metres from the eye, and to a point in view space. */
const DEPTH = `uniform highp sampler2D tDepth; uniform vec4 uProj; uniform vec2 uNF;
  float eye(vec2 u){ float d = texture2D(tDepth, u).r; return uNF.x*uNF.y/(uNF.y - d*(uNF.y - uNF.x)); }
  vec3 at(vec2 u, float z){ return vec3(((u*2. - 1.) + uProj.zw)*uProj.xy*z, -z); }`;
const IGN = 'float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }';

/** HDR scene -> ambient occlusion + lit mist -> bloom pyramid + light shafts -> motion blur, grade, tone curve. */
export class Post {
  constructor(renderer, mobile = false) {
    this.mobile = mobile;
    const taps = mobile ? 4 : 9;
    this.r = renderer; this.fsq = new FullScreenQuad(); this.down = []; this.up = []; this.samples = 4;
    this.mPre = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++){ vec2 o = vec2(float(i & 1)*2. - 1., float(i >> 1)*2. - 1.); vec3 c = min(texture2D(t, vUv + o*px).rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = 1./(1. + l); s += c*max(l - 1.05, 0.)/max(l, 1e-3)*k; w += k; } gl_FragColor = vec4(s/w, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mDown = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb*4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + px*vec2(1., -1.)).rgb + texture2D(t, vUv - px*vec2(1., -1.)).rgb; gl_FragColor = vec4(c/8., 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mUp = mat(`uniform sampler2D t, tLow; uniform vec2 px; uniform float k; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tLow, vUv + vec2(x, y)*px).rgb*float((2 - abs(x))*(2 - abs(y))); gl_FragColor = vec4(texture2D(t, vUv).rgb + c/16.*k, 1.); }`, { t: { value: null }, tLow: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.85 } });
    this.mShaft = mat(`uniform sampler2D t, tNoise; uniform vec2 sun; uniform float amt, uTime; void main(){ if (amt <= 0.) { gl_FragColor = vec4(0.); return; } vec2 d = (sun - vUv)/28.; float j = texture2D(tNoise, gl_FragCoord.xy/256.*3.1 + uTime).g; vec2 p = vUv + d*j; vec3 s = vec3(0.); float w = 1.; for (int i = 0; i < 28; i++){ vec4 c = texture2D(t, clamp(p, 0., 1.)); s += min(c.rgb, vec3(3.))*(1. - c.a)*w; w *= .955; p += d; } float r = length((sun - vUv)*vec2(1.6, 1.)); gl_FragColor = vec4(s/28.*amt*smoothstep(1.25, .0, r), 1.); }`, { t: { value: null }, tNoise: U.tNoise, sun: { value: new THREE.Vector2() }, amt: { value: 0 }, uTime: U.uTime });
    const depth = this.depth = { tDepth: { value: null }, uProj: { value: new THREE.Vector4() }, uNF: { value: new THREE.Vector2() } };
    /* Ambient occlusion: how much of the open air above each point is blocked by its surroundings. */
    this.mAO = mat(`${DEPTH} ${IGN} uniform vec2 px; uniform float uPix; uniform int uTaps; void main(){
      float z = eye(vUv); if (z > 190.) { gl_FragColor = vec4(1., z, 0., 1.); return; } vec3 P = at(vUv, z);
      vec2 dx = vec2(px.x, 0.), dy = vec2(0., px.y); vec3 l = P - at(vUv - dx, eye(vUv - dx)), r = at(vUv + dx, eye(vUv + dx)) - P, d = P - at(vUv - dy, eye(vUv - dy)), u = at(vUv + dy, eye(vUv + dy)) - P;
      vec3 N = normalize(cross(vUv.x > px.x*1.5 && (abs(l.z) < abs(r.z) || vUv.x > 1. - px.x*1.5) ? l : r, vUv.y > px.y*1.5 && (abs(d.z) < abs(u.z) || vUv.y > 1. - px.y*1.5) ? d : u));
      float R = clamp(z*.05, .75, 3.), rp = min(R*uPix/z, .16), phi = ign(gl_FragCoord.xy)*6.2832, s = 0.;
      for (int i = 0; i < uTaps; i++) { float a = (float(i) + .5)/float(uTaps), t = phi + float(i)*2.39996; vec2 q = vUv + vec2(cos(t)*px.x/px.y, sin(t))*a*rp; vec3 v = at(q, eye(q)) - P; float vv = dot(v, v), f = max(1. - vv/(R*R), 0.); s += f*max(dot(v, N) - .02 - z*.0016, 0.)/sqrt(vv + .02); }
      gl_FragColor = vec4(clamp(1. - s*3.4/float(uTaps), 0., 1.), z, 0., 1.); }`, { ...depth, px: { value: new THREE.Vector2() }, uPix: { value: 1 }, uTaps: { value: 8 } });
    /* Mist: walk along each ray through a layer that hugs the ground, asking the shadow map where sun gets in. */
    this.mFog = mat(`${PARS} ${DEPTH} ${IGN} uniform highp sampler2DShadow tShadow; uniform mat4 uShadowM, uCamW; uniform sampler2D tGround; uniform float uMist, uSunK; uniform int uSteps; uniform vec3 uAir; uniform highp sampler2DShadow tBeam; uniform mat4 uBeamM; void main(){
      float z = eye(vUv); vec3 v = at(vUv, 1.), rd = normalize(mat3(uCamW)*v); float len = min(z*length(v), 150.), j = ign(gl_FragCoord.xy), n = float(uSteps); vec3 s = vec3(0.);
      float mu = max(dot(rd, uSunDir), 0.), ph = .10 + .36/pow(1.36 - 1.2*mu, 1.5)*.32, last = 0.;
      for (int i = 0; i < uSteps; i++) {
        float a = (float(i) + j)/n, d = len*a*a, st = len*(2.*a)/n; vec3 p = uCamW[3].xyz + rd*d; /* cameraPosition is the flat full-screen camera here */ vec2 g = (p.xz - uBakeP.xy)*uBakeP.z;
        float up = p.y - texture2D(tGround, g).r, den = exp(-max(up, 0.)*.16)*(.35 + 1.3*nz(p.xz*.009 + uTime*vec2(.006, .003)).r*nz(p.xz*.03 - uTime*vec2(.004, .009) + p.y*.02).a*2.);
        vec3 q = (uShadowM*vec4(p, 1.)).xyz; vec2 e = abs(q.xy - .5); float lit = max(e.x, e.y) < .5 && q.z < 1. ? texture(tShadow, q) : 1.; lit *= baked(p).x;
        vec3 air = uSunCol*uSunK*ph*lit + uAir;
        if (uDark > .5) { // your own beam in the mist, cut up by whatever stands in it
          float b = beamAt(p); if (b > .002) { vec3 away = p - uBeamP.xyz; float l = length(away); vec4 h = uBeamM*vec4(p, 1.); vec3 k = h.xyz/h.w; float seen = h.w > 0. && max(abs(k.x - .5), abs(k.y - .5)) < .5 ? texture(tBeam, k) : 1.; air += vec3(1., .93, .78)*b*seen*(1.1/(1. + l*.10))*(.55 + .45*max(dot(rd, -away/max(l, .1)), 0.)); } }
        s += den*st*exp(-d*.008)*air;
      }
      gl_FragColor = vec4(s*uMist, z); }`, { ...U, ...depth, tShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, tBeam: { value: null }, uBeamM: { value: new THREE.Matrix4() }, uCamW: { value: new THREE.Matrix4() }, tGround: { value: null }, uSunK: { value: 1 }, uSteps: { value: 16 }, uAir: { value: new THREE.Color() } });
    /* Both are drawn small, so smooth them without letting them leak across the outline of a car or a tree. */
    this.mSoft = mat(`uniform sampler2D t; uniform vec2 px; uniform int uZ; void main(){ vec4 c = texture2D(t, vUv); float z = uZ == 1 ? c.g : c.a, w = 1.; vec4 s = c; for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec4 q = texture2D(t, vUv + px*float(i)); float k = exp(-float(i*i)*.16)*max(0., 1. - abs((uZ == 1 ? q.g : q.a) - z)/(z*.04 + .15)); s += q*k; w += k; } s /= w; gl_FragColor = uZ == 1 ? vec4(s.r, z, 0., 1.) : vec4(s.rgb, z); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, uZ: { value: 1 } });
    this.u = { ...depth, tAO: { value: null }, tFog: { value: null }, uFx: { value: new THREE.Vector2() }, pxA: { value: new THREE.Vector2() }, pxF: { value: new THREE.Vector2() }, t: { value: null }, tBloom: { value: null }, tShaft: { value: null }, tNoise: U.tNoise, uTime: U.uTime, bloom: { value: 0.12 }, blur: { value: 0 }, ca: { value: 0 }, exposure: { value: 1 }, lift: { value: new THREE.Color() }, liftAmt: { value: 0 }, gain: { value: new THREE.Color(1, 1, 1) }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0.32 }, flash: { value: 0 }, res: { value: new THREE.Vector2() }, grey: { value: 0 }, bCol: { value: new THREE.Color() }, bAmt: { value: 0 }, wet: { value: 0 }, tWet: { value: null }, film: { value: new THREE.Vector3() }, mud: { value: new THREE.Color() } };
    this.mOut = mat(`${DEPTH} uniform sampler2D tAO, tFog; uniform vec2 uFx, pxA, pxF; uniform sampler2D t, tBloom, tShaft, tNoise; uniform float uTime, bloom, blur, ca, exposure, liftAmt, sat, con, vig, flash, grey; uniform vec3 lift, gain, bCol; uniform float bAmt, wet; uniform vec3 mud; uniform sampler2D tWet; uniform vec3 film; uniform vec2 res;
      // Water over the whole windscreen, thick and thin, dragged up the glass by the wind. film: how much, how far it has run, the shape of the picture.
      float water(vec2 p){ return textureLod(tNoise, p*vec2(.62, .27) - vec2(film.y*.37, film.y*.13), 2.6).r*.72 + textureLod(tNoise, p*vec2(.21, .07) - vec2(-film.y*.21, film.y*.07), 1.2).g*.28; }
      vec3 aces(vec3 x){ x = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777)*x; vec3 a = x*(x + .0245786) - .000090537, b = x*(.983729*x + .4329510) + .238081; x = a/b; return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602)*x, 0., 1.); }
      // Pick the small-picture samples that lie at the same distance as this pixel.
      vec4 near4(sampler2D s, vec2 px, float z, bool g){ vec4 a = vec4(0.); float w = 1e-4; for (int i = 0; i < 4; i++) { vec4 q = texture2D(s, vUv + px*(vec2(float(i & 1), float(i >> 1)) - .5)); float k = 1./(.02 + abs((g ? q.g : q.a) - z)/z); a += q*k; w += k; } return a/w; }
      vec3 srgb(vec3 x){ return mix(x*12.92, 1.055*pow(max(x, vec3(1e-5)), vec3(1./2.4)) - .055, step(.0031308, x)); }
      void main(){
        vec2 c = vUv - vec2(.5, .53); float l = length(c*vec2(1.15, 1.)); float m = smoothstep(.16, .85, l); vec3 col; vec2 uv = vUv, n = vec2(0.); float dirt = 0.;
        // Drops on the windscreen: each one is a lens that shows the view behind it upside down.
        if (wet > 0.) { vec3 w = texture2D(tWet, vUv).rgb; n = (w.rg - .50196)*2.; n *= smoothstep(.02, .06, length(n)); dirt = w.b; uv = clamp(vUv - n*vec2(.12, .2), .002, .998); }
        float j = texture2D(tNoise, gl_FragCoord.xy/256. + fract(uTime*7.13)*vec2(1., .7)).g;
        if (blur > .002) { col = vec3(0.); vec2 d = c*m*blur/${taps}.; float k = min(ca*.5, .4); /* lean red to one end of the smear and blue to the other */ for (int i = 0; i < ${taps}; i++) { float q = (float(i)*2./${taps - 1}. - 1.)*k; col += texture2D(t, uv - d*(float(i) + j)).rgb*vec3(1. - q, 1., 1. + q); } col /= ${taps}.; } else col = texture2D(t, uv).rgb;
        if (ca > .001 && blur <= .002) { vec2 o = c*m*ca*.012; col.r = mix(col.r, texture2D(t, uv - o).r, .7); col.b = mix(col.b, texture2D(t, uv + o).b, .7); }
        if (uFx.x + uFx.y > 0.) { float z = eye(vUv);
          // Shade only the light that comes from all around: bright, sunlit and glowing pixels keep theirs.
          if (uFx.x > 0. && z < 190.) { float ao = near4(tAO, pxA, z, true).r, y = dot(col, vec3(.2126, .7152, .0722)); ao = mix(ao, 1., max(smoothstep(.5, 2.6, y)*.75, smoothstep(50., 190., z))); col *= mix(vec3(1.), mix(vec3(ao), vec3(1.), (1. - ao)*col/(col + .6)*.35), uFx.x); }
          if (uFx.y > 0.) col += near4(tFog, pxF, z, false).rgb*uFx.y; }
        col += texture2D(tBloom, vUv).rgb*bloom + texture2D(tShaft, vUv).rgb; if (bAmt > .003) { float an = atan(c.y, c.x)/6.28318; float s = texture2D(tNoise, vec2(an*3., uTime*.5 - l*.22)).r*.6 + texture2D(tNoise, vec2(an*7., uTime*.8 - l*.3)).g*.4; col += bCol*bAmt*m*(.012 + .20*smoothstep(.52, .8, s)*m); } if (film.x > 0.) {
          vec2 p = vec2(vUv.x*film.z, vUv.y), e = vec2(.012, 0.); float h = water(p), mid = 1. - smoothstep(.08, .6, length((vUv - vec2(.5, .47))*vec2(1., 1.3))); // the middle of the road comes back first
          float edge = mix(.66, .465, film.x) + mid*.05, k = smoothstep(edge - .02, edge + .035, h), thin = film.x*film.x*.55; // whole water, and the thin wet film between it
          vec2 g = vec2(water(p + e.xy) - h, water(p + e.yx) - h)/e.x, at = vUv - g*mix(.012, .06, k); vec3 w = vec3(0.); float far = mix(.012, .05, k), sum = 0.;
          for (int i = 0; i < 10; i++) { float a = (float(i) + j)*2.39996, r = sqrt((float(i) + .5)/10.)*far; vec3 s = texture2D(t, clamp(at + vec2(cos(a)/film.z, sin(a))*r, .002, .998)).rgb; float q = 1./(1. + 3.*max(s.r, max(s.g, s.b))); w += s*q; sum += q; } w /= sum; // a small bright lamp must not speckle
          float lum = mud.g*6.06, rim = k*(1. - k)*4.; vec3 grey = vec3(.30, .33, .35)*lum; w = mix(w, grey, .30*k); w += grey*1.5*smoothstep(.5, 2.2, dot(g, vec2(-.5, .866)))*k; w *= 1. - .25*rim*smoothstep(0., 1.5, dot(g, vec2(.4, -.9)));
          col = mix(col, w, max(k, thin)*.95*smoothstep(0., .12, film.x)); }
        if (wet > 0.) { float e = length(n); col = mix(col, col*.92 + mud*.5, smoothstep(.0, .3, e)); col *= 1. - .22*smoothstep(.6, 1., e); col += mud*3.5*smoothstep(.35, .6, e)*smoothstep(.95, .7, e)*smoothstep(.8, .97, dot(n/max(e, .01), vec2(-.5, .866))); col = mix(col, mud*(.8 + .4*j), dirt*.92); } col *= exposure*1.28;
        col = srgb(aces(col));
        float y = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(y), col, sat*(1. - grey*.75)); col = (col - .5)*con + .5; col = mix(col, col*(1. - liftAmt*2.) + lift*2.4*liftAmt, 1. - smoothstep(0., .55, y)); col *= gain;
        col *= 1. - vig*smoothstep(.35, 1.05, l); col += (j - .5)*.018; col = mix(col, vec3(1., .97, .92), flash); gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
      }`, this.u);
  }
  /** Which of the depth-based effects to draw. Turning one off frees its buffers at the next resize. */
  effects(q) { if (this.fx?.ao === q.ao && this.fx.fog === q.fog) return; this.fx = { ao: q.ao, fog: q.fog }; this.w = 0; }
  size(w, h, scale, samples) {
    w = Math.max(2, Math.round(w * scale)); h = Math.max(2, Math.round(h * scale)); if (this.w === w && this.h === h && this.samples === samples && this.main) return; this.w = w; this.h = h; this.samples = samples; this.main?.depthTexture?.dispose(); this.depth.tDepth.value = null; for (const t of [this.main, this.ao, this.ao2, this.fog, this.fog2, this.shaft, ...this.down, ...this.up]) t?.dispose();
    const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); const fx = this.fx || {}, deep = fx.ao || fx.fog; this.main = rt(w, h, { depthBuffer: true, samples, ...(deep && { depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }) });
    const pair = (on, a, b) => on ? [rt(a, b), rt(a, b)] : [null, null]; [this.ao, this.ao2] = pair(fx.ao, w >> 1, h >> 1); [this.fog, this.fog2] = pair(fx.fog, w >> 2, h >> 2); this.down = []; this.up = []; // Phones start bloom at quarter resolution to avoid two large HDR passes.
    const levels = this.mobile ? 4 : 6;
    let a = this.mobile ? w >> 1 : w, b = this.mobile ? h >> 1 : h;
    for (let i = 0; i < levels; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.down.push(rt(a, b)); if (i < levels - 1) this.up.push(rt(a, b)); } const shift = this.mobile ? 3 : 2; this.shaft = rt(Math.max(2, w >> shift), Math.max(2, h >> shift));
  }
  pass(m, target) { this.fsq.material = m; this.r.setRenderTarget(target); this.fsq.render(this.r); }
  smoothOut(a, b, isAO) { const u = this.mSoft.uniforms; u.uZ.value = isAO ? 1 : 0; u.t.value = a.texture; u.px.value.set(1 / a.width, 0); this.pass(this.mSoft, b); u.t.value = b.texture; u.px.value.set(0, 1 / a.height); this.pass(this.mSoft, a); }
  render(scene, camera, sun, world) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, camera); const key = world?.caster, shadow = key?.shadow.map?.depthTexture, dark = key !== world?.sun, D = this.depth, P = camera.projectionMatrix.elements;
    this.u.uFx.value.set(this.ao ? 1 : 0, this.fog && shadow && U.uMist.value > 0 ? 1 : 0);
    if (this.ao || this.fog) { D.tDepth.value = this.main.depthTexture; D.uProj.value.set(1 / P[0], 1 / P[5], P[8], P[9]); D.uNF.value.set(camera.near, camera.far); }
    if (this.ao) { const u = this.mAO.uniforms; u.px.value.set(1 / this.ao.width, 1 / this.ao.height); u.uPix.value = P[5] / 2; u.uTaps.value = this.fx.ao; this.pass(this.mAO, this.ao); this.smoothOut(this.ao, this.ao2, true); this.u.tAO.value = this.ao.texture; this.u.pxA.value.copy(u.px.value); }
    if (this.u.uFx.value.y) { const u = this.mFog.uniforms; u.tShadow.value = u.tBeam.value = shadow; if (dark) { u.uShadowM.value.makeScale(0, 0, 0).setPosition(9, 9, 9); u.uBeamM.value.copy(key.shadow.matrix); } else u.uShadowM.value.copy(world.sun.shadow.matrix); u.uCamW.value.copy(camera.matrixWorld); u.tGround.value = world.terrain.heightTex; u.uSunK.value = world.sun.intensity; u.uAir.value.copy(U.uHorizon.value).lerp(U.uMid.value, 0.4).multiplyScalar(0.22); u.uSteps.value = this.fx.fog; this.pass(this.mFog, this.fog); this.smoothOut(this.fog, this.fog2, false); this.u.tFog.value = this.fog.texture; this.u.pxF.value.set(1 / this.fog.width, 1 / this.fog.height); }
    this.mPre.uniforms.t.value = this.main.texture; this.mPre.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.mPre, this.down[0]);
    const levels = this.down.length;
    for (let i = 1; i < levels; i++) { const s = this.down[i - 1]; this.mDown.uniforms.t.value = s.texture; this.mDown.uniforms.px.value.set(1 / s.width, 1 / s.height); this.pass(this.mDown, this.down[i]); }
    let low = this.down[levels - 1]; for (let i = levels - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = this.down[i].texture; u.tLow.value = low.texture; u.px.value.set(1 / low.width, 1 / low.height); this.pass(this.mUp, this.up[i]); low = this.up[i]; }
    const v = this._v || (this._v = new THREE.Vector3()); v.copy(U.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera); const front = v.z < 1, e = Math.max(Math.abs(v.x), Math.abs(v.y)); this.mShaft.uniforms.amt.value = front ? sun * Math.max(0, 1 - Math.max(0, e - 0.9) / 0.7) : 0; this.mShaft.uniforms.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); this.mShaft.uniforms.t.value = this.main.texture; this.pass(this.mShaft, this.shaft);
    this.u.t.value = this.main.texture; this.u.tBloom.value = low.texture; this.u.tShaft.value = this.shaft.texture; this.pass(this.mOut, null);
  }
}
