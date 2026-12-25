import * as THREE from 'three';
import { box, merge } from './util.js';

/** Black and white, with the word on the doors. */
export const POLICE_LIVERY = { name: 'Police', c: ['#15171f', '#f1efe8', '#2456c8'], pat: 4, num: 'POLICE' };
/** Which cars they drive: a tourer, a heavy, another tourer and a fast one. Heavies block the road. */
export const PATROL_CARS = [1, 3, 1, 2], BLOCK_CAR = 3;

const red = new THREE.Color(), blue = new THREE.Color(); let lamp, bar, wash, washMat;
/** Bolt a light bar to the roof, and lay its glow on the road. Everything is shared between cars. */
export function addBeacon(view) {
  bar ||= merge([box(1.12, 0.05, 0.3, '#0b0c10', 0, 0.02), box(0.1, 0.1, 0.26, '#22242b', 0, 0.07)]);
  lamp ||= [red, blue].map(color => { const m = new THREE.MeshBasicMaterial(); m.color = color; return m; });
  washMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { r: { value: red }, b: { value: blue } },
    vertexShader: 'varying vec2 v; void main(){ v = uv*2. - 1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform vec3 r, b; void main(){ float d = max(0., 1. - length(v)); gl_FragColor = vec4(mix(b, r, smoothstep(-.25, .25, v.x))*d*d*.05, 0.); }' });
  wash ||= new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
  const s = view.spec, g = new THREE.Group(); g.position.set(0, s.roofY + 0.025, (s.rf + s.rr) / 2); g.add(new THREE.Mesh(bar, view.shell.children[2].material));
  for (const [i, x] of [[0, 0.32], [1, -0.32]]) { const m = new THREE.Mesh(lampGeo(), lamp[i]); m.position.set(x, 0.115, 0); g.add(m); }
  view.shell.add(g); view.beacon = g; view.wash = new THREE.Mesh(wash, washMat); view.add(view.wash); return view;
}
let lg; const lampGeo = () => lg ||= new THREE.BoxGeometry(0.52, 0.16, 0.36);
/** Red, red, blue, blue. `calm` holds both lit at half strength for people who asked for less motion. */
export function flashBeacons(time, calm) {
  const u = time * 1.9 % 1, on = (a, b) => calm ? 0.45 : u > a && u < b && (u - a) % 0.17 < 0.11 ? 1 : 0.05, r = on(0, 0.5), b = on(0.5, 1); red.setRGB(16 * r, 0.7 * r, 0.5 * r); blue.setRGB(0.6 * b, 2.6 * b, 19 * b);
}
