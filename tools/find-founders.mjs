// Offline search for "founder species": the best dishes we can find.
//
//   node tools/find-founders.mjs search <seed> <candidates> <longRuns>
//       Writes test-shots/cand-<seed>.json. Run several at once with different seeds.
//   node tools/find-founders.mjs pick [keep]
//       Merges every cand-*.json and writes app/js/founders.js.
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(join(root, 'app/js', p)).href);
const { randomGenes, encodeGenes, decodeGenes } = await imp('genes.js');
const { evaluate } = await imp('analyze.js');
const { speciesName } = await imp('names.js');
const { mulberry32 } = await imp('rng.js');
const outDir = join(root, 'test-shots');
mkdirSync(outDir, { recursive: true });
const [mode, a1, a2, a3] = process.argv.slice(2);

if (mode === 'search') {
  const seed = +(a1 || 1), N = +(a2 || 400), LONG = +(a3 || 40);
  const rng = mulberry32(seed);
  const stage1 = [];
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const g = randomGenes(rng);
    const f = evaluate(g);
    if (f.verdict === 'alive' && f.score >= 0.5) stage1.push({ g, f });
  }
  stage1.sort((a, b) => b.f.score - a.f.score || b.f.change - a.f.change);
  // Stage 2: a long run (25 seconds of dish time, at full density) so we only
  // keep dishes that stay lively, not ones that settle into a few quiet lumps.
  const found = [];
  for (const c of stage1.slice(0, LONG)) {
    const f2 = evaluate(c.g, { count: 2400, steps: 1500 });
    if (f2.verdict !== 'alive') continue;
    found.push({ code: encodeGenes(c.g), note: c.f.note, score: Math.min(c.f.score, f2.score), late: f2.change * Math.min(12, f2.clusters), n: c.g.n, speed: f2.speed, fill: f2.clustered });
  }
  writeFileSync(join(outDir, `cand-${seed}.json`), JSON.stringify(found));
  console.log(`seed ${seed}: ${N} tried, ${stage1.length} passed stage 1, ${found.length} stayed lively (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
} else if (mode === 'pick') {
  const KEEP = +(a1 || 16);
  const all = readdirSync(outDir).filter((f) => /^cand-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(readFileSync(join(outDir, f), 'utf8')));
  all.sort((a, b) => b.score - a.score || b.late - a.late);
  const picked = [];
  const nouns = new Map(), counts = new Map();
  for (const c of all) {
    const noun = c.note.split(' ')[1];
    if ((nouns.get(noun) || 0) >= 3 || (counts.get(c.n) || 0) >= 4) continue;
    nouns.set(noun, (nouns.get(noun) || 0) + 1);
    counts.set(c.n, (counts.get(c.n) || 0) + 1);
    picked.push(c);
    if (picked.length >= KEEP) break;
  }
  const calmest = picked.slice().sort((a, b) => a.speed - b.speed)[0];
  const lines = picked.map((c) => `  { code: '${c.code}', note: '${c.note}'${c === calmest ? ', calm: true' : ''} }, // ${speciesName(decodeGenes(c.code))}, score ${c.score.toFixed(2)}, ${c.n} species`);
  const out = `// Founder species, found by an offline search (tools/find-founders.mjs).
// The first one is shown on a first visit.
export const FOUNDERS = [
${lines.join('\n')}
];
`;
  writeFileSync(join(root, 'app/js/founders.js'), out);
  console.log(out);
  console.log(`${all.length} candidates, kept ${picked.length}`);
} else {
  console.log('usage: search <seed> <candidates> <longRuns> | pick [keep]');
}
