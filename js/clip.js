// Records a short video of the dish with its name and the site address in a corner.
// Falls back to a still picture where the browser cannot record video.

const TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function canRecordVideo() {
  if (typeof MediaRecorder === 'undefined') return false;
  if (!HTMLCanvasElement.prototype.captureStream) return false;
  return TYPES.some((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
}

export class Clip {
  constructor() {
    this.canvas = null;
    this.active = false;
  }

  _setup(srcW, srcH, longSide) {
    const scale = longSide / Math.max(srcW, srcH);
    const w = Math.round((srcW * scale) / 2) * 2;
    const h = Math.round((srcH * scale) / 2) * 2;
    this.canvas = document.createElement('canvas');
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
  }

  // Draw one frame from the dish canvas. Call right after the dish is drawn.
  frame(src) {
    if (!this.active) return;
    const ctx = this.ctx, w = this.canvas.width, h = this.canvas.height;
    ctx.drawImage(src, 0, 0, w, h);
    this._overlay(ctx, w, h);
    this.frames++;
  }

  _overlay(ctx, w, h) {
    const u = Math.min(w, h) / 100;
    const pad = 4 * u;
    const grad = ctx.createLinearGradient(0, h - 22 * u, 0, h);
    grad.addColorStop(0, 'rgba(2,5,9,0)');
    grad.addColorStop(1, 'rgba(2,5,9,0.65)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - 22 * u, w, 22 * u);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(240,250,252,0.95)';
    ctx.font = `italic ${Math.round(5.2 * u)}px Georgia, 'Times New Roman', serif`;
    ctx.fillText(this.name, pad, h - pad - 4.6 * u);
    ctx.fillStyle = 'rgba(190,225,232,0.85)';
    ctx.font = `${Math.round(3.4 * u)}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    ctx.fillText(this.url, pad, h - pad);
  }

  // Returns { blob, kind: 'video' | 'image', ext, mime }
  async record({ source, seconds = 8, longSide = 1280, name, url, onProgress }) {
    this.name = name;
    this.url = url;
    this._setup(source.width, source.height, longSide);
    if (!canRecordVideo()) return this.still(source);
    const mime = TYPES.find((t) => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } });
    let stream, rec;
    try {
      stream = this.canvas.captureStream(30);
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: longSide >= 1280 ? 5_000_000 : 2_500_000 });
    } catch {
      return this.still(source);
    }
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    this.frames = 0;
    this.active = true;
    this.frame(source);
    const done = new Promise((resolve) => { rec.onstop = resolve; });
    rec.start(500);
    const t0 = performance.now();
    await new Promise((resolve) => {
      const tick = () => {
        const p = (performance.now() - t0) / (seconds * 1000);
        if (onProgress) onProgress(Math.min(1, p));
        if (p >= 1) resolve();
        else setTimeout(tick, 100);
      };
      tick();
    });
    this.active = false;
    rec.stop();
    await done;
    stream.getTracks().forEach((t) => t.stop());
    const type = (mime || 'video/webm').split(';')[0];
    const blob = new Blob(chunks, { type });
    if (!blob.size || this.frames < 5) return this.still(source);
    return { blob, kind: 'video', mime: type, ext: type === 'video/mp4' ? 'mp4' : 'webm' };
  }

  async still(source) {
    if (!this.canvas) this._setup(source.width, source.height, 1280);
    // Wait for a fresh frame so the dish canvas holds a picture.
    this.active = true;
    this.frames = 0;
    await new Promise((r) => {
      const check = () => (this.frames > 0 ? r() : requestAnimationFrame(check));
      requestAnimationFrame(check);
      setTimeout(r, 600);
    });
    this.active = false;
    const blob = await new Promise((r) => this.canvas.toBlob(r, 'image/png'));
    return { blob, kind: 'image', mime: 'image/png', ext: 'png' };
  }
}
