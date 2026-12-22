// Watch one press of Mutate: pictures before, during, and after, side by side.
// node tools/mutate-film.mjs <code or "first"> <out.png> [presses]
import { chromium } from '@playwright/test';
const [code = 'first', out = 'test-shots/look-mutate.png', presses = 1] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto('http://localhost:8080/' + (code === 'first' ? '' : '#d=' + code));
await page.addStyleTag({ content: '#top,#hint{display:none!important}#bar{opacity:0}' });
await page.waitForTimeout(2500);
const shots = [await page.screenshot()];
const before = await page.evaluate(() => __specks.bodies());
for (let k = 0; k < +presses; k++) {
  await page.click('#btn-mutate');
  console.log(await page.textContent('#toast'));
  if (k === +presses - 1) for (const ms of [900, 1500, 2600]) { await page.waitForTimeout(ms); shots.push(await page.screenshot()); }
  else await page.waitForTimeout(4200);
}
const after = await page.evaluate(() => __specks.bodies());
const was = new Map(before.map((b) => [b.num, b]));
const same = after.filter((b) => was.has(b.num) && was.get(b.num).plan === b.plan && was.get(b.num).line === b.line);
console.log(`${before.length} before, ${after.length} after, ${same.length} are the same animals. Sizes: ${same.slice(0, 12).map((b) => `${was.get(b.num).count}>${b.count}/${b.N}`).join(' ')}`, errors);
const sheet = await browser.newPage({ viewport: { width: 480 * shots.length, height: 640 } });
await sheet.setContent(`<body style="margin:0;display:flex">${shots.map((s) => `<img src="data:image/png;base64,${s.toString('base64')}">`).join('')}`);
await sheet.screenshot({ path: out });
await browser.close();
