// Check 3: frame rate holds with 4x CPU slowdown (Chromium only: WebKit has no CPU slowdown control).
import { test, expect } from '@playwright/test';
import { ready } from './helpers.mjs';

test('frame rate with 4x CPU slowdown', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'CPU slowdown is a Chromium feature');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.goto('./');
  await ready(page);
  await page.waitForTimeout(6000);
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await page.waitForTimeout(1000);
    samples.push(await page.evaluate(() => ({ fps: Math.round(window.__specks.fps * 10) / 10, count: window.__specks.count, dpr: window.__specks.dpr })));
  }
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  const fps = samples.reduce((a, s) => a + s.fps, 0) / samples.length;
  const minCount = Math.min(...samples.map((s) => s.count));
  console.log(`4x slowdown: ${fps.toFixed(1)} fps, ${minCount} specks, GPU: ${gpu}`, JSON.stringify(samples));
  expect(fps).toBeGreaterThanOrEqual(45);
  expect(minCount).toBeGreaterThanOrEqual(2500);
});
