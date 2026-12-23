// A pass earns charge only if the cars ran side by side at speed, without contact.
// Track progress is unwrapped, so a pass across the timing line still counts.
export function cleanPasses(cars, dt) {
  for (const c of cars) {
    c.passLock = Math.max(0, (c.passLock || 0) - dt);
    if (c.hit > 0.15 || c.offroad) c.passLock = 1;
    if (c.lastDist != null && c.v > 28 && !c.passLock && c.done == null) {
      for (const o of cars) {
        if (o === c || o.done != null || o.v < 18 || c.v - o.v < 3 || o.lastDist == null) continue;
        if (c.lastDist >= o.lastDist || c.dist < o.dist || Math.abs(c.r.lat - o.r.lat) > 4.8 || Math.abs(c.y - o.y) > 1.5) continue;
        c.boost = Math.min(1, c.boost + 0.16);
        c.events.push(['pass', o.name]);
        c.passLock = 3;
        break;
      }
    }
  }
  for (const c of cars) c.lastDist = c.dist;
}

export function launch(c) {
  c.launch = 1.1;
  c.boost = Math.min(1, c.boost + 0.2);
  c.events.push(['launch']);
}
