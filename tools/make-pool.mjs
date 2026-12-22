// Breed the starting gene pool (app/js/pool.js). New dishes draw their creatures
// from it, then cross and mutate them.
//
//   node tools/make-pool.mjs screen <plan 0-4> <tries>   find random bodies that can swim
//   node tools/make-pool.mjs live <round> <seed> <secs>  let them compete in one dish
//   node tools/make-pool.mjs pick [per plan]             keep a varied set of survivors
// Run the screen steps side by side, then many live steps, then pick.
// The newer body plans (5 to 7) have their own steps, in mixed dishes:
//   node tools/make-pool.mjs screen <plan 5-7> <tries>
//   node tools/make-pool.mjs mixed <seed> <secs>
//   node tools/make-pool.mjs pick-mixed [per plan]
import { writeFileSync, readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { randomDna, randomLongDna, dnaDistance, grow, traits, MAX_NODES, PLANS } from '../app/js/creatures.js';
import { randomGenes, livingGenes } from '../app/js/genes.js';
import { mulberry32 } from '../app/js/rng.js';
import { Sim } from '../app/js/sim.js';
import { swim } from './swim-test.mjs';

const dir = 'test-shots/contact-pool';
mkdirSync(dir, { recursive: true });
const [mode, a, b, c] = process.argv.slice(2);
const read = (re) => readdirSync(dir).filter((f) => re.test(f)).flatMap((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));

// A varied set: always take the one least like those already taken.
function varied(list, count, gap = 0) {
  const out = [];
  const rest = list.slice();
  while (out.length < count && rest.length) {
    let best = 0, bestV = -1;
    rest.forEach((r, i) => {
      const d = out.length ? Math.min(...out.map((o) => dnaDistance(o.dna, r.dna))) : 1;
      const v = d < gap ? -0.5 : Math.min(d, 1) * (0.5 + r.score);
      if (v > bestV) { bestV = v; best = i; }
    });
    if (bestV < 0) break;
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}

if (mode === 'screen') {
  const plan = +a, rng = mulberry32(plan * 977 + 5), found = [];
  for (let k = 0; k < +b; k++) {
    const dna = plan > 4 ? randomLongDna(rng, plan) : randomDna(rng, plan);
    const body = grow(dna, 5);
    if (body.N < (plan === 7 ? 4 : 14) || body.N >= MAX_NODES) continue; // too small, or cut short
    const s = swim(dna, { secs: 3 });
    // Corals may stay put. Everyone else has to get somewhere.
    if (s.fwd < (plan === 4 ? -0.01 : 0.006) || s.worst > 1.6) continue;
    found.push({ dna, plan, fwd: s.fwd, N: body.N, score: Math.min(1, s.fwd / 0.08) + Math.min(body.N, 70) / 160 });
  }
  const keep = varied(found.sort((x, y) => y.score - x.score).slice(0, 90), 40);
  writeFileSync(`${dir}/r0-${plan}.json`, JSON.stringify(keep));
  console.log(PLANS[plan], `${found.length}/${b} swim, kept ${keep.length}, best`, Math.max(...keep.map((k) => k.fwd)).toFixed(3));
} else if (mode === 'live') {
  const round = +a, seed = +b, rng = mulberry32(round * 7717 + seed * 131);
  const pool = read(new RegExp(`^r${round - 1}-`));
  const g = randomGenes(rng, { n: 4 + Math.floor(rng() * 3) });
  g.reach >>= 1;
  for (let i = 0; i < g.m.length; i++) g.m[i] = Math.round(g.m[i] * 0.6);
  for (let p = 0; p < 5; p++) {
    const own = pool.filter((k) => k.plan === p);
    if (own.length) g.c.push(own[Math.floor(rng() * own.length)].dna);
  }
  const sim = new Sim({ width: 0.775, height: 1.55, count: 3000, genes: g, seed });
  for (let i = 0; i < +c * 60; i++) sim.step(1 / 60);
  const keep = sim.life.census().filter((s) => s.sample.body.N < MAX_NODES && (s.count >= 2 || s.sample.body.N > 50)).map((s) => {
    const body = s.sample.body;
    return { dna: s.sample.dna, plan: body.traits.plan, N: body.N, gen: s.gen, score: Math.min(1, s.gen / 4) * 0.6 + Math.min(1, body.N / 60) };
  });
  writeFileSync(`${dir}/r${round}-${seed}.json`, JSON.stringify(keep));
  console.log(`round ${round} seed ${seed}:`, keep.map((k) => `${PLANS[k.plan]}${k.N}g${k.gen}`).join(' '));
} else if (mode === 'mixed') {
  // Several of the same body plan share a dish, so only the able ones last.
  const seed = +a, rng = mulberry32(seed * 4241 + 9), plan = 5 + (seed % 3);
  const own = read(new RegExp(`^r0-${plan}\\.`));
  const g = livingGenes(rng);
  g.w = [90, 130];
  g.c = Array.from({ length: 5 }, () => own[Math.floor(rng() * own.length)].dna);
  const sim = new Sim({ width: 0.9, height: 1.5, count: 2400, genes: g, seed });
  for (let i = 0; i < +b * 60; i++) sim.step(1 / 60);
  const keep = sim.life.census().filter((s) => s.sample.body.traits.plan === plan && s.count >= 2 && s.sample.body.N < MAX_NODES)
    .map((s) => ({ dna: s.sample.dna, plan, N: s.sample.body.N, gen: s.gen, score: Math.min(1, s.gen / 3) * 0.7 + Math.min(1, s.count / 8) }));
  writeFileSync(`${dir}/m1-${seed}.json`, JSON.stringify(keep));
  console.log(`mixed ${seed}:`, keep.map((k) => `${PLANS[k.plan]}${k.N}g${k.gen}`).join(' '));
} else if (mode === 'pick-mixed') {
  const all = read(/^m1-/), lines = [];
  for (let p = 5; p < 8; p++) {
    const own = all.filter((k) => k.plan === p), keep = varied(own, +(a || 16), 0.12);
    console.log(PLANS[p], `${own.length} survivors, kept ${keep.length}, sizes`, keep.map((k) => k.N).join(' '));
    for (const k of keep) lines.push(`  '${Buffer.from(k.dna).toString('base64').replace(/=+$/, '')}', // ${PLANS[p]}, ${k.N} specks`);
  }
  const old = readFileSync('app/js/pool.js', 'utf8');
  writeFileSync('app/js/pool.js', `${old.slice(0, old.indexOf('export const LONG_POOL'))}export const LONG_POOL = [
${lines.join('\n')}
];
`);
} else if (mode === 'pick') {
  const all = read(/^r[1-9]-/);
  const lines = [];
  for (let p = 0; p < 5; p++) {
    const own = all.filter((k) => k.plan === p);
    const keep = varied(own, +(a || 16), 0.12);
    console.log(PLANS[p], `${own.length} survivors, kept ${keep.length}, sizes`, keep.map((k) => k.N).join(' '), '| hunters', keep.filter((k) => traits(k.dna).hunt > 0.3).length);
    for (const k of keep) lines.push(`  '${Buffer.from(k.dna).toString('base64').replace(/=+$/, '')}', // ${PLANS[p]}, ${k.N} specks`);
  }
  writeFileSync('app/js/pool.js', `// The starting gene pool: DNA of creatures that survived many generations of
// eating, hunting, and breeding in fast-forward dishes (tools/make-pool.mjs).
export const POOL = [
${lines.join('\n')}
];
`);
}
