// Latin-style species names, made from the genes.
// The first word (genus) comes from the seed and species count, so a mutated
// child keeps its parent's first name. The second word comes from everything.

import { hashBytes, hashInts } from './rng.js';
import { genesToBytes } from './genes.js';

const GENUS_START = [
  'Lumi', 'Nocti', 'Cyano', 'Auro', 'Velo', 'Myxo', 'Spiro', 'Coelo', 'Plasmo', 'Zeo',
  'Thalasso', 'Nebulo', 'Pyro', 'Glauco', 'Chromo', 'Halo', 'Lyro', 'Ophio', 'Phoso', 'Seleno',
  'Xantho', 'Erythro', 'Astro', 'Hydro', 'Lepto', 'Micro', 'Rhodo', 'Stello', 'Vitro', 'Crypto',
  'Gemmo', 'Orbi', 'Lucio', 'Umbro', 'Calyo', 'Ciro',
];
const GENUS_END = [
  'cella', 'monas', 'zoa', 'phora', 'cystis', 'coccus', 'nema', 'lina', 'spira', 'dendron',
  'gyra', 'sphaera', 'myxa', 'thrix', 'dinium', 'bella', 'plana', 'stoma', 'vora', 'gemma',
];
const EPITHETS = [
  'vagans', 'rotunda', 'lucida', 'errans', 'velox', 'tranquilla', 'saltans', 'gregaria', 'nocturna', 'fulgens',
  'serena', 'pulsans', 'vorax', 'gemina', 'mirabilis', 'curiosa', 'timida', 'audax', 'lenta', 'rapida',
  'circinata', 'spiralis', 'stellata', 'radiata', 'nebulosa', 'scintillans', 'cantans', 'dormiens', 'venatrix', 'migrans',
  'sociabilis', 'solitaria', 'florens', 'undulata', 'vibrans', 'micans', 'ardens', 'glacialis', 'marina', 'aurea',
  'caerulea', 'rosea', 'viridis', 'purpurea', 'argentea', 'ignea', 'umbrosa', 'gracilis', 'robusta', 'minuta',
  'magnifica', 'elegans', 'mobilis', 'tenax', 'fugax', 'ludens', 'somnians', 'quieta', 'turbida', 'luminosa',
  'concors', 'discors', 'dividens', 'coniuncta', 'orbitans', 'sequax', 'fluitans', 'tremula', 'insignis', 'placida',
  'festiva', 'jubilans', 'arcana', 'lunaris', 'solaris', 'vesperina', 'matutina', 'borealis', 'australis', 'pelagica',
];

export function speciesName(g) {
  const gh = hashInts(g.seed, g.n * 7919 + 13);
  const genus = GENUS_START[gh % GENUS_START.length] + GENUS_END[(gh >>> 8) % GENUS_END.length];
  // Second word: everything except the generation counter.
  const bytes = genesToBytes(g).slice(0, -3);
  const eh = hashBytes(bytes, 0x2545f491);
  const epithet = EPITHETS[eh % EPITHETS.length];
  return `${fixJoin(genus)} ${epithet}`;
}

// Tidy up awkward vowel pairs where the two halves meet (e.g. "Zooo").
function fixJoin(word) {
  return word.replace(/([aeiou])\1+/g, '$1');
}
