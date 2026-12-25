import { clamp, mod, rng } from './util.js';

/* Boost canisters. Blue ones come in rows of three beside the racing line and top the bar up a little;
   gold ones stand alone near the edge of the road and fill it. Blue respawns quickly for the chasing pack. */
export const SMALL = 0.12, BACK = 14;
export const PICKUP_RADIUS = 2; // Outer edge of the glowing road marker, in metres.

/** Where the canisters stand: [{ f, lat, big }], the same every time for a given road and day. */
export function layPickups(t, seed = 1) {
  const r = rng(seed * 31 + 7), n = Math.round(t.length / 440), out = [], phase = 0.6 + (t.course.phase || 0); let side = r() < 0.5 ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const big = i % 4 === 2; let best = 0, score = 1e9; // slide each stop to the straightest bit of road nearby
    for (let o = -30; o <= 30; o += 3) { const c = Math.round((i + phase) * t.N / n) + o; let k = 0; for (let j = -8; j <= 22; j += 3) k = Math.max(k, Math.abs(t.k[mod(c + j, t.N)])); if (k + Math.abs(o) * 1e-5 < score) { score = k + Math.abs(o) * 1e-5; best = c; } }
    // Keep the landing gap and its gold approach markings clear of canisters. Classic keeps its original layout.
    if (!t.course.phase) { if (t.routes.some(r => !r.trail && Math.abs((mod(best, t.N) + 8 - r.start) * t.ds) < 80)) best -= Math.round(110 / t.ds); }
    else while (t.routes.some(r => { if (r.trail) return false; const d = (mod(best - r.start + t.N / 2, t.N) - t.N / 2) * t.ds; return d > -75 - 16 * t.ds && d < 75; })) best -= Math.round(12 / t.ds);
    if (big) { const l = t.line[mod(best, t.N)]; out.push({ f: mod(best, t.N), lat: (l > 0 ? -1 : 1) * (t.W - 1.3), big }); }
    else { for (let j = 0; j < 3; j++) { const f = mod(best + j * 8, t.N); out.push({ f, lat: clamp(t.line[f] + side * 2.7, -t.W + 1.4, t.W - 1.4), big }); } side = -side; }
  }
  for (const road of t.routes) {
    const f = Math.round(road.start + (road.end - road.start) * 0.6);
    if (road.trail) { // the long way round pays: a full bar in the middle and three on the way back
      out.push({ f: Math.round(road.start + (road.end - road.start) * 0.42), lat: 0, big: true, route: road.id }); for (let j = -1; j <= 1; j++) out.push({ f: Math.round(road.start + (road.end - road.start) * 0.68) + j * 6, lat: 0, big: false, route: road.id });
      continue;
    }
    for (let j = -1; j <= 1; j++) out.push({ f: f + j * 9, lat: 0, big: false, route: road.id });
  }
  return out;
}

export function createPickups(track, seed) {
  return layPickups(track, seed).map((p, id) => {
    const road = p.route ? track.routes[p.route - 1] : track;
    const q = road.pos(p.f, p.lat, {});
    return { route: 0, ...p, id, x: q.px, y: q.py, z: q.pz, gone: 0, s: 1, spin: p.f };
  });
}

// Run after each physics substep. Resolve close calls by contact, independent of grid order.
export function collectPickups(list, cars, onTake) {
  for (const p of list) {
    if (p.gone > 0) continue;
    let winner, best = Infinity;
    for (const c of cars) {
      if (c.route !== (p.route || 0) || c.ghosted || c.done != null || c.boost >= 1) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      if (dx * dx + dz * dz > 25 || Math.abs(c.y - p.y) > (p.big ? 3.2 : 2.55)) continue;
      // Test the ring against the actual oriented car, including a sliding nose or tail.
      const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw);
      const side = Math.max(0, Math.abs(dx * cos - dz * sin) - c.spec.hw);
      const end = Math.max(0, Math.abs(dx * sin + dz * cos) - c.spec.L / 2);
      const score = side * side + end * end;
      if (score > PICKUP_RADIUS ** 2) continue;
      if (score < best) { winner = c; best = score; }
    }
    if (!winner) continue;
    p.gone = p.big ? BACK : 1.5;
    winner.boost = p.big ? 1 : Math.min(1, winner.boost + SMALL);
    onTake(winner, p);
  }
}
