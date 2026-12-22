// Offline search for "founder species": the best dishes we can find.
//
//   node tools/find-founders.mjs search <seed> <candidates> <seconds>
//       Writes test-shots/cand-<seed>.json. Run several at once with different seeds.
//   node tools/find-founders.mjs list [count]
//   node tools/find-founders.mjs pick <numbers from the list, comma separated>
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(join(root, 'app/js', p)).href);
const { wildGenes, addCreatures, encodeGenes, decodeGenes } = await imp('genes.js');
const { evaluate, isGood, livingNote } = await imp('analyze.js');
const { Sim } = await imp('sim.js');
const { speciesName } = await imp('names.js');
const { mulberry32 } = await imp('rng.js');
const outDir = join(root, 'test-shots');
mkdirSync(outDir, { recursive: true });
const [mode, a1, a2, a3] = process.argv.slice(2);

function candidates() {
  return readdirSync(outDir).filter((f) => /^cand-\d+\.json$/.test(f)).sort()
    .flatMap((f) => JSON.parse(readFileSync(join(outDir, f), 'utf8'))).sort((a, b) => b.score - a.score);
}

if (mode === 'search') {
  // Quick tests first, then full-size dish time. We want several kinds still
  // alive, different abilities, lively wild specks, and plenty of swimming.
  const seed = +(a1 || 1), N = +(a2 || 8), secs = +(a3 || 60);
  const rng = mulberry32(seed * 9973);
  const found = [];
  const until = Date.now() + 50000; // stay under a minute
  for (let i = 0; i < N && Date.now() < until; i++) {
    const wild = wildGenes(rng, { maxSpecies: 6 });
    if (!isGood(evaluate(wild, { steps: 240 }), 0.4)) continue;
    const g = addCreatures(wild, rng), quick = evaluate(g);
    if (quick.score < 0.65 || quick.load > 45) continue;
    const sim = new Sim({ width: 1.16, height: 2.32, count: 4800, genes: g, seed: g.seed });
    let speed = 0, looks = 0, kinds = 0;
    for (let k = 1; k <= secs * 60; k++) {
      sim.step(1 / 60);
      if (k % 120) continue;
      looks++;
      kinds += sim.life.census().length;
      speed += sim.life.list.reduce((a, c) => a + Math.hypot(c.vx, c.vy), 0) / sim.life.list.length;
    }
    const plans = new Set(sim.life.list.map((c) => c.line)).size;
    const size = sim.life.list.reduce((a, c) => a + c.count, 0) / sim.life.list.length;
    kinds /= looks; speed /= looks;
    found.push({ code: encodeGenes(g), note: livingNote(g), plans, kinds, speed, size, score: plans / 4 + Math.min(1, kinds / 5) + Math.min(1, speed / 0.06) + quick.stir * 4 });
  }
  writeFileSync(join(outDir, `cand-${seed}.json`), JSON.stringify(found));
  console.log(`seed ${seed}: kept ${found.length} of ${N}, best ${Math.max(...found.map((f) => f.score)).toFixed(2)}`);
} else if (mode === 'list') {
  // The best candidates as plain codes, for tools/contact.mjs, to judge by eye.
  const all = candidates().slice(0, +(a1 || 24));
  all.forEach((c, i) => console.error(i, c.score.toFixed(2), `plans ${c.plans} kinds ${c.kinds.toFixed(1)} speed ${c.speed.toFixed(3)} size ${c.size.toFixed(0)}`, c.note));
  console.log(JSON.stringify(all.map((c) => c.code)));
} else if (mode === 'pick') {
  // pick 3,0,7,...  the chosen numbers from "list", best first
  const all = candidates();
  const picked = a1.split(',').map((i) => all[+i]);
  const calmest = picked.slice().sort((a, b) => a.speed - b.speed)[0];
  const lines = picked.map((c) => `  { code: '${c.code}', note: '${c.note}'${c === calmest ? ', calm: true' : ''} }, // ${speciesName(decodeGenes(c.code))}`);
  writeFileSync(join(root, 'app/js/founders.js'), `// Founder species, found by an offline search (tools/find-founders.mjs) and
// picked by eye. The first one is shown on a first visit.
export const FOUNDERS = [
${lines.join('\n')}
];
`);
  console.log(`kept ${picked.length}`);
} else {
  console.log('usage: search <seed> <candidates> <seconds> | list [count] | pick <numbers>');
}
