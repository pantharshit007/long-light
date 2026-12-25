import * as THREE from 'three';
import { U } from './atmos.js';
import { clamp, damp } from './util.js';

/* The one light that matters on a road with no moon and no lamps. The beam is shaped like a real one: a flat, wide pool that
   puts most of its light far down the road, with a soft edge just above the horizon. It throws real shadows. Boost turns it
   up to full beam, and a badly hurt car is down to one lamp until it is repaired. Everything here is for show, but on
   this road what you can see is the race. */
const DIP = { reach: 118, power: 1 }, FULL = { reach: 190, power: 1.75 }, HALF = Math.tan(0.6); // the light's half angle
const HIGH = 2.2; // it hangs this many times higher than real lamps, or the road would be lit at too flat an angle to show
/** Below this much health one headlight is dead. car.js darkens the same lamp on the car itself. */
export const ONE_LAMP = 62;

/** What the lenses throw forward. `lamps` says how strong the left and the right one is. */
function pattern(lamps) {
  const S = 256, d = new Uint8Array(S * S * 4), bell = (x, w) => Math.exp(-x * x / (w * w));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const h = ((x + 0.5) / S * 2 - 1) * HALF, v = ((y + 0.5) / S * 2 - 1) * HALF; let s = 0;
    lamps.forEach((k, i) => {
      if (!k) return; const c = h - (i ? 0.055 : -0.055), below = Math.max(0.004, -v), far = 1 / (1 + (below / (0.046 * HIGH)) ** 1.12); // less light where the road is closer
      s += k * (v < 0 ? far : bell(v, 0.022) * 0.72 + bell(v, 0.16) * 0.28) * (bell(c, 0.15) * 0.72 + bell(c, 0.4) * 0.28);
    });
    const a = (y * S + x) * 4, e = 255 * clamp(s / 1.9); d[a] = e; d[a + 1] = e * 0.965; d[a + 2] = e * 0.87; d[a + 3] = 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Two faint cones of lit mist in front of a car, for the machines that do not get the real thing. */
let coneGeo, coneMat;
export function beams(spec) {
  if (!coneGeo) {
    coneGeo = new THREE.ConeGeometry(3.4, 26, 20, 6, true).rotateX(-Math.PI / 2).translate(0, 0, 13);
    coneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      vertexShader: 'varying float h, f; void main(){ h = position.z/26.; vec4 w = modelMatrix*vec4(position, 1.); vec3 n = normalize(mat3(modelMatrix)*normal); vec3 e = cameraPosition - w.xyz; f = abs(dot(n, normalize(e)))*smoothstep(1., 7., length(e)); gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: 'varying float h, f; void main(){ gl_FragColor = vec4(vec3(1., .9, .72)*pow(max(1. - h, 0.), 2.2)*smoothstep(0., .03, h)*f*f*.085, 0.); }' });
  }
  const g = new THREE.Group(); for (const s of [-1, 1]) { const m = new THREE.Mesh(coneGeo, coneMat); m.position.set(s * spec.hw * 0.66, 0.62, spec.L / 2 - 0.15); m.rotation.set(0.035, s * 0.02, 0); g.add(m); } return g;
}

const P = new THREE.Vector3(), T = new THREE.Vector3();
export class Headlights {
  constructor(group, quality) {
    const l = this.light = new THREE.SpotLight('#ffffff', 0, DIP.reach, 0.6, 0.35, 1); this.both = pattern([1, 1]); this.left = pattern([1, 0]); this.right = pattern([0, 1]);
    l.map = this.both; l.castShadow = true; l.shadow.camera.near = 0.6; l.shadow.bias = -0.0007; l.shadow.normalBias = 0.05; group.add(l, l.target);
    this.spill = new THREE.PointLight('#ffe9c8', 0, 21, 1.1); group.add(this.spill); // what the lamps scatter around the car itself
    this.shade(quality);
    this.k = 0; this.power = 1; this.reach = DIP.reach; this.flick = 0; this.lift = 0; this.out = false;
  }
  shade(q) { const s = this.light.shadow, size = q.fog ? 2048 : 1024; if (s.map && s.mapSize.x !== size) { s.dispose(); s.map = null; } s.mapSize.setScalar(size); s.radius = 1.6; }
  /** Put the light on the car in front of the camera. `steady` leaves out the flicker. */
  update(view, car, dt, time, steady) {
    const l = this.light, full = car.boosting ? 1 : 0; this.k = damp(this.k, full, full ? 11 : 3, dt); if (this.car !== car) { this.car = car; this.was = car.health; this.flick = 0; }
    if (car.health < this.was - 2) this.flick = 0.75; this.was = car.health; this.flick = Math.max(0, this.flick - dt);
    const out = this.out = car.health < ONE_LAMP, dead = view.deadSide, dying = car.health < 25; l.map = out ? (dead > 0 ? this.right : this.left) : this.both; // +x is the car's left
    let on = car.repair ? 0.12 : 1; if (!steady && (this.flick > 0 || dying)) { const n = Math.sin(time * 71) + Math.sin(time * 43 + 1) + Math.sin(time * 13.7 + 2); on *= n > (this.flick > 0 ? 0.35 : 1.7) ? 0.25 : 1; }
    const reach = (DIP.reach + (FULL.reach - DIP.reach) * this.k) * (out ? 0.72 : 1), power = (DIP.power + (FULL.power - DIP.power) * this.k) * (out ? 0.8 : 1) * on;
    this.reach = damp(this.reach, reach, 9, dt); this.power = damp(this.power, power, 38, dt); l.distance = this.reach * 1.25; l.intensity = 1750 * this.power; this.spill.intensity = 4 * this.power;
    view.localToWorld(l.position.set(out ? (dead > 0 ? -1 : 1) * car.spec.hw * 0.6 : 0, 0.98 * HIGH, car.spec.L / 2 + 0.05)); view.localToWorld(l.target.position.set(out ? (dead > 0 ? -1 : 1) * 1.7 : 0, 0.98 * HIGH - 0.3 + this.k * 0.45, car.spec.L / 2 + 30)); view.localToWorld(this.spill.position.set(0, 2.6, car.spec.L / 2 + 1.5)); l.updateMatrixWorld(); l.target.updateMatrixWorld();
    P.setFromMatrixPosition(l.matrixWorld); T.setFromMatrixPosition(l.target.matrixWorld).sub(P).normalize(); U.uBeamP.value.set(P.x, P.y, P.z, this.power * (out ? 0.7 : 1)); U.uBeamD.value.set(T.x, T.y, T.z, this.reach);
  }
  dispose() { for (const t of [this.both, this.left, this.right]) t.dispose(); }
}
/** Nothing is lit by a beam on any other road. */
export const lightsOff = () => { U.uBeamP.value.set(0, 0, 0, 0); U.uBeamD.value.set(0, 0, 1, 1); };
