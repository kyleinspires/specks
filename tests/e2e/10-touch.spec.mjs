// Touch does things you can see, and Mutate changes creatures you can see.
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

const near = (page, at, r) => page.evaluate(([x, y, r]) => {
  const s = window.__specks, p = s.sample(s.count);
  let k = 0;
  for (let i = 0; i < p.length; i += 2) { const q = s.toScreen(p[i], p[i + 1]); if (Math.hypot(q.x - x, q.y - y) < r) k++; }
  return k;
}, [at.x, at.y, r]);

// The emptiest spot in the middle of the screen, clear of creatures.
const quiet = (page) => page.evaluate(() => {
  const s = window.__specks, p = s.sample(s.count);
  let best = null;
  for (let x = 90; x < innerWidth - 90; x += 30) for (let y = 220; y < innerHeight - 200; y += 30) {
    let d = 1e9;
    for (const b of s.bodies()) { const q = s.toScreen(b.x, b.y); d = Math.min(d, Math.hypot(q.x - x, q.y - y)); }
    if (!best || d > best.d) best = { x, y, d };
  }
  return best;
});

test('a tap bursts out food', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(600);
  const at = await quiet(page);
  const before = await near(page, at, 70);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(150);
  await page.screenshot({ path: `test-shots/look-tap-${test.info().project.name}.png` });
  const after = await near(page, at, 70);
  console.log('specks near the tap', before, 'to', after);
  expect(after - before).toBeGreaterThan(50);
  expect(errors).toEqual([]);
});

test('a creature can be picked up and carried', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(600);
  const start = await page.evaluate(() => {
    const s = window.__specks;
    return s.bodies().map((b) => ({ num: b.num, ...s.toScreen(b.x, b.y) })).filter((b) => b.x > 120 && b.x < innerWidth - 120 && b.y > 230 && b.y < innerHeight - 330)[0];
  });
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let k = 1; k <= 20; k++) { await page.mouse.move(start.x + k * 2, start.y + k * 7); await page.waitForTimeout(25); }
  await page.waitForTimeout(400);
  const held = await page.evaluate(() => { const s = window.__specks; return s.bodies().filter((b) => b.glow > 0.5).map((b) => s.toScreen(b.x, b.y)); });
  await page.mouse.up();
  const gap = Math.min(...held.map((h) => Math.hypot(h.x - start.x - 40, h.y - start.y - 140)));
  console.log('held creature ends', Math.round(gap), 'px from the finger');
  expect(gap).toBeLessThan(45);
});

test('press and hold clears a space', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(600);
  const at = await quiet(page);
  await page.mouse.click(at.x, at.y); // put plenty of specks there first
  await page.waitForTimeout(700);
  const before = await near(page, at, 70);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  const after = await near(page, at, 70);
  await page.mouse.up();
  console.log('specks near a hold', before, 'to', after);
  expect(after).toBeLessThan(before * 0.25);
});

test('every Mutate visibly changes creatures and says how', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(600);
  for (let k = 0; k < 5; k++) {
    const old = await page.evaluate(() => ({ code: window.__specks.code, bodies: window.__specks.bodies() }));
    await page.click('#btn-mutate');
    await page.waitForFunction((c) => window.__specks.code !== c, old.code, { timeout: 15000 });
    const now = await page.evaluate(() => window.__specks.bodies());
    const lit = now.filter((b) => b.glow > 0.5).length;
    const was = new Map(old.bodies.map((b) => [b.num, b.N]));
    const resized = now.filter((b) => was.has(b.num) && was.get(b.num) !== b.N).length;
    console.log(await page.textContent('#toast'), `| ${lit} of ${now.length} creatures changed, ${resized} changed size`);
    expect(lit).toBeGreaterThanOrEqual(Math.max(2, now.length * 0.15));
    await expect(page.locator('#toast')).toHaveText(/ (became|grew|shrank|got|changed) /);
    await page.waitForTimeout(700);
  }
  expect(errors).toEqual([]);
});

test('Mutate brings creatures into a classic dish', async ({ page }) => {
  await page.goto('./#d=AQVGSA330kEXS0YO2ChRYSEW11cSJxthxjwh5L_0nuUucGJw8R2DOj7R-gAAug');
  await ready(page);
  await page.waitForTimeout(600);
  await page.click('#btn-mutate');
  await page.waitForFunction(() => window.__specks.life && window.__specks.life.alive > 3, null, { timeout: 15000 });
  expect(await page.textContent('#name')).toContain('Vitrovora');
});
