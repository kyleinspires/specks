// Check 6: Save, reopen, delete. Home dish message after a time gap.
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

async function longPress(page, selector, ms = 800) {
  const box = await page.locator(selector).boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

test('save, reopen, and delete', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.goto('./');
  await ready(page);
  const first = await page.evaluate(() => ({ name: window.__specks.name, code: window.__specks.code }));
  await page.click('#btn-save');
  await expect(page.locator('#toast')).toContainText('Saved');
  await page.click('#btn-new');
  await page.waitForFunction((c) => window.__specks.code !== c, first.code, { timeout: 15000 });
  await page.click('#btn-collection');
  await expect(page.locator('#sheet-collection')).toBeVisible();
  const card = page.locator('#col-grid .card').first();
  await expect(card).toContainText(first.name);
  await expect(card.locator('img')).toHaveAttribute('src', /^data:image\/jpeg/);
  // Reopen
  await card.locator('.open').click();
  await expect(page.locator('#sheet-collection')).toBeHidden();
  await page.waitForFunction((c) => window.__specks.code === c, first.code);
  // Long-press to delete
  await page.click('#btn-collection');
  await longPress(page, '#col-grid .card .open');
  await expect(page.locator('#sheet-options')).toBeVisible();
  await page.click('#opt-delete');
  await expect(page.locator('#col-grid .card')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('specks.collection')).length)).toBe(0);
  expect(errors).toEqual([]);
});

test('home dish evolves while away', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.evaluate(() => localStorage.clear());
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(500);
  const start = await page.evaluate(() => window.__specks.code);
  await page.click('#btn-save');
  await page.locator('#toast button').click();
  await expect(page.locator('#toast')).toContainText('home dish');
  const home = await page.evaluate(() => JSON.parse(localStorage.getItem('specks.home')));
  expect(home.code).toBe(start);
  // Pretend three days have passed.
  await page.evaluate(() => {
    const h = JSON.parse(localStorage.getItem('specks.home'));
    const gap = 3 * 24 * 3600 * 1000;
    h.setAt -= gap;
    h.seenAt -= gap;
    localStorage.setItem('specks.home', JSON.stringify(h));
  });
  await page.goto('about:blank');
  await page.goto('./');
  await ready(page);
  await expect(page.locator('#sheet-away')).toBeVisible({ timeout: 8000 });
  await expect(page.locator('#away-text')).toHaveText(/Your dish evolved for 3 days\. Generation 216\./);
  await expect(page.locator('#away-before')).toHaveAttribute('src', /^data:image/);
  const now = await page.evaluate(() => ({ code: window.__specks.code, home: window.__specks.isHome }));
  expect(now.code).not.toBe(start);
  expect(now.home).toBe(true);
  await page.click('#sheet-away .close-btn');
  await expect(page.locator('#sheet-away')).toBeHidden();
  expect(errors).toEqual([]);
});
