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
//
// Newer dishes also hold creatures: bodies made of joined specks (life.js).
// Dishes from old links have none, and run exactly as they always did.

import { WORLD_AREA } from './world.js';
import { genesToParams } from './genes.js';
import { mulberry32 } from './rng.js';
import { Life } from './life.js';

export const DENSITY = 2500;          // specks per unit of area (at full count)
export const MAX_PARTICLES = 12000;
const BETA = 0.3;                     // inside this share of the reach, specks push apart
const FORCE = 9;                      // overall strength of attraction
const JIGGLE = 0.06;                  // random jiggle strength
const MAX_SPEED = 0.9;                // world units per second
const TOUCH = 0.0165;                 // creatures and other specks keep this far apart
const WAKE = 0.032;                   // a moving body drags the water this far around it
const SOUP_FORCE = 0.75;              // loose specks are a little calmer when creatures share the dish
const SOLID = 0.0125;                 // loose specks can not be squeezed closer than about this
const MAX_MEALS = 4000;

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
    // Which creature holds each speck (0 = loose). Sorted along with the specks.
    this.own = new Uint8Array(MAX_PARTICLES);
    this.own2 = new Uint8Array(MAX_PARTICLES);
    // Every speck has a lasting number, so a body can find its specks again.
    this.id = Int32Array.from({ length: MAX_PARTICLES }, (_, i) => i);
    this.id2 = this.id.slice();
    this.where = this.id.slice();
    // By lasting number: light stored, size, mouth, place in the body, time left to glide into place.
    this.charge = new Float32Array(MAX_PARTICLES).fill(1);
    this.size = new Float32Array(MAX_PARTICLES).fill(1);
    this.feed = new Uint8Array(MAX_PARTICLES);
    this.slot = new Int16Array(MAX_PARTICLES);
    this.soft = new Float32Array(MAX_PARTICLES);
    this.flare = new Float32Array(MAX_PARTICLES); // a short burst of light after a tap
    this.meal = new Int32Array(MAX_MEALS); // pairs: a mouth, and what it touched
    this.meals = 0;
    this.life = null;
    this.noise = mulberry32(seed ^ 0xabcdef);
    this.time = 0;
    this.steps = 0;
    this.tool = { active: false, x: 0, y: 0, vx: 0, vy: 0, mode: 'pull', radius: 0.18 };
    this.speedScale = 1;
    this.setGenes(genes, { reseed: true, count });
  }

  // Apply genes. reseed=true scatters fresh specks from the genes' seed.
  // bold=true lets creatures change shape right away, using nearby loose specks.
  setGenes(genes, { reseed = false, count = this.n, bold = false } = {}) {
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
      this.own.fill(0);
      this.size.fill(1);
      this.feed.fill(0);
      this.soft.fill(0);
      this.flare.fill(0);
      this.charge.fill(1);
      this.meals = 0;
      this.life = null;
      if (genes.c.length) {
        this.life = new Life(this);
        this.life.seed(genes.c, genes.seed);
      }
    } else if (speciesChanged) {
      const rng = mulberry32(genes.seed ^ 0x1234);
      for (let i = 0; i < this.n; i++) {
        if (this.sp[i] >= this.S || rng() < 1 / this.S) this.sp[i] = Math.floor(rng() * this.S);
      }
    }
    if (!reseed && this.life) this.life.reshape(genes.c, bold);
    else if (!reseed && genes.c.length) {
      this.life = new Life(this);
      this.life.seed(genes.c, genes.seed);
      for (const c of this.life.list) c.glow = 1.6;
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
      const id = this.id[i];
      this.own[i] = 0;
      this.where[id] = i;
      this.size[id] = 1;
      this.feed[id] = 0;
      this.soft[id] = 0;
      this.charge[id] = 0.5;
      this.n++;
    }
    let tries = 0;
    while (this.n > target) {
      const k = Math.floor(rng() * this.n);
      const last = this.n - 1;
      // Only take loose specks. Creatures keep theirs.
      if (this.own[k]) { if (tries++ > 50000) break; continue; }
      const idK = this.id[k], idL = this.id[last];
      this.id[k] = idL; this.id[last] = idK;
      this.where[idL] = k; this.where[idK] = last;
      this.own[k] = this.own[last];
      this.own[last] = 0;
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
    const t = dt * this.speedScale;
    if (this.life) this.life.before(t);
    this._integrate(t);
    if (this.life) this.life.after(t);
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
    const own = this.own, own2 = this.own2, id = this.id, id2 = this.id2, where = this.where;
    for (let i = 0; i < n; i++) {
      const d = cur[cellOf[i]]++;
      x2[d] = x[i]; y2[d] = y[i]; vx2[d] = vx[i]; vy2[d] = vy[i]; sp2[d] = sp[i];
      own2[d] = own[i]; id2[d] = id[i]; where[id[i]] = d;
    }
    this.x = x2; this.x2 = x;
    this.y = y2; this.y2 = y;
    this.vx = vx2; this.vx2 = vx;
    this.vy = vy2; this.vy2 = vy;
    this.sp = sp2; this.sp2 = sp;
    id2.set(id.subarray(n), n); // spare numbers stay put
    this.own = own2; this.own2 = own;
    this.id = id2; this.id2 = id;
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
        if (this.life) {
          for (let i = s0; i < e0; i++) {
            this._livingPairs(i, i + 1, e0);
            this._livingPairs(i, a1, b1);
            this._livingPairs(i, a2, b2);
            this._livingPairs(i, a3, b3);
            this._livingPairs(i, a4, b4);
          }
          continue;
        }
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

  // The same rules between loose specks, plus what happens around bodies:
  // they bump, they drag water along, and mouths notice food.
  _livingPairs(i, j0, j1) {
    if (j0 >= j1) return;
    const x = this.x, y = this.y, sp = this.sp, ax = this.ax, ay = this.ay, own = this.own;
    const A = this.A, R = this.R, invR = this.invR, S = this.S;
    const W = this.W, H = this.H, hw = W * 0.5, hh = H * 0.5;
    const xi = x[i], yi = y[i], si = sp[i], Ri = R[si], iRi = invR[si], rowI = si * S;
    const oi = own[i];
    const k = 1 / (1 - BETA), iB = 1 / BETA, c1 = 1 + BETA, wake2 = WAKE * WAKE;
    const near2 = oi ? wake2 : this.maxR2;
    let fxi = 0, fyi = 0;
    for (let j = j0; j < j1; j++) {
      const oj = own[j];
      if (oi && oj === oi) continue;
      let dx = x[j] - xi;
      if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
      let dy = y[j] - yi;
      if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
      const d2 = dx * dx + dy * dy;
      if (d2 >= near2 || d2 < 1e-14) continue;
      const d = Math.sqrt(d2);
      const ux = dx / d, uy = dy / d;
      if (oi || oj) {
        if (d2 < wake2) this._touch(i, j, ux, uy, d, oi, oj);
        continue;
      }
      const sj = sp[j];
      if (d < SOLID) {
        const f = (1 - d / SOLID) * 0.9;
        fxi -= ux * f; fyi -= uy * f;
        ax[j] += ux * f; ay[j] += uy * f;
      }
      if (d < Ri) {
        const q = d * iRi;
        let f;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[rowI + sj] * (1 - (t < 0 ? -t : t) * k); }
        f *= Ri * SOUP_FORCE;
        fxi += ux * f;
        fyi += uy * f;
      }
      const Rj = R[sj];
      if (d < Rj) {
        const q = d * invR[sj];
        let f;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[sj * S + si] * (1 - (t < 0 ? -t : t) * k); }
        f *= Rj * SOUP_FORCE;
        ax[j] -= ux * f;
        ay[j] -= uy * f;
      }
    }
    ax[i] += fxi;
    ay[i] += fyi;
  }

  // Speck i or speck j (or both) is part of a creature, and they are close.
  _touch(i, j, ux, uy, d, oi, oj) {
    const ax = this.ax, ay = this.ay;
    const fi = oi ? this.feed[this.id[i]] : 0, fj = oj ? this.feed[this.id[j]] : 0;
    // A mouth next to a loose speck, or jaws next to another creature.
    if (d < TOUCH * 1.15 && this.meals < MAX_MEALS - 4) {
      if (fi && (!oj || fi === 2)) { this.meal[this.meals++] = i; this.meal[this.meals++] = j; }
      if (fj && (!oi || fj === 2)) { this.meal[this.meals++] = j; this.meal[this.meals++] = i; }
    }
    if (oi && oj) {
      if (d < TOUCH) {
        const f = (1 - d / TOUCH) * 0.55;
        ax[i] -= ux * f; ay[i] -= uy * f;
        ax[j] += ux * f; ay[j] += uy * f;
      }
      return;
    }
    // A loose speck: pushed aside by skin, sucked in by a mouth, and carried
    // along in the wake of a passing body.
    const l = oi ? j : i, b = oi ? i : j, sign = oi ? 1 : -1;
    const f = d < TOUCH ? (1 - d / TOUCH) * (fi || fj ? -0.33 : 0.55) * sign : 0;
    const w = (1 - d / WAKE) * 0.8;
    ax[l] += ux * f + (this.vx[b] - this.vx[l]) * w;
    ay[l] += uy * f + (this.vy[b] - this.vy[l]) * w;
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
    const own = this.own, flare = this.flare, id = this.id;
    for (let i = 0; i < n; i++) {
      // Bodies feel the water in their own way (life.js), so they skip the plain friction.
      const keep = own[i] ? 1 : fr, shake = own[i] ? 0 : jig;
      let u = vx[i] * keep + ax[i] * k + (rng() - 0.5) * shake;
      let v = vy[i] * keep + ay[i] * k + (rng() - 0.5) * shake;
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
            const s = 17 * w * dt;
            u += (dx / d) * s;
            v += (dy / d) * s;
          } else {
            // pull toward the finger and stir along with it
            const s = (tool.mode === 'hover' ? 0.5 : 4.5) * w * dt;
            u -= (dx / d) * s;
            v -= (dy / d) * s;
            const blend = Math.min(1, (tool.mode === 'hover' ? 5 : 22) * w * dt);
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
      if (flare[id[i]] > 0) flare[id[i]] -= dt * 0.9;
      let px = x[i] + u * dt;
      let py = y[i] + v * dt;
      if (px < 0) px += W; else if (px >= W) px -= W;
      if (py < 0) py += H; else if (py >= H) py -= H;
      // guard against float rounding landing exactly on W
      x[i] = px >= W ? 0 : px;
      y[i] = py >= H ? 0 : py;
    }
  }

  // A tap: a shower of fresh, glowing food bursts out from one point. The specks
  // come from all over the dish, so nothing is added.
  burst(px, py, want = 110) {
    const loose = [];
    for (let i = 0; i < this.n; i++) if (!this.own[i]) loose.push(i);
    const count = Math.min(want, Math.floor(loose.length * 0.4));
    const rng = this.noise;
    for (let k = 0; k < count; k++) {
      const pick = k + Math.floor(rng() * (loose.length - k));
      const i = loose[pick];
      loose[pick] = loose[k];
      const a = rng() * Math.PI * 2, r = 0.012 + 0.03 * Math.sqrt(rng()), v = 0.35 + 0.55 * rng();
      this.x[i] = (px + Math.cos(a) * r + this.W) % this.W;
      this.y[i] = (py + Math.sin(a) * r + this.H) % this.H;
      this.vx[i] = Math.cos(a) * v;
      this.vy[i] = Math.sin(a) * v;
      const id = this.id[i];
      this.charge[id] = 1;
      this.flare[id] = 1 + 0.6 * rng();
    }
    // The splash also lights up and jolts whatever is close by.
    for (let i = 0; i < this.n; i++) {
      let dx = this.x[i] - px; dx -= Math.round(dx / this.W) * this.W;
      let dy = this.y[i] - py; dy -= Math.round(dy / this.H) * this.H;
      const d = Math.hypot(dx, dy);
      if (d > 0.16 || d < 1e-5) continue;
      const w = 1 - d / 0.16;
      this.vx[i] += (dx / d) * w * 0.5;
      this.vy[i] += (dy / d) * w * 0.5;
      const id = this.id[i];
      this.flare[id] = Math.max(this.flare[id], w);
    }
    if (this.life) this.life.call(px, py, 1, 4);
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
