// Quick look: node tools/shoot.mjs [url] [outPrefix] [browser]
import { chromium, webkit, devices } from '@playwright/test';
const url = process.argv[2] || 'http://localhost:8080/';
const prefix = process.argv[3] || 'test-shots/look';
const kind = process.argv[4] || 'chromium';
const browser = await (kind === 'webkit' ? webkit : chromium).launch();
const ctx = await browser.newContext({ ...devices['Pixel 7'], ...(kind === 'webkit' ? { isMobile: undefined } : {}) });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
for (const s of [1, 3, 6]) {
  await page.waitForTimeout(s === 1 ? 1000 : s === 3 ? 2000 : 3000);
  await page.screenshot({ path: `${prefix}-${s}s.png` });
}
const info = await page.evaluate(() => ({ fps: window.__specks?.fps, count: window.__specks?.count, name: window.__specks?.name, note: window.__specks?.note, r: window.__specks?.renderer, hf: window.__specks?.halfFloat }));
console.log(JSON.stringify(info), errors);
await browser.close();
