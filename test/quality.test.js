import test from 'node:test';
import assert from 'node:assert/strict';
import { Scaler, samplesFor, tierFor } from '../src/quality.js';

function frames(scaler, tier, fps, count) {
  for (let i = 0; i < count; i++) scaler.frame(1 / fps, tier);
  return scaler.scale;
}

test('mobile High keeps more detail than Auto without desktop depth and mirror passes', () => {
  const high = tierFor('high', true, 8), auto = tierFor('auto', true, 8);
  assert.ok(high.cap > auto.cap && high.ratio > auto.ratio && high.shadow > auto.shadow);
  for (const tier of [auto, high]) {
    assert.equal(tier.ao + tier.fog + tier.mirror, 0);
    assert.ok(samplesFor(tier, 1) > 0);
    assert.equal(samplesFor(tier, tier.floor), 0);
  }
  const desktop = tierFor('high', false, 8);
  assert.ok(desktop.ao && desktop.fog && desktop.mirror);
  assert.equal(samplesFor(desktop, 1), 4);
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
