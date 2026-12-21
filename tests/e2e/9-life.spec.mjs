// Creatures: they live, eat, breed, and evolve. Old links still open the old kind of dish.
import { test, expect } from '@playwright/test';
import { ready, watchErrors } from './helpers.mjs';

test('creatures live, eat, and are counted on screen', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(12000);
  const life = await page.evaluate(() => window.__specks.life);
  console.log(JSON.stringify(life));
  expect(life.alive).toBeGreaterThan(8);
  expect(life.kinds).toBeGreaterThanOrEqual(3);
  expect(life.eaten).toBeGreaterThan(20);
  await expect(page.locator('#life')).toHaveText(/^\d+ alive, \d+ species, gen \d+$/);
  await page.click('#btn-lab');
  expect(await page.locator('#lab-life li').count()).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

test('old links open a classic dish with no creatures', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./#d=AQVGSA330kEXS0YO2ChRYSEW11cSJxthxjwh5L_0nuUucGJw8R2DOj7R-gAAug');
  await ready(page);
  await expect(page.locator('#name')).toHaveText('Vitrovora undulata');
  expect(await page.evaluate(() => window.__specks.life)).toBeNull();
  await expect(page.locator('#life')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a new species evolves, is announced, and travels in the link', async ({ page, context }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  const before = await page.evaluate(() => window.__specks.code);
  let after = before;
  // Up to ten minutes of dish time, ten seconds at a time.
  for (let k = 0; k < 60 && after === before; k++) {
    await page.evaluate(() => window.__specks.fastForward(10));
    await page.waitForTimeout(1100);
    after = await page.evaluate(() => window.__specks.code);
  }
  expect(after).not.toBe(before);
  await expect(page.locator('#toast')).toContainText('A new species has evolved');
  const { link, name } = await page.evaluate(() => ({ link: window.__specks.shareLink(), name: window.__specks.name }));
  console.log(await page.textContent('#toast'), JSON.stringify(await page.evaluate(() => window.__specks.life)));
  expect(link).toContain(after);
  const other = await context.newPage();
  await other.goto('./' + new URL(link).hash);
  await ready(other);
  expect(await other.evaluate(() => window.__specks.name)).toBe(name);
  expect(errors).toEqual([]);
});
