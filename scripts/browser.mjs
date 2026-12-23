// End-to-end smoke test for both distributables. #test leaves the expensive GPU
// loop off, while the regular game tick and the host clock still run.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const errors = [];
const host = spawn(process.execPath, ['dist/long-light.cjs'], { env: { ...process.env, PORT: '0' } });
const wait = (page, expr) => page.waitForFunction(expr, null, { timeout: 150000 });
const click = (p, selector) => p.locator(selector).click();

async function open(url, width = 1080, height = 720) {
  const p = await browser.newPage({ viewport: { width, height } });
  p.on('pageerror', e => { errors.push(e); console.error(e); });
  await p.addInitScript(() => localStorage.setItem('longlight.settings', JSON.stringify({ quality: 'low', musicOn: false })));
  await p.goto(url + '#test');
  await wait(p, 'window.game && game.world && !game.loading && game.ui.screen !== "boot"');
  await p.evaluate(() => game.tick(1 / 60));
  return p;
}

try {
  let output = '';
  for await (const chunk of host.stdout) {
    output += chunk;
    if (output.includes('Press Ctrl+C')) break;
  }
  const base = output.match(/http:\/\/127\.0\.0\.1:\d+/)[0] + '/';
  const a = await open(base);
  await a.fill('#driver', 'Mira');
  await click(a, '#connect');
  await wait(a, 'game.lan.room');
  const code = await a.textContent('#code');
  const b = await open(base + '?room=' + code, 390, 844);
  await b.fill('#driver', 'Max');
  await click(b, '#connect');
  await wait(b, 'game.lan.room');
  await click(b, '#garage button:nth-child(3)');
  await click(b, '#ready');
  await wait(a, '!document.querySelector("#ready").disabled');
  await click(a, '#ready');
  const both = [a, b];
  await Promise.all(both.map(p => wait(p, 'game.lan.frame?.time > -3.65')));
  for (const p of both) await p.evaluate(() => {
    game.input.k.up = true;
    setInterval(() => game.tick(1 / 60), 16);
  });
  await wait(a, 'game.me.v > 10');
  await a.keyboard.down('Space');
  await wait(b, 'game.cars[0].level === 1');
  await a.keyboard.up('Space');
  await wait(b, 'game.cars[0].level === 0');
  await b.keyboard.press('Escape');
  await wait(b, 'game.ui.screen === "pause"');
  await b.keyboard.press('Escape');
  await wait(b, 'game.ui.screen === "none"');
  console.log('Drivers joined and shared a boost. Running a full lap…');
  await Promise.all(both.map(p => wait(p, 'game.ui.screen === "results"')));
  assert.deepEqual(await a.locator('#rTable tr').allTextContents(), await b.locator('#rTable tr').allTextContents());
  assert.doesNotMatch(await a.textContent('#rTable'), /DNF/);
  console.log('Finish', await a.locator('#rTable tr').allTextContents());
  for (const p of both) await click(p, '#rNext');
  await click(b, '#ready');
  await click(a, '#ready');
  await Promise.all(both.map(p => wait(p, 'game.lan.frame?.time < 0')));
  await click(b, '#pauseBtn');
  await click(b, '#pause [data-go=quit]');
  await wait(a, 'game.ui.screen === "results"');
  await Promise.all(both.map(p => p.close()));
  const s = await open(pathToFileURL('dist/index.html').href);
  assert.equal(await s.textContent('#tPlace'), 'Costa Lume');
  await click(s, '#title [data-go=settings]');
  await wait(s, 'game.ui.screen === "settings"');
  await s.keyboard.press('Escape');
  await wait(s, 'game.ui.screen === "title"');
  await click(s, '[data-go=lan]');
  const [dl] = await Promise.all([s.waitForEvent('download'), click(s, '#downloadHost')]);
  assert.ok((await readFile(await dl.path())).equals(await readFile('dist/long-light.cjs')));
  await click(s, '#lan .back');
  await click(s, '[data-go=race]');
  assert.match(await s.textContent('#cMode'), /Single race · 3 laps · [0-9.]+ km/);
  await click(s, '#course .go');
  await click(s, '#kSkill button:last-of-type');
  assert.equal(await s.textContent('#kSkill [aria-pressed=true]'), 'Expert');
  await click(s, '#car .go');
  const stats = await s.evaluate(() => {
    game.input.k.up = true;
    let pickups = 0, strongBoost = false;
    const collect = game.collect.bind(game);
    game.collect = (c, p) => { if (c.ai) pickups++; collect(c, p); };
    for (let i = 0; i < 1300; i++) {
      game.tick(1 / 60);
      strongBoost ||= game.cars.some(c => c.ai && c.level > 1);
    }
    return { pickups, strongBoost };
  });
  assert.ok(stats.pickups > 0 && stats.strongBoost);
  assert.equal(await s.textContent('#hCharge'), await s.evaluate(() => Math.round(game.me.boost * 100) + '%'));
  // Check the actual key handlers and the on-screen quarter markers.
  await s.evaluate(() => { game.me.boost = 0.5; game.me.v = 34; });
  await s.keyboard.down('Space');
  await s.evaluate(() => game.tick(1 / 60));
  assert.deepEqual(await s.evaluate(() => {
    const mark = document.querySelector('#hMark');
    return [game.me.level, mark.style.left, mark.style.width];
  }), [1, '0%', '25%']);
  await s.evaluate(() => { game.me.boost = 0.23; });
  await s.keyboard.up('Space');
  await s.evaluate(() => game.tick(1 / 60));
  assert.equal(await s.evaluate(() => game.me.level), 0);
  await s.keyboard.down('Space');
  await s.evaluate(() => game.tick(1 / 60));
  assert.equal(await s.evaluate(() => game.me.level), 2);
  await s.keyboard.up('Space');
  await s.evaluate(() => { game.tick(1 / 60); game.me.boost = 1; });
  await s.keyboard.press('Space');
  await s.keyboard.down('Space');
  await s.evaluate(() => game.tick(1 / 60));
  assert.equal(await s.evaluate(() => game.me.level), 4);
  await s.keyboard.up('Space');
  await s.evaluate(() => game.tick(1 / 60));
  assert.equal(await s.evaluate(() => game.me.level), 0);
  assert.equal(errors.length, 0);
  console.log('Rematch, disconnect, standalone download and AI passed.', stats);
} finally {
  host.kill();
  await browser.close();
}
