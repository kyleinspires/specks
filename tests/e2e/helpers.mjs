export function watchErrors(page) {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

export async function ready(page) {
  await page.waitForFunction(() => window.__specks && window.__specks.steps > 5, null, { timeout: 15000 });
}

// Average distance specks moved between two moments (world units).
export async function movement(page, ms = 400) {
  const a = await page.evaluate(() => window.__specks.sample(200));
  await page.waitForTimeout(ms);
  const b = await page.evaluate(() => window.__specks.sample(200));
  let moved = 0;
  for (let i = 0; i < a.length; i++) moved += Math.abs(a[i] - b[i]);
  return moved / a.length;
}

// Share of the screen that is lit up by specks.
export async function litShare(page) {
  const buf = await page.screenshot();
  return await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let lit = 0;
    for (let i = 0; i < d.length; i += 16) if (d[i] + d[i + 1] + d[i + 2] > 120) lit++;
    return lit / (d.length / 16);
  }, buf.toString('base64'));
}

export async function freshStart(page, url = './') {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
}
