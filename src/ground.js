import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, PARS } from './atmos.js';
import art from './art/ground.webp'; // eight scanned surfaces, one per row: brightness on the left, height on the right

/* What the land is made of. Each course paints its own colours into a map of the whole valley once, when it loads, and
   real scanned surfaces add the detail you see close up. So the costly painting never runs while you drive. */
const N = 512, GRASS = 0, LITTER = 1, SOIL = 2, GRAVEL = 3, ROCK = 4, STRATA = 5, SNOW = 6;
export const ASPHALT = 7;
const RELIEF = [1, 1.2, 3.4, 1.6, 6, 9, 1.8, 0.9]; // how steep each scan's bumps really are
/* flat ground, bare patches, the roadside and steep faces: which scan each uses. Then the colours of the bare patches and the roadside,
   and what grows on the ledges of a rock face and how thickly. */
const LAND = {
  dawn: { mix: [GRASS, LITTER, GRAVEL, ROCK], bare: '#5d4632', side: '#8a7a6a', amount: 0.42, moss: ['#59683a', 0.8] },
  noon: { mix: [GRAVEL, SOIL, GRAVEL, STRATA], bare: '#a85a30', side: '#c08058', amount: 0.5, moss: ['#8a7a4a', 0.12] },
  dusk: { mix: [GRASS, SOIL, GRAVEL, ROCK], bare: '#8a6238', side: '#a88a62', amount: 0.46, moss: ['#8c7f48', 0.55] },
  night: { mix: [SNOW, SNOW, SNOW, ROCK], bare: '#c4d2e4', side: '#b8c8dc', amount: 0.3, moss: ['#dce6f2', 0.6] },
  sol: { mix: [GRAVEL, SOIL, GRAVEL, STRATA], bare: '#b06a42', side: '#c89468', amount: 0.42, moss: ['#8a7a4a', 0.16] },
  haku: { mix: [GRASS, LITTER, GRAVEL, ROCK], bare: '#5a4a30', side: '#8c8672', amount: 0.4, moss: ['#4c6636', 0.85] },
  keys: { mix: [GRASS, GRAVEL, GRAVEL, ROCK], bare: '#cdb07a', side: '#d8c292', amount: 0.4, moss: ['#5d7d3c', 0.8] },
  jungle: { mix: [LITTER, SOIL, SOIL, ROCK], bare: '#7a3218', side: '#8a3c1e', amount: 0.5, moss: ['#3c6026', 0.9] },
  dark: { mix: [GRASS, SOIL, GRAVEL, ROCK], bare: '#2c2016', side: '#5a5048', amount: 0.5, moss: ['#3c482a', 0.55] },
};

export const landOf = c => LAND[c.own || c.id];

/** Unpack the picture into eight layers. The slope of the bumps is worked out from their height, which saves half the download. */
export async function loadGround() {
  const img = new Image(); img.src = art; await img.decode();
  const el = document.createElement('canvas'); el.width = N * 2; el.height = N * 8; const x = el.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const src = x.getImageData(0, 0, N * 2, N * 8).data, out = new Uint8Array(N * N * 4 * 8), w = N - 1;
  for (let l = 0; l < 8; l++) {
    const h = (i, j) => src[(((l * N + (j & w)) * N * 2) + N + (i & w)) * 4], k = RELIEF[l] / 255 * 127;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const o = ((l * N + j) * N + i) * 4, lean = v => Math.max(0, Math.min(255, 127.5 + v * k));
      out[o] = src[((l * N + j) * N * 2 + i) * 4]; out[o + 1] = lean(h(i - 1, j) - h(i + 1, j)); out[o + 2] = lean(h(i, j - 1) - h(i, j + 1)); out[o + 3] = h(i, j);
    }
  }
  const t = new THREE.DataArrayTexture(out, N, N, 8); t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; U.tGround.value = t;
}

export const GROUND_FN = c => `vec3 groundCol(vec3 p, vec3 n, out float rough){ ${c.ground} return c; }`;
/** Shader parts that read the painted map and the scans. `uLod` keeps textures sharp although the picture is drawn small. */
export const GROUND = `uniform highp sampler2DArray tGround; uniform sampler2D tMacro, tKind; uniform vec3 uMacroP; uniform vec4 uLand; uniform float uLod;
  vec2 macroUv(vec3 p){ return (p.xz - uMacroP.xy)*uMacroP.z; }
  vec4 macro(vec3 p){ vec4 m = texture(tMacro, macroUv(p), -.6); m.rgb *= m.rgb; return m; }
  vec4 scan(vec2 p, float layer, vec4 d, float k){ return textureGrad(tGround, vec3(p*k, layer), d.xy*k*uLod, d.zw*k*uLod); }
  // Level ground. Each scan is read twice, close up and much larger, so its repeat never shows. Taller parts win where two meet. Gives bump slope (xy), brightness (z) and height.
  vec4 land(vec3 P, float bare, float side, float near){
    vec4 d = vec4(dFdx(P.xz), dFdy(P.xz)), A = scan(P.zx, uLand.x, d.yxwz, .057); A.gb = A.bg; if (near > 0.) A = mix(A, scan(P.xz, uLand.x, d, .37)*.75 + A*.25, near);
    if (max(bare, side) > .02) { float l = side > .5 ? uLand.z : uLand.y; vec4 B = scan(P.zx, l, d.yxwz, .083); B.gb = B.bg; if (near > 0.) B = mix(B, scan(P.xz, l, d, .31)*.75 + B*.25, near); A = mix(A, B, smoothstep(.3, .7, max(bare, side) + (B.a - A.a)*.55)); }
    return vec4((A.gb - .5)*2., A.r, A.a); }`;

const SIZE = 2048;
/** Paint the course's ground into two maps: colour and how bare it is, then roughness and how much of the roadside it is. */
export function paintGround(renderer, course, heightTex, origin, scale, size, level) {
  const L = landOf(course), far = !level, target = new THREE.WebGLRenderTarget(size, size, { count: 2, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  for (const t of target.textures) t.anisotropy = 8;
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { ...U, tH: { value: heightTex }, uP: { value: new THREE.Vector4(origin, scale, course.water ?? -999, L.amount) }, uBare: { value: new THREE.Color(L.bare) }, uSide: { value: new THREE.Color(L.side) }, uEdge: { value: far ? -999 : level } },
    vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `layout(location = 0) out vec4 oA; layout(location = 1) out vec4 oB; in vec2 vUv; uniform sampler2D tH; uniform vec4 uP; uniform vec3 uBare, uSide; uniform float uEdge; ${PARS} ${GROUND_FN(course)}
      void main(){ vec2 px = 1./vec2(textureSize(tH, 0)); vec4 h = texture(tH, vUv); vec3 p = vec3(uP.x + vUv.x*uP.y, h.r, uP.x + vUv.y*uP.y); float cell = uP.y*px.x;
        vec3 n = normalize(vec3(texture(tH, vUv - vec2(px.x, 0.)).r - texture(tH, vUv + vec2(px.x, 0.)).r, 2.*cell, texture(tH, vUv - vec2(0., px.y)).r - texture(tH, vUv + vec2(0., px.y)).r));
        float rough; vec3 c = groundCol(p, n, rough); vec2 q = p.xz;
        // bare earth in drifting patches, more of it on slopes, along the water and beside the road
        float a = nz(q*.0061 + .13).r*.55 + nz(q*.023 + .4).a*.3 + nz(q*.081).g*.2, b = nz(q*.17 + .2).g, road = h.g - uEdge;
        float bare = smoothstep(1. - uP.w - .16, 1. - uP.w + .14, a + (1. - n.y)*.5 + (b - .5)*.16);
        float side = uEdge < 0. ? 0. : smoothstep(5.5, 1.2, road + (a - .5)*7. + (b - .5)*2.5); bare = max(bare, side*.55);
        c = mix(c, uBare*(.62 + .76*b)*mix(vec3(1.), c/max(dot(c, vec3(.34)), .02), .25), bare*.8*smoothstep(.55, .8, n.y));
        c = mix(c, uSide*(.66 + .68*nz(q*.31).g), side*.85); c *= .80 + .40*nz(q*.0117 + .7).a;
        oA = vec4(sqrt(clamp(c, 0., 1.)), bare); oB = vec4(rough, side, 0., 1.); }` });
  const q = new FullScreenQuad(m), was = renderer.getRenderTarget(); renderer.setRenderTarget(target); q.render(renderer); renderer.setRenderTarget(was); q.dispose(); m.dispose(); return target;
}

export class GroundPaint {
  /** `edge` is where the road's shoulder ends, measured from its middle. */
  constructor(renderer, course, terrain, far, small) {
    const L = landOf(course), maps = this.maps = [paintGround(renderer, course, terrain.heightTex, terrain.origin, terrain.extent, small ? SIZE / 2 : SIZE, terrain.track.edge), paintGround(renderer, course, far.tex, far.origin, far.extent, small ? 512 : 1024, 0)];
    U.tMacro.value = maps[0].textures[0]; U.tKind.value = maps[0].textures[1]; U.uMacroP.value.set(terrain.origin, terrain.origin, 1 / terrain.extent); U.uLand.value.set(...L.mix);
    far.maps.tMacro.value = maps[1].textures[0]; far.maps.tKind.value = maps[1].textures[1]; far.maps.uMacroP.value.set(far.origin, far.origin, 1 / far.extent);
  }
  dispose() { for (const m of this.maps) m.dispose(); }
}
