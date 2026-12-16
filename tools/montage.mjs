// Combine contact screenshots into one image: node tools/montage.mjs <dir> <count> <out.png>
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
const [dir, n, out] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: 4 * 244, height: 400 } });
await page.goto('file:///' + resolve('tools/montage.html').replace(/\\/g, '/') + `?n=${n}&dir=${encodeURIComponent('file:///' + resolve(dir).replace(/\\/g, '/'))}`);
await page.waitForTimeout(800);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
