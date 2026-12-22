// What the New button would give: codes for tools/contact.mjs. node tools/new-codes.mjs <seed> <count> <out.json>
import { writeFileSync } from 'node:fs';
import { mulberry32 } from '../app/js/rng.js';
import { wildGenes, addCreatures, encodeGenes } from '../app/js/genes.js';
import { evaluate, isGood } from '../app/js/analyze.js';
import { planOf, describeKind } from '../app/js/creatures.js';
const [seed, count, out] = process.argv.slice(2);
const rng = mulberry32(+seed * 7717), codes = [];
let avoid = [];
while (codes.length < +count) {
  const wild = wildGenes(rng);
  if (!isGood(evaluate(wild, { steps: 240 }), 0.25)) continue;
  const g = addCreatures(wild, rng, { avoid }), f = evaluate(g);
  if (f.verdict !== 'alive' || f.score < 0.5) continue;
  avoid = [...g.c.map(planOf), ...avoid].slice(0, 5);
  console.log(seed, codes.length, f.score.toFixed(2), f.load.toFixed(0), g.c.map(describeKind).join(', '));
  codes.push(encodeGenes(g));
}
writeFileSync(out, JSON.stringify(codes));
