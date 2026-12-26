import { clamp, damp } from './util.js';

// Limit how far the chase rig can trail the car vertically. At a shortcut's
// far end the road drops seven metres before the car touches down.
export function chaseHeight(previous, car, dt) {
  if (previous == null) return car.y;
  const y = damp(previous, car.y, car.grounded ? 14 : 5, dt);
  return clamp(y, car.y - 0.65, car.y + 0.3);
}

// A level dashboard needs the local body and wheels to share its reference
// frame. Keep the physical stunt angle intact for other views and players.
export function bodyRoll(c, dashboard) {
  return c.roll * 0.9 + (dashboard && !c.repair ? 0 : c.stuntRoll) + (c.tumble || 0);
}

// Mount above the windscreen and follow the bonnet's pitch during jumps.
export function dashboardView(c, back, position, target) {
  const forward = (c.spec.rf + c.spec.cowl) / 2;
  const a = back ? c.yaw + Math.PI : c.yaw + c.slip * 0.5;
  const height = c.spec.roofY + 0.12 - forward * c.pitch - c.squat;
  position.set(c.x + Math.sin(c.yaw) * forward, c.y + height, c.z + Math.cos(c.yaw) * forward);
  target.set(position.x + Math.sin(a) * 20, position.y - 0.8 - (back ? -1 : 1) * c.pitch * 20, position.z + Math.cos(a) * 20);
}
