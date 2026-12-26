// State shared by the LAN host and renderer. Values stay numeric during interpolation.
export const motion = 'x y z v dir yaw progress pitch roll tumble stuntRoll spin steer slip squat draft boost slick'.split(' ');
export const state = 'route level lit health repair shield surge drifting driftDistance driftTime wheelspin offroad grounded air wrong scrape hit done tossed'.split(' ');
export function snapshot(c) {
  const data = {};
  for (const k of motion) data[k] = Math.round(c[k] * 10000) / 10000;
  for (const k of state) data[k] = c[k];
  data.brake = c.input.brake;
  data.throttle = c.input.throttle;
  data.events = c.events.splice(0);
  return data;
}
