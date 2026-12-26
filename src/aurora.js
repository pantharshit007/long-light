import * as THREE from 'three';
import { U, PARS } from './atmos.js';

const W = 1024, H = 256, STRIPS = 64;

/** The northern lights, drawn into a small panorama that the sky and the water read. One narrow
    strip is refreshed each frame, once round a second. This leaves room for many steps, so the curtains are smooth without dither, which showed as fine lines. */
export class Aurora {
  constructor(renderer) {
    this.r = renderer; this.i = 0; this.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping });
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: U, vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `varying vec2 v; ${PARS} void main(){
        float a = (v.x - .5)*6.2831853, y = v.y*v.y; vec2 d = vec2(cos(a), sin(a))*sqrt(1. - y*y)/(y + .18); vec3 c = vec3(0.);
        for (int i = 0; i < 72; i++){
          float t = (float(i) + .5)/72., h = .8 + t*.77; vec2 p = d*h*.12;
          p.x += (textureLod(tNoise, p*.9 + uTime*.0016, 1.).r - .5)*.35;
          float b = textureLod(tNoise, vec2(p.x*1.3 + p.y*.35, p.y*.16 + uTime*.0021), 1.).r;
          // Sharp and bright along the lower hem, then rays that thin out upwards from green into violet.
          float ray = textureLod(tNoise, vec2(p.x*7., uTime*.01), 1.).g, w = abs(b - .52), hem = exp(-t*3.4)*smoothstep(0., .05, t);
          c += (smoothstep(.055, 0., w) + smoothstep(.02, 0., w)*.8)*(.12 + 1.5*ray*ray*1.6)*hem*mix(vec3(.16, 1., .46), vec3(.46, .15, .80), smoothstep(.12, .85, t));
        }
        gl_FragColor = vec4(c*.046*smoothstep(.02, .3, y), 1.); }` }));
    this.quad.frustumCulled = false; this.scene.add(this.quad); U.tAurora.value = this.rt.texture; this.draw(0, W);
  }
  draw(x, w) {
    const r = this.r, was = r.getRenderTarget(), clear = r.autoClear; r.autoClear = false; this.rt.viewport.set(0, 0, W, H); this.rt.scissor.set(x, 0, w, H); this.rt.scissorTest = true;
    r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(was); r.autoClear = clear;
  }
  update() { this.i = (this.i + 1) % STRIPS; this.draw(this.i * W / STRIPS, W / STRIPS); }
  dispose() { this.rt.dispose(); this.quad.geometry.dispose(); this.quad.material.dispose(); U.tAurora.value = blank; }
}
const blank = U.tAurora.value;
