// The simulation. Written from scratch for Specks.
//
// Each speck belongs to a species. Every species pulls on or pushes away every
// other species (the attraction grid) within its reach. All specks push away
// when they get very close, so they never pile onto one point. Friction slows
// everything down. The dish wraps around at the edges, like an old video game.
//
// Extras that make it feel more alive:
//   - a faint random jiggle (like heat), so nothing ever freezes solid
//   - a soft speed limit, so nothing explodes
//
// For speed, specks are sorted into a grid every step, so each one only looks
// at specks in nearby grid cells.

import { genesToParams } from './genes.js';
import { mulberry32 } from './rng.js';

export const WORLD_AREA = 2;          // the dish's area in world units
export const DENSITY = 1500;          // specks per unit of area (at full count)
export const MAX_PARTICLES = 12000;
const BETA = 0.3;                     // inside this share of the reach, specks push apart
const FORCE = 9;                      // overall strength of attraction
const JIGGLE = 0.06;                  // random jiggle strength
const MAX_SPEED = 1.6;                // world units per second

export function worldSizeForAspect(aspect, area = WORLD_AREA) {
  // aspect = width / height
  const H = Math.sqrt(area / aspect);
  return { W: H * aspect, H };
}

export class Sim {
  constructor({ width, height, count, genes, seed = 1 }) {
    this.W = width;
    this.H = height;
    this.n = 0;
    this.x = new Float32Array(MAX_PARTICLES);
    this.y = new Float32Array(MAX_PARTICLES);
    this.vx = new Float32Array(MAX_PARTICLES);
    this.vy = new Float32Array(MAX_PARTICLES);
    this.sp = new Uint8Array(MAX_PARTICLES);
    this.x2 = new Float32Array(MAX_PARTICLES);
    this.y2 = new Float32Array(MAX_PARTICLES);
    this.vx2 = new Float32Array(MAX_PARTICLES);
    this.vy2 = new Float32Array(MAX_PARTICLES);
    this.sp2 = new Uint8Array(MAX_PARTICLES);
    this.ax = new Float32Array(MAX_PARTICLES);
    this.ay = new Float32Array(MAX_PARTICLES);
    this.cellOf = new Int32Array(MAX_PARTICLES);
    this.noise = mulberry32(seed ^ 0xabcdef);
    this.time = 0;
    this.steps = 0;
    this.tool = { active: false, x: 0, y: 0, vx: 0, vy: 0, mode: 'pull', radius: 0.18 };
    this.speedScale = 1;
    this.setGenes(genes, { reseed: true, count });
  }

  // Apply genes. reseed=true scatters fresh specks from the genes' seed.
  setGenes(genes, { reseed = false, count = this.n } = {}) {
    const p = genesToParams(genes);
    const speciesChanged = !this.params || p.n !== this.params.n;
    this.genes = genes;
    this.params = p;
    this.S = p.n;
    this.A = p.A;
    this.R = p.R;
    this.invR = new Float32Array(p.n);
    for (let i = 0; i < p.n; i++) this.invR[i] = 1 / p.R[i];
    this.maxR = p.maxR;
    this.maxR2 = p.maxR * p.maxR;
    this._setupGrid();
    if (reseed) {
      this.n = Math.min(count, MAX_PARTICLES);
      const rng = mulberry32(genes.seed);
      for (let i = 0; i < this.n; i++) {
        this.x[i] = rng() * this.W;
        this.y[i] = rng() * this.H;
        this.vx[i] = 0;
        this.vy[i] = 0;
        this.sp[i] = i % this.S;
      }
      this.time = 0;
      this.steps = 0;
    } else if (speciesChanged) {
      const rng = mulberry32(genes.seed ^ 0x1234);
      for (let i = 0; i < this.n; i++) {
        if (this.sp[i] >= this.S || rng() < 1 / this.S) this.sp[i] = Math.floor(rng() * this.S);
      }
    }
  }

  _setupGrid() {
    this.gx = Math.max(3, Math.floor(this.W / this.maxR));
    this.gy = Math.max(3, Math.floor(this.H / this.maxR));
    const cells = this.gx * this.gy;
    if (!this.cellStart || this.cellStart.length < cells + 1) {
      this.cellStart = new Int32Array(cells + 1);
      this.cellCursor = new Int32Array(cells + 1);
    }
  }

  resize(W, H) {
    const sx = W / this.W, sy = H / this.H;
    for (let i = 0; i < this.n; i++) {
      this.x[i] = Math.min(W - 1e-6, this.x[i] * sx);
      this.y[i] = Math.min(H - 1e-6, this.y[i] * sy);
    }
    this.W = W;
    this.H = H;
    this._setupGrid();
  }

  // Add or remove specks without disturbing the overall look.
  setCount(target, rng = this.noise) {
    target = Math.max(0, Math.min(MAX_PARTICLES, Math.round(target)));
    while (this.n < target) {
      const i = this.n;
      if (i > 0) {
        const k = Math.floor(rng() * i);
        const j = this.maxR * 0.15;
        this.x[i] = (this.x[k] + (rng() - 0.5) * j + this.W) % this.W;
        this.y[i] = (this.y[k] + (rng() - 0.5) * j + this.H) % this.H;
        this.vx[i] = this.vx[k];
        this.vy[i] = this.vy[k];
        this.sp[i] = this.sp[k];
      } else {
        this.x[i] = rng() * this.W;
        this.y[i] = rng() * this.H;
        this.vx[i] = this.vy[i] = 0;
        this.sp[i] = Math.floor(rng() * this.S);
      }
      this.n++;
    }
    while (this.n > target) {
      const k = Math.floor(rng() * this.n);
      const last = this.n - 1;
      this.x[k] = this.x[last];
      this.y[k] = this.y[last];
      this.vx[k] = this.vx[last];
      this.vy[k] = this.vy[last];
      this.sp[k] = this.sp[last];
      this.n--;
    }
  }

  step(dt) {
    if (this.n === 0) return;
    this._bin();
    this._forces();
    this._integrate(dt * this.speedScale);
    this.time += dt;
    this.steps++;
  }

  // Sort specks by grid cell (counting sort) so neighbors sit close in memory.
  _bin() {
    const n = this.n, gx = this.gx, gy = this.gy, cells = gx * gy;
    const fx = gx / this.W, fy = gy / this.H;
    const x = this.x, y = this.y, cellOf = this.cellOf;
    const start = this.cellStart, cur = this.cellCursor;
    start.fill(0, 0, cells + 1);
    for (let i = 0; i < n; i++) {
      let cx = (x[i] * fx) | 0;
      let cy = (y[i] * fy) | 0;
      if (cx >= gx) cx = gx - 1; else if (cx < 0) cx = 0;
      if (cy >= gy) cy = gy - 1; else if (cy < 0) cy = 0;
      const c = cy * gx + cx;
      cellOf[i] = c;
      start[c + 1]++;
    }
    for (let c = 0; c < cells; c++) start[c + 1] += start[c];
    cur.set(start.subarray(0, cells));
    const x2 = this.x2, y2 = this.y2, vx2 = this.vx2, vy2 = this.vy2, sp2 = this.sp2;
    const vx = this.vx, vy = this.vy, sp = this.sp;
    for (let i = 0; i < n; i++) {
      const d = cur[cellOf[i]]++;
      x2[d] = x[i]; y2[d] = y[i]; vx2[d] = vx[i]; vy2[d] = vy[i]; sp2[d] = sp[i];
    }
    this.x = x2; this.x2 = x;
    this.y = y2; this.y2 = y;
    this.vx = vx2; this.vx2 = vx;
    this.vy = vy2; this.vy2 = vy;
    this.sp = sp2; this.sp2 = sp;
  }

  _forces() {
    const n = this.n, gx = this.gx, gy = this.gy, start = this.cellStart;
    this.ax.fill(0, 0, n);
    this.ay.fill(0, 0, n);
    for (let cy = 0; cy < gy; cy++) {
      const cyp = cy + 1 === gy ? 0 : cy + 1;
      for (let cx = 0; cx < gx; cx++) {
        const c = cy * gx + cx;
        const s0 = start[c], e0 = start[c + 1];
        if (s0 === e0) continue;
        const cxp = cx + 1 === gx ? 0 : cx + 1;
        const cxm = cx === 0 ? gx - 1 : cx - 1;
        // Each pair of cells is visited once: this cell, plus 4 "forward" neighbors.
        const n1 = cy * gx + cxp, n2 = cyp * gx + cxm, n3 = cyp * gx + cx, n4 = cyp * gx + cxp;
        const a1 = start[n1], b1 = start[n1 + 1];
        const a2 = start[n2], b2 = start[n2 + 1];
        const a3 = start[n3], b3 = start[n3 + 1];
        const a4 = start[n4], b4 = start[n4 + 1];
        for (let i = s0; i < e0; i++) {
          this._pairs(i, i + 1, e0);
          this._pairs(i, a1, b1);
          this._pairs(i, a2, b2);
          this._pairs(i, a3, b3);
          this._pairs(i, a4, b4);
        }
      }
    }
  }

  _pairs(i, j0, j1) {
    if (j0 >= j1) return;
    const x = this.x, y = this.y, sp = this.sp, ax = this.ax, ay = this.ay;
    const A = this.A, R = this.R, invR = this.invR, S = this.S;
    const W = this.W, H = this.H, hw = W * 0.5, hh = H * 0.5, maxR2 = this.maxR2;
    const xi = x[i], yi = y[i], si = sp[i], Ri = R[si], iRi = invR[si], rowI = si * S;
    const k = 1 / (1 - BETA), iB = 1 / BETA, c1 = 1 + BETA;
    let fxi = 0, fyi = 0;
    for (let j = j0; j < j1; j++) {
      let dx = x[j] - xi;
      if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
      let dy = y[j] - yi;
      if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
      const d2 = dx * dx + dy * dy;
      if (d2 >= maxR2 || d2 < 1e-14) continue;
      const d = Math.sqrt(d2);
      const ux = dx / d, uy = dy / d;
      const sj = sp[j];
      if (d < Ri) {
        const q = d * iRi;
        let f;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[rowI + sj] * (1 - (t < 0 ? -t : t) * k); }
        f *= Ri;
        fxi += ux * f;
        fyi += uy * f;
      }
      const Rj = R[sj];
      if (d < Rj) {
        const q = d * invR[sj];
        let f;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[sj * S + si] * (1 - (t < 0 ? -t : t) * k); }
        f *= Rj;
        ax[j] -= ux * f;
        ay[j] -= uy * f;
      }
    }
    ax[i] += fxi;
    ay[i] += fyi;
  }

  _integrate(dt) {
    const n = this.n, x = this.x, y = this.y, vx = this.vx, vy = this.vy, ax = this.ax, ay = this.ay;
    const W = this.W, H = this.H;
    const fr = Math.pow(0.5, dt / this.params.halfLife);
    const k = FORCE * dt;
    const jig = JIGGLE * this.params.baseReach * Math.sqrt(dt) * 10;
    const rng = this.noise;
    const vmax2 = MAX_SPEED * MAX_SPEED;
    const tool = this.tool;
    const useTool = tool.active;
    const tr = tool.radius, tr2 = tr * tr, hw = W * 0.5, hh = H * 0.5;
    for (let i = 0; i < n; i++) {
      let u = vx[i] * fr + ax[i] * k + (rng() - 0.5) * jig;
      let v = vy[i] * fr + ay[i] * k + (rng() - 0.5) * jig;
      if (useTool) {
        let dx = x[i] - tool.x;
        if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
        let dy = y[i] - tool.y;
        if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
        const d2 = dx * dx + dy * dy;
        if (d2 < tr2 && d2 > 1e-12) {
          const d = Math.sqrt(d2);
          const w = 1 - d / tr;
          if (tool.mode === 'push') {
            const s = 5.5 * w * dt;
            u += (dx / d) * s;
            v += (dy / d) * s;
          } else {
            // pull toward the finger and stir along with it
            const s = 2.2 * w * dt;
            u -= (dx / d) * s;
            v -= (dy / d) * s;
            const blend = Math.min(1, 9 * w * dt);
            u += (tool.vx - u) * blend;
            v += (tool.vy - v) * blend;
          }
        }
      }
      const s2 = u * u + v * v;
      if (s2 > vmax2) {
        const s = MAX_SPEED / Math.sqrt(s2);
        u *= s;
        v *= s;
      }
      vx[i] = u;
      vy[i] = v;
      let px = x[i] + u * dt;
      let py = y[i] + v * dt;
      if (px < 0) px += W; else if (px >= W) px -= W;
      if (py < 0) py += H; else if (py >= H) py -= H;
      // guard against float rounding landing exactly on W
      x[i] = px >= W ? 0 : px;
      y[i] = py >= H ? 0 : py;
    }
  }

  // Average speed per species (for sound) and overall.
  speeds() {
    const S = this.S, sum = new Float32Array(S), cnt = new Uint32Array(S);
    let total = 0;
    for (let i = 0; i < this.n; i++) {
      const s = Math.hypot(this.vx[i], this.vy[i]);
      sum[this.sp[i]] += s;
      cnt[this.sp[i]]++;
      total += s;
    }
    for (let s = 0; s < S; s++) sum[s] = cnt[s] ? sum[s] / cnt[s] : 0;
    return { perSpecies: sum, mean: this.n ? total / this.n : 0 };
  }
}
