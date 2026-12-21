// Genes: everything that makes a dish what it is.
// Stored as whole numbers so a link can carry them back exactly.
//
//   n      species count, 3 to 8
//   m      attraction grid, n*n numbers from -100 (push away) to 100 (pull close)
//   r      per-species reach, 0..255 (each species senses a little more or less far)
//   reach  base reach, 0..255
//   f      friction, 0..255 (higher is thicker, calmer water)
//   h      per-species hue, 0..255
//   seed   32-bit number for starting positions and the name
//   gen    generation, counts mutations, 0..65535
//   c      creatures: a list of DNA, 32 numbers each (see creatures.js).
//          Dishes from old links have none.

import { mulberry32, randomSeed } from './rng.js';
import { DNA_SIZE, D, mutateDna, crossDna, planOf, traits, lookGap } from './creatures.js';
import { POOL } from './pool.js';

export const MIN_SPECIES = 3;
export const MAX_SPECIES = 8;
export const BASE_SPECIES_LIMIT = 6; // above this needs the "extraSpecies" entitlement
export const MAX_KINDS = 5; // most kinds of creature in one dish's genes
const PLAIN = 1;  // link version for dishes without creatures
const LIVING = 2; // link version for dishes with creatures

// Hues that glow well on a dark background (0..255 scale).
const HUE_ANCHORS = [131, 113, 67, 36, 10, 234, 206, 156, 92, 184];

export function makeGenes(n) {
  return {
    n,
    m: new Array(n * n).fill(0),
    r: new Array(n).fill(200),
    reach: 128,
    f: 128,
    h: new Array(n).fill(0),
    seed: 1,
    gen: 0,
    c: [],
  };
}

export function cloneGenes(g) {
  return { n: g.n, m: g.m.slice(), r: g.r.slice(), reach: g.reach, f: g.f, h: g.h.slice(), seed: g.seed >>> 0, gen: g.gen, c: g.c.map((d) => d.slice()) };
}

export function genesEqual(a, b) {
  return encodeGenes(a) === encodeGenes(b);
}

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v))) + 0; // "+ 0" turns -0 into 0

// ---------- Link encoding ----------

function toBase64Url(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str) {
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function genesToBytes(g) {
  const n = g.n;
  const bytes = [g.c.length ? LIVING : PLAIN, n];
  for (let i = 0; i < n * n; i++) bytes.push(g.m[i] & 255);
  for (let i = 0; i < n; i++) bytes.push(g.r[i] & 255);
  bytes.push(g.reach & 255, g.f & 255);
  for (let i = 0; i < n; i++) bytes.push(g.h[i] & 255);
  if (g.c.length) {
    bytes.push(g.c.length);
    for (const d of g.c) for (let i = 0; i < DNA_SIZE; i++) bytes.push(d[i] & 255);
  }
  const s = g.seed >>> 0;
  bytes.push(s & 255, (s >>> 8) & 255, (s >>> 16) & 255, (s >>> 24) & 255);
  bytes.push(g.gen & 255, (g.gen >>> 8) & 255);
  let sum = 0x5a;
  for (const b of bytes) sum = (sum * 31 + b) & 255;
  bytes.push(sum);
  return bytes;
}

export function encodeGenes(g) {
  return toBase64Url(genesToBytes(g));
}

// Returns genes, or null if the code is broken.
export function decodeGenes(code) {
  try {
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{10,400}$/.test(code)) return null;
    const b = fromBase64Url(code);
    if (b[0] !== PLAIN && b[0] !== LIVING) return null;
    const n = b[1];
    if (n < MIN_SPECIES || n > MAX_SPECIES) return null;
    const living = b[0] === LIVING;
    const at = 2 + n * n + n + 2 + n; // where the creatures start
    const kinds = living ? b[at] : 0;
    if (living && !(kinds >= 1 && kinds <= MAX_KINDS)) return null;
    const expected = at + (living ? 1 + kinds * DNA_SIZE : 0) + 4 + 2 + 1;
    if (b.length !== expected) return null;
    let sum = 0x5a;
    for (let i = 0; i < b.length - 1; i++) sum = (sum * 31 + b[i]) & 255;
    if (sum !== b[b.length - 1]) return null;
    const g = makeGenes(n);
    let p = 2;
    for (let i = 0; i < n * n; i++) {
      const v = b[p++];
      const s = v > 127 ? v - 256 : v;
      if (s < -100 || s > 100) return null;
      g.m[i] = s;
    }
    for (let i = 0; i < n; i++) g.r[i] = b[p++];
    g.reach = b[p++];
    g.f = b[p++];
    for (let i = 0; i < n; i++) g.h[i] = b[p++];
    if (living) {
      p++;
      for (let k = 0; k < kinds; k++, p += DNA_SIZE) g.c.push(Array.from(b.subarray(p, p + DNA_SIZE)));
    }
    g.seed = (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0;
    p += 4;
    g.gen = b[p] | (b[p + 1] << 8);
    return g;
  } catch {
    return null;
  }
}

// ---------- From genes to physics ----------

// World units: the dish has an area of 2 (see sim.js).
export function genesToParams(g) {
  const n = g.n;
  const A = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) A[i] = g.m[i] / 100;
  const base = 0.06 + 0.07 * (g.reach / 255);
  const R = new Float32Array(n);
  let maxR = 0;
  for (let i = 0; i < n; i++) {
    R[i] = base * (0.65 + 0.35 * (g.r[i] / 255));
    if (R[i] > maxR) maxR = R[i];
  }
  // Friction: time (seconds) for a speck to lose half its speed.
  const t = g.f / 255;
  const halfLife = 0.11 * Math.pow(0.15, t); // 0.11s (slippery) .. 0.0165s (thick)
  return { n, A, R, maxR, baseReach: base, halfLife };
}

// Colors as [r,g,b] 0..1 for each species.
export function hueToRgb(h255, s = 0.8, l = 0.6) {
  const h = (h255 / 256) * 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, gg = 0, b = 0;
  if (h < 60) [r, gg, b] = [c, x, 0];
  else if (h < 120) [r, gg, b] = [x, c, 0];
  else if (h < 180) [r, gg, b] = [0, c, x];
  else if (h < 240) [r, gg, b] = [0, x, c];
  else if (h < 300) [r, gg, b] = [x, 0, c];
  else [r, gg, b] = [c, 0, x];
  return [r + m, gg + m, b + m];
}

export function genesColors(g) {
  return g.h.map((h) => hueToRgb(h));
}

// ---------- Making new genes ----------

export function randomGenes(rng = mulberry32(randomSeed()), opts = {}) {
  const maxN = opts.maxSpecies || MAX_SPECIES;
  const choices = [3, 4, 4, 5, 5, 5, 6, 6, 7, 8].filter((k) => k <= maxN);
  const n = opts.n || choices[Math.floor(rng() * choices.length)];
  const g = makeGenes(n);
  const style = rng();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      let v = rng() * 2 - 1;
      if (i === j) v = 0.1 + rng() * 0.9; // species like their own kind a little
      else if (style < 0.35) v = v * Math.abs(v) * 1.1; // many weak links, a few strong ones
      g.m[i * n + j] = clampInt(v * 100, -100, 100);
    }
  }
  for (let i = 0; i < n; i++) g.r[i] = clampInt(110 + rng() * 145, 0, 255);
  g.reach = clampInt(40 + rng() * 170, 0, 255);
  g.f = clampInt(60 + rng() * 140, 0, 255);
  // Colors: pick distinct glowing hues, shuffled, with a small wobble.
  const anchors = HUE_ANCHORS.slice();
  for (let i = anchors.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [anchors[i], anchors[j]] = [anchors[j], anchors[i]];
  }
  for (let i = 0; i < n; i++) g.h[i] = (anchors[i % anchors.length] + Math.round((rng() - 0.5) * 14) + 256) & 255;
  g.seed = Math.floor(rng() * 4294967296) >>> 0;
  g.gen = 0;
  return g;
}

// The gene pool, sorted by body plan.
let ancestors = null;
function pool() {
  if (!ancestors) {
    ancestors = [[], [], [], [], []];
    for (const code of POOL) {
      const dna = Array.from(fromBase64Url(code));
      ancestors[planOf(dna)].push(dna);
    }
  }
  return ancestors;
}

// A new kind of creature: two evolved ancestors crossed, then miscopied a bit.
function newKind(plan, rng) {
  const own = pool()[plan];
  const any = () => own[Math.floor(rng() * own.length)];
  let dna = crossDna(any(), any(), rng);
  dna = mutateDna(dna, rng, 0.12, 30).slice();
  dna[D.PLAN] = Math.floor((plan + 0.5) * 51.2);
  // Fresh colors and tastes every time.
  for (const k of [D.COLOR_A, D.COLOR_B, D.PATTERN, D.TASTE]) dna[k] = Math.floor(rng() * 256);
  return dna;
}

// A random dish with creatures in it: a soup of loose specks, and a few kinds
// of animal that eat it, hunt each other, and evolve.
export function livingGenes(rng = mulberry32(randomSeed()), opts = {}) {
  const g = randomGenes(rng, opts);
  // A gentler soup: small loose groups that drift, so the animals stand out.
  for (let i = 0; i < g.m.length; i++) g.m[i] = clampInt(g.m[i] * (g.m[i] > 0 ? 0.6 : 0.8), -100, 100);
  g.reach = clampInt(g.reach * 0.5, 0, 255);
  const plans = [0, 0, 1, 2, 3, 4];
  const kinds = 4 + (rng() < 0.35 ? 1 : 0);
  for (let k = 0; k < kinds; k++) g.c.push(newKind(plans.splice(Math.floor(rng() * plans.length), 1)[0], rng));
  // Keep hunters rarer than the hunted.
  const hunters = g.c.filter((d) => traits(d).hunt > 0.3);
  for (const d of hunters.slice(1)) d[D.DIET] = 80 + Math.floor(rng() * 60);
  return g;
}

// A big, visible change: borrow genes from another evolved ancestor, then keep
// trying until the grown body really looks different. Now and then the creature
// turns into another body plan altogether.
function boldMutant(dna, colors, rng) {
  const plan = planOf(dna);
  let best = dna, bestGap = -1;
  for (let t = 0; t < 16; t++) {
    let next;
    if (rng() < 0.25) {
      next = newKind((plan + 1 + Math.floor(rng() * 4)) % 5, rng);
      next[D.COLOR_A] = dna[D.COLOR_A]; // still recognizable by its color
    } else {
      const own = pool()[plan];
      next = mutateDna(crossDna(dna, own[Math.floor(rng() * own.length)], rng), rng, 0.15, 40).slice();
      next[D.PLAN] = dna[D.PLAN];
      if (rng() < 0.4) next[D.COLOR_B] = Math.floor(rng() * 256);
    }
    const gap = lookGap(dna, next, colors);
    if (gap > bestGap) { bestGap = gap; best = next; }
    if (gap > 1.1) break;
  }
  return best;
}

// Let creatures move in to a classic dish. The same dish always gets the same ones.
export function addCreatures(g0) {
  const g = cloneGenes(g0);
  if (!g.c.length) g.c = livingGenes(mulberry32((g.seed ^ 0x6c1fe) >>> 0)).c;
  return g;
}

// A small genetic change. The child keeps its parent's colors and seed.
export function mutateGenes(parent, rng = mulberry32(randomSeed()), strength = 1) {
  const g = cloneGenes(parent);
  const n = g.n;
  const changes = 1 + Math.floor(rng() * 3 * strength);
  for (let k = 0; k < changes; k++) {
    const idx = Math.floor(rng() * n * n);
    const delta = (rng() < 0.5 ? -1 : 1) * (18 + rng() * 32) * strength;
    g.m[idx] = clampInt(g.m[idx] + delta, -100, 100);
  }
  if (rng() < 0.3) {
    const i = Math.floor(rng() * n);
    g.r[i] = clampInt(g.r[i] + (rng() - 0.5) * 60 * strength, 60, 255);
  }
  if (rng() < 0.2) g.f = clampInt(g.f + (rng() - 0.5) * 40 * strength, 30, 230);
  if (rng() < 0.2) g.reach = clampInt(g.reach + (rng() - 0.5) * 40 * strength, 20, 230);
  if (g.c.length) {
    // Two or three kinds of creature change enough to see at a glance.
    const order = g.c.map((_, k) => k).sort(() => rng() - 0.5);
    const hits = 2 + Math.floor(rng() * 2);
    for (const k of order.slice(0, hits)) g.c[k] = boldMutant(g.c[k], g.n, rng);
  }
  g.gen = Math.min(65535, g.gen + 1);
  return g;
}

// Slow drift for the home dish: one tiny step per generation.
// The same dish and generation number always give the same result.
export function driftGenes(g0, generations, seedSalt = 0) {
  let g = cloneGenes(g0);
  const start = g.gen;
  for (let k = 1; k <= generations; k++) {
    const rng = mulberry32((g.seed ^ Math.imul(start + k, 0x9e3779b1) ^ seedSalt) >>> 0);
    const n = g.n;
    const idx = Math.floor(rng() * n * n);
    const step = (rng() < 0.5 ? -1 : 1) * (2 + Math.floor(rng() * 5));
    let v = g.m[idx] + step;
    // Soft walls keep values from sticking at the ends.
    if (v > 95) v = 95 - (v - 95);
    if (v < -95) v = -95 - (v + 95);
    g.m[idx] = clampInt(v, -100, 100);
    if (g.c.length) {
      const d = g.c[Math.floor(rng() * g.c.length)];
      const i = 1 + Math.floor(rng() * (DNA_SIZE - 1));
      const nudge = (rng() < 0.5 ? -1 : 1) * (4 + Math.floor(rng() * 9));
      d[i] = d[i] + nudge < 0 || d[i] + nudge > 255 ? d[i] - nudge : d[i] + nudge;
    }
    if (rng() < 0.05) {
      const i = Math.floor(rng() * n);
      g.r[i] = clampInt(g.r[i] + (rng() < 0.5 ? -4 : 4), 80, 255);
    }
    g.gen = Math.min(65535, g.gen + 1);
  }
  return g;
}

// Change the species count, keeping what we can.
export function resizeSpecies(g0, n, rng = mulberry32(randomSeed())) {
  const g = makeGenes(n);
  const old = g0.n;
  const used = new Set(g0.h);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      g.m[i * n + j] = i < old && j < old ? g0.m[i * old + j] : clampInt((rng() * 2 - 1) * 100, -100, 100);
    }
    g.r[i] = i < old ? g0.r[i] : clampInt(110 + rng() * 145, 0, 255);
    if (i < old) g.h[i] = g0.h[i];
    else {
      // Pick the glowing hue that is most different from the ones in use.
      const dist = (a, b) => { const d = Math.abs(a - b) % 256; return Math.min(d, 256 - d); };
      let best = HUE_ANCHORS[0], bestD = -1;
      for (const a of HUE_ANCHORS) {
        const d = Math.min(...[...used].map((u) => dist(u, a)));
        if (d > bestD) { bestD = d; best = a; }
      }
      used.add(best);
      g.h[i] = best;
    }
  }
  g.reach = g0.reach;
  g.f = g0.f;
  g.c = g0.c.map((d) => d.slice());
  g.seed = g0.seed;
  g.gen = Math.min(65535, g0.gen + 1);
  return g;
}
