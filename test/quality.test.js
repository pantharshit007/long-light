import test from 'node:test';
import assert from 'node:assert/strict';
import { Pacer, Scaler, tierFor } from '../src/quality.js';

function frames(scaler, tier, fps, count) {
  for (let i = 0; i < count; i++) scaler.frame(1 / fps, tier);
  return scaler.scale;
}

test('mobile High keeps more detail than Auto without desktop depth and mirror passes', () => {
  const high = tierFor('high', true, 8), auto = tierFor('auto', true, 8);
  assert.ok(high.cap > auto.cap && high.ratio > auto.ratio && high.shadow > auto.shadow);
  for (const tier of [auto, high]) assert.equal(tier.ao + tier.fog + tier.mirror, 0);
  const desktop = tierFor('high', false, 8);
  assert.ok(desktop.ao && desktop.fog && desktop.mirror);
});

test('every tier draws the world at well under half the pixels of the picture', () => {
  for (const touch of [false, true]) for (const setting of ['auto', 'high', 'low']) {
    const { render, floor } = tierFor(setting, touch, 8);
    assert.ok(render ** 2 < 0.5 && render * floor > 0.4);
  }
});

test('fast screens draw an even share of their refreshes, near 60 a second', () => {
  for (const [hz, want] of [[30, 30], [60, 60], [75, 75], [90, 90], [120, 60], [144, 72], [240, 60]]) {
    const pacer = new Pacer(); let drawn = 0;
    for (let i = 0; i < hz * 3; i++) { const due = pacer.due(i * 1000 / hz); if (i >= hz) drawn += due; }
    assert.equal(drawn / 2, want, `${hz} Hz`);
  }
  const all = new Pacer(0); let drawn = 0; for (let i = 0; i < 240; i++) drawn += all.due(i * 1000 / 120);
  assert.equal(drawn, 240);
});

test('a hot graphics chip loses resolution until it is inside its budget, then gets it back', () => {
  const tier = tierFor('high', false, 8), scaler = new Scaler(), run = (cost, n) => { for (let i = 0; i < n; i++) scaler.frame(1 / 60, tier, cost * scaler.scale ** 2); return scaler.scale; };
  assert.equal(run(6, 400), 1);
  const cut = run(12, 400); assert.ok(cut < 1 && cut > tier.floor && 12 * cut ** 2 <= tier.budget);
  assert.equal(run(30, 800), tier.floor); assert.ok(scaler.stuck);
  assert.equal(run(5, 1200), 1); assert.ok(!scaler.stuck);
});

test('phones respond within eight frames at 10 fps and recover when load clears', () => {
  for (const setting of ['auto', 'high', 'low']) {
    const tier = tierFor(setting, true, 8), scaler = new Scaler();
    assert.ok(frames(scaler, tier, 10, 8) <= 0.71);
    assert.equal(frames(scaler, tier, 10, 40), tier.floor);
    assert.equal(frames(scaler, tier, 60, 1200), 1);
  }
});

test('a single stall or a locked 30 fps does not leave mobile graphics blurry', () => {
  for (const setting of ['high', 'auto']) {
    const tier = tierFor(setting, true, 8), scaler = new Scaler();
    scaler.frame(0.24, tier);
    assert.equal(frames(scaler, tier, 60, 19), 1);
    scaler.reset();
    assert.equal(frames(scaler, tier, 30, 200), 1);
    assert.ok(frames(scaler, tier, 10, 16) < 1);
  }
});
