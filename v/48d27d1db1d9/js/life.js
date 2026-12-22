// Life: the creatures in a dish, and what happens to them.
//
// Every creature is made of the dish's own specks. Nothing is created or lost.
//
//   Light      Loose specks slowly charge up with light. That is the only food.
//   Eating     A mouth takes a loose speck: its charge becomes energy, and the
//              speck itself becomes the next piece of the body.
//   Growing    Bodies grow piece by piece, following their DNA (creatures.js).
//   Moving     Muscles bend joints. Water resists sideways motion more than
//              lengthwise motion, so a bending body pushes itself along.
//   Hunting    Jaws tear pieces off other creatures. Torn tails grow back.
//   Children   A full-grown, well-fed creature splits off part of its body as a
//              child, with a slightly miscopied DNA.
//   Sickness   Spreads faster in a crowded species, so no kind can take over, and
//              becoming a new kind pays off.
//   Death      Out of energy or bitten through the heart: every speck goes loose.
//
// Abilities (long DNA only). Each is a simple habit of one creature. What a crowd
// of them does together is not written anywhere:
//   school   line up with your own kind        glue   hold on to your own kind
//   flash    glow, and drift into step         trail  leave a scent, and follow it
//   sting    stun whoever touches you          litter many small young, not one
//   whirl    stir the water into a spin        dash   rest, then lunge
//   In these dishes creatures also feel each other's colors, by the same
//   attraction grid that drives the loose specks.
//
// There is no score and no goal. What survives and has children, spreads.
// That is all evolution needs.

import { grow, mutateDna, dnaDistance, placesOf, MAX_NODES } from './creatures.js';
import { mulberry32 } from './rng.js';
import { WORLD_AREA } from './world.js';

export const MAX_CREATURES = 110;   // never more than this, however big the dish
const MANY = 220;           // the same, for dishes with tiny creatures (the most a speck can point to is 255)
const CROWD = 42;           // creatures a normal, screen-sized dish has room for
const DRAG_ALONG = 1.6;     // how fast water stops lengthwise motion (per second)
const DRAG_ACROSS = 15;     // how fast water stops sideways motion
const DRAG_ROUND = 3;       // water on smooth, round parts
const RECHARGE = 1 / 16;    // light soaked up by a loose speck, per second
const UPKEEP = 0.0065;      // energy each body speck burns per second at rest
const EFFORT = 0.0075;      // extra energy each body speck burns when moving hard
const SUNLIGHT = 0.021;     // energy a light eater's body speck makes per second
const SPECIES_GAP = 0.24;   // DNA difference that makes a new species
const SICKNESS = 2.2;       // extra upkeep for a species that fills the whole dish
const KIN_SICKNESS = 2;     // the same, shared between all creatures of one body plan
const HUNTER_COST = 0.6;    // jaws and speed are expensive, so hunters stay rarer than prey
const NURSERY = 5;          // room kept free for spores, so lost kinds can return
const ELBOW_ROOM = 0.1;     // creatures need about this much space around them to breed
const MIN_CREATURES = 9;
const MIN_SPECIES_ALIVE = 4;
const MOST_KIN = 70;        // most creatures one line can have in a mixed dish
const FIELD_CELL = 0.05;    // size of a square in the smell map
const SCENT_CELL = 0.024;   // size of a square in the trail map
const SCENT_LIFE = 7;       // seconds a trail takes to fade
const GROW_TIME = 3.5;      // seconds a body takes to change shape
const EASED = ['angle', 'len', 'size', 'amp', 'phase', 'bend', 'pump'];
const TAU = Math.PI * 2;

const freshStats = () => ({ born: 0, died: 0, eaten: 0, bites: 0, starved: 0, old: 0, spores: 0, maxGen: 0 });
const same = (a, b) => !!a && !!b && a.join() === b.join();

export class Life {
  constructor(sim) {
    this.sim = sim;
    this.list = [];
    this.byNum = new Array(MANY + 2).fill(null);
    this.species = [];
    this.nextSpecies = 1;
    this.founders = [];
    this.stats = freshStats();
    this.tick = 0;
    this.sporeWait = 0;
    this.calm = 0;    // nobody has young before this time
    this.lure = null; // a place everyone wants to reach, or get away from
    this.held = 0;    // the creature in someone's fingers
    this.tally = new Int32Array(8); // loose specks of each color
    this.slotIndex = new Int32Array(MAX_NODES);
    for (const k of ['dir', 'poseX', 'poseY', 'relX', 'relY']) this[k] = new Float32Array(MAX_NODES);
  }

  // A bigger dish has room for more creatures.
  get cap() {
    if (this.sim.modern) return Math.min(MANY, Math.max(CROWD, Math.round((2 * CROWD * this.sim.W * this.sim.H) / WORLD_AREA)));
    return Math.min(MAX_CREATURES, Math.max(CROWD, Math.round((CROWD * this.sim.W * this.sim.H) / WORLD_AREA)));
  }

  // ---------- Filling a dish ----------

  // Place the founding creatures, already partly grown, using the dish's seed.
  seed(dnaList, seed) {
    const sim = this.sim;
    const rng = mulberry32((seed ^ 0x51f3a9) >>> 0);
    this.founders = dnaList.map((d) => d.slice());
    this.colors = sim.S;
    for (let i = 0; i < sim.n; i++) sim.charge[sim.id[i]] = 0.35 + 0.65 * rng();
    const budget = sim.n * 0.46;
    let used = 0;
    // An even shuffle of the loose specks, so no color is used up first.
    const free = Array.from({ length: sim.n }, (_, i) => i).filter((i) => !sim.wild[sim.id[i]]);
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = free[i]; free[i] = free[j]; free[j] = t;
    }
    let next = 0;
    if (sim.modern) { this._settle(dnaList, free, rng); return; }
    const spots = [];
    for (let k = 0; k < 120 && used < budget; k++) {
      const dna = dnaList[k % dnaList.length];
      const body = grow(dna, sim.S);
      const grown = k < dnaList.length ? 1 : 0.35 + 0.65 * rng();
      const count = Math.min(body.N, Math.max(5, Math.round(body.N * grown)));
      if (used + count > budget * 1.15) continue;
      // Pick the roomiest of a few random places.
      let bx = 0, by = 0, bestGap = -9;
      for (let t = 0; t < 14; t++) {
        const x = rng() * sim.W, y = rng() * sim.H;
        let gap = 9;
        for (const s of spots) gap = Math.min(gap, Math.hypot(this._dx(x - s.x), this._dy(y - s.y)) - s.r);
        if (gap > bestGap) { bestGap = gap; bx = x; by = y; }
      }
      spots.push({ x: bx, y: by, r: body.reach * 0.6 });
      const ids = [];
      for (let j = 0; j < count; j++) ids.push(sim.id[free[next++]]);
      const c = this._birth(dna, ids, bx, by, rng() * TAU, 0, k % dnaList.length, 0, true);
      if (!c) break;
      c.energy = c.body.N * (0.12 + 0.2 * rng());
      c.age = rng() * c.body.traits.lifespan * 0.45;
      used += count;
    }
    this.known = new Set(this.species.map((s) => s.id));
  }

  // The same for mixed dishes: every kind gets a fair share of the specks, and
  // sociable kinds start out together.
  _settle(dnaList, free, rng) {
    const sim = this.sim, share = (sim.n * sim.params.fill) / dnaList.length;
    const spots = [];
    let next = 0;
    dnaList.forEach((dna, line) => {
      const body = grow(dna, sim.S), t = body.traits;
      const together = t.school > 0 || t.glue > 0;
      let home = null, used = 0;
      for (let k = 0; k < 60 && this.list.length < this.cap - NURSERY; k++) {
        const count = Math.min(body.N, Math.max(4, Math.round(body.N * (k ? 0.4 + 0.6 * rng() : 1))));
        if ((k && used + count > share) || next + count > free.length) break;
        let bx = 0, by = 0, bestGap = -9;
        for (let q = 0; q < 14; q++) {
          const near = home && k % 14;
          const x = near ? wrap(home.x + (rng() - 0.5) * 0.4, sim.W) : rng() * sim.W;
          const y = near ? wrap(home.y + (rng() - 0.5) * 0.4, sim.H) : rng() * sim.H;
          let gap = 9;
          for (const s of spots) gap = Math.min(gap, Math.hypot(this._dx(x - s.x), this._dy(y - s.y)) - s.r);
          if (gap > bestGap) { bestGap = gap; bx = x; by = y; }
        }
        if (together && k % 14 === 0) home = { x: bx, y: by };
        spots.push({ x: bx, y: by, r: body.reach * 0.6 });
        const ids = [];
        for (let j = 0; j < count; j++) ids.push(sim.id[free[next++]]);
        const c = this._birth(dna, ids, bx, by, rng() * TAU, 0, line, 0, true);
        if (!c) break;
        c.energy = body.N * (0.2 + 0.3 * rng());
        c.age = rng() * t.lifespan * 0.45;
        used += count;
      }
    });
    this.known = new Set(this.species.map((s) => s.id));
  }

  // Change the founding DNA of a living dish (the Mutate button, or the home dish
  // drifting). Nobody is replaced. The same change happens to everyone in the
  // line, on top of whatever each one has already evolved for itself.
  reshape(dnaList, show = false) {
    const old = this.founders;
    if (show) this.calm = this.sim.time + 12; // no newborns while everyone is busy growing
    const recolor = this.colors !== this.sim.S;
    for (const c of this.list.slice()) {
      const now = dnaList[c.line], was = old[c.line];
      if (!now) { this._die(c); continue; }
      if (was && !same(was, now)) {
        this._morph(c, was.length === now.length && c.dna.length === now.length ? c.dna.map((v, i) => Math.max(0, Math.min(255, v + now[i] - was[i]))) : now);
        if (show) {
          c.glow = Math.max(c.glow, 0.45);
          c.morph.show = true;
          c.energy = Math.max(c.energy, c.body.N * 0.3); // growing should not starve anyone
        }
      } else if (recolor) this._morph(c, c.dna);
    }
    this.colors = this.sim.S;
    this.founders = dnaList.map((d) => d.slice());
    this.known = new Set(this.species.map((s) => s.id));
  }

  // Grow from one body into another. Pieces with the same name stay where they
  // are and ease into their new pose. Pieces the new body lacks move to where
  // something is missing, or drop off. The rest buds out, one speck at a time.
  _morph(c, dna) {
    const sim = this.sim, from = c.body, to = grow(dna, sim.S), at = placesOf(from), was = c.slots;
    const slots = new Int32Array(to.N).fill(-1), moved = new Uint8Array(to.N), used = new Set();
    const body = { ...to };
    for (const k of EASED) body[k] = to[k].slice();
    let count = 0;
    for (let q = 0; q < to.N; q++) {
      const s = at.get(to.keys[q]), p = to.parent[q];
      if (s === undefined || was[s] < 0 || (q > 0 && slots[p] < 0)) { body.len[q] *= 0.3; continue; }
      const id = (slots[q] = was[s]);
      used.add(id);
      count++;
      for (const k of EASED) body[k][q] = from[k][s];
      // A limb that now hangs from somewhere else glides over there.
      if (q > 0) moved[q] = moved[p] || to.keys[p] !== from.keys[from.parent[s]] ? 1 : 0;
      if (moved[q]) sim.soft[id] = 1.4;
      const i = sim.where[id], paint = sim.sp[i];
      this._dress(to, q, id);
      sim.sp[i] = Math.min(paint, sim.S - 1); // new colors arrive later, from head to tail
    }
    const goal = Math.max(1, Math.round((to.N * c.count) / from.N));
    const spare = Array.from(was).filter((id) => id >= 0 && !used.has(id));
    Object.assign(c, { dna, body, slots, count });
    c.morph = { to, t: 0, lit: 0 };
    c.species = this._speciesOf(dna, c.species);
    for (const id of spare) {
      const q = c.count < goal ? this._nextSlot(c) : -1;
      if (q < 0) { this._release(id, 0.6); continue; }
      this._attach(c, q, id);
      sim.soft[id] = 1.4;
    }
    c.bud = Math.max(0, goal - c.count);
  }

  _ease(c, dt) {
    const m = c.morph, b = c.body, k = 1 - Math.exp(-dt * 1.7);
    m.t += dt;
    // A wave of light runs through the body, and leaves the new colors behind.
    const sim = this.sim, reach = Math.min(b.N, Math.ceil((b.N * m.t) / 2.2));
    for (; m.lit < reach; m.lit++) {
      const id = c.slots[m.lit];
      if (id < 0) continue;
      sim.sp[sim.where[id]] = b.color[m.lit];
      if (m.show) sim.flare[id] = Math.max(sim.flare[id], 1);
    }
    if (m.t > GROW_TIME) { c.body = m.to; c.morph = null; return; }
    for (const name of EASED) {
      const a = b[name], z = m.to[name];
      for (let i = 0; i < a.length; i++) a[i] += (z[i] - a[i]) * k;
    }
  }

  // New pieces bud out while a body changes, made from the nearest loose specks.
  _bud() {
    const sim = this.sim, n = this.list.length;
    let left = 3;
    for (let k = 0; k < n && left > 0; k++) {
      const c = this.list[(k + this.tick) % n];
      if (!(c.bud > 0)) continue;
      const s = this._nextSlot(c);
      if (s < 0) { c.bud = 0; continue; }
      const p = sim.where[c.slots[c.body.parent[s]]], px = sim.x[p], py = sim.y[p];
      let best = 0.25, pick = -1;
      for (let i = 0; i < sim.n; i++) {
        if (sim.own[i] || sim.wild[sim.id[i]]) continue;
        const d = Math.abs(this._dx(sim.x[i] - px)) + Math.abs(this._dy(sim.y[i] - py));
        if (d < best) { best = d; pick = i; }
      }
      if (pick < 0) { c.bud = 0; continue; }
      const id = sim.id[pick];
      this._attach(c, s, id);
      sim.soft[id] = 1.1;
      sim.flare[id] = 0.9;
      c.bud--;
      left--;
    }
  }

  // ---------- Fingers and mice ----------

  // Call creatures to a place (strength above 0) or scare them off (below 0).
  call(x, y, strength, secs) {
    this.lure = { x, y, strength, until: this.sim.time + secs };
  }

  // The creature under a finger, or 0.
  touchAt(px, py, reach) {
    const sim = this.sim;
    let best = reach * reach, num = 0;
    for (let i = 0; i < sim.n; i++) {
      if (!sim.own[i]) continue;
      const d = this._dx(sim.x[i] - px) ** 2 + this._dy(sim.y[i] - py) ** 2;
      if (d < best) { best = d; num = sim.own[i]; }
    }
    return num;
  }

  // A held creature is pulled along by the finger, still wriggling.
  _carry(dt) {
    const c = this.byNum[this.held], sim = this.sim;
    if (!c) { this.held = 0; return; }
    let ux = this._dx(sim.tool.x - c.x) * 14, uy = this._dy(sim.tool.y - c.y) * 14;
    const v = Math.hypot(ux, uy);
    if (v > 1.5) { ux *= 1.5 / v; uy *= 1.5 / v; }
    const k = 1 - Math.exp(-dt * 26);
    for (const id of c.slots) {
      if (id < 0) continue;
      const i = sim.where[id];
      sim.vx[i] += (ux - sim.vx[i]) * k;
      sim.vy[i] += (uy - sim.vy[i]) * k;
    }
    c.glow = Math.max(c.glow, 0.7);
    c.drive = 1.3;
  }

  _dx(d) { const W = this.sim.W; return d > W * 0.5 ? d - W : d < -W * 0.5 ? d + W : d; }
  _dy(d) { const H = this.sim.H; return d > H * 0.5 ? d - H : d < -H * 0.5 ? d + H : d; }

  // ---------- Birth, growth, death ----------

  _birth(dna, ids, x, y, heading, gen, line, parentSpecies, instant) {
    if (this.list.length >= this.cap) return null;
    const sim = this.sim;
    const body = grow(dna, sim.S);
    let num = 1; // 0 means "loose speck"
    while (this.byNum[num]) num++;
    const c = {
      num, dna, body, gen, line,
      species: this._speciesOf(dna, parentSpecies),
      slots: new Int32Array(body.N).fill(-1), count: 0,
      heading, beat: sim.noise() * TAU, energy: 0, age: 0,
      goX: 1, goY: 0, wantX: 1, wantY: 0, drive: 0.8,
      wander: 0, bite: 0, x, y, vx: 0, vy: 0, scale: 1, hurt: 0, glow: 0,
      morph: null, bud: 0, stun: 0, zap: 0, shine: 0, pace: num % 3, rush: false, blink: (num * 2.4) % TAU,
    };
    const ch = Math.cos(heading), sh = Math.sin(heading);
    for (let s = 0; s < Math.min(ids.length, body.N); s++) {
      const id = ids[s], i = sim.where[id];
      c.slots[s] = id;
      c.count++;
      if (instant) {
        sim.x[i] = wrap(x + body.restX[s] * ch - body.restY[s] * sh, sim.W);
        sim.y[i] = wrap(y + body.restX[s] * sh + body.restY[s] * ch, sim.H);
        sim.vx[i] = sim.vy[i] = 0;
      }
      sim.soft[id] = instant ? 0 : 1.4;
      sim.own[i] = num;
      this._dress(body, s, id);
    }
    this.list.push(c);
    this.byNum[num] = c;
    this.stats.maxGen = Math.max(this.stats.maxGen, gen);
    return c;
  }

  // Give a speck the color, size, and mouth of its place in the body.
  _dress(body, s, id) {
    const sim = this.sim;
    sim.sp[sim.where[id]] = body.color[s];
    sim.size[id] = body.size[s];
    sim.feed[id] = body.feed[s];
    sim.skin[id] = body.skin[s];
    sim.slot[id] = s;
  }

  _release(id, charge) {
    const sim = this.sim;
    sim.own[sim.where[id]] = 0;
    sim.size[id] = 1;
    sim.feed[id] = 0;
    sim.skin[id] = 0;
    sim.soft[id] = 0;
    sim.charge[id] = charge;
  }

  _die(c) {
    for (let s = 0; s < c.slots.length; s++) if (c.slots[s] >= 0) this._release(c.slots[s], 0.75);
    this.byNum[c.num] = null;
    const k = this.list.indexOf(c);
    if (k >= 0) this.list.splice(k, 1);
    this.stats.died++;
  }

  // The first missing piece whose neighbor is already there.
  _nextSlot(c) {
    const { slots, body } = c;
    if (c.count >= body.N) return -1;
    for (let s = 1; s < body.N; s++) if (slots[s] < 0 && slots[body.parent[s]] >= 0) return s;
    return -1;
  }

  _eat(c, i) {
    const sim = this.sim, id = sim.id[i], t = c.body.traits;
    const good = sim.sp[i] === t.taste % sim.S ? t.onTaste : t.offTaste;
    c.energy += sim.charge[id] * good * (1 - 0.45 * t.hunt);
    sim.charge[id] = 0;
    this.stats.eaten++;
    const s = this._nextSlot(c);
    if (s >= 0) this._attach(c, s, id);
  }

  _attach(c, s, id) {
    this.sim.own[this.sim.where[id]] = c.num;
    c.slots[s] = id;
    c.count++;
    this.sim.soft[id] = 0.9; // glides through the body to its place
    this._dress(c.body, s, id);
  }

  // Jaws of creature c close on speck i of another creature.
  _tear(c, prey, i) {
    const sim = this.sim, id = sim.id[i], s = sim.slot[id];
    this.stats.bites++;
    prey.hurt = 1;
    prey.energy -= 0.3;
    c.energy += 1.5 * c.body.traits.hunt;
    if (s === 0) { this._die(prey); return; }
    // Everything beyond the bite comes loose.
    const { parent } = prey.body;
    const lost = new Uint8Array(prey.slots.length);
    lost[s] = 1;
    for (let k = s; k < prey.slots.length; k++) {
      if (parent[k] >= 0 && lost[parent[k]]) lost[k] = 1;
      if (lost[k] && prey.slots[k] >= 0) {
        this._release(prey.slots[k], 0.7);
        prey.slots[k] = -1;
        prey.count--;
      }
    }
    const at = this._nextSlot(c);
    if (at >= 0) this._attach(c, at, id);
    if (prey.count < 4) this._die(prey);
  }

  // Children in mixed dishes: one big one, or a litter of small ones. Mites are too
  // small to split, so theirs form from the loose specks around them.
  _litter(c) {
    const t = c.body.traits, sim = this.sim, N = c.body.N, tiny = N < 14;
    if (c.count < N || c.age < 10 || c.morph || this.list.length >= this.cap - NURSERY || this.full > 1) return;
    const young = 1 + Math.round(3 * t.litter);
    const each = tiny ? Math.max(4, Math.ceil(N * 0.6)) : Math.max(5, Math.round((N * Math.min(0.6, t.brood * (1 + t.litter * 0.5))) / young));
    if (!tiny && N - each * young < 5) return;
    if (c.energy < N * 0.2 + each * young * 0.3) return;
    // No line may fill the dish, however tiny.
    let crowd = 0, kin = 0;
    for (const o of this.list) if (o.line === c.line) kin++;
    if (kin >= MOST_KIN) return;
    for (const o of this.list) if (o !== c && Math.hypot(this._dx(o.x - c.x), this._dy(o.y - c.y)) < 0.03 + c.body.reach * 1.2) crowd++;
    if (crowd > 2 + 5 * t.school + 3 * t.glue) return;
    let ids = [];
    if (tiny) {
      for (let i = 0; i < sim.n; i++) {
        if (sim.own[i] || sim.wild[sim.id[i]]) continue;
        const d = this._dx(sim.x[i] - c.x) ** 2 + this._dy(sim.y[i] - c.y) ** 2;
        if (d < 0.04) ids.push([d, sim.id[i]]);
      }
      ids = ids.sort((a, b) => a[0] - b[0]).slice(0, each * young).map((v) => v[1]);
      if (ids.length < each * young) return;
    } else {
      for (let s = N - 1; s >= 0 && ids.length < each * young; s--) {
        ids.push(c.slots[s]);
        c.slots[s] = -1;
        c.count--;
      }
    }
    for (let k = 0; k < young; k++) {
      const mine = ids.splice(0, each), i = sim.where[mine[0]];
      const dna = mutateDna(c.dna, sim.noise), size = grow(dna, sim.S).N;
      for (const id of mine.splice(size)) this._release(id, 0.3);
      const child = this._birth(dna, mine, sim.x[i], sim.y[i], c.heading + Math.PI * (0.6 + 0.8 * sim.noise()), c.gen + 1, c.line, c.species, false);
      if (!child) { for (const id of mine) this._release(id, 0.3); continue; }
      child.energy = each * 0.3;
      child.blink = c.blink;
      c.energy -= each * 0.3;
      this.stats.born++;
    }
  }

  _breed(c) {
    if (this.sim.time < this.calm) return;
    if (this.sim.modern) { this._litter(c); return; }
    const t = c.body.traits, sim = this.sim, N = c.body.N;
    if (c.count < N || c.age < 12 || this.list.length >= this.cap - NURSERY) return;
    const give = Math.min(N - 5, Math.max(5, Math.round(N * t.brood)));
    if (give < 5 || c.energy < N * 0.2 + give * 0.3) return;
    let crowd = 0;
    for (const o of this.list) {
      if (o !== c && Math.hypot(this._dx(o.x - c.x), this._dy(o.y - c.y)) < ELBOW_ROOM + c.body.reach * 0.4) crowd++;
    }
    if (crowd > 1) return;
    // The last-grown pieces let go and gather into a small new body.
    const ids = [];
    for (let s = N - 1; s >= 0 && ids.length < give; s--) {
      if (c.slots[s] < 0) continue;
      ids.push(c.slots[s]);
      c.slots[s] = -1;
      c.count--;
    }
    const i = sim.where[ids[0]];
    const dna = mutateDna(c.dna, sim.noise);
    const childN = grow(dna, sim.S).N;
    for (const id of ids.splice(childN)) this._release(id, 0.3);
    const child = this._birth(dna, ids, sim.x[i], sim.y[i], c.heading + Math.PI * (0.6 + 0.8 * sim.noise()), c.gen + 1, c.line, c.species, false);
    child.energy = give * 0.3;
    c.energy -= give * 0.3;
    this.stats.born++;
  }

  // If life gets thin, an old spore wakes up from the bottom of the dish.
  _spore() {
    const sim = this.sim;
    const alive = this.founders.map((_, k) => this.list.filter((c) => c.line === k).length);
    const line = alive.indexOf(Math.min(...alive));
    const x = sim.noise() * sim.W, y = sim.noise() * sim.H;
    const near = [];
    for (let i = 0; i < sim.n; i++) {
      if (!sim.own[i] && !sim.wild[sim.id[i]]) near.push([this._dx(sim.x[i] - x) ** 2 + this._dy(sim.y[i] - y) ** 2, sim.id[i]]);
    }
    const dna = mutateDna(this.founders[line], sim.noise);
    const need = Math.max(6, Math.round(grow(dna, sim.S).N * 0.4));
    if (near.length < need) return;
    near.sort((a, b) => a[0] - b[0]);
    const c = this._birth(dna, near.slice(0, need).map((v) => v[1]), x, y, sim.noise() * TAU, 0, line, 0, false);
    if (!c) return;
    c.energy = c.body.N * 0.3;
    this.stats.spores++;
  }

  // ---------- Abilities ----------

  // Do these two hold on to each other? Kin do. Sticky hunters grab anyone.
  clings(oi, oj, si, sj) {
    const a = this.byNum[oi], b = this.byNum[oj];
    if (!a || !b) return false;
    const kin = a.species === b.species;
    return (si & 1 && (kin || a.body.traits.hunt > 0.3)) || (sj & 1 && (kin || b.body.traits.hunt > 0.3));
  }

  // Creature c brushes a sting against someone.
  _sting(c, o) {
    if (o.species === c.species || dnaDistance(o.dna, c.dna) < SPECIES_GAP) return;
    const power = c.body.traits.sting, take = Math.max(0, Math.min(o.energy * 0.25, 2.5));
    o.stun = Math.max(o.stun, 0.8 + 1.8 * power);
    o.hurt = 1;
    o.energy -= take;
    c.energy += take;
    c.zap = 1;
    this.stats.stings = (this.stats.stings || 0) + 1;
  }

  // Loose specks near a whirler are swept around it and drawn in.
  _stir(c, dt) {
    const sim = this.sim, p = c.body.traits.whirl, R = 0.07 + c.body.reach * 0.9 + 0.06 * p, R2 = R * R;
    const spin = (c.num & 1 ? 1 : -1) * 0.3 * (0.5 + 0.5 * p), { x, y, vx, vy, own } = sim;
    for (let i = 0; i < sim.n; i++) {
      if (own[i]) continue;
      const dx = this._dx(x[i] - c.x), dy = this._dy(y[i] - c.y), d2 = dx * dx + dy * dy;
      if (d2 > R2 || d2 < 1e-8) continue;
      const d = Math.sqrt(d2), w = 1 - d / R, k = Math.min(1, dt * 14 * Math.min(1, w * 2.5));
      vx[i] += ((-dy / d) * spin - (dx / d) * 0.09 - vx[i]) * k;
      vy[i] += ((dx / d) * spin - (dy / d) * 0.09 - vy[i]) * k;
    }
  }

  // The trail map: one layer for each line of creatures. Scent spreads a little
  // and fades. The renderer draws it as a faint glow.
  _trails(dt) {
    const sim = this.sim, lines = this.founders.length;
    const gx = Math.max(8, Math.round(sim.W / SCENT_CELL)), gy = Math.max(8, Math.round(sim.H / SCENT_CELL));
    let m = this.scent;
    if (!m || m.gx !== gx || m.gy !== gy || m.lines !== lines) {
      if (!this.list.some((c) => c.body.traits.trail > 0)) return;
      m = this.scent = { gx, gy, lines, size: gx * gy, data: new Float32Array(gx * gy * lines), next: new Float32Array(gx * gy), live: new Uint8Array(lines), colors: new Uint8Array(lines) };
    }
    for (const c of this.list) {
      const p = c.body.traits.trail;
      if (!(p > 0) || c.line >= lines) continue;
      const cx = Math.min(gx - 1, ((c.x / sim.W) * gx) | 0), cy = Math.min(gy - 1, ((c.y / sim.H) * gy) | 0);
      const k = c.line * m.size + cy * gx + cx;
      m.data[k] = Math.min(4, m.data[k] + dt * (2 + 4 * p) * Math.min(1, 0.4 + c.count / 60));
      m.live[c.line] = 1;
      m.colors[c.line] = c.body.color[1];
    }
    if (this.tick % 6) return;
    const fade = Math.exp((-6 * dt) / SCENT_LIFE);
    for (let l = 0; l < lines; l++) {
      if (!m.live[l]) continue;
      const a = m.data.subarray(l * m.size, (l + 1) * m.size), b = m.next;
      let most = 0;
      for (let cy = 0; cy < gy; cy++) {
        const up = ((cy + gy - 1) % gy) * gx, down = ((cy + 1) % gy) * gx, row = cy * gx;
        for (let cx = 0; cx < gx; cx++) {
          const lf = cx ? cx - 1 : gx - 1, rt = cx + 1 < gx ? cx + 1 : 0;
          const v = (b[row + cx] = fade * (a[row + cx] * 0.88 + 0.03 * (a[up + cx] + a[down + cx] + a[row + lf] + a[row + rt])));
          if (v > most) most = v;
        }
      }
      a.set(b);
      if (most < 0.004) { a.fill(0); m.live[l] = 0; }
    }
  }

  _scentAt(line, px, py) {
    const m = this.scent;
    if (!m || line >= m.lines) return 0;
    const cx = Math.min(m.gx - 1, ((wrap(px, this.sim.W) / this.sim.W) * m.gx) | 0), cy = Math.min(m.gy - 1, ((wrap(py, this.sim.H) / this.sim.H) * m.gy) | 0);
    return m.data[line * m.size + cy * m.gx + cx];
  }

  // ---------- Species ----------

  _speciesOf(dna, hint) {
    const mine = this.species.find((s) => s.id === hint);
    if (mine && dnaDistance(mine.dna, dna) < SPECIES_GAP) return mine.id;
    let best = null, bestD = SPECIES_GAP;
    for (const s of this.species) {
      const d = dnaDistance(s.dna, dna);
      if (d < bestD) { bestD = d; best = s; }
    }
    if (best) return best.id;
    const s = { id: this.nextSpecies++, dna: dna.slice(), from: hint || 0, since: this.sim.time };
    this.species.push(s);
    if (this.species.length > 300) {
      const alive = new Set(this.list.map((c) => c.species));
      this.species = this.species.filter((q) => alive.has(q.id) || q === s);
    }
    return s.id;
  }

  // Who is alive right now, biggest group first.
  census() {
    const groups = new Map();
    for (const c of this.list) {
      let g = groups.get(c.species);
      if (!g) groups.set(c.species, (g = { species: c.species, count: 0, specks: 0, gen: 0, line: c.line, sample: c }));
      g.count++;
      g.specks += c.count;
      if (c.gen >= g.gen) { g.gen = c.gen; g.sample = c; }
    }
    return [...groups.values()].sort((a, b) => b.specks - a.specks);
  }

  // Has a truly new species taken hold? Returns it once, or null.
  news() {
    for (const s of this.census()) {
      if (s.count < 3 || s.gen < 2 || this.known.has(s.species)) continue;
      this.known.add(s.species);
      return s;
    }
    return null;
  }

  // ---------- One step ----------

  // Before the specks move: sense, decide, and feel the water.
  before(dt) {
    const sim = this.sim;
    this.tick++;
    if (this.tick % 8 === 1 || this.smelled !== sim.S) this._smell();
    const x = sim.x, y = sim.y, vx = sim.vx, vy = sim.vy, where = sim.where;
    const slow = Math.exp(-DRAG_ALONG * dt);
    const round = Math.exp(-DRAG_ROUND * dt);
    const ease = 1 - Math.exp(-3.5 * dt);
    for (const c of this.list) {
      if ((this.tick + c.num) % 5 === 0) this._think(c, dt * 5);
      const { parent, grain } = c.body, slots = c.slots;
      c.goX += (c.wantX - c.goX) * ease;
      c.goY += (c.wantY - c.goY) * ease;
      let sx = 0, sy = 0;
      for (let s = 0; s < slots.length; s++) {
        const id = slots[s];
        if (id < 0) continue;
        const i = where[id];
        sx += vx[i]; sy += vy[i];
        const g = grain[s];
        if (g < 0) { vx[i] *= round; vy[i] *= round; continue; }
        let tx, ty;
        if (g === 0) { tx = Math.cos(c.heading); ty = Math.sin(c.heading); }
        else {
          const k = where[slots[g]], j = where[slots[parent[g]]];
          tx = this._dx(x[k] - x[j]); ty = this._dy(y[k] - y[j]);
          const L = Math.sqrt(tx * tx + ty * ty) || 1;
          tx /= L; ty /= L;
        }
        const along = vx[i] * tx + vy[i] * ty;
        const ox = vx[i] - along * tx, oy = vy[i] - along * ty;
        // Water pushes back harder the faster you hit it.
        const over = Math.exp(-DRAG_ACROSS * (0.35 + 4 * Math.sqrt(ox * ox + oy * oy)) * dt);
        vx[i] = along * slow * tx + ox * over;
        vy[i] = along * slow * ty + oy * over;
      }
      c.vx = sx / c.count;
      c.vy = sy / c.count;
    }
    if (this.held) this._carry(dt);
    if (sim.modern) {
      for (const c of this.list) if (c.body.traits.whirl > 0 && c.stun <= 0) this._stir(c, dt);
      this._trails(dt);
    }
  }

  // After the specks move: hold bodies together and flex their muscles.
  //
  // The muscles ask for a pose. We lay that pose over the body where it fits
  // best, then pull every speck toward its place. The pulls always cancel out, so
  // a creature can not push itself along by wriggling alone. Only the water can.
  after(dt) {
    const sim = this.sim;
    const x = sim.x, y = sim.y, vx = sim.vx, vy = sim.vy, where = sim.where, soft = sim.soft;
    const W = sim.W, H = sim.H, hw = W * 0.5, hh = H * 0.5;
    const inv = 1 / Math.max(dt, 1 / 240);
    const firm = 1 - Math.exp(-dt * 42);
    const slot = this.slotIndex, dir = this.dir, poseX = this.poseX, poseY = this.poseY, relX = this.relX, relY = this.relY;
    for (const c of this.list) {
      if (c.morph) this._ease(c, dt);
      const b = c.body, slots = c.slots, t = b.traits;
      const N = b.N, parent = b.parent;
      c.beat += dt * t.beat * TAU * c.drive;
      if (c.beat > 1e4) c.beat %= TAU;
      c.scale += (0.8 + 0.2 * (c.count / N) - c.scale) * Math.min(1, dt * 2);
      const scale = c.scale, power = 0.55 + 0.45 * c.drive;

      // 1. The pose the muscles ask for, and where the specks are now.
      const r = where[slots[0]], rx = x[r], ry = y[r];
      slot[0] = r;
      dir[0] = poseX[0] = poseY[0] = relX[0] = relY[0] = 0;
      let n = 1, px = 0, py = 0, qx = 0, qy = 0;
      for (let s = 1; s < N; s++) {
        if (slots[s] < 0) { slot[s] = -1; continue; }
        const i = (slot[s] = where[slots[s]]), p = parent[s];
        let a = b.angle[s] + b.bend[s] * c.goY, len = b.len[s] * scale;
        if (b.amp[s] !== 0 || b.pump[s] !== 0) {
          const w = c.beat + b.phase[s];
          // A quick stroke and a slow return, like rowing.
          const snap = b.rx[s] || b.ry[s] ? b.rx[s] * c.goX + b.ry[s] * c.goY : t.snap;
          const wave = power * Math.sin(w + snap * Math.sin(w));
          a += b.amp[s] * (1 + b.gx[s] * c.goX + b.gy[s] * c.goY) * wave;
          len *= 1 + b.pump[s] * wave;
        }
        dir[s] = dir[p] + a;
        poseX[s] = poseX[p] + Math.cos(dir[s]) * len;
        poseY[s] = poseY[p] + Math.sin(dir[s]) * len;
        let dx = x[i] - rx; if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
        let dy = y[i] - ry; if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
        relX[s] = dx; relY[s] = dy;
        if (b.loose[s] || soft[slots[s]] > 0) continue;
        n++;
        px += poseX[s]; py += poseY[s]; qx += dx; qy += dy;
      }
      px /= n; py /= n; qx /= n; qy /= n;

      // 2. The best fit: match the middles, then turn until it lines up.
      let co = 0, si = 0;
      for (let s = 0; s < N; s++) {
        if (slot[s] < 0 || b.loose[s] || soft[slots[s]] > 0) continue;
        const ax = poseX[s] - px, ay = poseY[s] - py, bx = relX[s] - qx, by = relY[s] - qy;
        co += ax * bx + ay * by;
        si += ax * by - ay * bx;
      }
      if (n > 1 && co * co + si * si > 1e-16) c.heading = Math.atan2(si, co);
      const ch = Math.cos(c.heading), sh = Math.sin(c.heading);

      // 3. Pull every speck toward its place. Moving it is also a push.
      let mx = 0, my = 0;
      for (let s = 0; s < N; s++) {
        const i = slot[s];
        if (i < 0) continue;
        const id = slots[s];
        let ex, ey;
        if (soft[id] > 0) {
          // A new piece glides into place without tugging on the body.
          soft[id] -= dt;
          const k = 1 - Math.exp(-dt * (soft[id] < 0.3 ? 16 : 7));
          const ax = poseX[s] - px, ay = poseY[s] - py;
          ex = (qx + ax * ch - ay * sh - relX[s]) * k;
          ey = (qy + ax * sh + ay * ch - relY[s]) * k;
          vx[i] = c.vx; vy[i] = c.vy;
        } else if (b.loose[s]) {
          // Tentacles just trail: they keep their length and mostly follow.
          const p = parent[s], h = dir[s] + c.heading, len = b.len[s] * scale;
          const dx = relX[s] - relX[p], dy = relY[s] - relY[p];
          const L = Math.sqrt(dx * dx + dy * dy) || 1e-6;
          const lazy = b.stiff[s] * 0.12;
          const ux = dx / L + Math.cos(h) * lazy, uy = dy / L + Math.sin(h) * lazy;
          const m = len / (Math.sqrt(ux * ux + uy * uy) || 1e-6);
          ex = relX[p] + ux * m - relX[s];
          ey = relY[p] + uy * m - relY[s];
          vx[i] += ex * inv; vy[i] += ey * inv;
        } else {
          const ax = poseX[s] - px, ay = poseY[s] - py;
          ex = (qx + ax * ch - ay * sh - relX[s]) * firm;
          ey = (qy + ax * sh + ay * ch - relY[s]) * firm;
          vx[i] += ex * inv; vy[i] += ey * inv;
        }
        const v2 = vx[i] * vx[i] + vy[i] * vy[i];
        if (v2 > 1) { const f = 1 / Math.sqrt(v2); vx[i] *= f; vy[i] *= f; }
        relX[s] += ex; relY[s] += ey;
        mx += relX[s]; my += relY[s];
        x[i] = wrap(rx + relX[s], W);
        y[i] = wrap(ry + relY[s], H);
      }
      c.x = wrap(rx + mx / c.count, W);
      c.y = wrap(ry + my / c.count, H);
    }
    this._live(dt);
  }

  // Meals, bills, birthdays, and funerals.
  _live(dt) {
    const sim = this.sim;
    // Bites noticed while specks were pushing on each other (see sim.js).
    for (let k = 0; k < sim.meals; k += 2) {
      const i = sim.meal[k], j = sim.meal[k + 1];
      const c = this.byNum[sim.own[i]];
      const id = sim.id[i];
      if (c && sim.skin[id] & 2 && sim.own[j] && c.zap <= 0 && c.stun <= 0 && this.byNum[sim.own[j]]) this._sting(c, this.byNum[sim.own[j]]);
      if (!c || c.bite > 0 || sim.soft[id] > 0 || !sim.feed[id]) continue;
      const other = sim.own[j];
      if (other === 0) {
        // Only jaws can break up wild specks.
        if (sim.wild[sim.id[j]]) { if (sim.feed[id] !== 2) continue; sim.wild[sim.id[j]] = 0; c.energy += 0.2; }
        const full = c.count >= c.body.N;
        if (sim.charge[sim.id[j]] < (full ? 0.5 : 0.2) || c.energy > c.body.N * 1.2) continue;
        this._eat(c, j);
        c.bite = 0.16;
      } else if (other !== c.num && sim.feed[id] === 2) {
        const prey = this.byNum[other];
        if (!prey || dnaDistance(prey.dna, c.dna) < SPECIES_GAP) continue;
        this._tear(c, prey, j);
        c.bite = 0.8;
      }
    }
    sim.meals = 0;

    const charge = sim.charge, own = sim.own, id = sim.id;
    // A speck that charges back up takes on whichever color is rarest, so every
    // kind of food keeps coming back.
    const S = sim.S, tally = this.tally;
    let rare = 0, common = 0;
    for (let k = 1; k < S; k++) { if (tally[k] < tally[rare]) rare = k; if (tally[k] > tally[common]) common = k; }
    const refill = tally[common] > tally[rare] * 1.25 + 8;
    tally.fill(0);
    let wilds = 0;
    for (let i = 0; i < sim.n; i++) {
      if (own[i] !== 0) continue;
      const k = id[i], was = charge[k];
      if (sim.wild[k]) { wilds++; charge[k] = 1; continue; }
      if (was < 1) {
        charge[k] = was + RECHARGE * dt;
        if (refill && was < 0.8 && charge[k] >= 0.8 && sim.sp[i] !== rare) sim.sp[i] = rare;
      }
      tally[sim.sp[i]]++;
    }

    sim.wilds = wilds;

    // Light eaters shade each other, so they can never cover the whole dish.
    let greens = 0, mass = 1;
    const kin = new Map(), family = [0, 0, 0, 0, 0, 0, 0, 0], lines = new Set();
    for (const c of this.list) {
      greens += c.count * c.body.traits.sun;
      mass += c.count;
      family[c.body.traits.plan] += c.count;
      lines.add(c.line);
      kin.set(c.species, (kin.get(c.species) || 0) + c.count);
    }
    // Mixed dishes keep room for wild specks: past a point, crowding makes life harder.
    this.full = sim.modern ? mass / (sim.n * (sim.params.fill * 1.15 + 0.03)) : 0;
    const crowding = this.full > 1 ? 1 + 6 * (this.full - 1) : 1;
    const shade = Math.max(0.1, 1 - greens / (sim.n * 0.3));
    for (let q = this.list.length - 1; q >= 0; q--) {
      const c = this.list[q], t = c.body.traits;
      c.age += dt;
      c.bite -= dt;
      c.hurt = Math.max(0, c.hurt - dt * 0.7);
      c.glow = Math.max(0, c.glow - dt * 0.8);
      if (sim.modern) {
        c.zap -= dt;
        if (c.stun > 0) { c.stun -= dt; c.drive = 0; }
        c.shine = t.flash > 0 ? (0.8 + 0.9 * t.flash) * Math.pow(0.5 + 0.5 * Math.cos(c.blink), 7) : 0;
      }
      const aging = (1 + Math.pow(c.age / t.lifespan, 6)) * crowding;
      const share = kin.get(c.species) / mass, wide = family[t.plan] / mass;
      const sick = 1 + SICKNESS * share * share + KIN_SICKNESS * wide * wide + HUNTER_COST * t.hunt;
      const big = Math.pow(c.body.N / 45, -0.35); // big bodies burn less per speck, as in nature
      const work = 0.25 + 0.75 * c.drive * c.drive;
      c.energy -= c.count * dt * big * (UPKEEP * aging * sick + EFFORT * work * (0.3 + t.beat * 0.45));
      c.energy += c.count * dt * SUNLIGHT * t.sun * shade;
      if (c.energy <= 0) {
        if (c.age > t.lifespan) this.stats.old++; else this.stats.starved++;
        this._die(c);
      } else if ((this.tick + c.num) % 20 === 0) this._breed(c);
    }
    this._bud();
    const few = this.list.length < (sim.modern ? 5 : MIN_CREATURES);
    if (few || ((kin.size < (sim.modern ? this.founders.length : MIN_SPECIES_ALIVE) || lines.size < this.founders.length) && this.list.length < this.cap)) {
      this.sporeWait += dt;
      if (this.sporeWait > (few ? 1.5 : 15)) { this.sporeWait = 0; this._spore(); }
    }
  }

  // ---------- Senses ----------

  // A coarse map of how much charged food of each color is where.
  _smell() {
    const sim = this.sim, S = (this.smelled = sim.S); // the map must match the number of colors
    const gx = (this.fx = Math.max(4, Math.round(sim.W / FIELD_CELL)));
    const gy = (this.fy = Math.max(4, Math.round(sim.H / FIELD_CELL)));
    const need = gx * gy * S;
    if (!this.field || this.field.length < need) this.field = new Float32Array(need);
    const f = this.field;
    f.fill(0);
    const kx = gx / sim.W, ky = gy / sim.H;
    for (let i = 0; i < sim.n; i++) {
      if (sim.own[i] || sim.wild[sim.id[i]]) continue;
      const cx = Math.min(gx - 1, (sim.x[i] * kx) | 0), cy = Math.min(gy - 1, (sim.y[i] * ky) | 0);
      f[(cy * gx + cx) * S + sim.sp[i]] += sim.charge[sim.id[i]];
    }
  }

  _food(px, py, t) {
    const sim = this.sim, S = sim.S, gx = this.fx, gy = this.fy, f = this.field;
    const u = (wrap(px, sim.W) / sim.W) * gx - 0.5, v = (wrap(py, sim.H) / sim.H) * gy - 0.5;
    const x0 = Math.floor(u), y0 = Math.floor(v), ax = u - x0, ay = v - y0;
    const fav = t.taste % S;
    let sum = 0;
    for (let oy = 0; oy < 2; oy++) for (let ox = 0; ox < 2; ox++) {
      const cx = (x0 + ox + gx) % gx, cy = (y0 + oy + gy) % gy;
      const w = (ox ? ax : 1 - ax) * (oy ? ay : 1 - ay);
      const base = (cy * gx + cx) * S;
      for (let s = 0; s < S; s++) sum += w * f[base + s] * (s === fav ? t.onTaste : t.offTaste);
    }
    return sum;
  }

  // Decide where to go. Every weight here comes from the DNA, good or bad.
  // goX is "straight ahead", goY is "to my left".
  _think(c, dt) {
    const sim = this.sim, t = c.body.traits;
    const h = c.heading, ch = Math.cos(h), sh = Math.sin(h);
    const root = sim.where[c.slots[0]];
    const px = sim.x[root], py = sim.y[root];
    const reach = 0.05 + c.body.reach * 0.35;

    // Smell ahead, behind, left, and right.
    const ahead = this._food(px + ch * reach, py + sh * reach, t);
    const back = this._food(px - ch * reach, py - sh * reach, t);
    const left = this._food(px - sh * reach, py + ch * reach, t);
    const right = this._food(px + sh * reach, py - ch * reach, t);
    const sum = ahead + back + left + right + 0.5;
    const hungry = 1 - Math.min(1, c.energy / (c.body.N * 0.6));
    const k = t.seek * (0.5 + 0.8 * hungry) * (1 - 0.6 * t.hunt) * 3;
    let gx = 0.35 + (k * (ahead - back)) / sum;
    let gy = (k * (left - right)) / sum;

    // Look at the neighbors: run from hunters, chase prey, keep to your kind or not.
    let excite = 0, ax = 0, ay = 0, kin = 0, ox = 0, oy = 0;
    const sight = 0.2 + c.body.reach * 0.5;
    const modern = sim.modern, room = 0.02 + c.body.reach * 1.4, mine = c.body.color[1] * sim.S;
    let sync = 0, flashers = 0;
    for (const o of this.list) {
      if (o === c) continue;
      const dx = this._dx(o.x - c.x), dy = this._dy(o.y - c.y);
      const d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
      if (d > sight) continue;
      const near = 1 - d / sight;
      const lx = (dx * ch + dy * sh) / d, ly = (dy * ch - dx * sh) / d;
      if (t.flash > 0 && o.body.traits.flash > 0) { sync += Math.sin(o.blink - c.blink); flashers++; }
      if (o.species === c.species) {
        const pull = modern ? (d > room || t.glue > 0 ? near : -2.5 * (1 - d / room)) : d > 0.09 ? near : -2 * near;
        kin++;
        ox += lx * pull; oy += ly * pull;
        ax += Math.cos(o.heading - h); ay += Math.sin(o.heading - h);
      } else {
        const threat = o.body.traits.hunt * t.fear;
        const prey = t.hunt * (o.body.traits.hunt > 0.5 ? 0.3 : 1);
        let pull = near * 2.4 * (prey - threat);
        // Creatures feel each other's colors, the way loose specks do. The feeling
        // need not be mutual, so one can chase while the other runs.
        if (modern) pull += d < room * 0.7 ? -near : 1.3 * near * sim.A[mine + o.body.color[1]];
        gx += lx * pull; gy += ly * pull;
        excite = Math.max(excite, near * Math.max(prey, threat));
      }
    }
    if (kin && t.school + t.glue > 0) {
      const herd = t.school * 2.4 + t.glue * 0.8, line = 0.4 + 1.2 * t.school;
      gx += (herd * (ox * 1.2 + ax * line)) / kin; gy += (herd * (oy * 1.2 + ay * line)) / kin;
    } else if (kin) { gx += (t.social * (ox + ax * 0.6)) / kin; gy += (t.social * (oy + ay * 0.6)) / kin; }

    // Follow the scent of your own kind: straight on, or toward the stronger side.
    if (t.trail > 0 && this.scent) {
      const far = 0.045 + c.body.reach * 0.5, turn = 0.65;
      const f = this._scentAt(c.line, px + ch * far, py + sh * far);
      const l = this._scentAt(c.line, px + Math.cos(h + turn) * far, py + Math.sin(h + turn) * far);
      const r = this._scentAt(c.line, px + Math.cos(h - turn) * far, py + Math.sin(h - turn) * far);
      const all = f + l + r + 0.12, k2 = 1.5 + 2.5 * t.trail;
      gx += (k2 * f) / all; gy += (k2 * (l - r)) / all;
    }

    // Something at the end of a finger: dinner, danger, or just interesting.
    const lure = this.lure;
    if (lure && sim.time < lure.until) {
      const dx = this._dx(lure.x - px), dy = this._dy(lure.y - py), d = Math.hypot(dx, dy) + 1e-6;
      const range = lure.strength < 0 ? 0.45 : 0.6;
      if (d < range && d > 0.03) {
        const pull = lure.strength * (1.6 - d / range) * 3;
        gx += ((dx * ch + dy * sh) / d) * pull;
        gy += ((dy * ch - dx * sh) / d) * pull;
        excite = Math.max(excite, Math.abs(lure.strength) * 1.6);
      }
    }

    // A slow private whim, so nobody swims in a straight line for long.
    c.wander += (sim.noise() - 0.5) * dt * 14 - c.wander * dt * 0.7;
    gy += c.wander * t.wander;
    const L = Math.sqrt(gx * gx + gy * gy);
    const m = L > 1 ? 1 / L : 1;
    c.wantX = gx * m;
    c.wantY = gy * m;
    const want = Math.min(1.7, 0.6 + 0.3 * hungry + 0.6 * excite + 0.3 * c.hurt);
    if (t.flash > 0) c.blink = (c.blink + dt * (TAU * 0.36 * (1 + 0.05 * ((c.num % 7) - 3)) + (flashers ? (2.2 * sync) / flashers : 0))) % TAU;
    if (t.dash > 0) {
      // Rest, then lunge. A scare or a meal in sight cuts the rest short.
      c.pace -= dt * (c.rush ? 1 : 1 + 2 * excite);
      if (c.pace < 0) { c.rush = !c.rush; c.pace = c.rush ? 0.35 + 0.3 * sim.noise() : 0.9 + 1.6 * sim.noise(); }
      c.drive += ((c.rush ? 1.6 + 1.1 * t.dash : 0.1) - c.drive) * 0.6;
      return;
    }
    c.drive += (want - c.drive) * 0.25;
  }
}

function wrap(v, size) {
  if (v < 0) v += size; else if (v >= size) v -= size;
  return v >= 0 && v < size ? v : 0;
}
