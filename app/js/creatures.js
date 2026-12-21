// Creatures: the DNA of a many-specked animal, and how a body grows from it.
//
// DNA is 32 whole numbers, 0 to 255. grow() turns it into a body: a tree of
// specks joined by bendy joints. Each joint can have a muscle. Nothing here says
// how a creature moves. Swimming comes out of the body's shape, its muscles, and
// the drag of the water (see life.js), so odd bodies move in odd ways.

export const DNA_SIZE = 32;
export const MAX_NODES = 120;
const SPACING = 0.0128; // normal distance between two joined specks

// What each number in the DNA does.
export const D = {
  PLAN: 0, LENGTH: 1, WIDTH: 2, BULGE: 3, TAPER: 4,
  LIMB_GAP: 5, LIMB_LEN: 6, LIMB_ANGLE: 7, LIMB_ZONE: 8,
  FORK: 9, SPREAD: 10, CURL: 11, SCALE: 12,
  BEAT: 13, FLEX: 14, WAVES: 15, LIMB_FLEX: 16, LIMB_PHASE: 17, SNAP: 18,
  DIET: 19, TASTE: 20, BREADTH: 21,
  SEEK: 22, FEAR: 23, SOCIAL: 24, WANDER: 25,
  BROOD: 26, COLOR_A: 27, COLOR_B: 28, PATTERN: 29, LIFESPAN: 30, ARMS: 31,
};

// The five basic body plans. A mutation can, rarely, cross from one to another.
export const PLANS = ['worm', 'star', 'jelly', 'ring', 'frond'];
export const planOf = (d) => Math.min(4, Math.floor(d[D.PLAN] / 51.2));

const lerp = (v, a, b) => a + ((b - a) * v) / 255;
const pick = (v, a, b) => Math.round(lerp(v, a, b));

// How a creature lives, read from its DNA.
export function traits(d) {
  const diet = d[D.DIET] / 255;
  const plan = planOf(d);
  // Light eaters, grazers, hunters. The edges are soft, so diets can evolve.
  const sun = Math.max(0, 1 - diet / 0.3);
  const hunt = Math.max(0, Math.min(1, (diet - 0.6) / 0.2));
  const breadth = d[D.BREADTH] / 255;
  return {
    plan, sun, hunt,
    onTaste: 1.35 - 0.5 * breadth, // energy from its favorite color
    offTaste: 0.1 + 0.55 * breadth, // energy from other colors
    taste: d[D.TASTE],
    beat: lerp(d[D.BEAT], 0.4, 2.8) * (plan === 4 ? 0.4 : plan === 2 ? 0.65 : 1), // muscle beats per second
    snap: lerp(d[D.SNAP], -0.7, 0.7),
    seek: lerp(d[D.SEEK], -0.3, 1.6),
    fear: lerp(d[D.FEAR], -0.2, 1.8),
    social: lerp(d[D.SOCIAL], -0.7, 1),
    wander: lerp(d[D.WANDER], 0.05, 0.9),
    brood: lerp(d[D.BROOD], 0.14, 0.5), // share of the body given to a child
    lifespan: lerp(d[D.LIFESPAN], 70, 260),
  };
}

const cache = new Map();

// Grow the full adult body for some DNA. The result is shared, never changed.
export function grow(dna, colors) {
  const key = colors + ':' + dna.join();
  let body = cache.get(key);
  if (body) return body;
  body = develop(dna, colors);
  if (cache.size > 400) cache.clear();
  cache.set(key, body);
  return body;
}

function develop(d, colors) {
  const nodes = [];
  const links = [];
  const t = traits(d);
  const colorA = d[D.COLOR_A] % colors;
  let colorB = d[D.COLOR_B] % colors;
  if (colorB === colorA) colorB = (colorA + 1) % colors;
  const colorC = (colorA + colorB + 1) % colors;
  const pattern = d[D.PATTERN] >> 6;
  const gap = SPACING * lerp(d[D.SCALE], 0.85, 1.3);

  // ord decides the order of growth: the middle of the body first, tips last.
  function add(parent, angle, len, o = {}) {
    if (nodes.length >= MAX_NODES) return -1;
    const p = parent >= 0 ? nodes[parent] : null;
    nodes.push({
      parent, angle, len,
      ord: p ? p.ord + (o.slow || 1) : 0,
      size: o.size || 1, color: o.color ?? colorA,
      amp: o.amp || 0, phase: o.phase || 0,
      bend: o.bend || 0,           // how much steering bends this joint
      gx: o.gx || 0, gy: o.gy || 0, // how much steering strengthens this muscle
      rx: o.rx || 0, ry: o.ry || 0, // how much steering makes this muscle row, like an oar
      stiff: o.stiff ?? 1, feed: o.feed || 0, pump: o.pump || 0,
      flesh: o.flesh || 0,         // 1: slides along with its parent, 2: smooth all round
    });
    return nodes.length - 1;
  }
  const link = (a, b) => { if (a >= 0 && b >= 0) links.push([a, b]); };
  // A chain of specks. fn gives the settings for speck k.
  function chain(from, count, angle, len, fn) {
    let last = from;
    for (let k = 0; k < count && last >= 0; k++) {
      const o = fn ? fn(k) : {};
      last = add(last, k === 0 ? angle : o.angle || 0, len, o);
    }
    return last;
  }

  const flex = lerp(d[D.FLEX], 0.08, 0.62);
  const limbFlex = lerp(d[D.LIMB_FLEX], 0, 0.95);
  const waves = lerp(d[D.WAVES], 0.5, 1.9) * Math.PI * 2;
  const limbPhase = (d[D.LIMB_PHASE] / 255) * Math.PI * 2;
  const limbLen = Math.max(0, pick(d[D.LIMB_LEN], -2, 7));
  const limbGap = pick(d[D.LIMB_GAP], 1, 5);
  const limbAngle = lerp(d[D.LIMB_ANGLE], -0.9, 1.1);
  const spread = lerp(d[D.SPREAD], 0.25, 1.1);
  const curl = Math.pow(Math.abs(d[D.CURL] - 128) / 128, 2) * Math.sign(d[D.CURL] - 128);
  const mouth = t.hunt > 0.3 ? 2 : 1;

  const root = add(-1, 0, 0, { size: 2, color: colorC, feed: mouth });

  if (t.plan === 0) {
    // Worm, fish, and many-legged things: one long axis with ribs, legs, and a tail.
    const segs = pick(d[D.LENGTH], 6, 26);
    const wide = lerp(d[D.WIDTH], 0, 3.4);
    const bulge = lerp(d[D.BULGE], 0.1, 0.75);
    const taper = lerp(d[D.TAPER], 0.7, 2.6);
    const zone = lerp(d[D.LIMB_ZONE], 0, 0.6);
    // Eels bend from head to tail. Creatures with paddles, like ragworms, often do
    // the opposite, or they would swim backward.
    const run = limbLen > 1 && d[D.SNAP] > 127 ? 0.8 : -1;
    let prev = root, prevRibs = null;
    for (let s = 1; s <= segs && prev >= 0; s++) {
      const u = s / segs;
      const band = pattern === 1 ? s % 4 < 2 : pattern === 2 ? u > 0.55 : false;
      prev = add(prev, s === 1 ? Math.PI : curl * 0.22, gap, {
        amp: s === 1 ? 0 : flex * (0.35 + 0.65 * u), phase: run * waves * u, bend: -2.2 / segs,
        size: 1.45 - 0.7 * u, color: band ? colorB : colorA, feed: s <= 2 ? mouth : 0,
      });
      const shape = Math.pow(Math.max(0, 1 - Math.abs(u - bulge) / (u < bulge ? bulge + 0.08 : 1.05 - bulge)), 1 / taper);
      const ribs = Math.round(wide * shape);
      const row = { '-1': [], 1: [] };
      for (const side of [-1, 1]) {
        let r = prev;
        for (let k = 0; k < ribs && r >= 0; k++) {
          r = add(r, k === 0 ? (side * Math.PI) / 2 : 0, gap * 0.9, {
            size: 1.1 - 0.12 * k, color: k === ribs - 1 && pattern === 3 ? colorB : band ? colorB : colorA, slow: 1.6, flesh: 1,
          });
          row[side].push(r);
          if (prevRibs && prevRibs[side][k] !== undefined) link(prevRibs[side][k], r);
        }
        // Legs, paddles, or whiskers along the side.
        if (limbLen > 0 && s > 1 && u >= zone && s % limbGap === 0) {
          const base = r;
          const first = side * (ribs > 0 ? limbAngle : limbAngle + Math.PI / 2);
          const L = Math.max(1, Math.round(limbLen * (1 - 0.5 * Math.abs(u - 0.5))));
          chain(base, L, first, gap * 0.95, (k) => ({
            amp: side * limbFlex * (k === 0 ? 0.8 : 0.35), phase: waves * 1.5 * u - k * 0.9 + (side > 0 ? limbPhase : 0), // legs row in a wave that runs forward
            size: 0.85 - 0.06 * k, color: k === L - 1 ? colorC : colorB, slow: 2, gy: side * 0.6,
          }));
        }
      }
      prevRibs = row;
    }
    // Tail: one long whip, or a fan of streamers.
    const forks = pick(d[D.FORK], 0, 4);
    const tail = 2 + (d[D.LIMB_LEN] >> 6) + (d[D.LENGTH] >> 7);
    for (let f = 0; f < forks; f++) {
      const a = forks === 1 ? 0 : (f / (forks - 1) - 0.5) * 2 * spread;
      chain(prev, tail, a, gap, (k) => ({ amp: flex, phase: run * waves * (1 + (k + 1) / segs), size: 0.85 - 0.08 * k, color: colorB, slow: 1.5, stiff: 0.6, angle: -a * 0.12 }));
    }
    // Hunters grow jaws. Others may grow feelers.
    const front = t.hunt > 0.3 ? 2 : Math.min(4, d[D.LIMB_ZONE] >> 6);
    if (front > 0) for (const side of [-1, 1]) {
      chain(root, front, side * (t.hunt > 0.3 ? 0.55 : 0.75), gap, (k) => ({
        amp: side * (t.hunt > 0.3 ? 0.3 : 0.12), angle: t.hunt > 0.3 ? -side * 0.55 : side * 0.12,
        size: t.hunt > 0.3 ? 1.2 : 0.6, color: colorC, slow: 2.5, feed: mouth,
      }));
    }
  } else if (t.plan === 1) {
    // Star: arms all around, from brittle stars to feathery ones.
    const arms = pick(d[D.ARMS], 3, 9);
    const segs = Math.max(3, Math.min(pick(d[D.LENGTH], 4, 14), Math.floor(100 / arms)));
    const ribs = d[D.WIDTH] > 150 ? 1 : 0;
    const twist = (pick(d[D.LIMB_PHASE], -2, 2) * Math.PI * 2) / arms;
    const ring = [];
    for (let a = 0; a < arms; a++) {
      const dir = (a / arms) * Math.PI * 2;
      let prev = root;
      for (let s = 1; s <= segs && prev >= 0; s++) {
        const u = s / segs;
        prev = add(prev, s === 1 ? dir : curl * 0.35, s === 1 ? gap * Math.max(1, arms / 6) : gap, {
          amp: flex * (s === 1 ? 0.5 : 0.9), phase: -waves * 0.6 * u + twist * a,
          gx: -0.7 * Math.cos(dir), gy: -0.7 * Math.sin(dir), rx: 0.85 * Math.sin(dir), ry: -0.85 * Math.cos(dir),
          size: 1.5 - 0.8 * u, color: pattern === 1 ? (s % 3 ? colorA : colorB) : u > 0.6 ? colorB : colorA,
          feed: s <= 2 ? mouth : u > 0.4 ? 1 : 0, // arms gather food, but only the middle bites
        });
        if (s === 1) ring.push(prev);
        if (ribs && s > 1 && s < segs && s % 2 === 0) for (const side of [-1, 1]) {
          chain(prev, 1 + (limbLen >> 2), side * (0.9 + spread * 0.4), gap * 0.9, () => ({ size: 0.7, color: colorB, slow: 2, stiff: 0.7 }));
        }
      }
    }
    if (arms > 2) for (let a = 0; a < arms; a++) link(ring[a], ring[(a + 1) % arms]);
  } else if (t.plan === 2) {
    // Jelly: a bell that squeezes, with trailing tentacles.
    const bell = pick(d[D.WIDTH], 3, 9);
    const open = lerp(d[D.BULGE], 1.25, 1.75);
    const turn = lerp(d[D.TAPER], 1.0, 1.9) / bell;
    const tent = pick(d[D.LENGTH], 3, 14);
    const every = 1 + (limbGap >> 1);
    const inner = { '-1': [], 1: [] };
    for (const side of [-1, 1]) {
      let r = root, hang = side * open; // direction this part of the bell points in
      for (let k = 0; k < bell && r >= 0; k++) {
        const a = k === 0 ? side * open : side * turn;
        if (k > 0) hang += side * turn;
        r = add(r, a, gap * 1.05, {
          amp: side * (0.12 + flex * 0.55), phase: -k * (0.25 + waves * 0.05), gy: -side * 0.8,
          size: 1.6 - 0.07 * k, color: pattern === 1 && k % 2 ? colorB : colorA, slow: 0.7,
        });
        inner[side].push(r);
        if ((k + 1) % every === 0 || k === bell - 1) {
          const len = Math.max(2, Math.round(tent * (0.6 + 0.4 * ((k * 7) % 3) / 2)));
          chain(r, len, side * Math.PI - hang, gap, (j) => ({ stiff: 0.22, size: 0.75 - 0.02 * j, color: j % 4 === 3 ? colorC : colorB, slow: 1.3, feed: j > 0 ? mouth : 0 }));
        }
      }
    }
    // Frilly middle arms.
    chain(root, 2 + (d[D.LIMB_LEN] >> 5), Math.PI, gap, (k) => ({ stiff: 0.45, size: 1.2 - 0.07 * k, color: colorC, feed: mouth }));
  } else if (t.plan === 3) {
    // Ring: a rolling ball of cells around a nucleus, often with beating hairs.
    const cells = pick(d[D.LENGTH], 7, 26);
    const lobes = pick(d[D.ARMS], 0, 6);
    const depth = lobes > 1 ? lerp(d[D.WIDTH], 0, 0.42) : 0;
    const radius = (cells * gap) / (Math.PI * 2);
    const hair = Math.min(4, limbLen);
    const hairs = Math.max(1, limbGap - 1);
    const metachron = pick(d[D.WAVES], 1, 4);
    const ring = [];
    for (let c = 0; c < cells; c++) {
      const dir = (c / cells) * Math.PI * 2;
      const r = radius * (1 + depth * Math.cos(dir * lobes));
      const id = add(root, dir, r, {
        size: 1.35, color: pattern === 0 ? colorA : pattern === 1 ? (c % 2 ? colorA : colorB) : c % Math.max(2, Math.round(cells / Math.max(2, lobes))) === 0 ? colorB : colorA,
        pump: flex * 0.55, phase: metachron * dir, slow: 0.5, stiff: 0.55, feed: hair ? 0 : mouth, flesh: 2,
      });
      ring.push(id);
      if (hair && c % hairs === 0) {
        chain(id, hair, curl * 0.6, gap * 0.95, (k) => ({
          amp: 0.25 + limbFlex * 0.6, phase: metachron * dir - k * 1.1, size: 0.75 - 0.06 * k, color: colorB, slow: 2,
          gx: -0.7 * Math.cos(dir), gy: -0.7 * Math.sin(dir), rx: 0.85 * Math.sin(dir), ry: -0.85 * Math.cos(dir), feed: mouth,
        }));
      }
    }
    for (let c = 0; c < cells; c++) link(ring[c], ring[(c + 1) % cells]);
    if (cells > 13) {
      const core = Math.floor(cells / 3);
      for (let c = 0; c < core; c++) add(root, ((c + 0.5) / core) * Math.PI * 2, radius * 0.45, { size: 1.1, color: colorC, slow: 0.4, flesh: 2 });
    }
  } else {
    // Frond: branches that branch again, like coral, ferns, and sea fans.
    const levels = pick(d[D.TAPER], 2, 4);
    const kids = pick(d[D.FORK], 2, 3);
    const seg = pick(d[D.LENGTH], 2, 6);
    const stems = pick(d[D.ARMS], 1, 5);
    const branch = (from, level, dir, phase) => {
      const L = Math.max(1, Math.round(seg * Math.pow(0.8, level)));
      const end = chain(from, L, dir, gap, (k) => ({
        amp: flex * 0.45, phase: phase - k * 0.35, angle: curl * 0.12, size: 1.45 - level * 0.25, slow: 1,
        color: level >= levels - 1 ? colorB : level ? colorA : colorC, feed: level >= levels - 1 ? mouth : 0,
      }));
      if (end < 0 || level + 1 >= levels) return;
      for (let b = 0; b < kids; b++) branch(end, level + 1, (b / (kids - 1) - 0.5) * 2 * spread, phase - 0.6 - b * 0.3);
    };
    for (let s = 0; s < stems; s++) branch(root, 0, (s / stems) * Math.PI * 2 + (stems === 1 ? Math.PI : 0), s * 1.7);
  }

  return finish(nodes, links, t);
}

// Put the specks in growth order and pack everything into flat arrays.
function finish(nodes, links, t) {
  const order = nodes.map((_, i) => i).sort((a, b) => nodes[a].ord - nodes[b].ord || a - b);
  const place = new Int16Array(nodes.length);
  order.forEach((old, now) => { place[old] = now; });
  const N = nodes.length;
  const f = () => new Float32Array(N);
  const b = {
    N, traits: t, parent: new Int16Array(N), angle: f(), len: f(), size: f(), amp: f(), phase: f(),
    bend: f(), gx: f(), gy: f(), rx: f(), ry: f(), stiff: f(), pump: f(), color: new Uint8Array(N), feed: new Uint8Array(N), loose: new Uint8Array(N),
    grain: new Int16Array(N), // whose direction the water sees; -1 means smooth all round
    restX: f(), restY: f(), links: null, linkLen: null, reach: 0,
  };
  const dir = f();
  for (let i = 0; i < N; i++) {
    const n = nodes[order[i]];
    const p = n.parent < 0 ? -1 : place[n.parent];
    b.parent[i] = p;
    for (const k of ['angle', 'len', 'size', 'amp', 'phase', 'bend', 'gx', 'gy', 'rx', 'ry', 'stiff', 'pump', 'color', 'feed']) b[k][i] = n[k];
    if (p < 0) continue;
    // Floppy pieces, and anything hanging off them, trail instead of posing.
    b.grain[i] = n.flesh === 2 ? -1 : n.flesh === 1 ? b.grain[p] : i;
    b.loose[i] = n.stiff < 0.5 || b.loose[p] ? 1 : 0;
    dir[i] = dir[p] + n.angle;
    b.restX[i] = b.restX[p] + Math.cos(dir[i]) * n.len;
    b.restY[i] = b.restY[p] + Math.sin(dir[i]) * n.len;
    b.reach = Math.max(b.reach, Math.hypot(b.restX[i], b.restY[i]));
  }
  b.links = new Int16Array(links.length * 2);
  b.linkLen = new Float32Array(links.length);
  links.forEach(([p, q], i) => {
    const a = place[p], c = place[q];
    b.links[i * 2] = a;
    b.links[i * 2 + 1] = c;
    b.linkLen[i] = Math.hypot(b.restX[a] - b.restX[c], b.restY[a] - b.restY[c]);
  });
  return b;
}

// ---------- Inheritance ----------

const reflect = (v) => (v < 0 ? -v : v > 255 ? 510 - v : v);

// A child's DNA: a copy with a few copying mistakes.
export function mutateDna(dna, rng, rate = 0.14, size = 28) {
  const out = dna.slice();
  let changed = false;
  for (let i = 0; i < DNA_SIZE; i++) {
    if (rng() >= rate) continue;
    // Mostly small changes. Very rarely, a big jump.
    const v = rng() < 0.05 ? rng() * 255 : out[i] + (rng() + rng() + rng() - 1.5) * 2 * size;
    out[i] = Math.round(Math.max(0, Math.min(255, reflect(v))));
    if (out[i] !== dna[i]) changed = true;
  }
  return changed ? out : dna;
}

export function randomDna(rng, plan = Math.floor(rng() * 5)) {
  const d = Array.from({ length: DNA_SIZE }, () => Math.floor(rng() * 256));
  d[D.PLAN] = Math.min(255, Math.floor((plan + 0.2 + rng() * 0.6) * 51.2));
  return d;
}

// How different two creatures are. About 0 for siblings, over 1 for strangers.
export function dnaDistance(a, b) {
  let s = 0;
  for (let i = 1; i < DNA_SIZE; i++) s += Math.abs(a[i] - b[i]);
  return s / (DNA_SIZE * 40) + (planOf(a) !== planOf(b) ? 1 : 0);
}

// A child of two parents of the same body plan: runs of DNA from each.
export function crossDna(a, b, rng) {
  let from = rng() < 0.5;
  return a.map((v, i) => { if (rng() < 0.18) from = !from; return i === 0 || from ? v : b[i]; });
}

// ---------- Plain words ----------

// What kind of animal this is, for field notes and the Lab. Always plural.
export function describeKind(d) {
  const t = traits(d);
  const legs = Math.round(lerp(d[D.LIMB_LEN], -2, 7));
  const long = d[D.LENGTH] > 140, wide = d[D.WIDTH] > 110;
  let noun;
  if (t.plan === 0) noun = legs > 2 ? (wide ? 'paddlers' : 'crawlers') : wide ? (long ? 'flatworms' : 'fish') : 'eels';
  else if (t.plan === 1) noun = d[D.ARMS] < 70 ? 'sea stars' : long ? 'brittle stars' : 'sunstars';
  else if (t.plan === 2) noun = d[D.LENGTH] > 170 ? 'long jellies' : 'jellies';
  else if (t.plan === 3) noun = legs > 0 ? 'hairy rollers' : 'rollers';
  else noun = t.sun > 0.3 ? 'sea ferns' : 'corals';
  return t.hunt > 0.3 ? `hunting ${noun}` : noun;
}

// How different two grown bodies look. Under 0.3 is hard to notice, over 1 is obvious.
export function lookGap(a, b, colors) {
  const p = grow(a, colors), q = grow(b, colors);
  let paint = 0;
  const n = Math.min(p.N, q.N);
  for (let s = 0; s < n; s++) if (p.color[s] !== q.color[s]) paint++;
  return Math.abs(p.N - q.N) / 50 + Math.abs(p.reach - q.reach) / 0.09 + (describeKind(a) !== describeKind(b) ? 0.6 : 0) + (0.4 * paint) / n;
}

// What changed, in a few plain words, such as "Eels became crawlers".
export function describeChange(a, b, colors) {
  const from = describeKind(a), to = describeKind(b);
  const p = grow(a, colors), q = grow(b, colors);
  let text;
  if (from !== to) text = `${from} became ${to}`;
  else if (q.N > p.N * 1.25) text = `${from} grew bigger`;
  else if (q.N < p.N * 0.8) text = `${from} shrank`;
  else if (q.traits.beat > p.traits.beat * 1.35) text = `${from} got faster`;
  else if (q.color[1] !== p.color[1]) text = `${from} changed color`;
  else text = `${from} changed shape`;
  return text[0].toUpperCase() + text.slice(1);
}
