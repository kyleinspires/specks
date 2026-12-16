// Small still pictures of a dish, for My Collection and the welcome back message.

// data: { x, y, sp, n, W, H }  colors: [[r,g,b], ...] 0..1
export function drawThumb(data, colors, size = 160) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#04090f';
  ctx.fillRect(0, 0, size, size);
  const n = data.n ?? data.x.length;
  // Show a square from the middle of the dish.
  const side = Math.min(data.W, data.H);
  const ox = (data.W - side) / 2, oy = (data.H - side) / 2;
  const k = size / side;
  const dot = Math.max(1.4, size / 110);
  ctx.globalCompositeOperation = 'lighter';
  const styles = colors.map((cl) => `rgb(${(cl[0] * 255) | 0},${(cl[1] * 255) | 0},${(cl[2] * 255) | 0})`);
  for (const [r, a] of [[dot * 3.2, 0.09], [dot, 0.85]]) {
    ctx.globalAlpha = a;
    for (let s = 0; s < colors.length; s++) {
      ctx.fillStyle = styles[s];
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        if (data.sp[i] !== s) continue;
        const px = (data.x[i] - ox) * k, py = (data.y[i] - oy) * k;
        if (px < -r || py < -r || px > size + r || py > size + r) continue;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

export function thumbDataUrl(data, colors, size = 160) {
  return drawThumb(data, colors, size).toDataURL('image/jpeg', 0.8);
}
