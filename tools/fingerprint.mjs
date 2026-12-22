// Prove that dishes from old links still run exactly as they did.
//   node tools/fingerprint.mjs save    write tests/unit/old-dishes.json
//   node tools/fingerprint.mjs         compare with it
import { readFileSync, writeFileSync } from 'node:fs';
import { decodeGenes } from '../app/js/genes.js';
import { Sim } from '../app/js/sim.js';
import { hashBytes } from '../app/js/rng.js';

export const FILE = new URL('../tests/unit/old-dishes.json', import.meta.url);

export function fingerprint(code, steps = 600) {
  const g = decodeGenes(code);
  const sim = new Sim({ width: 0.775, height: 1.55, count: 1800, genes: g, seed: g.seed });
  for (let i = 0; i < steps; i++) sim.step(1 / 60);
  const bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, sim.n * a.BYTES_PER_ELEMENT);
  return [sim.x, sim.y, sim.vx, sim.sp, sim.own].reduce((h, a) => hashBytes(bytes(a), h), 1);
}

if (process.argv[1].endsWith('fingerprint.mjs')) {
  if (process.argv[2] === 'save') {
    const { CLASSICS } = await import('../app/js/classics.js');
    const { FOUNDERS } = await import('../app/js/founders.js');
    const list = [...CLASSICS.slice(0, 4), ...FOUNDERS.slice(0, 6)].map((f) => ({ code: f.code, print: fingerprint(f.code) }));
    writeFileSync(FILE, JSON.stringify(list, null, 1));
    console.log('saved', list.length);
  } else {
    let bad = 0;
    for (const { code, print } of JSON.parse(readFileSync(FILE))) if (fingerprint(code) !== print) { bad++; console.log('CHANGED', code.slice(0, 20)); }
    console.log(bad ? `${bad} changed` : 'all the same');
  }
}
