import { clamp, lerp, smooth, wrapPi } from './util.js';
import { stage } from './stage.js';

const MAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'boost', KeyQ: 'back' };
const LOCK = 80 * Math.PI / 180; // wheel angle for full steering

export class Input {
  constructor() {
    this.k = {}; this.pad = null; this.touch = { steer: 0, boost: false, brake: false }; this.isTouch = stage.touch; this.on = {}; this.prev = {};
    this.boostKeys = new Set();
    this.presses = 0;
    addEventListener('keydown', e => {
      if (e.target.matches?.('input[type=text]') && e.code !== 'Escape') return;
      if (e.target.matches?.('input[type=range]') && /Arrow(Left|Right)/.test(e.code)) return;
      const action = MAP[e.code];
      if (action === 'boost') {
        if (this.playing && !e.repeat && !this.boostKeys.size && !this.touch.boost) this.presses++;
        this.boostKeys.add(e.code);
      } else if (action) this.k[action] = true;
      if (this.playing && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
      if (!e.repeat || !this.playing) this.on.key?.(e);
    });
    addEventListener('keyup', e => {
      this.boostKeys.delete(e.code);
      const a = MAP[e.code]; if (a) this.k[a] = false;
    });
    addEventListener('blur', () => {
      this.k = {}; this.boostKeys.clear(); this.presses = 0;
      this.touch.boost = this.touch.brake = false; this.endSteer?.();
      document.querySelectorAll('#touch .on').forEach(b => b.classList.remove('on'));
      this.on.blur?.();
    });
  }
  bindTouch(root) {
    const T = this.touch, pad = root.querySelector('[data-t=steer]'), base = pad.firstElementChild, wheel = base.firstElementChild;
    let id = null, cx = 0, cy = 0, R = 1, x = 0, y = 0, turn = 0;
    const end = e => { if (!e || e.pointerId === id) { id = null; T.steer = 0; wheel.style.transform = base.style.transform = ''; pad.classList.remove('on'); } }; this.endSteer = end;
    pad.addEventListener('pointerdown', e => {
      id = e.pointerId; [x, y] = stage.at(e.clientX, e.clientY); turn = 0; T.steer = 0;
      pad.classList.add('on'); base.style.transform = wheel.style.transform = '';
      const b = base.getBoundingClientRect(); [cx, cy] = stage.at(b.left + b.width / 2, b.top + b.height / 2); R = b.width / 2;
      // A thumb that lands beside the wheel pulls the rim under it, so there is no wrong place to grab.
      const d = Math.hypot(x - cx, y - cy);
      if (d > R) { const k = 1 - R * 0.8 / d, mx = (x - cx) * k, my = (y - cy) * k; cx += mx; cy += my; base.style.transform = `translate(${mx}px,${my}px)`; }
      try { pad.setPointerCapture(id); } catch { /* synthetic pointer */ } e.preventDefault();
    });
    pad.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      const [nx, ny] = stage.at(e.clientX, e.clientY);
      // On the rim the wheel turns with the thumb. Angles mean little at the hub, so there a sideways slide steers.
      const rim = smooth(0.2, 0.45, Math.min(Math.hypot(x - cx, y - cy), Math.hypot(nx - cx, ny - cy)) / R);
      const swing = wrapPi(Math.atan2(ny - cy, nx - cx) - Math.atan2(y - cy, x - cx));
      // Clamped as it goes, so turning back from full lock answers at once.
      turn = clamp(turn + lerp((nx - x) / (R * 0.7), swing, rim), -LOCK, LOCK); x = nx; y = ny;
      const u = turn / LOCK; T.steer = Math.round(Math.sign(u) * Math.pow(Math.abs(u), 1.2) * 100) / 100;
      wheel.style.transform = `rotate(${turn}rad)`;
    });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, end); // the HUD can hide under the thumb
    for (const k of ['boost', 'brake']) { const b = root.querySelector(`[data-t=${k}]`); const set = v => e => { if (k === 'boost' && v && !T[k] && !this.boostKeys.size) this.presses++; T[k] = v; b.classList.toggle('on', v); e.preventDefault(); }; b.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, set(false)); }
  }
  /** Merge keyboard, gamepad and touch into one set of controls. */
  read(out) {
    const k = this.k, T = this.touch; let steer = (k.right ? 1 : 0) - (k.left ? 1 : 0), thr = k.up ? 1 : 0, brk = k.down ? 1 : 0, drift = false, boost = this.boostKeys.size > 0 || T.boost, back = !!k.back;
    if (this.isTouch) { steer = steer || T.steer; if (!T.brake && !brk) thr = 1; if (T.brake) brk = 1; }
    const g = this.gamepad(); if (g) { const b = i => g.buttons[i]?.value || 0, x = g.axes[0] || 0, a = Math.abs(x) < 0.12 ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - 0.12) / 0.88, 1.4); if (Math.abs(a) > Math.abs(steer)) steer = a; if (b(14)) steer = -1; if (b(15)) steer = 1; thr = Math.max(thr, b(7), b(0) * (b(7) ? 0 : 1)); brk = Math.max(brk, b(6)); drift ||= b(5) > 0.5 || b(1) > 0.5; boost ||= b(2) > 0.5 || b(4) > 0.5; back ||= b(3) > 0.5; }
    drift ||= brk > 0.5; // one control brakes in a straight line and drifts with the wheel turned
    // Preserve quick taps even when the button is up before the next frame.
    out.boostPresses = Math.min(2, this.presses);
    this.presses = 0;
    out.steer = steer; out.direct = this.isTouch && steer === T.steer; out.throttle = thr; out.brake = brk; out.drift = drift; out.boost = boost; this.back = back; return out;
  }
  gamepad() { try { for (const g of navigator.getGamepads?.() || []) if (g?.connected && g.mapping === 'standard') return g; } catch { /* blocked inside some frames */ } return null; }
  /** Edge-triggered gamepad buttons for menus. */
  pollPad() { const g = this.gamepad(); if (!g) return; const s = { up: g.buttons[12]?.pressed || g.axes[1] < -0.6, down: g.buttons[13]?.pressed || g.axes[1] > 0.6, left: g.buttons[14]?.pressed || g.axes[0] < -0.6, right: g.buttons[15]?.pressed || g.axes[0] > 0.6, ok: g.buttons[0]?.pressed, no: g.buttons[1]?.pressed, start: g.buttons[9]?.pressed, view: g.buttons[8]?.pressed }; for (const k in s) if (s[k] && !this.prev[k]) this.on.pad?.(k); this.prev = s; }
  rumble(a, ms) { try { this.gamepad()?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: a, weakMagnitude: a * 0.6 }); } catch { /* optional */ } }
}
