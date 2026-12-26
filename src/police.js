import * as THREE from 'three';
import { skinOf, finish, DARK, GLOSS } from './skin.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { trimMaterial } from './car.js';

/** Black and white, with the word on the doors. */
export const POLICE_LIVERY = { name: 'Police', c: ['#15171f', '#f1efe8', '#2456c8'], pat: 4, num: 'POLICE', plate: 'LL 999' };
/** Which cars they drive: a tourer, a heavy, another tourer and a fast one. Heavies block the road. */
export const PATROL_CARS = [1, 3, 1, 2], BLOCK_CAR = 3;

const red = new THREE.Color(), blue = new THREE.Color(); let lamp, lens, bar, wash, washMat;
const block = (w, h, d, x, y, z, r = 0.012) => skinOf(new RoundedBoxGeometry(w, h, d, 1, r).translate(x, y, z));
/** Bolt a light bar to the roof, and lay its glow on the road. Everything is shared between cars. */
export function addBeacon(view) {
  // A low tray on two feet with a speaker in the middle, and a lens over a row of bulbs on each side.
  bar ||= finish([[block(1.16, 0.035, 0.29, 0, 0.045, 0), GLOSS], [block(0.13, 0.085, 0.25, 0, 0.095, 0), DARK], ...[-1, 1].flatMap(s => [[block(0.05, 0.06, 0.2, s * 0.42, 0.01, 0), DARK], [block(0.03, 0.085, 0.27, s * 0.575, 0.095, 0), DARK]])], () => 1, () => () => 0);
  lens ||= [1, -1].map(s => new RoundedBoxGeometry(0.49, 0.075, 0.255, 1, 0.025).translate(s * 0.312, 0.10, 0));
  lamp ||= [red, blue].map(c => new THREE.ShaderMaterial({ uniforms: { c: { value: c } }, vertexShader: 'varying vec3 p; varying float e; void main(){ p = position; vec4 v = modelViewMatrix*vec4(position, 1.); e = abs(dot(normalize(normalMatrix*normal), normalize(v.xyz))); gl_Position = projectionMatrix*v; }',
    // Bright where a bulb sits behind the plastic, tinted plastic in between.
    fragmentShader: 'varying vec3 p; varying float e; uniform vec3 c; void main(){ float b = abs(fract(p.x*8.2) - .5)*2.; b = smoothstep(.95, .35, b)*smoothstep(.040, .015, abs(p.y - .10)); gl_FragColor = vec4(c*(.18 + .95*b)*(.45 + .55*e) + .02, 1.); }' }));
  washMat ||= new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, premultipliedAlpha: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { r: { value: red }, b: { value: blue } },
    vertexShader: 'varying vec2 v; void main(){ v = uv*2. - 1.; gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }', fragmentShader: 'varying vec2 v; uniform vec3 r, b; void main(){ float d = max(0., 1. - length(v)); gl_FragColor = vec4(mix(b, r, smoothstep(-.25, .25, v.x))*d*d*.05, 0.); }' });
  wash ||= new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
  const s = view.spec, g = new THREE.Group(); g.position.set(0, s.roofY + 0.025, (s.rf + s.rr) / 2); for (const [geo, mat] of [[bar, trimMaterial()], [lens[0], lamp[0]], [lens[1], lamp[1]]]) g.add(new THREE.Mesh(geo, mat));
  view.shell.add(g); view.beacon = g; view.wash = new THREE.Mesh(wash, washMat); view.add(view.wash); return view;
}
/** Red, red, blue, blue. `calm` holds both lit at half strength for people who asked for less motion. */
export function flashBeacons(time, calm) {
  const u = time * 1.9 % 1, on = (a, b) => calm ? 0.45 : u > a && u < b && (u - a) % 0.17 < 0.11 ? 1 : 0.05, r = on(0, 0.5), b = on(0.5, 1); red.setRGB(16 * r, 0.7 * r, 0.5 * r); blue.setRGB(0.6 * b, 2.6 * b, 19 * b);
}
