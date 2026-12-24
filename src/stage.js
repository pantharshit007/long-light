/** The game's picture area. Phones always get a landscape stage: when the screen itself is
    upright (rotation lock, or a browser that cannot lock the orientation), the stage is turned
    a quarter clockwise, so everything measures and reads it instead of the window. */
const body = document.body, root = document.documentElement;
const touch = matchMedia('(pointer: coarse)').matches;

export const stage = {
  touch, turned: false, w: innerWidth, h: innerHeight,
  canFill: touch && !!(document.fullscreenEnabled && root.requestFullscreen),
  measure() {
    // The LAN form stays upright because the on-screen keyboard follows the phone, not the stage.
    const typing = body.dataset.screen === 'lan' && !body.classList.contains('inRoom');
    // Not innerWidth: phones zoom out to fit content, so just after a rotation it can report the old width.
    const w = root.clientWidth, h = root.clientHeight;
    this.turned = touch && !typing && h > w;
    [this.w, this.h] = this.turned ? [h, w] : [w, h];
    body.classList.toggle('turned', this.turned);
    root.style.setProperty('--stage-w', this.w + 'px'); root.style.setProperty('--stage-h', this.h + 'px');
  },
  /** Screens differ in whether they turn. Everyone who cares about size listens for resize. */
  sync() { const was = this.turned; this.measure(); if (was !== this.turned) dispatchEvent(new Event('resize')); },
  /** Window coordinates to stage coordinates. */
  at(x, y) { return this.turned ? [y, this.h - x] : [x, y]; },
  /** Only works from a tap. Phones that allow neither step keep the turned stage. */
  async fill() {
    if (!this.canFill) return;
    try { if (!document.fullscreenElement) await root.requestFullscreen({ navigationUI: 'hide' }); await screen.orientation?.lock?.('landscape'); } catch { /* optional */ }
  },
  async unfill() { try { screen.orientation?.unlock?.(); if (document.fullscreenElement) await document.exitFullscreen(); } catch { /* optional */ } },
};
