// Screenshot many dishes at once to judge them by eye.
// node tools/contact.mjs <codes.json or "founders"> [seconds] [outDir]
import { chromium } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const arg = process.argv[2] || 'founders';
const secs = +(process.argv[3] || 6);
const outDir = process.argv[4] || 'test-shots/contact';
mkdirSync(outDir, { recursive: true });
let codes;
if (arg === 'founders') codes = (await import(pathToFileURL(join(process.cwd(), 'app/js/founders.js')).href)).FOUNDERS.map((f) => f.code);
else codes = JSON.parse(readFileSync(arg, 'utf8'));
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1 });
await ctx.addInitScript(() => { try { localStorage.setItem('specks.visited', 'true'); } catch {} });
const look = async (code, i) => {
  const page = await ctx.newPage();
  await page.goto(`http://localhost:8080/#d=${code}`);
  await page.addStyleTag({ content: '#bar,#top,#hint{display:none!important}' });
  await page.waitForTimeout(secs * 1000);
  await page.screenshot({ path: `${outDir}/${String(i).padStart(2, '0')}.png` });
  const info = await page.evaluate(() => [window.__specks.name, window.__specks.note, Math.round(window.__specks.fps)]);
  await page.close();
  return `${i}: ${info.join(' | ')}`;
};
// A few at a time, so every dish gets a fair share of the computer.
for (let i = 0; i < codes.length; i += 6) {
  for (const line of await Promise.all(codes.slice(i, i + 6).map((c, k) => look(c, i + k)))) console.log(line);
}
await browser.close();
