import { test } from 'node:test';
import assert from 'node:assert/strict';
import { livingGenes, encodeGenes, decodeGenes, mutateGenes, driftGenes, resizeSpecies, cloneGenes } from '../../app/js/genes.js';
import { randomDna, grow, mutateDna, MAX_NODES } from '../../app/js/creatures.js';
import { speciesName } from '../../app/js/names.js';
import { evaluate } from '../../app/js/analyze.js';
import { mulberry32 } from '../../app/js/rng.js';
import { Sim } from '../../app/js/sim.js';
import { FOUNDERS } from '../../app/js/founders.js';
import { CLASSICS, FIRST_CREATURES } from '../../app/js/classics.js';
import { readFileSync } from 'node:fs';
import { randomLongDna, nudgeDna, lookGap, planOf, PLANS } from '../../app/js/creatures.js';
import { fingerprint, FILE } from '../../tools/fingerprint.mjs';

const dish = (g, count = 2000) => new Sim({ width: 0.7, height: 1.15, count, genes: g, seed: g.seed });

// Every speck belongs to exactly one place, and every body knows its specks.
function checkBooks(sim) {
  const seen = new Set();
  for (const c of sim.life.list) {
    let count = 0;
    c.slots.forEach((id, s) => {
      if (id < 0) return;
      count++;
      assert.ok(!seen.has(id), 'a speck is in two bodies');
      seen.add(id);
      assert.equal(sim.id[sim.where[id]], id);
      assert.equal(sim.own[sim.where[id]], c.num);
      if (s > 0) assert.ok(c.slots[c.body.parent[s]] >= 0, 'a piece is floating free of its body');
    });
    assert.equal(count, c.count);
  }
  for (let i = 0; i < sim.n; i++) {
    assert.ok(Number.isFinite(sim.x[i]) && Number.isFinite(sim.vy[i]));
    assert.ok(sim.x[i] >= 0 && sim.x[i] <= sim.W + 1e-6 && sim.y[i] >= 0 && sim.y[i] <= sim.H + 1e-6);
    if (sim.own[i]) assert.ok(seen.has(sim.id[i]), 'a speck belongs to nobody alive');
  }
}

test('living genes -> link -> genes is exact, and links stay short', () => {
  const rng = mulberry32(1);
  for (let i = 0; i < 300; i++) {
    const g = livingGenes(rng);
    const code = encodeGenes(g);
    assert.deepEqual(decodeGenes(code), g);
    assert.ok(code.length < 560);
  }
});

test('old and new founders all open', () => {
  for (const f of FOUNDERS) assert.ok(decodeGenes(f.code).w && decodeGenes(f.code).c.length >= 2);
  for (const f of FIRST_CREATURES) assert.ok(!decodeGenes(f.code).w && decodeGenes(f.code).c.length >= 4);
  for (const f of CLASSICS) assert.equal(decodeGenes(f.code).c.length, 0);
});

test('any DNA grows a sound body', () => {
  const rng = mulberry32(2);
  for (let i = 0; i < 3000; i++) {
    const b = grow(i % 3 ? randomLongDna(rng) : randomDna(rng), 3 + (i % 6));
    assert.equal(new Set(b.keys).size, b.N, 'two pieces share a name');
    assert.ok(b.N >= 3 && b.N <= MAX_NODES);
    for (let s = 1; s < b.N; s++) assert.ok(b.parent[s] >= 0 && b.parent[s] < s && Number.isFinite(b.restX[s]) && b.len[s] > 0);
  }
});

test('a minute of life keeps its books straight, and creatures eat and breed', () => {
  const sim = dish(livingGenes(mulberry32(21)));
  const n = sim.n;
  for (let i = 1; i <= 3600; i++) { sim.step(1 / 60); if (i % 300 === 0) checkBooks(sim); }
  assert.equal(sim.n, n);
  assert.ok(sim.life.stats.eaten > 100);
  assert.ok(sim.life.stats.born > 0);
  assert.ok(sim.life.list.length >= 3);
  let wild = 0;
  for (let i = 0; i < sim.n; i++) if (sim.wild[sim.id[i]]) { wild++; assert.equal(sim.own[i], 0, 'a wild speck is in a body'); }
  assert.ok(wild > sim.n * 0.15, 'wild specks last');
});

test('mutating, recoloring, resizing, and thinning a living dish is safe', () => {
  const rng = mulberry32(5);
  let g = livingGenes(rng, { n: 5 });
  const sim = dish(g);
  for (let k = 0; k < 12; k++) {
    g = k % 4 === 3 ? resizeSpecies(g, 3 + (k % 5), rng) : mutateGenes(g, rng);
    sim.setGenes(g, { slowly: k % 2 === 0 });
    checkBooks(sim);
    sim.setCount(k % 2 ? 1500 : 2200);
    sim.resize(0.6 + 0.02 * k, 1.2);
    for (let i = 0; i < 60; i++) sim.step(k % 2 ? 1 / 20 : 1 / 120);
    checkBooks(sim);
  }
});

test('a living mutant is related and its creatures really change', () => {
  const rng = mulberry32(6);
  for (let i = 0; i < 60; i++) {
    const p = livingGenes(rng), c = mutateGenes(p, rng);
    assert.notDeepEqual(c.c, p.c);
    assert.equal(c.c.length, p.c.length);
    assert.equal(speciesName(c).split(' ')[0], speciesName(p).split(' ')[0]);
  }
});

test('home dish drift also changes creatures, the same way every time', () => {
  const g = livingGenes(mulberry32(7));
  const a = driftGenes(g, 214);
  assert.deepEqual(driftGenes(driftGenes(g, 100), 114), a);
  assert.notDeepEqual(a.c, g.c);
  for (const d of a.c) for (const v of d) assert.ok(v >= 0 && v <= 255);
});

test('selection works: creatures that can not use food die out, the rest live on', () => {
  // The first dish with enough creatures to split into two fair groups.
  let sim, seed = 33;
  do sim = dish(livingGenes(mulberry32(seed++))); while (sim.life.list.length < 12);
  const unlucky = sim.life.list.filter((_, i) => i % 2 === 0);
  // Same bodies, same dish, but food and light do nothing for them.
  for (const c of unlucky) c.body = { ...c.body, traits: { ...c.body.traits, onTaste: 0, offTaste: 0, sun: 0, hunt: 0 } };
  const lucky = sim.life.list.length - unlucky.length;
  for (let i = 0; i < 2400; i++) sim.step(1 / 60);
  assert.ok(unlucky.length >= 3 && lucky >= 3);
  const left = unlucky.filter((c) => sim.life.list.includes(c)).length;
  assert.ok(left <= unlucky.length * 0.25, `${left} of ${unlucky.length} left`);
  assert.ok(sim.life.list.length > 5);
  checkBooks(sim);
});

test('random new dishes come up alive', () => {
  const rng = mulberry32(9);
  let alive = 0;
  for (let i = 0; i < 8; i++) if (evaluate(livingGenes(rng)).verdict === 'alive') alive++;
  assert.ok(alive >= 7, `${alive} of 8`);
});

test('children differ a little from their parents', () => {
  const rng = mulberry32(10), d = randomDna(rng);
  let changed = 0;
  for (let i = 0; i < 100; i++) if (mutateDna(d, rng) !== d) changed++;
  assert.ok(changed > 80);
});

test('dishes from old links run exactly as they always did', () => {
  for (const { code, print } of JSON.parse(readFileSync(FILE))) assert.equal(fingerprint(code), print, code.slice(0, 20));
});

test('a gentle mutation shows, but it is still the same animal', () => {
  const rng = mulberry32(12);
  for (let plan = 0; plan < PLANS.length; plan++) for (let i = 0; i < 40; i++) {
    const d = randomLongDna(rng, plan), e = nudgeDna(d, 5, rng);
    assert.equal(planOf(e), plan);
    const gap = lookGap(d, e, 5);
    assert.ok(gap > 0.03 && gap < 0.9, `${PLANS[plan]} ${gap}`);
  }
});

test('Mutate reshapes the living, and replaces nobody', () => {
  const g = livingGenes(mulberry32(21)), sim = dish(g, 2400);
  for (let i = 0; i < 120; i++) sim.step(1 / 60);
  const before = sim.life.list.slice(), bodies = before.map((c) => c.body);
  sim.setGenes(mutateGenes(g, mulberry32(3)), { slowly: true });
  assert.deepEqual(sim.life.list, before);
  checkBooks(sim);
  for (let i = 0; i < 240; i++) sim.step(1 / 60);
  checkBooks(sim);
  assert.ok(before.every((c, i) => !c.morph && c.body !== bodies[i]));
});
