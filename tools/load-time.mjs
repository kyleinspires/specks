// How long a first visit takes to come alive. node tools/load-time.mjs [url] [visits]
import { chromium, devices } from '@playwright/test';
const [url = 'https://kyleinspires.github.io/specks/', visits = 8] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (let i = 0; i < +visits; i++) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] }), page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__specks && window.__specks.steps > 10, null, { polling: 16 });
  const r = await page.evaluate(() => {
    const files = performance.getEntriesByType('resource').filter((e) => /\.(m?js|css)$/.test(e.name));
    return { alive: Math.round(performance.now()), page: Math.round(performance.getEntriesByType('navigation')[0].responseEnd), lastFile: Math.round(Math.max(...files.map((f) => f.responseEnd))), slowest: files.sort((a, b) => b.duration - a.duration).slice(0, 2).map((f) => `${f.name.split('/').pop()} ${Math.round(f.duration)}`).join(', ') };
  });
  console.log(JSON.stringify(r));
  await ctx.close();
}
await browser.close();
