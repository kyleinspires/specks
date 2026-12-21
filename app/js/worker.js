// Background helper. Runs hidden test dishes so the visible dish never stutters.

import { addCreatures, decodeGenes, encodeGenes, livingGenes, mutateGenes, MAX_SPECIES, BASE_SPECIES_LIMIT } from './genes.js';
import { D } from './creatures.js';
import { evaluate, isGood } from './analyze.js';
import { speciesName } from './names.js';
import { mulberry32, randomSeed } from './rng.js';

function strip(f) {
  const { positions, ...rest } = f;
  return rest;
}

function findNew({ extraSpecies, reducedMotion }) {
  const rng = mulberry32(randomSeed());
  const maxSpecies = extraSpecies ? MAX_SPECIES : BASE_SPECIES_LIMIT;
  let best = null;
  for (let t = 0; t < 12; t++) {
    const g = livingGenes(rng, { maxSpecies });
    if (reducedMotion) for (const d of g.c) d[D.BEAT] >>= 1;
    const f = evaluate(g);
    if (f.verdict !== 'alive') continue;
    if (!best || f.score > best.f.score) best = { g, f };
    if (f.score >= 0.45) break;
  }
  return best ? { code: encodeGenes(best.g), features: strip(best.f) } : null;
}

function findMutant({ code }) {
  let parent = decodeGenes(code);
  if (!parent) return null;
  parent = addCreatures(parent); // mutating a classic dish brings creatures in
  const rng = mulberry32(randomSeed());
  const parentName = speciesName(decodeGenes(code));
  let best = null;
  for (let t = 0; t < 6; t++) {
    const g = mutateGenes(parent, rng, t < 3 ? 1 : 0.7);
    if (speciesName(g) === parentName) continue;
    const f = evaluate(g);
    if (!isGood(f, 0.2)) continue;
    if (!best || f.score > best.f.score) best = { g, f };
    if (f.score >= (g.c.length ? 0.35 : 0.5)) break;
  }
  return best ? { code: encodeGenes(best.g), features: strip(best.f) } : null;
}

self.onmessage = (e) => {
  const { id, type } = e.data;
  let result = null;
  try {
    if (type === 'evaluate') {
      const g = decodeGenes(e.data.code);
      result = g ? strip(evaluate(g)) : null;
    } else if (type === 'findNew') {
      result = findNew(e.data);
    } else if (type === 'findMutant') {
      result = findMutant(e.data);
    } else if (type === 'preview') {
      const g = decodeGenes(e.data.code);
      if (g) {
        const f = evaluate(g, { count: g.c.length ? 1500 : 900, steps: e.data.steps || 300, keepPositions: true });
        result = { features: strip(f), positions: f.positions };
      }
    }
  } catch (err) {
    result = { error: String(err) };
  }
  self.postMessage({ id, result });
};
