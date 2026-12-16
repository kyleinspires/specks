// Check 1 and 2: loads with no errors, specks moving within two seconds, screenshots.
import { test, expect } from '@playwright/test';
import { watchErrors, movement, litShare } from './helpers.mjs';

test('loads clean and is alive within two seconds', async ({ page }, info) => {
  const errors = watchErrors(page);
  const t0 = Date.now();
  await page.goto('./', { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__specks && window.__specks.steps > 10, null, { timeout: 5000, polling: 16 });
  // Milliseconds from the moment the page started loading (the page's own clock).
  const aliveAt = await page.evaluate(() => performance.now());
  console.log(`${info.project.name}: specks moving ${Math.round(aliveAt)} ms after the page started loading`);
  expect(aliveAt).toBeLessThan(2000);
  expect(await movement(page, 250)).toBeGreaterThan(0.001);
  expect(await litShare(page)).toBeGreaterThan(0.004);
  const shots = [[1, 1000], [5, 5000], [20, 20000]];
  for (const [s, at] of shots) {
    const wait = at - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    await page.screenshot({ path: `test-shots/${info.project.name}-${s}s.png` });
  }
  expect(await movement(page)).toBeGreaterThan(0.001);
  const r = await page.evaluate(() => ({ renderer: window.__specks.renderer, name: window.__specks.name, note: window.__specks.note }));
  console.log(info.project.name, JSON.stringify(r));
  expect(r.name).toMatch(/^[A-Z][a-z]+ [a-z]+$/);
  expect(r.note.length).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});
