// Zoom in and out with the wheel and with two fingers.
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

const zoom = (page) => page.evaluate(() => window.__specks.zoom);
const wheel = async (page, at, dy, times) => {
  // A real "wheel" event, sent the same way in every browser (phone WebKit has no wheel).
  for (let k = 0; k < times; k++) {
    await page.evaluate(([x, y, d]) => document.elementFromPoint(x, y).dispatchEvent(new WheelEvent('wheel', { deltaY: d, clientX: x, clientY: y, bubbles: true, cancelable: true })), [at.x, at.y, dy]);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(700);
};
// Two fingers, moving from one gap to another around a middle point.
const pinch = (page, mid, from, to) => page.evaluate(async ([m, a, b]) => {
  const el = document.getElementById('dish');
  const send = (type, id, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: m.y, bubbles: true, cancelable: true }));
  send('pointerdown', 11, m.x - a / 2); send('pointerdown', 12, m.x + a / 2);
  for (let k = 1; k <= 12; k++) {
    const d = a + ((b - a) * k) / 12;
    send('pointermove', 11, m.x - d / 2); send('pointermove', 12, m.x + d / 2);
    await new Promise((r) => setTimeout(r, 16));
  }
  send('pointerup', 11, m.x - b / 2); send('pointerup', 12, m.x + b / 2);
}, [mid, from, to]);

test('mouse wheel zooms in and out around the pointer', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  expect(await zoom(page)).toBe(1);
  const at = { x: 120, y: 400 };
  const spot = await page.evaluate((p) => window.__specks.toWorld(p.x, p.y), at);
  await wheel(page, at, -100, 5);
  expect(await zoom(page)).toBeGreaterThan(2);
  const back = await page.evaluate((w) => window.__specks.toScreen(w.x, w.y), spot);
  expect(Math.hypot(back.x - at.x, back.y - at.y)).toBeLessThan(2);
  await page.screenshot({ path: `test-shots/look-zoom-in-${test.info().project.name}.png` });
  await wheel(page, at, 100, 14);
  expect(await zoom(page)).toBeCloseTo(2 / 3, 2);
  // Zoomed all the way out, every creature is on the screen.
  const off = await page.evaluate(() => window.__specks.bodies().filter((b) => { const q = window.__specks.toScreen(b.x, b.y); return q.x < -2 || q.y < -2 || q.x > innerWidth + 2 || q.y > innerHeight + 2; }).length);
  expect(off).toBe(0);
  await page.screenshot({ path: `test-shots/look-zoom-out-${test.info().project.name}.png` });
  expect(errors).toEqual([]);
});

test('pinching zooms in and out', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  const mid = { x: 200, y: 420 };
  await pinch(page, mid, 80, 240);
  expect(await zoom(page)).toBeCloseTo(3, 1);
  await pinch(page, mid, 280, 40);
  expect(await zoom(page)).toBeCloseTo(2 / 3, 2);
  expect(errors).toEqual([]);
});

test('classic dishes keep their old size', async ({ page }) => {
  await page.goto('./#d=AQVGSA330kEXS0YO2ChRYSEW11cSJxthxjwh5L_0nuUucGJw8R2DOj7R-gAAug');
  await ready(page);
  expect(await page.evaluate(() => window.__specks.count)).toBeLessThanOrEqual(3000);
  await wheel(page, { x: 200, y: 400 }, 100, 5);
  expect(await zoom(page)).toBe(1);
});
