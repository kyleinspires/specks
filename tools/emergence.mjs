// Do crowds do things no single creature is told to? The same dish twice: with an
// ability on, and with it off. node tools/emergence.mjs <flash|school|glue|trail>
import { livingGenes } from '../app/js/genes.js';
import { randomLongDna, ABILITIES, FIRST_ABILITY, D } from '../app/js/creatures.js';
import { POOL } from '../app/js/pool.js';
import { mulberry32 } from '../app/js/rng.js';
import { Sim } from '../app/js/sim.js';
const what = process.argv[2], K = FIRST_ABILITY + ABILITIES.indexOf(what);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function run(on, seed) {
  const rng = mulberry32(seed), g = livingGenes(rng);
  const dna = [...Buffer.from(POOL[10], 'base64')].concat(randomLongDna(rng, 0).slice(32)); // a small worm
  dna[D.PLAN] = 16; dna[D.SOCIAL] = 105; // no pull toward kin without the ability
  dna[K] = on ? 235 : 0;
  g.c = [dna]; g.w = [60, 60];
  const sim = new Sim({ width: 1.16, height: 1.5, count: 3000, genes: g, seed }), L = sim.life, seen = [];
  L.list.forEach((c, i) => { c.blink = i * 2.4; });
  for (let i = 1; i <= 2400; i++) {
    sim.step(1 / 60);
    if (i < 1200 || i % 60) continue;
    const near = (c) => L.list.filter((o) => o !== c && Math.hypot(L._dx(o.x - c.x), L._dy(o.y - c.y)) < 0.2);
    if (what === 'flash') seen.push(Math.hypot(mean(L.list.map((c) => Math.cos(c.blink))), mean(L.list.map((c) => Math.sin(c.blink)))));
    else if (what === 'school') for (const c of L.list) for (const o of near(c)) seen.push(Math.cos(o.heading - c.heading));
    else if (what === 'glue') seen.push(mean(L.list.map((c) => near(c).length)));
    else {
      // How much of the travelling happens on ground already crossed: squares used by many.
      for (const c of L.list) { const k = `${(c.x / 0.05) | 0},${(c.y / 0.05) | 0}`; run.map[k] = (run.map[k] || 0) + 1; }
    }
  }
  if (what === 'trail') { const v = Object.values(run.map); run.map = {}; const t = v.reduce((a, b) => a + b, 0); return v.reduce((a, b) => a + b * b, 0) / t / (t / v.length); }
  return mean(seen);
}
run.map = {};
const seeds = [1, 2, 3, 4];
console.log(what, 'on', seeds.map((s) => run(true, s).toFixed(2)).join(' '), '| off', seeds.map((s) => run(false, s).toFixed(2)).join(' '));
