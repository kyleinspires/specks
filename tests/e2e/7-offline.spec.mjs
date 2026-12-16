// Check 8: works offline after one visit. First load under 1 MB.
import { test, expect } from '@playwright/test';
import { ready, movement } from './helpers.mjs';

test('first load is under 1 MB', async ({ page }) => {
  let bytes = 0;
  const files = [];
  page.on('response', async (res) => {
    try {
      const b = await res.body();
      bytes += b.length;
      files.push([new URL(res.url()).pathname, b.length]);
    } catch {}
  });
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(4000); // let the background helper and offline cache finish
  console.log(`first load: ${(bytes / 1024).toFixed(0)} KB in ${files.length} files`);
  expect(bytes).toBeLessThan(1024 * 1024);
});

test('loads offline after one visit', async ({ page, context, browserName }) => {
  await page.goto('./');
  await ready(page);
  const hasSW = await page.evaluate(() => 'serviceWorker' in navigator);
  test.skip(!hasSW, `${browserName} build has no service workers here`);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForTimeout(1500);
  await context.setOffline(true);
  await page.goto('about:blank');
  await page.goto('./');
  await ready(page);
  expect(await movement(page)).toBeGreaterThan(0.001);
  await page.goto('./about.html');
  await expect(page.locator('h1')).toBeVisible();
  await context.setOffline(false);
});
