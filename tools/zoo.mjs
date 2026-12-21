// Look at living dishes: random creatures, or DNA from a file, in the real app.
// node tools/zoo.mjs <outPrefix> [dishes] [seconds] [seed] [size: phone|wide]
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const imp = (p) => import(pathToFileURL(join(process.cwd(), 'app/js', p)).href);
const [out = 'test-shots/look-zoo', n = 4, secs = 5, seed = 1, size = 'wide'] = process.argv.slice(2);
const { livingGenes, encodeGenes } = await imp('genes.js');
const { mulberry32 } = await imp('rng.js');
const rng = mulberry32(+seed);
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(size === 'wide' ? { viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 } : { viewport: { width: 412, height: 860 }, deviceScaleFactor: 2 });
const errors = [];
for (let k = 0; k < +n; k++) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('http://localhost:8080/#d=' + encodeGenes(livingGenes(rng)));
  await page.waitForTimeout(+secs * 1000);
  await page.screenshot({ path: `${out}-${k}.png` });
  console.log(k, JSON.stringify(await page.evaluate(() => ({ name: __specks.name, note: __specks.note, fps: Math.round(__specks.fps), life: __specks.life }))));
  await page.close();
}
console.log('errors', errors);
await browser.close();
