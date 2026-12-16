// Check 4: a shared link opens the same species.
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

test('shared link shows the same species name', async ({ page, context }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  await page.click('#btn-new');
  await page.waitForTimeout(1500);
  const { link, name, code } = await page.evaluate(() => ({ link: window.__specks.shareLink(), name: window.__specks.name, code: window.__specks.code }));
  expect(link).toContain('#d=' + code);
  const local = new URL(link);
  const target = new URL(page.url());
  target.hash = local.hash; // open on whichever server we are testing
  const other = await context.newPage();
  await other.goto(target.toString());
  await ready(other);
  await other.waitForTimeout(400);
  expect(await other.evaluate(() => window.__specks.name)).toBe(name);
  expect(await other.textContent('#name')).toBe(name);
  expect(await other.evaluate(() => window.__specks.code)).toBe(code);
  expect(errors).toEqual([]);
});

test('a broken link still opens a living dish', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./#d=not-a-real-dish');
  await ready(page);
  expect(await page.evaluate(() => window.__specks.count)).toBeGreaterThan(500);
  expect(errors).toEqual([]);
});
