// Background helper. Runs hidden test dishes so the visible dish never stutters.

import { addCreatures, decodeGenes, encodeGenes, wildGenes, mutateGenes, MAX_SPECIES, BASE_SPECIES_LIMIT } from './genes.js';
import { D, planOf } from './creatures.js';
import { evaluate, isGood } from './analyze.js';
import { speciesName } from './names.js';
import { mulberry32, randomSeed } from './rng.js';

function strip(f) {
  const { positions, ...rest } = f;
  return rest;
}

// Body plans in the last few new dishes, so the next one looks different.
let lately = [];
let sinceWild = 1;

// First find wild specks that make life of their own, then (most of the time)
// let creatures move in. Every fifth dish or so stays purely wild, exactly like
// the first version of Specks.
export function findNew({ extraSpecies, reducedMotion }) {
  const rng = mulberry32(randomSeed());
  const maxSpecies = extraSpecies ? MAX_SPECIES : BASE_SPECIES_LIMIT;
  const pure = sinceWild >= 2 && rng() < 0.33;
  let best = null;
  for (let t = 0; t < 10; t++) {
    const wild = wildGenes(rng, { maxSpecies });
    const alone = evaluate(wild, { steps: 240 });
    if (!isGood(alone, 0.25)) continue;
    if (pure) { best = { g: wild, f: evaluate(wild) }; if (isGood(best.f)) break; best = null; continue; }
    const g = addCreatures(wild, rng, { avoid: lately });
    if (reducedMotion) for (const d of g.c) d[D.BEAT] >>= 1;
    const f = evaluate(g);
    if (f.verdict !== 'alive') continue;
    if (!best || f.score > best.f.score) best = { g, f };
    if (f.score >= 0.5) break;
  }
  if (!best) return null;
  sinceWild = best.g.c.length ? sinceWild + 1 : 0;
  lately = [...best.g.c.map(planOf), ...lately].slice(0, 5);
  return { code: encodeGenes(best.g), features: strip(best.f) };
}

function findMutant({ code }) {
  const parent = decodeGenes(code);
  if (!parent) return null;
  const rng = mulberry32(randomSeed());
  const parentName = speciesName(parent);
  let best = null;
  for (let t = 0; t < 6; t++) {
    const g = mutateGenes(parent, rng, t < 3 ? 1 : 0.7);
    if (speciesName(g) === parentName) continue;
    const f = evaluate(g);
    if (f.verdict !== 'alive') continue;
    if (!best || f.score > best.f.score) best = { g, f };
    if (f.score >= 0.3) break;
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
        const f = evaluate(g, { count: g.w ? 2400 : g.c.length ? 1500 : 900, steps: e.data.steps || 300, keepPositions: true });
        result = { features: strip(f), positions: f.positions };
      }
    }
  } catch (err) {
    result = { error: String(err) };
  }
  self.postMessage({ id, result });
};
