// Quietly runs a small hidden dish to measure how it behaves.
// Used to reject boring dishes and to write each dish's field note.

import { Sim, DENSITY } from './sim.js';
import { genesToParams } from './genes.js';
import { mulberry32, hashBytes } from './rng.js';
import { genesToBytes } from './genes.js';
import { describeKind, traits } from './creatures.js';

export const TEST_COUNT = 800;
export const TEST_STEPS = 330;
const DT = 1 / 60;

const LIVING_COUNT = 1500;

export function evaluate(genes, opts = {}) {
  return genes.w ? evaluateMixed(genes, opts) : genes.c.length ? evaluateLiving(genes, opts) : evaluatePlain(genes, opts);
}

const HEAVY = 60; // busier dishes than this would be slow on a phone (see Sim.load)

// Wild specks and creatures together: both have to be up to something.
function evaluateMixed(genes, { count = 2400, steps = 240, keepPositions = false } = {}) {
  const side = Math.sqrt(count / 2000);
  const sim = new Sim({ width: side, height: side, count, genes, seed: genes.seed }), life = sim.life;
  let speed = 0, seen = 0, stir = 0, looks = 0, load = 0;
  for (let s = 1; s <= steps; s++) {
    sim.step(DT);
    if (s <= steps * 0.4 || s % 12) continue;
    for (const c of life.list) { speed += Math.hypot(c.vx, c.vy); seen++; }
    let sum = 0, loose = 0;
    for (let i = 0; i < sim.n; i++) if (sim.wild[sim.id[i]]) { sum += Math.hypot(sim.vx[i], sim.vy[i]); loose++; }
    stir += loose ? sum / loose : 0;
    load = Math.max(load, sim.load());
    looks++;
  }
  const lines = new Set(life.list.map((c) => c.line)).size;
  const f = {
    living: true, creatures: life.list.length, kinds: life.census().length, lines, load,
    speed: seen ? speed / seen : 0, stir: stir / looks, eaten: life.stats.eaten / count,
  };
  f.score = clamp01(f.creatures / 5) * clamp01(lines / Math.min(3, genes.c.length)) * (0.5 * clamp01((f.speed - 0.004) / 0.025) + 0.5 * clamp01((f.stir - 0.03) / 0.09));
  f.verdict = f.creatures < 2 ? 'gas' : f.speed < 0.004 && f.stir < 0.03 ? 'frozen' : load > HEAVY * 1.5 ? 'lump' : 'alive';
  if (load > HEAVY) f.score *= 0.3;
  f.note = livingNote(genes);
  if (keepPositions) f.positions = snapshot(sim);
  return f;
}

// A dish with creatures: are several kinds alive, moving, and eating?
function evaluateLiving(genes, { count = LIVING_COUNT, steps = 200, keepPositions = false } = {}) {
  const side = Math.sqrt(count / DENSITY);
  const sim = new Sim({ width: side, height: side, count, genes, seed: genes.seed });
  const life = sim.life;
  const warm = Math.floor(steps * 0.3);
  let speed = 0, best = 0, seen = 0;
  for (let s = 1; s <= steps; s++) {
    sim.step(DT);
    if (s > warm && s % 10 === 0) for (const c of life.list) {
      const v = Math.hypot(c.vx, c.vy);
      speed += v; seen++;
      if (v > best) best = v;
    }
  }
  const census = life.census();
  const lines = new Set(life.list.map((c) => c.line)).size;
  const f = {
    living: true, creatures: life.list.length, kinds: census.length, lines,
    speed: seen ? speed / seen : 0, topSpeed: best, eaten: life.stats.eaten / count,
    size: life.list.length ? life.list.reduce((a, c) => a + c.count, 0) / life.list.length : 0,
  };
  f.score = clamp01(f.creatures / 6) * clamp01(lines / 3) * clamp01((f.speed - 0.004) / 0.03) * (0.6 + 0.4 * clamp01(f.size / 50));
  f.verdict = f.creatures < 3 || lines < 2 ? 'gas' : f.speed < 0.006 || f.eaten < 0.01 ? 'frozen' : 'alive';
  f.note = livingNote(genes);
  if (keepPositions) f.positions = snapshot(sim);
  return f;
}

export function snapshot(sim) {
  const n = sim.n;
  const p = { x: sim.x.slice(0, n), y: sim.y.slice(0, n), sp: sim.sp.slice(0, n), W: sim.W, H: sim.H, n };
  if (sim.life) p.own = sim.standOut();
  return p;
}

// One line about who lives here, such as "Eels and corals, stalked by sunstars".
export function livingNote(genes) {
  const h = hashBytes(genesToBytes(genes), 77);
  const names = [...new Set(genes.c.filter((d) => traits(d).hunt <= 0.3).map(describeKind))];
  const hunter = genes.c.find((d) => traits(d).hunt > 0.3);
  const a = names[0], b = names[1];
  const pair = a && b ? `${a} and ${b}` : a || 'drifters';
  let note;
  if (hunter && a) note = `${pair}, ${pickWord(['stalked by', 'chased by', 'wary of'], h)} ${describeKind(hunter).replace('hunting ', '')}`;
  else if (hunter) note = `${describeKind(hunter)} with nobody to hunt but each other`;
  else note = `${pair} ${pickWord(['that share the light', 'grazing side by side', 'with no hunters around'], h)}`;
  return note[0].toUpperCase() + note.slice(1);
}

function evaluatePlain(genes, { count = TEST_COUNT, steps = TEST_STEPS, keepPositions = false } = {}) {
  const side = Math.sqrt(count / DENSITY);
  const sim = new Sim({ width: side, height: side, count, genes, seed: genes.seed });
  const p = genesToParams(genes);
  const samples = [];
  const warm = Math.floor(steps * 0.4);
  const every = Math.max(1, Math.floor((steps - warm) / 10));
  let prevDense = null;
  for (let s = 1; s <= steps; s++) {
    sim.step(DT);
    if (s > warm && (s - warm) % every === 0) {
      const m = measure(sim, p.baseReach, prevDense);
      prevDense = m.dense;
      samples.push(m);
    }
  }
  const f = summarize(samples, genes);
  f.score = scoreFeatures(f);
  f.verdict = verdict(f);
  f.note = fieldNote(f, genes);
  if (keepPositions) f.positions = snapshot(sim);
  return f;
}

function measure(sim, reach, prevDense) {
  const n = sim.n, W = sim.W, H = sim.H;
  const cell = reach * 0.5;
  const gx = Math.max(4, Math.floor(W / cell)), gy = Math.max(4, Math.floor(H / cell));
  const cells = gx * gy;
  const counts = new Int32Array(cells);
  const cellOf = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const cx = Math.min(gx - 1, (sim.x[i] / W * gx) | 0);
    const cy = Math.min(gy - 1, (sim.y[i] / H * gy) | 0);
    const c = cy * gx + cx;
    cellOf[i] = c;
    counts[c]++;
  }
  const mean = n / cells;
  const thresh = Math.max(3, mean * 2.5);
  const dense = new Uint8Array(cells);
  let clustered = 0;
  for (let c = 0; c < cells; c++) if (counts[c] >= thresh) { dense[c] = 1; clustered += counts[c]; }

  // Connected groups of crowded cells = clusters ("creatures").
  const comp = new Int32Array(cells).fill(-1);
  const sizes = [];
  const stack = [];
  for (let c = 0; c < cells; c++) {
    if (!dense[c] || comp[c] >= 0) continue;
    const id = sizes.length;
    let size = 0;
    comp[c] = id;
    stack.push(c);
    while (stack.length) {
      const k = stack.pop();
      size += counts[k];
      const kx = k % gx, ky = (k / gx) | 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        if (!ox && !oy) continue;
        const nx = (kx + ox + gx) % gx, ny = (ky + oy + gy) % gy;
        const nk = ny * gx + nx;
        if (dense[nk] && comp[nk] < 0) { comp[nk] = id; stack.push(nk); }
      }
    }
    sizes.push(size);
  }
  const minSize = 8;
  const big = sizes.filter((s) => s >= minSize);
  const largest = big.length ? Math.max(...big) : 0;

  // Motion inside each cluster: does it travel together, does it spin?
  const nc = sizes.length;
  const sx = new Float64Array(nc), sy = new Float64Array(nc), svx = new Float64Array(nc), svy = new Float64Array(nc), cnt = new Float64Array(nc);
  const refx = new Float64Array(nc).fill(NaN), refy = new Float64Array(nc).fill(NaN);
  let speedSum = 0;
  for (let i = 0; i < n; i++) {
    const vx = sim.vx[i], vy = sim.vy[i];
    speedSum += Math.hypot(vx, vy);
    const id = comp[cellOf[i]];
    if (id < 0) continue;
    let px = sim.x[i], py = sim.y[i];
    if (Number.isNaN(refx[id])) { refx[id] = px; refy[id] = py; }
    // unwrap around the cluster's first speck
    let dx = px - refx[id]; if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
    let dy = py - refy[id]; if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
    sx[id] += dx; sy[id] += dy; svx[id] += vx; svy[id] += vy; cnt[id]++;
  }
  let coh = 0, spin = 0, wsum = 0;
  const ang = new Float64Array(nc), angNorm = new Float64Array(nc), spd = new Float64Array(nc);
  for (let i = 0; i < n; i++) {
    const id = comp[cellOf[i]];
    if (id < 0 || cnt[id] < minSize) continue;
    let dx = sim.x[i] - refx[id]; if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
    let dy = sim.y[i] - refy[id]; if (dy > H / 2) dy -= H; else if (dy < -H / 2) dy += H;
    const rx = dx - sx[id] / cnt[id], ry = dy - sy[id] / cnt[id];
    const vx = sim.vx[i] - svx[id] / cnt[id], vy = sim.vy[i] - svy[id] / cnt[id];
    ang[id] += rx * vy - ry * vx;
    angNorm[id] += Math.hypot(rx, ry) * Math.hypot(vx, vy);
    spd[id] += Math.hypot(sim.vx[i], sim.vy[i]);
  }
  for (let id = 0; id < nc; id++) {
    if (cnt[id] < minSize) continue;
    const w = cnt[id];
    const meanV = Math.hypot(svx[id], svy[id]) / w;
    const meanS = spd[id] / w;
    coh += (meanS > 1e-6 ? meanV / meanS : 0) * w;
    spin += (angNorm[id] > 1e-9 ? Math.abs(ang[id]) / angNorm[id] : 0) * w;
    wsum += w;
  }

  // How much the crowded areas changed since the last look.
  let change = 0;
  if (prevDense) {
    let inter = 0, uni = 0;
    for (let c = 0; c < cells; c++) {
      const a = prevDense[c], b = dense[c];
      if (a || b) uni++;
      if (a && b) inter++;
    }
    change = uni ? 1 - inter / uni : 0;
  }

  return {
    dense,
    clustered: clustered / n,
    clusters: big.length,
    largest: n ? largest / n : 0,
    meanSize: big.length ? big.reduce((a, b) => a + b, 0) / big.length : 0,
    speed: speedSum / n / reach, // in reaches per second
    coherence: wsum ? coh / wsum : 0,
    spin: wsum ? spin / wsum : 0,
    change: prevDense ? change : null,
  };
}

function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }

function summarize(samples, genes) {
  const pick = (k) => samples.map((s) => s[k]).filter((v) => v !== null && v !== undefined);
  const clusters = pick('clusters');
  const meanClusters = avg(clusters);
  const varClusters = avg(clusters.map((c) => (c - meanClusters) ** 2));
  const n = genes.n;
  let asym = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) asym += Math.abs(genes.m[i * n + j] - genes.m[j * n + i]);
  asym /= (n * (n - 1)) / 2 * 100;
  return {
    clustered: avg(pick('clustered')),
    clusters: meanClusters,
    clusterSwing: meanClusters > 0 ? Math.sqrt(varClusters) / meanClusters : 0,
    largest: avg(pick('largest')),
    meanSize: avg(pick('meanSize')),
    speed: avg(pick('speed')),
    coherence: avg(pick('coherence')),
    spin: avg(pick('spin')),
    change: avg(pick('change')),
    asym,
  };
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Score: lively movement and several distinct clusters.
export function scoreFeatures(f) {
  const sCluster = clamp01((f.clustered - 0.25) / 0.35);
  const sCount = clamp01(f.clusters / 7);
  const sLump = clamp01((0.7 - f.largest) / 0.4);
  const sMove = clamp01((f.speed - 0.25) / 1.2) * (f.speed > 14 ? clamp01((22 - f.speed) / 8) : 1);
  const sChange = clamp01((f.change - 0.02) / 0.2);
  return sCluster * sCount * sLump * sMove * (0.35 + 0.65 * sChange);
}

export function verdict(f) {
  if (f.clustered < 0.25) return 'gas';
  if (f.largest > 0.7 || f.clusters < 1.5) return 'lump';
  if (f.speed < 0.25 || f.change < 0.02) return 'frozen';
  return 'alive';
}

export function isGood(f, min = 0.15) {
  return f.verdict === 'alive' && f.score >= min;
}

// ---------- Field notes ----------

function pickWord(list, h) { return list[h % list.length]; }

export function fieldNote(f, genes) {
  const h = hashBytes(genesToBytes(genes), 77);
  let adj;
  if (f.speed < 0.45) adj = pickWord(['Calm', 'Sleepy', 'Patient'], h);
  else if (f.speed < 0.9) adj = pickWord(['Gentle', 'Easygoing', 'Slow'], h);
  else if (f.speed < 2) adj = pickWord(['Curious', 'Busy', 'Restless'], h);
  else if (f.speed < 4) adj = pickWord(['Lively', 'Quick', 'Fast'], h);
  else adj = pickWord(['Frantic', 'Wild', 'Darting'], h);

  let noun;
  if (f.coherence > 0.85 && f.speed > 2 && f.asym > 0.6) noun = 'hunters';
  else if (f.coherence > 0.85 && f.speed > 1) noun = pickWord(['swarms', 'schools'], h >>> 3);
  else if (f.spin > 0.42) noun = pickWord(['spinners', 'whirls'], h >>> 3);
  else if (f.meanSize > 90) noun = 'colonies';
  else if (f.meanSize < 32 && f.clusters > 12) noun = 'cells';
  else if (f.largest > 0.3) noun = 'blooms';
  else noun = pickWord(['drifters', 'flocks', 'tribes'], h >>> 3);

  let tail;
  if (f.spin > 0.42 && f.coherence > 0.82) tail = 'that travel in rings';
  else if (f.spin > 0.42) tail = 'that spin in place';
  else if (f.coherence > 0.85 && f.asym > 0.6) tail = 'that chase each other';
  else if (f.clusterSwing > 0.2) tail = f.speed < 0.9 ? 'that slowly divide' : 'that split and merge';
  else if (f.largest > 0.3) tail = 'that crowd together';
  else if (f.clusters > 14) tail = 'that gather in small groups';
  else if (f.change > 0.7) tail = 'that never sit still';
  else if (f.coherence > 0.82) tail = 'that travel together';
  else tail = pickWord(['that wander and regroup', 'that keep to themselves', 'that hold together'], h >>> 5);
  return `${adj} ${noun} ${tail}`;
}
