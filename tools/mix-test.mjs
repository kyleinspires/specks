// How life goes in mixed dishes, in fast-forward: who lasts, and how much of the
// dish stays wild. node tools/mix-test.mjs <first seed> <dishes> <seconds of dish time>
import { livingGenes } from '../app/js/genes.js';
import { mulberry32 } from '../app/js/rng.js';
import { Sim } from '../app/js/sim.js';
import { describeKind } from '../app/js/creatures.js';
const [seed = 1, dishes = 2, secs = 60] = process.argv.slice(2).map(Number);
for (let d = seed; d < seed + dishes; d++) {
  const g = livingGenes(mulberry32(d * 7919));
  const sim = new Sim({ width: 1.16, height: 2.32, count: 4800, genes: g, seed: g.seed }), L = sim.life, rows = [];
  const look = (s) => rows.push(`${s}s ${L.list.length}c ${Math.round((100 * L.list.reduce((a, c) => a + c.count, 0)) / sim.n)}% [${g.c.map((_, k) => L.list.filter((c) => c.line === k).length).join(' ')}]`);
  look(0);
  const t0 = performance.now();
  for (let i = 1; i <= secs * 60; i++) { sim.step(1 / 60); if (i % (secs * 15) === 0) look(i / 60); }
  const v = L.list.map((c) => Math.hypot(c.vx, c.vy)).sort((a, b) => a - b)[L.list.length >> 1];
  console.log(`${d} ${((performance.now() - t0) / secs / 60).toFixed(2)}ms fill ${Math.round(sim.params.fill * 100)}% speed ${v.toFixed(3)} | ${g.c.map((x) => describeKind(x)).join(', ')}\n   ${rows.join(' | ')} | wild ${Math.round((100 * sim.wilds) / sim.n)}% of ${Math.round(100 * sim.params.wild)}% load ${sim.load().toFixed(0)} | born ${L.stats.born} starved ${L.stats.starved} old ${L.stats.old} bites ${L.stats.bites} stings ${L.stats.stings || 0} spores ${L.stats.spores} gen ${L.stats.maxGen}`);
}
