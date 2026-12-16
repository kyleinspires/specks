import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomGenes, encodeGenes, decodeGenes, mutateGenes, driftGenes, resizeSpecies, makeGenes, MIN_SPECIES, MAX_SPECIES } from '../../app/js/genes.js';
import { speciesName } from '../../app/js/names.js';
import { evaluate } from '../../app/js/analyze.js';
import { mulberry32 } from '../../app/js/rng.js';

test('genes -> link -> genes is exact (1000 random dishes)', () => {
  const rng = mulberry32(1);
  for (let i = 0; i < 1000; i++) {
    const g = randomGenes(rng);
    g.gen = Math.floor(rng() * 65536);
    const code = encodeGenes(g);
    assert.match(code, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(decodeGenes(code), g);
    assert.equal(encodeGenes(decodeGenes(code)), code);
  }
});

test('extreme values survive the round trip', () => {
  for (let n = MIN_SPECIES; n <= MAX_SPECIES; n++) {
    for (const v of [-100, 0, 100]) {
      const g = makeGenes(n);
      g.m.fill(v);
      g.r.fill(255); g.h.fill(255); g.reach = 0; g.f = 255;
      g.seed = 0xffffffff; g.gen = 65535;
      assert.deepEqual(decodeGenes(encodeGenes(g)), g);
    }
  }
});

test('broken links are rejected, not misread', () => {
  const code = encodeGenes(randomGenes(mulberry32(5)));
  assert.equal(decodeGenes(''), null);
  assert.equal(decodeGenes('hello'), null);
  assert.equal(decodeGenes(code.slice(0, -2)), null);
  const flipped = code.slice(0, 8) + (code[8] === 'A' ? 'B' : 'A') + code.slice(9);
  assert.equal(decodeGenes(flipped), null);
});

test('the same genes always give the same name', () => {
  const g = randomGenes(mulberry32(9));
  const name = speciesName(g);
  assert.equal(speciesName(decodeGenes(encodeGenes(g))), name);
  assert.match(name, /^[A-Z][a-z]+ [a-z]+$/);
});

test('a mutant is related: same colors, same first name, different genes', () => {
  const rng = mulberry32(3);
  let differentNames = 0;
  for (let i = 0; i < 200; i++) {
    const p = randomGenes(rng);
    const c = mutateGenes(p, rng);
    assert.notEqual(encodeGenes(c), encodeGenes(p));
    assert.deepEqual(c.h, p.h);
    assert.equal(c.n, p.n);
    assert.equal(c.gen, p.gen + 1);
    assert.equal(speciesName(c).split(' ')[0], speciesName(p).split(' ')[0]);
    if (speciesName(c) !== speciesName(p)) differentNames++;
    let changed = 0;
    for (let k = 0; k < p.m.length; k++) if (p.m[k] !== c.m[k]) changed++;
    assert.ok(changed <= 3);
  }
  assert.ok(differentNames > 180);
});

test('home dish drift is repeatable and gentle', () => {
  const g = randomGenes(mulberry32(4));
  const a = driftGenes(g, 214);
  const b = driftGenes(g, 214);
  assert.deepEqual(a, b);
  assert.equal(a.gen, g.gen + 214);
  assert.deepEqual(driftGenes(driftGenes(g, 100), 114), a);
  for (const v of a.m) assert.ok(v >= -100 && v <= 100);
});

test('changing species count keeps a valid dish', () => {
  const g = randomGenes(mulberry32(8), { n: 4 });
  const up = resizeSpecies(g, 7);
  assert.equal(up.n, 7);
  assert.deepEqual(decodeGenes(encodeGenes(up)), up);
  const down = resizeSpecies(up, 3);
  assert.equal(down.m.length, 9);
});

test('the hidden test run is repeatable (same dish, same field note)', () => {
  const g = randomGenes(mulberry32(12));
  const a = evaluate(g, { steps: 120 });
  const b = evaluate(g, { steps: 120 });
  assert.equal(a.note, b.note);
  assert.equal(a.score, b.score);
});
