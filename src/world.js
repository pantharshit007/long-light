import { routeView } from './route-view.js';
import { trailView } from './trail-view.js';
import * as THREE from 'three';
import { Track } from './track.js';
import { Terrain } from './terrain.js';
import { Aurora } from './aurora.js';
import { Sky } from './sky.js';
import { U, makeSky, makeWater, setCourseLight, envScene } from './atmos.js';
import { LOOK, buildRoad } from './road.js';
import { buildFlora } from './flora.js';
import { buildLandmarks } from './landmarks.js';
import { makeWeather, Skids } from './fx.js';
import { Hazards } from './hazards.js';
import { HazardView } from './hazard-view.js';
import { Pickups } from './pickups.js';
import { reflective, REFLECTS } from './mirror.js';
import { Headlights, lightsOff } from './headlights.js';
import { reflectors } from './reflectors.js';
import { GroundPaint } from './ground.js';
import { farShadow, noFarShadow, sunShadow } from './shadows.js';

const breathe = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => setTimeout(r, 0); c.port2.postMessage(0); });
export async function buildWorld(renderer, course, quality, tell = () => {}) {
  const w = { course, group: new THREE.Group() }, g = w.group, solid = []; const say = async (p, m) => { tell(p, m); await breathe(); };
  const visual = course.base ? { ...course, id: course.base, own: course.id } : course;
  await say(0.05, 'Setting the sun'); setCourseLight(visual);
  await say(0.12, 'Surveying the road'); const track = w.track = new Track(course);
  await say(0.22, 'Raising the hills'); const terrain = w.terrain = new Terrain(visual, track); w.mirrored = []; await say(0.45, 'Shading the valleys'); const land = terrain.meshes(quality.mobile); g.add(land); w.mirrored.push(land); const paint = new GroundPaint(renderer, visual, terrain, terrain.farMap, quality.mobile);
  await say(0.58, 'Laying the road'); g.add(w.road = buildRoad(visual, track, terrain)); w.mirrored.push(...w.road.children.filter(o => o.material !== w.road.userData.roadMat));
  if (track.routes.length) { const v = routeView(track, terrain, LOOK[visual.id]); solid.push(v); g.add(v); w.mirrored.push(v); }
  if (track.trails.length) { const v = trailView(visual, track); solid.push(v); g.add(v); w.mirrored.push(v); }
  terrain.clear = w.road.userData.crowd.userData.clear; await say(0.7, 'Opening the villages'); const lm = buildLandmarks(visual, track, terrain); solid.push(lm.group); g.add(lm.group); w.mirrored.push(lm.group);
  await say(0.84, 'Planting trees'); const flora = w.flora = await buildFlora(visual, track, terrain, quality, renderer); g.add(flora); w.mirrored.push(...flora.children.filter(o => !o.userData.grass)); // after the buildings, which keep some ground clear
  if (course.water != null) g.add(makeWater(course.water, terrain.heightTex, U.uBakeP.value));
  w.hazards = new Hazards(track);
  w.hazardView = new HazardView(w.hazards);
  g.add(w.hazardView.group); w.mirrored.push(w.hazardView.group);
  w.pickups = new Pickups(course, track); g.add(w.pickups.group); w.mirrored.push(...w.pickups.group.children); g.add(makeSky()); g.add(w.weather = makeWeather(course.weather.type, Math.round(course.weather.count * (quality.weather)))); w.skids = new Skids(course.id === 'night' ? '#5b7690' : '#120f10'); g.add(w.skids.mesh);
  const sun = w.sun = new THREE.DirectionalLight(course.sun.color, course.sun.power); const near = sunShadow(sun, U.uSunDir.value); g.add(sun, sun.target);
  g.add(w.hemi = new THREE.HemisphereLight(course.hemi[0], course.hemi[1], course.hemi[2]));
  /* With no moon the headlights are the main light, so they get the shadows instead. */
  lightsOff(); if (course.dark) { sun.castShadow = false; w.beam = new Headlights(g, quality); const m = reflectors(track, terrain); g.add(m); w.mirrored.push(m); } w.caster = w.beam ? w.beam.light : sun;
  if (course.lamps) { w.lamp = new THREE.PointLight('#ffa95a', 0, 26, 1.6); w.head = new THREE.SpotLight('#ffe6bf', 170, 95, 0.46, 0.75, 1.5); w.head.castShadow = false; g.add(w.lamp, w.head, w.head.target); }
  await say(0.88, 'Drawing the clouds'); const sky = w.sky = new Sky(renderer, visual, quality); await sky.first(breathe);
  await say(0.92, 'Polishing the cars'); const aurora = U.uAurora.value ? new Aurora(renderer) : null, pm = new THREE.PMREMGenerator(renderer), es = envScene(course.hemi[1]); w.env = pm.fromScene(es, 0.01, 0.1, 100); pm.dispose(); es.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
  w.shade = q => { w.beam?.shade(q); sky.run(!q.still); near.size(q.shadow, q.span, q.soft); w.span = q.span; }; w.shade(quality); // also runs when the Picture setting changes
  await say(0.95, 'Drawing the shadows'); noFarShadow(); const plants = course.dark ? [] : flora.userData.casters(), still = course.dark ? null : farShadow(renderer, [w.road, ...solid, ...plants], track, U.uSunDir.value, quality.mobile ? 2048 : 4096); for (const m of plants) m.dispose();
  U.uWet.value = course.day?.sky === 'rain' ? 1 : 0; U.uThaw.value = 1; U.uMist.value = (course.mist ?? { dawn: 0.0055, noon: 0.002, dusk: 0.0036, night: 0.004 }[visual.id]) * ({ rain: 1.4, frost: 1.4, sand: 2.2 }[course.day?.sky] || 1);
  // What the water and wet roads can mirror. The road, grass and sky are left out.
  g.children.forEach(o => { if (o.isLight) o.layers.enable(REFLECTS); }); for (const o of w.mirrored) reflective(o);
  let was = -1;
  w.update = (time, focus, camVel, camera) => {
    if (camera) { flora.userData.update(camera); w.road.userData.detail(camera); w.road.userData.crowd.userData.update(camera, quality.mobile); }
    sky.update(time); if (time !== was) aurora?.update(); /* not while paused */ was = time; lm.update(time, camera); w.weather.userData.cv.copy(camVel); near.follow(focus);
  };
  w.dispose = () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) for (const x of Array.isArray(m) ? m : [m]) { for (const k of ['map', 'emissiveMap']) x[k]?.dispose?.(); x.dispose(); } if (o.isInstancedMesh) o.dispose(); if (o.isLight) o.dispose?.(); }); flora.userData.dispose(); w.road.userData.info.dispose(); terrain.bakeTex.dispose(); terrain.heightTex.dispose(); terrain.farMap.tex.dispose(); paint.dispose(); if (still) { still.depthTexture.dispose(); still.dispose(); } noFarShadow(); w.env.dispose(); sky.dispose(); aurora?.dispose(); w.beam?.dispose(); };
  return w;
}
