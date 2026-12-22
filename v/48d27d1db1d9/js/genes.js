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
//   c      creatures: a list of DNA, 60 numbers each (see creatures.js).
//          The first dishes have none. Dishes from rounds 2 and 3 have 32 numbers each.
//   w      how the dish is shared out: [how much of the dish is wild specks, how much
//          is creatures], 0..255 each. null in older dishes.

import { mulberry32, randomSeed } from './rng.js';
import { DNA_SIZE, LONG_DNA, D, ABILITIES, FIRST_ABILITY, PLANS, mutateDna, crossDna, planOf, planGene, traits, nudgeDna, randomLongDna } from './creatures.js';
import { POOL, LONG_POOL } from './pool.js';
import { CLASSICS } from './classics.js';

export const MIN_SPECIES = 3;
export const MAX_SPECIES = 8;
export const BASE_SPECIES_LIMIT = 6; // above this needs the "extraSpecies" entitlement
export const MAX_KINDS = 5; // most kinds of creature in one dish's genes
const PLAIN = 1;  // link version for dishes without creatures
const LIVING = 2; // link version for dishes with creatures (rounds 2 and 3)
const MIXED = 3;  // link version for creatures and wild specks sharing a dish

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
    w: null,
  };
}

export function cloneGenes(g) {
  return { n: g.n, m: g.m.slice(), r: g.r.slice(), reach: g.reach, f: g.f, h: g.h.slice(), seed: g.seed >>> 0, gen: g.gen, c: g.c.map((d) => d.slice()), w: g.w ? g.w.slice() : null };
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
  const bytes = [!g.c.length ? PLAIN : g.w ? MIXED : LIVING, n];
  for (let i = 0; i < n * n; i++) bytes.push(g.m[i] & 255);
  for (let i = 0; i < n; i++) bytes.push(g.r[i] & 255);
  bytes.push(g.reach & 255, g.f & 255);
  for (let i = 0; i < n; i++) bytes.push(g.h[i] & 255);
  if (g.c.length) {
    if (g.w) bytes.push(g.w[0] & 255, g.w[1] & 255);
    bytes.push(g.c.length);
    for (const d of g.c) for (const v of d) bytes.push(v & 255);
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
    if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{10,900}$/.test(code)) return null;
    const b = fromBase64Url(code);
    if (b[0] !== PLAIN && b[0] !== LIVING && b[0] !== MIXED) return null;
    const n = b[1];
    if (n < MIN_SPECIES || n > MAX_SPECIES) return null;
    const living = b[0] !== PLAIN, mixed = b[0] === MIXED;
    const size = mixed ? LONG_DNA : DNA_SIZE;
    const at = 2 + n * n + n + 2 + n + (mixed ? 2 : 0); // where the creatures start
    const kinds = living ? b[at] : 0;
    if (living && !(kinds >= 1 && kinds <= MAX_KINDS)) return null;
    const expected = at + (living ? 1 + kinds * size : 0) + 4 + 2 + 1;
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
    if (mixed) g.w = [b[p++], b[p++]];
    if (living) {
      p++;
      for (let k = 0; k < kinds; k++, p += size) g.c.push(Array.from(b.subarray(p, p + size)));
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
  // Shares of the dish: wild specks, which follow the first version's rules at full
  // strength, and creatures. The rest is food.
  const wild = g.w ? 0.5 * (g.w[0] / 255) : 0, fill = g.w ? 0.06 + 0.42 * (g.w[1] / 255) : 0.46;
  return { n, A, R, maxR, baseReach: base, halfLife, wild, fill };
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

// The gene pool, sorted by body plan. Ancestors from round 2 get the newer genes
// added, with every ability switched off.
let ancestors = null;
function pool() {
  if (!ancestors) {
    const rng = mulberry32(60);
    ancestors = PLANS.map(() => []);
    for (const code of POOL) {
      const old = Array.from(fromBase64Url(code)), plan = planOf(old);
      ancestors[plan].push([planGene(plan), ...old.slice(1), ...randomLongDna(rng, plan).slice(DNA_SIZE)]);
    }
    for (const code of LONG_POOL) {
      const dna = Array.from(fromBase64Url(code));
      ancestors[planOf(dna)].push(dna);
    }
  }
  return ancestors;
}

// A new kind of creature: two evolved ancestors crossed, then miscopied a bit.
function newKind(plan, rng) {
  const own = pool()[plan];
  if (!own.length) return randomLongDna(rng, plan);
  const any = () => own[Math.floor(rng() * own.length)];
  let dna = crossDna(any(), any(), rng);
  dna = mutateDna(dna, rng, 0.12, 30).slice();
  dna[D.PLAN] = planGene(plan);
  // Fresh colors and tastes every time.
  for (const k of [D.COLOR_A, D.COLOR_B, D.PATTERN, D.TASTE]) dna[k] = Math.floor(rng() * 256);
  return dna;
}

// Loose specks with rules strong enough to make life of their own: racers, cells,
// spinners, and blobs. Half the time they descend from one of the original dishes.
export function wildGenes(rng = mulberry32(randomSeed()), opts = {}) {
  const maxN = opts.maxSpecies || MAX_SPECIES;
  if (rng() < 0.5) {
    const known = CLASSICS.map((f) => decodeGenes(f.code)).filter((g) => g.n <= maxN);
    let g = known[Math.floor(rng() * known.length)];
    for (let k = Math.floor(rng() * 3); k > 0; k--) g = mutateGenes(g, rng, 0.7);
    g.seed = Math.floor(rng() * 4294967296) >>> 0;
    g.gen = 0;
    const turn = Math.floor(rng() * 256);
    g.h = g.h.map((h) => (h + turn) & 255);
    return g;
  }
  return randomGenes(rng, opts);
}

const shuffle = (list, rng) => {
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
};

// Put creatures into a dish of wild specks. Every kind lives in its own way.
// avoid: body plans seen lately, so one new dish does not look like the last.
export function addCreatures(g0, rng = mulberry32(randomSeed()), { avoid = [] } = {}) {
  const g = cloneGenes(g0);
  const crowded = rng();
  // These dishes are over twice as big, so specks sense a shorter way, to keep phones fast.
  g.reach = Math.min(g.reach, 90 + Math.floor(rng() * 40));
  g.w = [Math.round(215 - 80 * crowded + 40 * rng()), Math.round(20 + 120 * crowded)];
  const kinds = 2 + Math.round(crowded * 2 + rng());
  const order = shuffle(PLANS.map((_, p) => p), rng).sort((a, b) => avoid.includes(a) - avoid.includes(b));
  const skills = shuffle(ABILITIES.slice(), rng), paints = shuffle(Array.from({ length: g.n }, (_, k) => k), rng);
  g.c = order.slice(0, Math.min(MAX_KINDS, kinds)).map((plan, k) => {
    const dna = newKind(plan, rng);
    dna[D.COLOR_A] = paints[k % g.n] + g.n * Math.floor(rng() * Math.floor(256 / g.n));
    for (let a = 0; a < ABILITIES.length; a++) dna[FIRST_ABILITY + a] = Math.min(dna[FIRST_ABILITY + a], 140);
    // Mites do best in numbers. Everyone else gets one or two skills nobody else has.
    const mine = plan === 7 && rng() < 0.7 && skills.includes('school') ? skills.splice(skills.indexOf('school'), 1) : skills.splice(0, rng() < 0.25 ? 2 : 1);
    for (const name of mine) dna[FIRST_ABILITY + ABILITIES.indexOf(name)] = 195 + Math.floor(rng() * 61);
    return dna;
  });
  // At most one kind of hunter, and about half of all dishes have one.
  const hunters = g.c.filter((d) => traits(d).hunt > 0.3);
  const keep = rng() < 0.6 ? 1 : 0;
  for (const d of hunters.slice(keep)) d[D.DIET] = 80 + Math.floor(rng() * 60);
  return g;
}

// A random dish where wild specks and creatures share the water.
export function livingGenes(rng = mulberry32(randomSeed()), opts = {}) {
  return addCreatures(wildGenes(rng, opts), rng, opts);
}

// One gentle step. The same dish and the same animals, all a little changed: a
// longer tail, another branch, a new habit. Colors and seed stay the same.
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
  g.c = g.c.map((dna) => nudgeDna(dna, n, rng));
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
      const i = 1 + Math.floor(rng() * (d.length - 1));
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
  g.w = g0.w ? g0.w.slice() : null;
  g.seed = g0.seed;
  g.gen = Math.min(65535, g0.gen + 1);
  return g;
}
