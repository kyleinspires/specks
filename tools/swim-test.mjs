// How well do random bodies of each plan swim and steer, alone in clear water?
// node tools/swim-test.mjs [bodies per plan]
import { randomDna, PLANS, grow, D } from '../app/js/creatures.js';
import { makeGenes } from '../app/js/genes.js';
import { mulberry32 } from '../app/js/rng.js';
import { Sim } from '../app/js/sim.js';
const per = +(process.argv[2] || 40);
const rng = mulberry32(11);
export function swim(dna, { goX = 1, goY = 0, secs = 8 } = {}) {
  const g = makeGenes(4);
  g.c = [dna];
  const N = grow(dna, 4).N;
  const sim = new Sim({ width: 3, height: 3, count: N * 5, genes: g, seed: 1 });
  const c = sim.life.list[0];
  for (const o of sim.life.list.slice(1)) sim.life._die(o);
  for (let i = 0; i < sim.n; i++) if (!sim.own[i]) sim.x[i] = sim.y[i] = 1e-3 * (i % 7); // sweep loose specks away
  sim.setCount(N);
  sim.life._think = () => { c.wantX = goX; c.wantY = goY; c.drive = 1; };
  sim.life._live = () => { sim.meals = 0; };
  let px = 0, py = 0, lx = c.x, ly = c.y, path = 0, turn = 0, lh = c.heading, fwd = 0, worst = 0;
  for (let i = 0; i < secs * 60; i++) {
    sim.step(1 / 60);
    const dx = sim.life._dx(c.x - lx), dy = sim.life._dy(c.y - ly);
    px += dx; py += dy; path += Math.hypot(dx, dy); lx = c.x; ly = c.y;
    fwd += dx * Math.cos(c.heading) + dy * Math.sin(c.heading);
    let dh = c.heading - lh; if (dh > Math.PI) dh -= 2 * Math.PI; else if (dh < -Math.PI) dh += 2 * Math.PI;
    turn += dh; lh = c.heading;
    if (i % 30 === 0) for (let s = 1; s < c.body.N; s++) {
      const a = sim.where[c.slots[s]], b = sim.where[c.slots[c.body.parent[s]]];
      worst = Math.max(worst, Math.hypot(sim.life._dx(sim.x[a] - sim.x[b]), sim.life._dy(sim.y[a] - sim.y[b])) / c.body.len[s]);
    }
  }
  return { speed: Math.hypot(px, py) / secs, fwd: fwd / secs, side: 0, turn: turn / secs, path: path / secs, worst, N: c.body.N, reach: c.body.reach };
}
if (process.argv[1].endsWith('swim-test.mjs')) {
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  for (let p = 0; p < PLANS.length; p++) {
    const S = [], L = [], R = [];
    for (let k = 0; k < per; k++) {
      const d = randomDna(rng, p);
      S.push(swim(d)); L.push(swim(d, { goX: 0.4, goY: 0.9, secs: 5 })); R.push(swim(d, { goX: 0.4, goY: -0.9, secs: 5 }));
    }
    const top = S.map((s) => s.speed).sort((a, b) => b - a);
    console.log(PLANS[p].padEnd(6), 'N', med(S.map((s) => s.N)), 'reach', med(S.map((s) => s.reach)).toFixed(3),
      '| net speed med', med(S.map((s) => s.speed)).toFixed(3), 'top10%', top[Math.floor(per / 10)].toFixed(3), 'forward', med(S.map((s) => s.fwd)).toFixed(3),
      '| steer left-right', med(L.map((l, i) => l.turn - R[i].turn)).toFixed(2), 'rad/s | stretch', med(S.map((s) => s.worst)).toFixed(2), 'max', Math.max(...S.map((s) => s.worst)).toFixed(2));
  }
}
