import { routeView } from './route-view.js';
import * as THREE from 'three';
import { Track } from './track.js';
import { Terrain } from './terrain.js';
import { U, makeSky, makeWater, setCourseLight, envScene } from './atmos.js';
import { buildRoad } from './road.js';
import { buildFlora, buildLandmarks } from './flora.js';
import { makeWeather, Skids } from './fx.js';
import { Hazards } from './hazards.js';
import { HazardView } from './hazard-view.js';
import { Pickups } from './pickups.js';

const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, 0); c.port2.postMessage(0); });
export async function buildWorld(renderer, course, quality, tell = () => {}) {
  const w = { course, group: new THREE.Group() }, g = w.group; const say = async (p, m) => { tell(p, m); await breathe(); };
  const visual = course.base ? { ...course, id: course.base } : course;
  await say(0.05, 'Setting the sun'); setCourseLight(visual);
  await say(0.12, 'Surveying the road'); const track = w.track = new Track(course);
  await say(0.22, 'Raising the hills'); const terrain = w.terrain = new Terrain(visual, track); await say(0.45, 'Shading the valleys'); g.add(terrain.meshes());
  await say(0.58, 'Laying the road'); g.add(w.road = buildRoad(visual, track, terrain));
  if (track.routes.length) g.add(routeView(track, terrain));
  await say(0.7, 'Planting trees'); g.add(buildFlora(visual, track, terrain, quality));
  await say(0.84, 'Opening the villages'); const lm = buildLandmarks(visual, track, terrain); g.add(lm.group);
  if (course.water != null) g.add(makeWater(course.water, terrain.heightTex, U.uBakeP.value));
  w.hazards = new Hazards(track);
  w.hazardView = new HazardView(w.hazards);
  g.add(w.hazardView.group);
  w.pickups = new Pickups(course, track); g.add(w.pickups.group); g.add(makeSky()); g.add(w.weather = makeWeather(course.weather.type, Math.round(course.weather.count * (quality === 'low' ? 0.5 : 1)))); w.skids = new Skids(course.id === 'night' ? '#5b7690' : '#120f10'); g.add(w.skids.mesh);
  const sun = w.sun = new THREE.DirectionalLight(course.sun.color, course.sun.power); sun.castShadow = true; const sh = sun.shadow; sh.mapSize.setScalar(quality === 'low' ? 1024 : 2048); w.span = quality === 'low' ? 60 : 85; Object.assign(sh.camera, { left: -w.span, right: w.span, top: w.span, bottom: -w.span, near: 1, far: 420 }); sh.bias = -0.0006; sh.normalBias = 0.06; sh.radius = 2.2; g.add(sun, sun.target);
  g.add(new THREE.HemisphereLight(course.hemi[0], course.hemi[1], course.hemi[2]));
  if (course.lamps) { w.lamp = new THREE.PointLight('#ffa95a', 0, 26, 1.6); w.head = new THREE.SpotLight('#ffe6bf', 170, 95, 0.46, 0.75, 1.5); w.head.castShadow = false; g.add(w.lamp, w.head, w.head.target); }
  await say(0.92, 'Polishing the cars'); const pm = new THREE.PMREMGenerator(renderer), es = envScene(course.hemi[1]); w.env = pm.fromScene(es, 0.01, 0.1, 100); pm.dispose(); es.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  const texel = 2 * w.span / sh.mapSize.x, R = new THREE.Vector3(), Up = new THREE.Vector3(), c = new THREE.Vector3(), D = U.uSunDir.value; R.crossVectors(new THREE.Vector3(0, 1, 0), D).normalize(); Up.crossVectors(D, R);
  w.update = (time, focus, camVel) => { // snap the shadow frustum to whole texels so edges do not crawl
    lm.update(time); w.weather.userData.cv.copy(camVel); const a = Math.round(focus.dot(R) / texel) * texel, b = Math.round(focus.dot(Up) / texel) * texel, d = focus.dot(D); c.copy(R).multiplyScalar(a).addScaledVector(Up, b).addScaledVector(D, d); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(D, 200);
  };
  w.dispose = () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) { for (const k of ['map', 'emissiveMap']) x[k]?.dispose?.(); x.dispose(); } if (o.isInstancedMesh) o.dispose(); if (o.isLight) o.dispose?.(); }); terrain.bakeTex.dispose(); terrain.heightTex.dispose(); w.env.dispose(); };
  return w;
}
