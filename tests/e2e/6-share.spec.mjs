// Check 7: Share gives a link, a QR code, and a clip (or a picture).
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

test('share: link, QR code, and clip', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  const code = await page.evaluate(() => window.__specks.code);
  await page.click('#btn-share');
  await expect(page.locator('#sheet-share')).toBeVisible();
  await expect(page.locator('#share-link')).toHaveValue(new RegExp('#d=' + code.replace(/[-]/g, '\\-') + '$'));
  const qr = page.locator('#qr canvas');
  await expect(qr).toBeVisible();
  const dark = await qr.evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let k = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] < 60) k++;
    return k / (d.length / 4);
  });
  expect(dark).toBeGreaterThan(0.2);
  expect(dark).toBeLessThan(0.7);
  expect(await page.locator('#qr').getAttribute('data-link')).toContain('#d=' + code);
  await page.click('#btn-clip');
  await expect(page.locator('#clip-result')).toBeVisible({ timeout: 20000 });
  const clip = await page.evaluate(() => window.__specks.lastClip);
  console.log('clip', JSON.stringify(clip));
  expect(['video', 'image']).toContain(clip.kind);
  expect(clip.size).toBeGreaterThan(5000);
  const media = page.locator('#clip-preview video, #clip-preview img');
  await expect(media).toHaveCount(1);
  expect(errors).toEqual([]);
});
