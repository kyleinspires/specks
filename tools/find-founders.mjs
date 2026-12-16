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
const rng = mulberry32(+(process.argv[4] || 20261215));
const found = [];
const t0 = Date.now();
for (let i = 0; i < N; i++) {
  const g = randomGenes(rng);
  const f = evaluate(g);
  if (f.verdict !== 'alive' || f.score < 0.5) continue;
  // Confirm with a bigger, longer run so we only keep dishes that stay lively.
  const f2 = evaluate(g, { count: 2000, steps: 600 });
  if (f2.verdict !== 'alive') continue;
  found.push({ g, f: f2, score: Math.min(f.score, f2.score) });
  if (i % 50 === 0) process.stderr.write(`${i}/${N} found ${found.length} (${((Date.now() - t0) / 1000).toFixed(0)}s)\n`);
}
found.sort((a, b) => b.score - a.score);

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
console.log(`searched ${N}, alive and good: ${found.length}, kept ${picked.length}`);
