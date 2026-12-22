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
const RAMP = 3;                       // seconds a mutation takes to change the rules
const SOLID = 0.0125;                 // loose specks can not be squeezed closer than about this
const SOUP_FORCE = 0.75;              // food specks are a little calmer than wild ones
const FOOD_REACH = 0.55;              // and sense a shorter way, when wild ones are around
const ROOMY = 80, PACKED = 150;        // with this many neighbors a wild speck starts to let go, and fully lets go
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
    this.skin = new Uint8Array(MAX_PARTICLES); // 1: sticky, 2: stings, 3: both
    this.slot = new Int16Array(MAX_PARTICLES);
    this.soft = new Float32Array(MAX_PARTICLES);
    this.wild = new Uint8Array(MAX_PARTICLES); // 1: lives by the first version's rules
    this.wilds = 0;
    this.grip = new Float32Array(MAX_PARTICLES).fill(1); // how well a loose speck holds on to others
    this.near = new Uint16Array(MAX_PARTICLES);          // neighbors counted this step (by place, not number)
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
  // slowly=true eases everything over: rules drift, and bodies grow into their new shape.
  setGenes(genes, { reseed = false, count = this.n, slowly = false } = {}) {
    const p = genesToParams(genes);
    const speciesChanged = !this.params || p.n !== this.params.n;
    this.ramp = null;
    if (slowly && !reseed && !speciesChanged) {
      this.ramp = { t: 0, A0: this.A.slice(), R0: this.R.slice(), A1: p.A.slice(), R1: p.R.slice() };
      p.A.set(this.A);
      p.R.set(this.R);
      for (const r of this.ramp.R0) p.maxR = Math.max(p.maxR, r); // the grid must fit both
    }
    this.genes = genes;
    this.params = p;
    this.modern = !!genes.w; // creatures with abilities, among wild specks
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
      this.skin.fill(0);
      this.soft.fill(0);
      this.flare.fill(0);
      this.grip.fill(1);
      this.wild.fill(0);
      if (this.modern) this._scatterWild(rng);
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
    if (!reseed && this.life) this.life.reshape(genes.c, slowly);
    else if (!reseed && genes.c.length) {
      this.life = new Life(this);
      this.life.seed(genes.c, genes.seed);
      for (const c of this.life.list) c.glow = 1.6;
    }
  }

  // Wild specks start out in patches as dense as the first dishes were, so racers
  // and cells form at once and then spread out.
  _scatterWild(rng) {
    const count = Math.round(this.n * this.params.wild), patches = Math.max(1, Math.round(count / 260));
    const r = Math.sqrt(count / patches / DENSITY / Math.PI);
    for (let p = 0, i = 0; p < patches; p++) {
      const cx = rng() * this.W, cy = rng() * this.H;
      for (; i < Math.round((count * (p + 1)) / patches); i++) {
        const a = rng() * Math.PI * 2, d = r * Math.sqrt(rng());
        this.x[i] = (cx + Math.cos(a) * d + this.W) % this.W;
        this.y[i] = (cy + Math.sin(a) * d + this.H) % this.H;
        this.wild[this.id[i]] = 1;
      }
    }
    this.wilds = count;
  }

  _setupGrid() {
    // Mixed dishes use squares half as wide, and look two squares away.
    const side = this.modern ? this.maxR / 2 : this.maxR, least = this.modern ? 5 : 3;
    this.gx = Math.max(least, Math.floor(this.W / side));
    this.gy = Math.max(least, Math.floor(this.H / side));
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
      this.skin[id] = 0;
      this.wild[id] = 0;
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
    if (this.ramp) this._ease(dt);
    this._bin();
    this._forces();
    const t = dt * this.speedScale;
    if (this.life) this.life.before(t);
    this._integrate(t);
    if (this.life) this.life.after(t);
    this.time += dt;
    this.steps++;
  }

  // Partway through a mutation: old rules turn into new ones, a bit at a time.
  _ease(dt) {
    const r = this.ramp;
    r.t = Math.min(1, r.t + dt / RAMP);
    const k = r.t * r.t * (3 - 2 * r.t);
    for (let i = 0; i < this.A.length; i++) this.A[i] = r.A0[i] + (r.A1[i] - r.A0[i]) * k;
    for (let i = 0; i < this.S; i++) {
      this.R[i] = r.R0[i] + (r.R1[i] - r.R0[i]) * k;
      this.invR[i] = 1 / this.R[i];
    }
    if (r.t >= 1) this.ramp = null;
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
    if (this.modern) { this._mixedForces(); return; }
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

  // The same for mixed dishes. Squares in a row sit side by side in memory, so
  // each speck looks along three strips: its own row and the two below.
  _mixedForces() {
    const n = this.n, gx = this.gx, gy = this.gy, start = this.cellStart;
    this.near.fill(0, 0, n);
    for (let cy = 0; cy < gy; cy++) {
      const r0 = cy * gx, r1 = ((cy + 1) % gy) * gx, r2 = ((cy + 2) % gy) * gx;
      for (let cx = 0; cx < gx; cx++) {
        const s0 = start[r0 + cx], e0 = start[r0 + cx + 1];
        if (s0 === e0) continue;
        const from = cx - 2, to = cx + 3; // the strip, which may run off an edge and wrap
        const lo = Math.max(0, from), hi = Math.min(gx, to);
        const own = start[r0 + hi], a1 = start[r1 + lo], b1 = start[r1 + hi], a2 = start[r2 + lo], b2 = start[r2 + hi];
        for (let i = s0; i < e0; i++) {
          this._livingPairs(i, i + 1, own);
          this._livingPairs(i, a1, b1);
          this._livingPairs(i, a2, b2);
          if (to > gx) {
            this._livingPairs(i, start[r0], start[r0 + to - gx]);
            this._livingPairs(i, start[r1], start[r1 + to - gx]);
            this._livingPairs(i, start[r2], start[r2 + to - gx]);
          }
          if (from < 0) {
            this._livingPairs(i, start[r1 + gx + from], start[r1 + gx]);
            this._livingPairs(i, start[r2 + gx + from], start[r2 + gx]);
          }
        }
      }
    }
    // Specks in the thick of a crowd lose their grip, so a blob that grows too big
    // splits, like a dividing cell. It also keeps huge lumps from slowing phones.
    for (let i = 0; i < n; i++) {
      const k = this.id[i], want = Math.max(-0.4, Math.min(1, 1 - (this.near[i] - ROOMY) / (PACKED - ROOMY)));
      this.grip[k] += (want - this.grip[k]) * 0.08;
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
    if (this.modern && !oi) { this._mixedPairs(i, j0, j1); return; }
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

  // For a loose speck in a mixed dish. Wild specks feel only each other, by the
  // first version's rules. Food feels food, gently. Where the two meet, they bump,
  // and well-lit food can join in and go wild.
  _mixedPairs(i, j0, j1) {
    const x = this.x, y = this.y, sp = this.sp, ax = this.ax, ay = this.ay, own = this.own, id = this.id, wild = this.wild;
    const A = this.A, R = this.R, invR = this.invR, S = this.S, near = this.near, grip = this.grip;
    const W = this.W, H = this.H, hw = W * 0.5, hh = H * 0.5;
    const xi = x[i], yi = y[i], si = sp[i], wi = wild[id[i]], gi = grip[id[i]], rowI = si * S;
    const size = wi ? 1 : FOOD_REACH, Ri = R[si] * size, iRi = invR[si] / size;
    const k = 1 / (1 - BETA), iB = 1 / BETA, c1 = 1 + BETA, wake2 = WAKE * WAKE;
    const far2 = this.maxR2 * size * size, hiring = this.wilds < this.n * this.params.wild;
    let fxi = 0, fyi = 0, seen = 0;
    for (let j = j0; j < j1; j++) {
      let dx = x[j] - xi;
      if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
      let dy = y[j] - yi;
      if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
      const d2 = dx * dx + dy * dy;
      if (d2 >= far2 || d2 < 1e-14) { if (d2 < 1e-14 || d2 >= wake2) continue; }
      const oj = own[j];
      if (oj) {
        if (d2 < wake2) { const d = Math.sqrt(d2); this._touch(i, j, dx / d, dy / d, d, 0, oj); }
        continue;
      }
      const wj = wild[id[j]];
      if (wi !== wj) {
        if (d2 > SOLID * SOLID * 1.4) continue;
        const d = Math.sqrt(d2), f = (1 - d / (SOLID * 1.2)) * 0.5, ux = dx / d, uy = dy / d;
        // Food gives way. Wild specks plow right through.
        if (wi) { ax[j] += 2 * ux * f; ay[j] += 2 * uy * f; } else { fxi -= 2 * ux * f; fyi -= 2 * uy * f; }
        if (hiring) { const food = wi ? id[j] : id[i]; if (this.charge[food] > 0.9) this.wild[food] = 1; }
        continue;
      }
      const d = Math.sqrt(d2), ux = dx / d, uy = dy / d, sj = sp[j];
      if (!wi && d < SOLID) {
        const f = (1 - d / SOLID) * 0.9;
        fxi -= ux * f; fyi -= uy * f;
        ax[j] += ux * f; ay[j] += uy * f;
      }
      if (d < Ri) {
        const q = d * iRi;
        let f;
        seen++;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[rowI + sj] * (1 - (t < 0 ? -t : t) * k); if (f > 0) f *= gi; }
        f *= Ri;
        fxi += ux * f;
        fyi += uy * f;
      }
      const Rj = R[sj] * size;
      if (d < Rj) {
        const q = d / Rj;
        let f;
        near[j]++;
        if (q < BETA) f = q * iB - 1;
        else { const t = 2 * q - c1; f = A[sj * S + si] * (1 - (t < 0 ? -t : t) * k); if (f > 0) f *= grip[id[j]]; }
        f *= Rj;
        ax[j] -= ux * f;
        ay[j] -= uy * f;
      }
    }
    near[i] += seen;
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
      const si = this.skin[this.id[i]], sj = this.skin[this.id[j]];
      if (si | sj) {
        // Stings go off on touch. Sticky skins hold on to each other.
        if (d < TOUCH * 1.2 && this.meals < MAX_MEALS - 4) {
          if (si & 2 && fi !== 2) { this.meal[this.meals++] = i; this.meal[this.meals++] = j; }
          if (sj & 2 && fj !== 2) { this.meal[this.meals++] = j; this.meal[this.meals++] = i; }
        }
        if (d > TOUCH && this.life.clings(oi, oj, si, sj)) {
          const f = 0.5 * Math.sin((Math.PI * (d - TOUCH)) / (WAKE - TOUCH));
          const du = (this.vx[j] - this.vx[i]) * 0.25, dv = (this.vy[j] - this.vy[i]) * 0.25;
          ax[i] += ux * f + du; ay[i] += uy * f + dv;
          ax[j] -= ux * f + du; ay[j] -= uy * f + dv;
          return;
        }
      }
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
    for (let i = 0; i < this.n; i++) if (!this.own[i] && !this.wild[this.id[i]]) loose.push(i);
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

  // Which specks belong to something alive, for small pictures.
  standOut() {
    return Uint8Array.from({ length: this.n }, (_, i) => (this.own[i] || this.wild[this.id[i]] ? 1 : 0));
  }

  // How much work a step takes: about how many others each speck has to look at.
  load() {
    let sum = 0;
    for (let c = 0; c < this.gx * this.gy; c++) sum += (this.cellStart[c + 1] - this.cellStart[c]) ** 2;
    return (sum / Math.max(1, this.n)) * (this.modern ? 3 : 1);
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
