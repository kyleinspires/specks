// Section 6: every button has a text label, targets are large.
import { test, expect } from '@playwright/test';
import { ready } from './helpers.mjs';

test('buttons have labels and big touch targets', async ({ page }) => {
  await page.goto('./');
  await ready(page);
  const problems = await page.evaluate(() => {
    const out = [];
    for (const b of document.querySelectorAll('button, a')) {
      const r = b.getBoundingClientRect();
      if (!r.width) continue; // hidden
      const label = (b.getAttribute('aria-label') || b.textContent || '').trim();
      if (!label) out.push('no label: ' + b.outerHTML.slice(0, 80));
      if (r.width < 44 || r.height < 44) out.push(`small: ${label} ${r.width}x${r.height}`);
    }
    return out;
  });
  expect(problems).toEqual([]);
});
