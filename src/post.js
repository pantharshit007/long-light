import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U } from './atmos.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const mat = (fs, uniforms, o = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;\n' + fs, uniforms, depthTest: false, depthWrite: false, ...o });
const LEVELS = 6;

/** HDR scene -> bloom pyramid + light shafts -> motion blur, grade, tone curve. */
export class Post {
  constructor(renderer) {
    this.r = renderer; this.fsq = new FullScreenQuad(); this.down = []; this.up = []; this.samples = 4;
    this.mPre = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++){ vec2 o = vec2(float(i & 1)*2. - 1., float(i >> 1)*2. - 1.); vec3 c = min(texture2D(t, vUv + o*px).rgb, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = 1./(1. + l); s += c*max(l - 1.05, 0.)/max(l, 1e-3)*k; w += k; } gl_FragColor = vec4(s/w, 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mDown = mat(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = texture2D(t, vUv).rgb*4.; c += texture2D(t, vUv + px).rgb + texture2D(t, vUv - px).rgb + texture2D(t, vUv + px*vec2(1., -1.)).rgb + texture2D(t, vUv - px*vec2(1., -1.)).rgb; gl_FragColor = vec4(c/8., 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.mUp = mat(`uniform sampler2D t, tLow; uniform vec2 px; uniform float k; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture2D(tLow, vUv + vec2(x, y)*px).rgb*float((2 - abs(x))*(2 - abs(y))); gl_FragColor = vec4(texture2D(t, vUv).rgb + c/16.*k, 1.); }`, { t: { value: null }, tLow: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 0.85 } });
    this.mShaft = mat(`uniform sampler2D t, tNoise; uniform vec2 sun; uniform float amt, uTime; void main(){ if (amt <= 0.) { gl_FragColor = vec4(0.); return; } vec2 d = (sun - vUv)/28.; float j = texture2D(tNoise, gl_FragCoord.xy/256.*3.1 + uTime).g; vec2 p = vUv + d*j; vec3 s = vec3(0.); float w = 1.; for (int i = 0; i < 28; i++){ vec4 c = texture2D(t, clamp(p, 0., 1.)); s += min(c.rgb, vec3(3.))*(1. - c.a)*w; w *= .955; p += d; } float r = length((sun - vUv)*vec2(1.6, 1.)); gl_FragColor = vec4(s/28.*amt*smoothstep(1.25, .0, r), 1.); }`, { t: { value: null }, tNoise: U.tNoise, sun: { value: new THREE.Vector2() }, amt: { value: 0 }, uTime: U.uTime });
    this.u = { t: { value: null }, tBloom: { value: null }, tShaft: { value: null }, tNoise: U.tNoise, uTime: U.uTime, bloom: { value: 0.12 }, blur: { value: 0 }, ca: { value: 0 }, exposure: { value: 1 }, lift: { value: new THREE.Color() }, liftAmt: { value: 0 }, gain: { value: new THREE.Color(1, 1, 1) }, sat: { value: 1 }, con: { value: 1 }, vig: { value: 0.32 }, flash: { value: 0 }, res: { value: new THREE.Vector2() }, grey: { value: 0 }, bCol: { value: new THREE.Color() }, bAmt: { value: 0 } };
    this.mOut = mat(`uniform sampler2D t, tBloom, tShaft, tNoise; uniform float uTime, bloom, blur, ca, exposure, liftAmt, sat, con, vig, flash, grey; uniform vec3 lift, gain, bCol; uniform float bAmt; uniform vec2 res;
      vec3 aces(vec3 x){ x = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777)*x; vec3 a = x*(x + .0245786) - .000090537, b = x*(.983729*x + .4329510) + .238081; x = a/b; return clamp(mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602)*x, 0., 1.); }
      void main(){
        vec2 c = vUv - vec2(.5, .53); float l = length(c*vec2(1.15, 1.)); float m = smoothstep(.16, .85, l); vec3 col;
        float j = texture2D(tNoise, gl_FragCoord.xy/256. + fract(uTime*7.13)*vec2(1., .7)).g;
        if (blur > .002) { col = vec3(0.); vec2 d = c*m*blur/9.; for (int i = 0; i < 9; i++) col += texture2D(t, vUv - d*(float(i) + j)).rgb; col /= 9.; } else col = texture2D(t, vUv).rgb;
        if (ca > .001) { vec2 o = c*m*ca*.012; col.r = mix(col.r, texture2D(t, vUv - o).r, .7); col.b = mix(col.b, texture2D(t, vUv + o).b, .7); }
        col += texture2D(tBloom, vUv).rgb*bloom + texture2D(tShaft, vUv).rgb; if (bAmt > .003) { float an = atan(c.y, c.x)/6.28318; float s = texture2D(tNoise, vec2(an*3., uTime*.5 - l*.22)).r*.6 + texture2D(tNoise, vec2(an*7., uTime*.8 - l*.3)).g*.4; col += bCol*bAmt*m*(.012 + .20*smoothstep(.52, .8, s)*m); } col *= exposure*1.28;
        col = aces(col); col = pow(col, vec3(1./2.2));
        float y = dot(col, vec3(.2126, .7152, .0722)); col = mix(vec3(y), col, sat*(1. - grey*.75)); col = (col - .5)*con + .5; col = mix(col, col*(1. - liftAmt*2.) + lift*2.4*liftAmt, 1. - smoothstep(0., .55, y)); col *= gain;
        col *= 1. - vig*smoothstep(.35, 1.05, l); col += (j - .5)*.018; col = mix(col, vec3(1., .97, .92), flash); gl_FragColor = vec4(clamp(col, 0., 1.), 1.);
      }`, this.u);
  }
  size(w, h, scale, samples) {
    w = Math.max(2, Math.round(w * scale)); h = Math.max(2, Math.round(h * scale)); if (this.w === w && this.h === h && this.samples === samples && this.main) return; this.w = w; this.h = h; this.samples = samples; for (const t of [this.main, this.shaft, ...this.down, ...this.up]) t?.dispose();
    const rt = (a, b, o = {}) => new THREE.WebGLRenderTarget(a, b, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); this.main = rt(w, h, { depthBuffer: true, samples }); this.down = []; this.up = []; let a = w, b = h;
    for (let i = 0; i < LEVELS; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.down.push(rt(a, b)); if (i < LEVELS - 1) this.up.push(rt(a, b)); } this.shaft = rt(w >> 2, h >> 2);
  }
  pass(m, target) { this.fsq.material = m; this.r.setRenderTarget(target); this.fsq.render(this.r); }
  render(scene, camera, sun) {
    const r = this.r; r.setRenderTarget(this.main); r.render(scene, camera);
    this.mPre.uniforms.t.value = this.main.texture; this.mPre.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.mPre, this.down[0]);
    for (let i = 1; i < LEVELS; i++) { const s = this.down[i - 1]; this.mDown.uniforms.t.value = s.texture; this.mDown.uniforms.px.value.set(1 / s.width, 1 / s.height); this.pass(this.mDown, this.down[i]); }
    let low = this.down[LEVELS - 1]; for (let i = LEVELS - 2; i >= 0; i--) { const u = this.mUp.uniforms; u.t.value = this.down[i].texture; u.tLow.value = low.texture; u.px.value.set(1 / low.width, 1 / low.height); this.pass(this.mUp, this.up[i]); low = this.up[i]; }
    const v = this._v || (this._v = new THREE.Vector3()); v.copy(U.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera); const front = v.z < 1, e = Math.max(Math.abs(v.x), Math.abs(v.y)); this.mShaft.uniforms.amt.value = front ? sun * Math.max(0, 1 - Math.max(0, e - 0.9) / 0.7) : 0; this.mShaft.uniforms.sun.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); this.mShaft.uniforms.t.value = this.main.texture; this.pass(this.mShaft, this.shaft);
    this.u.t.value = this.main.texture; this.u.tBloom.value = low.texture; this.u.tShaft.value = this.shaft.texture; this.pass(this.mOut, null);
  }
}
