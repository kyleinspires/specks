// Run dishes in fast-forward and report how life is doing.
// node tools/evolve.mjs <first seed> <dishes> <seconds of dish time> [out.json]
// With an output file, saves the DNA of lines that lasted (see make-pool.mjs).
import { writeFileSync } from 'node:fs';
import { livingGenes } from '../app/js/genes.js';
import { mulberry32 } from '../app/js/rng.js';
import { Sim, worldSizeForAspect } from '../app/js/sim.js';
import { PLANS, describeKind } from '../app/js/creatures.js';
const [seed, dishes, secs, out] = process.argv.slice(2);
const kept = [];
for (let d = +seed; d < +seed + +dishes; d++) {
  const g = livingGenes(mulberry32(d * 7919));
  const { W, H } = worldSizeForAspect(0.5);
  const sim = new Sim({ width: W, height: H, count: 3000, genes: g, seed: g.seed });
  const L = sim.life, t0 = performance.now(), rows = [], news = [];
  for (let i = 1; i <= +secs * 60; i++) {
    sim.step(1 / 60);
    if (i % 60 === 0) { const s = L.news(); if (s) news.push(`${i / 60}s ${describeKind(s.sample.dna)}`); }
    if (i % Math.round(+secs * 60 / 5) === 0) {
      const cs = L.census(), plans = new Array(5).fill(0);
      for (const c of L.list) plans[c.body.traits.plan]++;
      rows.push(`${i / 60}s:${L.list.length}c/${cs.length}sp/${Math.round(100 * L.list.reduce((a, c) => a + c.count, 0) / sim.n)}% [${plans.join(' ')}]`);
    }
  }
  const s = L.stats;
  console.log(`dish ${d} ${((performance.now() - t0) / (+secs * 60)).toFixed(2)}ms/step | ${rows.join(' ')} | born ${s.born} starved ${s.starved} old ${s.old} bites ${s.bites} spores ${s.spores} gen ${s.maxGen} | new species: ${news.join(', ') || 'none'}`);
  if (out) for (const c of L.census()) {
    const k = c.sample;
    kept.push({ dna: k.dna, plan: PLANS[k.body.traits.plan], gen: c.gen, count: c.count, N: k.body.N, dish: d });
  }
}
if (out) writeFileSync(out, JSON.stringify(kept));
