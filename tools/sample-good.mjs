// Print N random dishes that pass the quality check, as JSON codes. node tools/sample-good.mjs 12 [minScore] [seed]
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const imp = (p) => import(pathToFileURL(join(process.cwd(), 'app/js', p)).href);
const { randomGenes, encodeGenes } = await imp('genes.js');
const { evaluate } = await imp('analyze.js');
const { mulberry32 } = await imp('rng.js');
const n = +(process.argv[2] || 12), min = +(process.argv[3] || 0.3);
const rng = mulberry32(+(process.argv[4] || 7));
const out = [], meta = [];
while (out.length < n) {
  const g = randomGenes(rng);
  const f = evaluate(g);
  if (f.verdict !== 'alive' || f.score < min) continue;
  out.push(encodeGenes(g));
  meta.push(`${out.length - 1}: ${f.score.toFixed(2)} cl ${f.clustered.toFixed(2)} n ${f.clusters.toFixed(1)} sz ${f.meanSize.toFixed(0)} sp ${f.speed.toFixed(2)} ch ${f.change.toFixed(2)} coh ${f.coherence.toFixed(2)} spin ${f.spin.toFixed(2)} | ${f.note}`);
}
console.error(meta.join('\n'));
console.log(JSON.stringify(out));
