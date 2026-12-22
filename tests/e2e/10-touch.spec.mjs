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

// The point of Mutate: the animals on screen change. They are not swapped for others.
test('every Mutate grows the same animals into a new shape, and says how', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(600);
  // Keep the very last frame before a change and the first one after it.
  await page.evaluate(() => {
    let before = null, code = window.__specks.code;
    window.__change = null;
    const look = () => {
      const now = window.__specks.bodies();
      if (window.__specks.code !== code) { code = window.__specks.code; window.__change = { before, after: now }; }
      before = now;
      requestAnimationFrame(look);
    };
    look();
  });
  for (let k = 0; k < 5; k++) {
    await page.evaluate(() => { window.__change = null; });
    await page.click('#btn-mutate');
    await page.waitForFunction(() => window.__change && window.__change.after.some((b) => b.growing), null, { timeout: 15000 });
    const { before, after: now } = await page.evaluate(() => window.__change);
    const was = new Map(before.map((b) => [b.num, b]));
    const same = now.filter((b) => was.has(b.num) && was.get(b.num).line === b.line && was.get(b.num).plan === b.plan);
    const growing = now.filter((b) => b.growing).length;
    // Nobody jumps: each one is still where it was a moment ago.
    const jumped = same.filter((b) => { const a = was.get(b.num), d = Math.hypot(a.x - b.x, a.y - b.y); return d > 0.06 && d < 0.8; }).length;
    console.log(await page.textContent('#toast'), `| ${same.length} of ${now.length} are the same animals, ${growing} growing, ${jumped} jumped`);
    expect(same.length).toBeGreaterThanOrEqual(now.length * 0.9);
    expect(growing).toBeGreaterThanOrEqual(now.length * 0.9);
    expect(jumped).toBe(0);
    await expect(page.locator('#toast')).toHaveText(/\w+ \w+/);
    // Growing takes a few seconds of dish time, which can run slow on a busy computer.
    await page.waitForFunction(() => !window.__specks.bodies().some((b) => b.growing), null, { timeout: 30000 });
    const later = await page.evaluate(() => window.__specks.bodies());
    expect(later.length).toBeLessThanOrEqual(now.length + 5); // no burst of newcomers
  }
  expect(errors).toEqual([]);
});

test('Mutate on an original dish shifts its rules and moves nothing in', async ({ page }) => {
  await page.goto('./#d=AQVGSA330kEXS0YO2ChRYSEW11cSJxthxjwh5L_0nuUucGJw8R2DOj7R-gAAug');
  await ready(page);
  await page.waitForTimeout(600);
  const code = await page.evaluate(() => window.__specks.code);
  await page.click('#btn-mutate');
  await page.waitForFunction((c) => window.__specks.code !== c, code, { timeout: 15000 });
  expect(await page.evaluate(() => window.__specks.life)).toBeNull();
  expect(await page.textContent('#name')).toContain('Vitrovora');
});

test('New gives different kinds of life, with wild specks in every dish', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  const plans = new Set();
  let pure = 0, mixed = 0;
  for (let k = 0; k < 10; k++) {
    const old = await page.evaluate(() => window.__specks.code);
    await page.click('#btn-new');
    await page.waitForFunction((c) => window.__specks.code !== c, old, { timeout: 20000 });
    const d = await page.evaluate(() => ({ life: !!window.__specks.life, wild: window.__specks.wilds, n: window.__specks.count, plans: window.__specks.bodies().map((b) => b.plan) }));
    if (!d.life) { pure++; continue; }
    mixed++;
    expect(d.wild).toBeGreaterThan(d.n * 0.15);
    d.plans.forEach((p) => plans.add(p));
  }
  console.log(`${mixed} mixed, ${pure} purely wild, ${plans.size} of 8 body plans seen`);
  expect(plans.size).toBeGreaterThanOrEqual(6);
  expect(errors).toEqual([]);
});
