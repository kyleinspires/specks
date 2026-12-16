// Offline search for "founder species": the best dishes we can find.
// Usage: node tools/find-founders.mjs [candidates] [keep]
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(join(root, 'app/js', p)).href);
const { randomGenes, encodeGenes } = await imp('genes.js');
const { evaluate } = await imp('analyze.js');
const { speciesName } = await imp('names.js');
const { mulberry32 } = await imp('rng.js');

const N = +(process.argv[2] || 400);
const KEEP = +(process.argv[3] || 16);
const LONG = +(process.argv[5] || 120);
const rng = mulberry32(+(process.argv[4] || 20261215));
const stage1 = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const g = randomGenes(rng);
  const f = evaluate(g);
  if (f.verdict === 'alive' && f.score >= 0.5) stage1.push({ g, f });
  if (i % 200 === 0) process.stderr.write(`stage 1: ${i}/${N}, ${stage1.length} good (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
}
stage1.sort((a, b) => b.f.score - a.f.score || b.f.change - a.f.change);
// Stage 2: a long run (25 seconds of dish time, at full density) so we only
// keep dishes that stay lively, not ones that settle into a few quiet lumps.
const found = [];
for (const [k, c] of stage1.slice(0, LONG).entries()) {
  const f2 = evaluate(c.g, { count: 2400, steps: 1500 });
  if (k % 20 === 0) process.stderr.write(`stage 2: ${k}/${Math.min(LONG, stage1.length)} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
  if (f2.verdict !== 'alive') continue;
  found.push({ g: c.g, f: c.f, f2, score: Math.min(c.f.score, f2.score), late: f2.change * Math.min(12, f2.clusters) });
}
found.sort((a, b) => b.score - a.score || b.late - a.late);

// Variety: limit how many share the same kind of field note or species count.
const picked = [];
const kinds = new Map();
const counts = new Map();
for (const c of found) {
  const kind = c.f.note.split(' ').slice(1).join(' ');
  if ((kinds.get(kind) || 0) >= 2) continue;
  if ((counts.get(c.g.n) || 0) >= 4) continue;
  kinds.set(kind, (kinds.get(kind) || 0) + 1);
  counts.set(c.g.n, (counts.get(c.g.n) || 0) + 1);
  picked.push(c);
  if (picked.length >= KEEP) break;
}
const calmest = picked.slice().sort((a, b) => a.f.speed - b.f.speed)[0];
const lines = picked.map((c) => {
  const extra = c === calmest ? ', calm: true' : '';
  return `  { code: '${encodeGenes(c.g)}', note: '${c.f.note}'${extra} }, // ${speciesName(c.g)}, score ${c.score.toFixed(2)}, ${c.g.n} species`;
});
const out = `// Founder species, found by an offline search (tools/find-founders.mjs).
// The first one is shown on a first visit.
export const FOUNDERS = [
${lines.join('\n')}
];
`;
writeFileSync(join(root, 'app/js/founders.js'), out);
console.log(out);
console.log(`searched ${N}, stage 1 good: ${stage1.length}, stayed lively: ${found.length}, kept ${picked.length}`);
for (const c of picked) console.log(speciesName(c.g), 'late clusters', c.f2.clusters.toFixed(1), 'change', c.f2.change.toFixed(2), 'speed', c.f2.speed.toFixed(2));
