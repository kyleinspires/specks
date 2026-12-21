// Makes the app icons and the 1200x630 link preview image from a real dish.
// Needs the local server running: node tools/serve.mjs 8080
// Usage: node tools/make-images.mjs [dishCode or "best"] [preview]
// Add "preview" to remake only the link preview and keep the icons.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const { FOUNDERS } = await import(pathToFileURL(join(process.cwd(), 'app/js/founders.js')).href);
const { CONFIG } = await import(pathToFileURL(join(process.cwd(), 'app/config.js')).href);
const code = process.argv[2] && process.argv[2] !== 'best' ? process.argv[2] : FOUNDERS[0].code;
const previewOnly = process.argv[3] === 'preview';
const browser = await chromium.launch({ args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
const HIDE = '#bar,#top,#hint,#toast{display:none!important}';

async function dishPage(w, h, zoomSteps, waitMs) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => localStorage.setItem('specks.visited', 'true'));
  const page = await ctx.newPage();
  await page.goto(`http://localhost:8080/#d=${code}`);
  await page.addStyleTag({ content: HIDE });
  await page.waitForTimeout(waitMs);
  if (zoomSteps) {
    await page.mouse.move(w / 2, h / 2);
    for (let i = 0; i < zoomSteps; i++) await page.mouse.wheel(0, -150);
  }
  await page.waitForTimeout(1500);
  return page;
}

// Link preview
{
  const page = await dishPage(1200, 630, 2, 9000);
  await page.evaluate(({ name, tagline }) => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:56px 64px;background:linear-gradient(transparent 45%, rgba(2,5,9,0.85));color:#eef8fa;font-family:Georgia,serif';
    d.innerHTML = `<div style="font-style:italic;font-size:104px;line-height:1">${name}</div><div style="font-family:system-ui,Segoe UI,sans-serif;font-size:36px;color:#bfe3ea;margin-top:14px">${tagline}</div>`;
    document.body.appendChild(d);
  }, { name: CONFIG.APP_NAME, tagline: CONFIG.TAGLINE });
  await page.screenshot({ path: 'app/img/og-image.jpg', type: 'jpeg', quality: 88 });
  await page.context().close();
}

// Icons
if (!previewOnly) {
  const page = await dishPage(512, 512, 0, 6000);
  // Wait until a creature drifts into the middle, then zoom in on it.
  await page.waitForFunction(() => {
    const s = window.__specks, a = s.sample(s.count);
    const W = Math.sqrt(1.2), c = W / 2;
    let near = 0;
    for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - c, a[i + 1] - c) < 0.045) near++;
    return near > 45;
  }, null, { timeout: 60000, polling: 50 });
  const spot = await page.evaluate(() => {
    const s = window.__specks, a = s.sample(s.count);
    const W = Math.sqrt(1.2), c = W / 2;
    let sx = 0, sy = 0, k = 0;
    for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - c, a[i + 1] - c) < 0.07) { sx += a[i]; sy += a[i + 1]; k++; }
    return { x: (sx / k / W) * 512, y: (sy / k / W) * 512 };
  });
  await page.mouse.move(spot.x, spot.y);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -150);
  await page.waitForTimeout(250);
  await page.screenshot({ path: 'app/img/icon-maskable-512.png' });
  await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;background:radial-gradient(circle at 50% 50%, transparent 0 222px, rgba(160,235,240,0.55) 224px 229px, #03070c 231px)';
    document.body.appendChild(d);
  });
  const png = await page.screenshot();
  writeFileSync('app/img/icon-512.png', png);
  for (const size of [192, 180]) {
    const data = await page.evaluate(async ({ b64, size }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, size, size);
      return c.toDataURL('image/png').split(',')[1];
    }, { b64: png.toString('base64'), size });
    writeFileSync(`app/img/icon-${size}.png`, Buffer.from(data, 'base64'));
  }
  await page.context().close();
}
await browser.close();
console.log('made pictures in app/img');
