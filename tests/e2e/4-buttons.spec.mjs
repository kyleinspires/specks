// Check 5: Mutate gives a related but different dish. New never gives a frozen or empty dish.
import { test, expect } from '@playwright/test';
import { ready, movement, watchErrors } from './helpers.mjs';

test('Mutate makes a related but different dish', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(800);
  const before = await page.evaluate(() => ({ name: window.__specks.name, code: window.__specks.code }));
  await page.click('#btn-mutate');
  await page.waitForFunction((c) => window.__specks.code !== c, before.code, { timeout: 15000 });
  const after = await page.evaluate(() => ({ name: window.__specks.name, code: window.__specks.code }));
  expect(after.code).not.toBe(before.code);
  expect(after.name).not.toBe(before.name);
  expect(after.name.split(' ')[0]).toBe(before.name.split(' ')[0]); // same genus: related
  const rel = await page.evaluate(async ([a, b]) => {
    const { decodeGenes } = await import(window.__specks.base + 'genes.js');
    const p = decodeGenes(a), c = decodeGenes(b);
    let changed = 0;
    for (let i = 0; i < p.m.length; i++) if (p.m[i] !== c.m[i]) changed++;
    return { sameColors: p.h.join() === c.h.join(), sameCount: p.n === c.n, changed, total: p.m.length, gen: c.gen - p.gen };
  }, [before.code, after.code]);
  expect(rel.sameColors).toBe(true);
  expect(rel.sameCount).toBe(true);
  expect(rel.changed).toBeLessThanOrEqual(3);
  expect(rel.gen).toBe(1);
  expect(await movement(page)).toBeGreaterThan(0.001);
});

test('New never gives a frozen or empty dish in 50 tries', async ({ page }) => {
  test.setTimeout(400_000);
  const errors = watchErrors(page);
  await page.goto('./');
  await ready(page);
  const verdicts = {};
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const old = await page.evaluate(() => window.__specks.code);
    await page.click('#btn-new');
    await page.waitForFunction((c) => window.__specks.code !== c, old, { timeout: 20000 });
    const code = await page.evaluate(() => window.__specks.code);
    seen.add(code);
    // Independent check: run the dish's own hidden test and look at the live dish.
    const v = await page.evaluate(async (c) => {
      const { decodeGenes } = await import(window.__specks.base + 'genes.js');
      const { evaluate } = await import(window.__specks.base + 'analyze.js');
      const f = evaluate(decodeGenes(c));
      return { verdict: f.verdict, count: window.__specks.count };
    }, code);
    verdicts[v.verdict] = (verdicts[v.verdict] || 0) + 1;
    expect(v.count).toBeGreaterThan(500);
    expect(v.verdict, `try ${i + 1}`).toBe('alive');
    if (i % 10 === 0) expect(await movement(page, 300)).toBeGreaterThan(0.001);
  }
  console.log('New x50 verdicts', JSON.stringify(verdicts), 'distinct', seen.size);
  expect(seen.size).toBeGreaterThanOrEqual(45);
  expect(errors).toEqual([]);
});
