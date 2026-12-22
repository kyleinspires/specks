// Specks: the app. Starts a living dish right away, then wires up the buttons.

import { CONFIG, SHORT_URL } from '../config.js';
import { Sim, worldSizeForAspect } from './sim.js';
import { createRenderer } from './render.js';
import {
  decodeGenes, encodeGenes, genesColors, cloneGenes, resizeSpecies, mutateGenes, driftGenes, livingGenes,
  MIN_SPECIES, MAX_SPECIES, BASE_SPECIES_LIMIT,
} from './genes.js';
import { speciesName } from './names.js';
import { FOUNDERS } from './founders.js';
import { CLASSICS, FIRST_CREATURES } from './classics.js';
import { describeKind, describeChange } from './creatures.js';
import { isUnlocked } from './entitlements.js';
import * as store from './store.js';
import { thumbDataUrl, drawThumb } from './thumbs.js';
import { Sound } from './sound.js';
import { Clip } from './clip.js';
import { mulberry32, randomSeed } from './rng.js';

const $ = (id) => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const BASE_COUNT = 3000;
const MIN_COUNT = 1000;
// Dishes with creatures are bigger than the screen: this many times wider and
// taller. Zoom 1 is the normal view, and zooming all the way out shows it all.
const ROOM = 1.5;
const ROOMY_COUNT = 5400;
const MIXED_COUNT = 4800; // wild specks take more work to run
const MAX_ZOOM = 8;
const hasRoom = () => !!(app.genes && app.genes.c.length);
const minZoom = () => (hasRoom() ? 1 / ROOM : 1);
const GEN_MS = 20 * 60 * 1000; // the home dish moves one generation every 20 minutes
const MAX_SAVED = 200;

const app = {
  genes: null, code: '', name: '', note: '',
  targetCount: BASE_COUNT, count: BASE_COUNT,
  isHome: false, busy: false, mutant: null,
  fps: 0, work: 0, frames: 0,
};
const view = {
  centerX: 0, centerY: 0, zoom: 1, pxPerUnit: 1, fadeIn: 0, dt: 1 / 60,
  trail: 0.8,
  glow: 1,
  speckSize: 0.0036,
};
const timeScale = reducedMotion ? 0.6 : 1;

let canvas, renderer, sim, dpr = 1, cssW = 1, cssH = 1;
let dprCap = 2; // drawing sharpness; lowered first if frames are slow
const sound = new Sound();
const clip = new Clip();

// ---------------- Background helper ----------------

let worker = null;
let nextId = 1;
const pending = new Map();
function startWorker() {
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      if (p) { pending.delete(e.data.id); p(e.data.result); }
    };
    worker.onerror = () => { worker = null; };
  } catch {
    worker = null;
  }
}
async function ask(type, data = {}) {
  if (worker) {
    return new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      worker.postMessage({ id, type, ...data });
    });
  }
  // No worker support: do the work here (slower, but it works).
  const { evaluate, isGood } = await import('./analyze.js');
  if (type === 'evaluate') { const g = decodeGenes(data.code); return g ? evaluate(g) : null; }
  if (type === 'findNew') {
    const rng = mulberry32(randomSeed());
    for (let t = 0; t < 20; t++) {
      const g = livingGenes(rng, { maxSpecies: data.extraSpecies ? MAX_SPECIES : BASE_SPECIES_LIMIT });
      const f = evaluate(g);
      if (isGood(f, 0.25)) return { code: encodeGenes(g), features: f };
    }
    return null;
  }
  if (type === 'findMutant') {
    const g = mutateGenes(decodeGenes(data.code));
    return { code: encodeGenes(g), features: evaluate(g) };
  }
  if (type === 'preview') {
    const g = decodeGenes(data.code);
    const f = evaluate(g, { count: g.w ? 2400 : g.c.length ? 1500 : 900, steps: data.steps || 300, keepPositions: true });
    return { features: f, positions: f.positions };
  }
  return null;
}

// Keep fresh, already-tested dishes ready so buttons feel instant.
const newQueue = [];
let bgRunning = false;
async function backgroundWork() {
  if (bgRunning) return;
  bgRunning = true;
  try {
    for (;;) {
      if (!app.mutant || app.mutant.parent !== app.code) {
        const parent = app.code;
        const r = await ask('findMutant', { code: parent });
        if (r && r.code && parent === app.code) app.mutant = { parent, ...r };
        continue;
      }
      if (newQueue.length < 2) {
        const r = await ask('findNew', { extraSpecies: isUnlocked('extraSpecies'), reducedMotion });
        if (r && r.code) newQueue.push(r);
        continue;
      }
      break;
    }
  } finally {
    bgRunning = false;
  }
}

// ---------------- Canvas and world size ----------------

function sizeCanvas() {
  cssW = window.innerWidth;
  cssH = window.innerHeight;
  dpr = Math.min(dprCap, window.devicePixelRatio || 1);
  const w = Math.max(2, Math.round(cssW * dpr));
  const h = Math.max(2, Math.round(cssH * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const base = worldSizeForAspect(cssW / cssH);
  const room = hasRoom() ? ROOM : 1;
  const W = base.W * room, H = base.H * room;
  if (sim) {
    const fx = view.centerX / sim.W, fy = view.centerY / sim.H;
    sim.resize(W, H);
    view.centerX = fx * W;
    view.centerY = fy * H;
  } else {
    view.centerX = W / 2;
    view.centerY = H / 2;
  }
  view.pxPerUnit = w / base.W;
  renderer.resize(w, h);
  return { W, H };
}

// ---------------- Choosing which dish to show ----------------

function readHashCode() {
  const m = location.hash.match(/[#&]d=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function homeNow(home, now = Date.now()) {
  const g0 = decodeGenes(home.code);
  if (!g0) return null;
  const gens = Math.max(0, Math.min(100000, Math.floor((now - home.setAt) / GEN_MS)));
  return { genes: driftGenes(g0, gens), gens };
}

function pickStartDish() {
  const hashCode = readHashCode();
  const last = store.load('last', null);
  const home = store.load('home', null);
  const firstVisit = !store.load('visited', false);
  store.save('visited', true);
  if (hashCode && decodeGenes(hashCode) && (hashCode !== last || !home)) {
    return { code: hashCode, source: 'link' };
  }
  if (home) {
    const h = homeNow(home);
    if (h) {
      const code = encodeGenes(h.genes);
      let away = null;
      if (h.gens > (home.seenGen || 0)) {
        away = { ms: Date.now() - (home.seenAt || home.setAt), gen: h.genes.gen, before: home.thumb };
      }
      return { code, source: 'home', away, gens: h.gens };
    }
  }
  if (FOUNDERS.length) {
    let f = FOUNDERS[0];
    if (reducedMotion) f = FOUNDERS.find((x) => x.calm) || f;
    else if (!firstVisit) f = FOUNDERS[Math.floor(Math.random() * FOUNDERS.length)];
    return { code: f.code, note: f.note, source: 'founder' };
  }
  return { code: encodeGenes(livingGenes(mulberry32(randomSeed()))), source: 'fallback' };
}

// ---------------- Showing a dish ----------------

let noteTimer = 0;
function requestNote(code) {
  clearTimeout(noteTimer);
  noteTimer = setTimeout(async () => {
    const f = await ask('evaluate', { code });
    if (f && f.note && app.code === code) setTitle(app.name, f.note);
  }, 350);
}

let titleTimer = 0;
function setTitle(name, note) {
  app.note = note || '';
  const el = $('title');
  if ($('name').textContent === name) {
    $('note').textContent = note || ' ';
    return;
  }
  el.classList.add('swap');
  clearTimeout(titleTimer);
  titleTimer = setTimeout(() => {
    $('name').textContent = name;
    $('note').textContent = note || ' ';
    document.title = `${name} | ${CONFIG.APP_NAME}`;
    el.classList.remove('swap');
  }, reducedMotion ? 0 : 260);
}

// Classic dishes are screen-sized. Dishes with creatures get more room and more specks.
const usualCount = () => (!hasRoom() ? BASE_COUNT : app.genes.w ? MIXED_COUNT : ROOMY_COUNT);
let usual = BASE_COUNT;
function fitRoom() {
  if (usual === usualCount()) return;
  const k = usualCount() / usual;
  usual = usualCount();
  app.targetCount = Math.max(500, Math.min(12000, Math.round((app.targetCount * k) / 100) * 100));
  app.count = Math.max(500, Math.min(app.targetCount, Math.round(app.count * k)));
  if (!sim) return;
  sizeCanvas();
  sim.setCount(app.count);
  zoomGoal = null;
  view.zoom = Math.max(minZoom(), view.zoom);
}

function showDish(code, { features = null, note = null, reseed = true, isHome = false, slowly = false } = {}) {
  const g = decodeGenes(code);
  if (!g) return false;
  app.genes = g;
  fitRoom();
  app.code = code;
  app.name = speciesName(g);
  app.isHome = isHome;
  renderer.setColors(genesColors(g));
  // Creatures get shorter trails than loose specks, so their shapes stay crisp.
  view.trail = (g.c.length ? 0.64 : 0.8) - (reducedMotion ? 0.08 : 0);
  if (reseed) {
    sim.setGenes(g, { reseed: true, count: app.count });
    renderer.clearTrails = true;
    view.fadeIn = 0;
  } else {
    sim.setGenes(g, { slowly });
  }
  const knownNote = note || (features && features.note) || '';
  setTitle(app.name, knownNote);
  if (!knownNote) requestNote(code);
  try { history.replaceState(null, '', '#d=' + code); } catch {}
  store.save('last', code);
  if (sound.on) sound.setGenes(g);
  if ($('sheet-lab') && !$('sheet-lab').hidden) fillLab();
  setTimeout(backgroundWork, 300);
  return true;
}

function simSnapshot() {
  return { x: sim.x, y: sim.y, sp: sim.sp, n: sim.n, W: sim.W, H: sim.H, own: sim.life ? sim.standOut() : null };
}

// ---------------- The frame loop ----------------

let last = 0, raf = 0, running = false;
let statT = 0, statFrames = 0, statWork = 0, soundT = 0, warm = 0;

function frame(now) {
  if (!running) return;
  raf = requestAnimationFrame(frame);
  let dt = last ? (now - last) / 1000 : 1 / 60;
  last = now;
  dt = Math.min(1 / 20, Math.max(1 / 240, dt));
  const t0 = performance.now();
  glideZoom(dt);
  // let a finger that stopped moving stop stirring
  sim.tool.vx *= 0.85;
  sim.tool.vy *= 0.85;
  if (sim.life && sim.tool.active && sim.tool.mode === 'push') sim.life.call(sim.tool.x, sim.tool.y, -1, 0.8);
  sim.step(dt * timeScale);
  view.dt = dt;
  if (view.fadeIn < 1) view.fadeIn = Math.min(1, view.fadeIn + dt / (reducedMotion ? 1.2 : 0.7));
  renderer.draw(sim, view);
  clip.frame(canvas);
  const work = performance.now() - t0;
  app.frames++;
  statFrames++;
  statWork += work;
  warm += dt;
  if (now - statT >= 1000) {
    app.fps = (statFrames * 1000) / (now - statT);
    app.work = statWork / Math.max(1, statFrames);
    adapt();
    watchLife();
    statT = now;
    statFrames = 0;
    statWork = 0;
  }
  if (sound.on && now - soundT > 250) {
    soundT = now;
    const s = sim.speeds();
    sound.update(s.perSpecies, sim.params.baseReach);
  }
}

// Once a second: count who is alive, and notice when a new species takes hold.
function watchLife() {
  const life = sim.life, el = $('life');
  el.hidden = !life;
  if (!life) return;
  const census = life.census();
  const gen = life.list.reduce((a, c) => Math.max(a, c.gen), 0);
  el.textContent = `${life.list.length} alive, ${census.length} species, gen ${gen + 1}`;
  if (!$('sheet-lab').hidden) fillLivingNow(census);
  if (clip.active || app.busy) return;
  const fresh = life.news();
  if (!fresh || !app.genes.c[fresh.line]) return;
  // The dish's own genes follow its evolution, so saving or sharing now keeps
  // the new species, not the one it came from.
  const dna = fresh.sample.dna.slice();
  life.founders[fresh.line] = dna;
  const g = cloneGenes(app.genes);
  g.c[fresh.line] = dna;
  g.gen = Math.min(65535, g.gen + 1);
  const wasHome = app.isHome;
  adoptGenes(g);
  if (wasHome) {
    const home = store.load('home', null);
    if (home) store.save('home', { ...home, code: app.code, setAt: Date.now(), seenAt: Date.now(), seenGen: 0, thumb: currentThumb() });
  }
  toast(`A new species has evolved: ${describeKind(dna)}.`);
}

// Take on new genes without disturbing the dish on screen.
function adoptGenes(g) {
  app.genes = g;
  app.code = encodeGenes(g);
  app.name = speciesName(g);
  setTitle(app.name, app.note);
  requestNote(app.code);
  try { history.replaceState(null, '', '#d=' + app.code); } catch {}
  store.save('last', app.code);
  setTimeout(backgroundWork, 300);
}

// Hold the frame rate by adding or removing specks.
let slowSeconds = 0;
function adapt() {
  if (warm < 2 || clip.active) return;
  if (app.fps < 48) slowSeconds++;
  else slowSeconds = 0;
  if (slowSeconds >= 2 && dprCap > 1 && (window.devicePixelRatio || 1) > 1.05) {
    // Slow: first draw at a slightly lower sharpness, which is hard to notice.
    dprCap = dprCap > 1.6 ? 1.5 : 1;
    sizeCanvas();
    slowSeconds = 0;
  } else if (slowSeconds >= 2 && app.count > MIN_COUNT) {
    app.count = Math.max(MIN_COUNT, Math.round(app.count * 0.88));
    sim.setCount(app.count);
    slowSeconds = 0;
  } else if (app.fps >= 56 && app.count < app.targetCount && app.work < 9) {
    app.count = Math.min(app.targetCount, Math.round(app.count * 1.05 + 20));
    sim.setCount(app.count);
  }
}

function start() {
  if (running) return;
  running = true;
  last = 0;
  statT = performance.now();
  raf = requestAnimationFrame(frame);
}
function stop() {
  running = false;
  cancelAnimationFrame(raf);
}

// ---------------- Touch and mouse ----------------

const pointers = new Map();
let pinch = null;
let holdTimer = 0;

function toWorld(px, py) {
  const ppu = (view.pxPerUnit / dpr) * view.zoom;
  let x = view.centerX + (px - cssW / 2) / ppu;
  let y = view.centerY + (py - cssH / 2) / ppu;
  x = ((x % sim.W) + sim.W) % sim.W;
  y = ((y % sim.H) + sim.H) % sim.H;
  return { x, y };
}

// A quick ripple where a tap lands.
function ripple(px, py) {
  const r = document.createElement('div');
  r.className = 'ripple';
  r.style.left = px + 'px';
  r.style.top = py + 'px';
  document.body.appendChild(r);
  setTimeout(() => r.remove(), 800);
}

function showRing(px, py, on) {
  const r = $('ring');
  if (on) {
    r.style.left = px + 'px';
    r.style.top = py + 'px';
  }
  r.classList.toggle('on', on);
}

function setupInput() {
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) {
      e.preventDefault();
      letGo();
      pan = { id: e.pointerId, x: e.clientX, y: e.clientY };
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      return;
    }
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), lt: performance.now() });
    hideHint();
    if (pointers.size === 1) {
      const w = toWorld(e.clientX, e.clientY);
      Object.assign(sim.tool, { active: true, x: w.x, y: w.y, vx: 0, vy: 0, mode: 'pull', radius: 0.22 / Math.sqrt(view.zoom) });
      if (sim.life) sim.life.held = sim.life.touchAt(w.x, w.y, 0.035 / Math.sqrt(view.zoom));
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        const p = pointers.get(e.pointerId);
        if (p && pointers.size === 1 && Math.hypot(p.x - p.sx, p.y - p.sy) < 14 && !(sim.life && sim.life.held)) {
          p.held = true;
          sim.tool.mode = 'push';
          sim.tool.radius = 0.34 / Math.sqrt(view.zoom);
          showRing(p.x, p.y, true);
        }
      }, 380);
      sound.pluck(e.clientX / cssW);
    } else if (pointers.size === 2) {
      letGo();
      for (const p of pointers.values()) p.held = true; // a pinch is not a tap
      const [a, b] = [...pointers.values()];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoomGoal = null;
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: view.zoom, mid0: mid, world: toWorld(mid.x, mid.y) };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (pan && e.pointerId === pan.id) {
      zoomGoal = null;
      const k = (view.pxPerUnit / dpr) * view.zoom;
      view.centerX -= (e.clientX - pan.x) / k;
      view.centerY -= (e.clientY - pan.y) / k;
      pan.x = e.clientX;
      pan.y = e.clientY;
      wrapCenter();
      return;
    }
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (e.pointerType === 'mouse' && !pointers.size) hover(e);
      return;
    }
    const now = performance.now();
    const dtp = Math.max(0.008, (now - p.lt) / 1000);
    const ppu = (view.pxPerUnit / dpr) * view.zoom;
    const dxw = (e.clientX - p.x) / ppu, dyw = (e.clientY - p.y) / ppu;
    p.x = e.clientX;
    p.y = e.clientY;
    p.lt = now;
    if (pointers.size === 1 && sim.tool.active) {
      const w = toWorld(e.clientX, e.clientY);
      sim.tool.x = w.x;
      sim.tool.y = w.y;
      const k = 0.5;
      sim.tool.vx = sim.tool.vx * (1 - k) + Math.max(-1.4, Math.min(1.4, dxw / dtp)) * k;
      sim.tool.vy = sim.tool.vy * (1 - k) + Math.max(-1.4, Math.min(1.4, dyw / dtp)) * k;
      if (sim.tool.mode === 'push') showRing(e.clientX, e.clientY, true);
      else if (Math.hypot(p.x - p.sx, p.y - p.sy) > 14) clearTimeout(holdTimer);
    } else if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoomAt(mid.x, mid.y, (pinch.z0 * d) / pinch.d0, pinch.world);
    }
  });

  const end = (e) => {
    if (pan && e.pointerId === pan.id) { pan = null; return; }
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 0) letGo();
    // A short press that did not move is a tap: feed the dish.
    if (p && e.type === 'pointerup' && !p.held && performance.now() - p.t < 380 && Math.hypot(p.x - p.sx, p.y - p.sy) < 14) {
      const w = toWorld(p.x, p.y);
      sim.burst(w.x, w.y);
      ripple(p.x, p.y);
    }
  };
  canvas.addEventListener('pointerleave', () => { if (!pointers.size) sim.tool.active = false; });
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('lostpointercapture', end);

  // The wheel works anywhere except over an open sheet, which scrolls instead.
  window.addEventListener('wheel', (e) => {
    if (e.target.closest && e.target.closest('.sheet, #scrim')) return;
    e.preventDefault();
    // Some mice count in lines, not dots. Pinching a laptop trackpad sends small steps with ctrl.
    const step = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 300 : 1) * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 6 : 1);
    const from = zoomGoal ? zoomGoal.zoom : view.zoom;
    const zoom = clampZoom(from * Math.exp(-Math.max(-300, Math.min(300, step)) * 0.0018));
    zoomGoal = { zoom, x: e.clientX, y: e.clientY, world: toWorld(e.clientX, e.clientY) };
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

const clampZoom = (z) => Math.max(minZoom(), Math.min(MAX_ZOOM, z));

// Zoom so that the given place in the dish stays under the finger or mouse.
function zoomAt(px, py, zoom, world = toWorld(px, py)) {
  view.zoom = clampZoom(zoom);
  const ppu = (view.pxPerUnit / dpr) * view.zoom;
  view.centerX = world.x - (px - cssW / 2) / ppu;
  view.centerY = world.y - (py - cssH / 2) / ppu;
  wrapCenter();
}

// The wheel moves in jumps, so the view glides to where it is headed.
let zoomGoal = null;
function glideZoom(dt) {
  if (!zoomGoal) return;
  const { zoom, x, y, world } = zoomGoal;
  const k = reducedMotion ? 1 : 1 - Math.exp(-dt * 14);
  const next = view.zoom * Math.pow(zoom / view.zoom, k);
  const done = Math.abs(next / zoom - 1) < 0.002;
  zoomAt(x, y, done ? zoom : next, world);
  if (done) zoomGoal = null;
}

// Dragging with the right or middle mouse button moves the view.
let pan = null;

function letGo() {
  sim.tool.active = false;
  if (sim.life) sim.life.held = 0;
  clearTimeout(holdTimer);
  showRing(0, 0, false);
}

// A mouse moving over the dish, with no button down: a light touch on the
// water, and creatures nearby come to look.
let hoverAt = null;
function hover(e) {
  const w = toWorld(e.clientX, e.clientY), now = performance.now();
  const gap = hoverAt ? Math.max(0.008, (now - hoverAt.t) / 1000) : 0;
  const ppu = (view.pxPerUnit / dpr) * view.zoom;
  const speed = (d) => (gap && gap < 0.2 ? Math.max(-0.8, Math.min(0.8, d / ppu / gap)) : 0);
  Object.assign(sim.tool, {
    active: true, mode: 'hover', x: w.x, y: w.y, radius: 0.11 / Math.sqrt(view.zoom),
    vx: hoverAt ? speed(e.clientX - hoverAt.x) : 0, vy: hoverAt ? speed(e.clientY - hoverAt.y) : 0,
  });
  hoverAt = { x: e.clientX, y: e.clientY, t: now };
  const lure = sim.life && sim.life.lure;
  if (sim.life && !(lure && lure.until > sim.time && Math.abs(lure.strength) > 0.5)) sim.life.call(w.x, w.y, 0.4, 2.5);
}

function wrapCenter() {
  view.centerX = ((view.centerX % sim.W) + sim.W) % sim.W;
  view.centerY = ((view.centerY % sim.H) + sim.H) % sim.H;
}

// ---------------- Hint and toast ----------------

let hintTimer = 0;
function showHint() {
  setTimeout(() => $('hint').classList.add('show'), 700);
  hintTimer = setTimeout(hideHint, 5200);
}
function hideHint() {
  clearTimeout(hintTimer);
  $('hint').classList.remove('show');
}

let toastTimer = 0;
function toast(text, action = null, ms = 3800) {
  const el = $('toast');
  el.innerHTML = '';
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.addEventListener('click', () => { el.classList.remove('show'); action.run(); });
    el.appendChild(b);
  }
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? ms + 2200 : ms);
}

// ---------------- Sheets ----------------

let lastFocus = null;
function openSheet(id) {
  closeSheets(false);
  lastFocus = document.activeElement;
  $('scrim').hidden = false;
  const el = $(id);
  el.hidden = false;
  const f = el.querySelector('.close');
  if (f) f.focus({ preventScroll: true });
}
function closeSheets(restore = true) {
  document.querySelectorAll('.sheet').forEach((s) => { s.hidden = true; });
  $('scrim').hidden = true;
  if (restore && lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
}

function setBusy(id, on) {
  const b = $(id);
  if (on) b.setAttribute('aria-busy', 'true');
  else b.removeAttribute('aria-busy');
}

// ---------------- The four buttons ----------------

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((r) => setTimeout(() => r(null), ms))]);
}

async function onNew() {
  if (app.busy) return;
  app.busy = true;
  try {
    let item = newQueue.shift();
    if (!item) {
      setBusy('btn-new', true);
      item = await withTimeout(ask('findNew', { extraSpecies: isUnlocked('extraSpecies'), reducedMotion }), 6000);
      setBusy('btn-new', false);
    }
    if (!item || !item.code) {
      // Fallback: a founder, slightly changed so it is still new.
      const f = FOUNDERS[Math.floor(Math.random() * FOUNDERS.length)];
      item = { code: f.code, features: { note: f.note } };
    }
    showDish(item.code, { features: item.features });
  } finally {
    app.busy = false;
  }
}

async function onMutate() {
  if (app.busy) return;
  app.busy = true;
  try {
    let item = app.mutant && app.mutant.parent === app.code ? app.mutant : null;
    if (!item) {
      setBusy('btn-mutate', true);
      item = await withTimeout(ask('findMutant', { code: app.code }), 6000);
      setBusy('btn-mutate', false);
    }
    if (!item || !item.code) item = { code: encodeGenes(mutateGenes(app.genes)) };
    app.mutant = null;
    const old = app.genes;
    showDish(item.code, { features: item.features, reseed: false, slowly: true });
    toast(whatChanged(old, app.genes), null, 5200);
  } finally {
    app.busy = false;
  }
}

// Say what a mutation did, so there is something to look for.
function whatChanged(a, b) {
  if (!b.c.length) return `The specks feel each other a little differently now. Watch them shift. Generation ${b.gen + 1}.`;
  const lines = b.c.map((d, k) => (a.c[k] ? describeChange(a.c[k], d, b.n) : ''));
  // Everyone changes, but two things are enough to look for. Clear changes first.
  const vague = (t) => /changed shape$/.test(t);
  return `${[...new Set(lines.filter(Boolean))].sort((x, y) => vague(x) - vague(y)).slice(0, 2).join('. ')}.`;
}

function currentThumb() {
  return thumbDataUrl(simSnapshot(), genesColors(app.genes), 160);
}

function onSave() {
  const col = store.load('collection', []);
  if (col.some((c) => c.code === app.code)) {
    toast('Already in My Collection.', { label: 'Open', run: openCollection });
    return;
  }
  col.unshift({ code: app.code, name: app.name, note: app.note, thumb: currentThumb(), savedAt: Date.now() });
  if (col.length > MAX_SAVED) col.length = MAX_SAVED;
  if (!store.save('collection', col)) {
    toast('Could not save. Your browser storage is full.');
    return;
  }
  const code = app.code;
  toast('Saved to My Collection.', { label: 'Make it my home dish', run: () => setHome(code) });
}

// ---------------- Home dish ----------------

function setHome(code, thumb) {
  const now = Date.now();
  const g = decodeGenes(code);
  if (!g) return;
  store.save('home', { code, setAt: now, seenAt: now, seenGen: 0, thumb: thumb || (code === app.code ? currentThumb() : '') });
  if (code === app.code) app.isHome = true;
  toast('This is now your home dish. It will slowly evolve while you are away.', null, 5000);
}

function updateHomeSeen(gens) {
  const home = store.load('home', null);
  if (!home) return;
  home.seenGen = gens;
  home.seenAt = Date.now();
  if (app.isHome) home.thumb = currentThumb();
  store.save('home', home);
}

function plainDuration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${Math.max(1, min)} minute${min === 1 ? '' : 's'}`;
  const hours = Math.round(ms / 3600000);
  if (hours < 48) return `${hours} hour${hours === 1 ? '' : 's'}`;
  const days = Math.round(ms / 86400000);
  return `${days} day${days === 1 ? '' : 's'}`;
}

function showAway(away, gens) {
  $('away-text').textContent = `Your dish evolved for ${plainDuration(away.ms)}. Generation ${away.gen}.`;
  const before = $('away-before');
  if (away.before) before.src = away.before;
  else before.removeAttribute('src');
  const after = $('away-after');
  const ctx = after.getContext('2d');
  ctx.drawImage(drawThumb(simSnapshot(), genesColors(app.genes), 160), 0, 0);
  openSheet('sheet-away');
  updateHomeSeen(gens);
}

// Let the home dish keep evolving while it is on screen.
function watchHomeDrift() {
  setInterval(() => {
    if (!app.isHome) return;
    const home = store.load('home', null);
    if (!home) return;
    const h = homeNow(home);
    if (h && h.genes.gen !== app.genes.gen) {
      showDish(encodeGenes(h.genes), { reseed: false, isHome: true });
      updateHomeSeen(h.gens);
    }
  }, 60000);
}

// ---------------- My Collection ----------------

let optionsFor = null;

function makeCard({ thumb, name, badge, onOpen, onMore, drawInto }) {
  const card = document.createElement('div');
  card.className = 'card';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'open';
  let pic;
  if (thumb) {
    pic = document.createElement('img');
    pic.src = thumb;
    pic.alt = '';
  } else {
    pic = document.createElement('canvas');
    pic.width = pic.height = 160;
    if (drawInto) drawInto(pic);
  }
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = name;
  open.append(pic, label);
  open.setAttribute('aria-label', `Open ${name}`);
  card.appendChild(open);
  if (badge) {
    const b = document.createElement('span');
    b.className = 'badge';
    b.textContent = badge;
    card.appendChild(b);
  }
  if (onMore) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'more';
    more.textContent = '⋯';
    more.setAttribute('aria-label', `Options for ${name}`);
    more.addEventListener('click', (e) => { e.stopPropagation(); onMore(); });
    card.appendChild(more);
  }
  // Press and hold for options.
  let timer = 0, held = false, sx = 0, sy = 0;
  open.addEventListener('pointerdown', (e) => {
    held = false;
    sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    if (onMore) timer = setTimeout(() => { held = true; if (navigator.vibrate) navigator.vibrate(15); onMore(); }, 550);
  });
  open.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(timer); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => open.addEventListener(t, () => clearTimeout(timer)));
  open.addEventListener('contextmenu', (e) => e.preventDefault());
  open.addEventListener('click', (e) => {
    if (held) { e.preventDefault(); held = false; return; }
    onOpen();
  });
  return card;
}

function openHomeDish() {
  const home = store.load('home', null);
  if (!home) return;
  const h = homeNow(home);
  if (!h) return;
  showDish(encodeGenes(h.genes), { isHome: true });
  updateHomeSeen(h.gens);
}

function renderCollection() {
  const grid = $('col-grid');
  grid.innerHTML = '';
  const col = store.load('collection', []);
  const home = store.load('home', null);
  if (home) {
    const h = homeNow(home);
    if (h) {
      const name = speciesName(h.genes);
      grid.appendChild(makeCard({
        thumb: home.thumb, name, badge: 'Home',
        onOpen: () => { closeSheets(); openHomeDish(); },
        onMore: () => openOptions({ kind: 'home', name }),
      }));
    }
  }
  col.forEach((item, index) => {
    grid.appendChild(makeCard({
      thumb: item.thumb, name: item.name,
      onOpen: () => { closeSheets(); showDish(item.code, { note: item.note }); },
      onMore: () => openOptions({ kind: 'saved', index, code: item.code, name: item.name, thumb: item.thumb }),
    }));
  });
  $('col-empty').hidden = col.length > 0 || !!home;

  const showPack = isUnlocked('creaturePacks');
  fillPack('founders', showPack ? FOUNDERS : []);
  fillPack('first', showPack ? FIRST_CREATURES : []);
  fillPack('classics', showPack ? CLASSICS : []);
}

// A row of ready-made dishes. Small pictures are made in the background once.
function fillPack(id, list) {
  const grid = $(`${id}-grid`);
  $(`${id}-title`).hidden = grid.hidden = list.length === 0;
  if (!list.length || grid.childElementCount) return;
  const cache = store.load('fthumbs', {});
  list.forEach((f) => {
    const g = decodeGenes(f.code);
    const name = speciesName(g);
    const card = makeCard({
      thumb: cache[f.code], name,
      onOpen: () => { closeSheets(); showDish(f.code, { note: f.note }); },
      onMore: () => openOptions({ kind: 'founder', code: f.code, name }),
    });
    grid.appendChild(card);
    if (cache[f.code]) return;
    ask('preview', { code: f.code, steps: g.c.length ? 90 : 260 }).then((r) => {
      if (!r || !r.positions) return;
      const url = thumbDataUrl(r.positions, genesColors(g), 160);
      const img = document.createElement('img');
      img.src = url;
      img.alt = '';
      const old = card.querySelector('canvas');
      if (old) old.replaceWith(img);
      const c2 = store.load('fthumbs', {});
      c2[f.code] = url;
      store.save('fthumbs', c2);
    });
  });
}

function openCollection() {
  renderCollection();
  openSheet('sheet-collection');
}

function openOptions(ctx) {
  optionsFor = ctx;
  $('opt-title').textContent = ctx.name;
  $('opt-delete').hidden = ctx.kind === 'founder';
  $('opt-delete').textContent = ctx.kind === 'home' ? 'Stop being my home dish' : 'Delete';
  $('opt-home').hidden = ctx.kind === 'home';
  openSheet('sheet-options');
}

function setupOptions() {
  $('opt-open').addEventListener('click', () => {
    const c = optionsFor;
    closeSheets();
    if (!c) return;
    if (c.kind === 'home') openHomeDish();
    else showDish(c.code);
  });
  $('opt-home').addEventListener('click', () => {
    const c = optionsFor;
    closeSheets();
    if (c) setHome(c.code, c.thumb);
  });
  $('opt-delete').addEventListener('click', () => {
    const c = optionsFor;
    if (!c) return;
    if (c.kind === 'home') {
      const home = store.load('home', null);
      store.remove('home');
      app.isHome = false;
      openCollection();
      toast('Home dish removed.', { label: 'Undo', run: () => { store.save('home', home); openCollection(); } });
      return;
    }
    const col = store.load('collection', []);
    const idx = col.findIndex((x) => x.code === c.code);
    if (idx < 0) return;
    const [removed] = col.splice(idx, 1);
    store.save('collection', col);
    openCollection();
    toast('Deleted.', { label: 'Undo', run: () => {
      const now = store.load('collection', []);
      now.splice(Math.min(idx, now.length), 0, removed);
      store.save('collection', now);
      openCollection();
    } });
  });
}

// ---------------- Share ----------------

function shareLink(code) {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const base = local ? location.href.split('#')[0] : CONFIG.SITE_URL;
  return `${base}#d=${code}`;
}

let clipResult = null;

async function openShare() {
  const link = shareLink(app.code);
  $('share-name').textContent = app.name;
  $('share-link').value = link;
  $('btn-send-link').hidden = !navigator.share;
  $('clip-result').hidden = true;
  $('clip-progress').hidden = true;
  $('btn-clip').hidden = false;
  $('btn-clip').textContent = 'Make an 8 second clip';
  clipResult = null;
  openSheet('sheet-share');
  const box = $('qr');
  box.innerHTML = '';
  try {
    const { default: qrcode } = await import('../lib/qrcode.mjs');
    const qr = qrcode(0, 'M');
    qr.addData(link);
    qr.make();
    const n = qr.getModuleCount();
    const quiet = 2;
    const scale = Math.max(2, Math.floor(360 / (n + quiet * 2)));
    const c = document.createElement('canvas');
    c.width = c.height = (n + quiet * 2) * scale;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#05121a';
    for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) {
      if (qr.isDark(r, q)) ctx.fillRect((q + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
    c.setAttribute('aria-hidden', 'true');
    box.appendChild(c);
    box.dataset.link = link;
  } catch (e) {
    box.textContent = 'QR code unavailable.';
  }
}

async function copyLink() {
  const link = $('share-link').value;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch {}
  if (!ok) {
    const input = $('share-link');
    input.select();
    try { ok = document.execCommand('copy'); } catch {}
  }
  toast(ok ? 'Link copied.' : 'Select the link and copy it.');
}

async function sendLink() {
  const link = $('share-link').value;
  try {
    await navigator.share({ title: app.name, text: `Meet ${app.name}, a living dish I found.`, url: link });
  } catch {}
}

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

async function makeClip() {
  $('btn-clip').hidden = true;
  $('clip-progress').hidden = false;
  const fill = $('clip-progress').querySelector('.fill');
  const result = await clip.record({
    source: canvas,
    seconds: 8,
    longSide: isUnlocked('hdClip') ? 1280 : 854,
    name: app.name,
    url: SHORT_URL,
    onProgress: (p) => { fill.style.width = `${Math.round(p * 100)}%`; },
  });
  $('clip-progress').hidden = true;
  const file = new File([result.blob], `${slug(app.name)}.${result.ext}`, { type: result.mime });
  clipResult = { ...result, file };
  window.__specks.lastClip = { kind: result.kind, size: result.blob.size, mime: result.mime };
  const prev = $('clip-preview');
  prev.innerHTML = '';
  const url = URL.createObjectURL(result.blob);
  if (result.kind === 'video') {
    const v = document.createElement('video');
    Object.assign(v, { src: url, muted: true, loop: true, autoplay: true, playsInline: true, controls: true });
    v.setAttribute('aria-label', `Video clip of ${app.name}`);
    prev.appendChild(v);
    $('btn-send-clip').textContent = 'Send clip';
  } else {
    const img = document.createElement('img');
    img.src = url;
    img.alt = `Picture of ${app.name}`;
    prev.appendChild(img);
    $('btn-send-clip').textContent = 'Send picture';
  }
  $('clip-result').hidden = false;
}

function download(file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}

async function sendClip() {
  if (!clipResult) return;
  const file = clipResult.file;
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: app.name, text: `${app.name} ${shareLink(app.code)}` });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  download(file);
}

// ---------------- The Lab ----------------

const HUE_NAMES = [[10, 'red'], [25, 'orange'], [45, 'yellow'], [80, 'green'], [120, 'teal'], [150, 'blue'], [185, 'indigo'], [215, 'purple'], [240, 'pink'], [256, 'red']];
function hueName(h) { return HUE_NAMES.find(([lim]) => h < lim)[1]; }

// The list of who is alive right now, biggest group first.
function fillLivingNow(census) {
  const box = $('lab-life');
  $('lab-life-row').hidden = !sim.life;
  box.innerHTML = '';
  for (const s of census.slice(0, 8)) {
    const li = document.createElement('li');
    const dot = document.createElement('i');
    const c = genesColors(app.genes)[s.sample.body.color[1]] || [1, 1, 1];
    dot.style.background = `rgb(${c.map((v) => (v * 255) | 0).join(',')})`;
    const name = describeKind(s.sample.dna);
    const text = document.createElement('span');
    text.textContent = name[0].toUpperCase() + name.slice(1);
    const more = document.createElement('small');
    more.textContent = `${s.count} alive, generation ${s.gen + 1}`;
    li.append(dot, text, more);
    box.appendChild(li);
  }
}

function fillLab() {
  const g = app.genes;
  fillLivingNow(sim.life ? sim.life.census() : []);
  $('lab-species').textContent = g.n;
  $('lab-species-minus').disabled = g.n <= MIN_SPECIES;
  $('lab-species-plus').disabled = g.n >= (isUnlocked('extraSpecies') ? MAX_SPECIES : BASE_SPECIES_LIMIT);
  $('lab-count').value = app.targetCount;
  $('lab-count-out').textContent = app.count.toLocaleString();
  $('lab-friction').value = g.f;
  $('lab-reach').value = g.reach;
  const grid = $('lab-grid');
  grid.innerHTML = '';
  grid.style.gridTemplateColumns = `28px repeat(${g.n}, minmax(0, 1fr))`;
  const colors = genesColors(g).map((c) => `rgb(${(c[0] * 255) | 0},${(c[1] * 255) | 0},${(c[2] * 255) | 0})`);
  grid.appendChild(document.createElement('span'));
  for (let j = 0; j < g.n; j++) {
    const h = document.createElement('span');
    h.className = 'head';
    h.innerHTML = '<i></i>';
    h.firstChild.style.background = colors[j];
    h.firstChild.style.color = colors[j];
    grid.appendChild(h);
  }
  for (let i = 0; i < g.n; i++) {
    const h = document.createElement('span');
    h.className = 'head';
    h.innerHTML = '<i></i>';
    h.firstChild.style.background = colors[i];
    h.firstChild.style.color = colors[i];
    grid.appendChild(h);
    for (let j = 0; j < g.n; j++) {
      const v = g.m[i * g.n + j];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell';
      const a = Math.abs(v) / 100;
      b.style.background = v >= 0 ? `rgba(70,160,255,${0.08 + a * 0.8})` : `rgba(255,150,40,${0.08 + a * 0.8})`;
      const word = v > 0 ? `pulls ${Math.abs(v)}` : v < 0 ? `pushes ${Math.abs(v)}` : 'ignores';
      b.setAttribute('aria-label', `${hueName(g.h[i])} toward ${hueName(g.h[j])}: ${word}`);
      b.addEventListener('click', () => {
        const steps = [-100, -50, 0, 50, 100];
        const next = steps.find((s) => s > v) ?? -100;
        const ng = cloneGenes(app.genes);
        ng.m[i * g.n + j] = next;
        applyLab(ng);
      });
      grid.appendChild(b);
    }
  }
}

function applyLab(g) {
  showDish(encodeGenes(g), { reseed: false });
}

function openLab() {
  if (!isUnlocked('lab')) { toast('The Lab is locked.'); return; }
  fillLab();
  openSheet('sheet-lab');
}

function setupLab() {
  $('lab-species-minus').addEventListener('click', () => {
    if (app.genes.n > MIN_SPECIES) applyLab(resizeSpecies(app.genes, app.genes.n - 1));
  });
  $('lab-species-plus').addEventListener('click', () => {
    const lim = isUnlocked('extraSpecies') ? MAX_SPECIES : BASE_SPECIES_LIMIT;
    if (app.genes.n < lim) applyLab(resizeSpecies(app.genes, app.genes.n + 1));
  });
  $('lab-count').addEventListener('input', (e) => {
    const v = +e.target.value;
    app.targetCount = v;
    app.count = v;
    sim.setCount(v);
    $('lab-count-out').textContent = v.toLocaleString();
  });
  $('lab-friction').addEventListener('input', (e) => {
    const g = cloneGenes(app.genes);
    g.f = +e.target.value;
    applyLab(g);
  });
  $('lab-reach').addEventListener('input', (e) => {
    const g = cloneGenes(app.genes);
    g.reach = +e.target.value;
    applyLab(g);
  });
  $('lab-shuffle').addEventListener('click', () => {
    const g = cloneGenes(app.genes);
    const rng = mulberry32(randomSeed());
    for (let i = 0; i < g.n; i++) for (let j = 0; j < g.n; j++) {
      g.m[i * g.n + j] = i === j ? Math.round(10 + rng() * 90) : Math.round(rng() * 200 - 100);
    }
    applyLab(g);
  });
}

// ---------------- Start ----------------

function wireUI() {
  $('btn-new').addEventListener('click', onNew);
  $('btn-mutate').addEventListener('click', onMutate);
  $('btn-save').addEventListener('click', onSave);
  $('btn-share').addEventListener('click', openShare);
  $('btn-collection').addEventListener('click', openCollection);
  $('btn-lab').addEventListener('click', openLab);
  $('btn-sound').addEventListener('click', async () => {
    const b = $('btn-sound');
    if (sound.on) {
      sound.disable();
      b.setAttribute('aria-pressed', 'false');
      store.save('sound', false);
    } else {
      const ok = await sound.enable(app.genes);
      b.setAttribute('aria-pressed', ok ? 'true' : 'false');
      if (!ok) toast('Sound is not available here.');
    }
  });
  $('btn-copy').addEventListener('click', copyLink);
  $('btn-send-link').addEventListener('click', sendLink);
  $('btn-clip').addEventListener('click', makeClip);
  $('btn-send-clip').addEventListener('click', sendClip);
  $('btn-save-clip').addEventListener('click', () => clipResult && download(clipResult.file));
  $('scrim').addEventListener('click', () => closeSheets());
  document.querySelectorAll('.sheet .close, .sheet .close-btn').forEach((b) => b.addEventListener('click', () => closeSheets()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheets(); });
  setupOptions();
  setupLab();
  setupInput();
  window.addEventListener('resize', () => sizeCanvas());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else start();
  });
}

function makeCanvasRenderer() {
  canvas = $('dish');
  let r = createRenderer(canvas);
  if (r.kind === 'canvas2d' && !r.ctx) {
    // The WebGL attempt used up this canvas. Swap in a fresh one.
    const fresh = canvas.cloneNode(false);
    canvas.replaceWith(fresh);
    canvas = fresh;
    r = createRenderer(canvas);
  }
  return r;
}

function init() {
  renderer = makeCanvasRenderer();
  const startDish = pickStartDish();
  const g = decodeGenes(startDish.code);
  app.genes = g;
  fitRoom();
  const { W, H } = sizeCanvas();
  sim = new Sim({ width: W, height: H, count: app.count, genes: g, seed: g.seed });
  // A head start, so the first thing anyone sees is already alive.
  for (let i = 0; i < (reducedMotion ? 10 : 24); i++) sim.step((1 / 60) * timeScale);
  showDish(startDish.code, { note: startDish.note, reseed: false, isHome: startDish.source === 'home' });
  view.fadeIn = 0.15;
  wireUI();
  start();
  if (startDish.source !== 'home') showHint();
  startWorker();
  setTimeout(backgroundWork, 1500);
  if (startDish.source === 'home') {
    if (startDish.away) setTimeout(() => showAway(startDish.away, startDish.gens), 2500);
    else setTimeout(() => updateHomeSeen(startDish.gens), 3000);
  }
  watchHomeDrift();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
  }

  // For automated tests. Read-only peeks at what is happening.
  window.__specks = {
    get fps() { return app.fps; },
    get count() { return sim.n; },
    get steps() { return sim.steps; },
    get name() { return app.name; },
    get note() { return app.note; },
    get code() { return app.code; },
    get renderer() { return renderer.kind; },
    get halfFloat() { return !!renderer.halfFloat; },
    get dpr() { return dpr; },
    get queue() { return newQueue.length; },
    get isHome() { return app.isHome; },
    get life() { return sim.life && { alive: sim.life.list.length, kinds: sim.life.census().length, ...sim.life.stats }; },
    sample(k = 50) { const out = []; for (let i = 0; i < k; i++) out.push(sim.x[i], sim.y[i]); return out; },
    shareLink: () => shareLink(app.code),
    base: new URL('.', import.meta.url).href,
    get wilds() { return sim.wilds; },
    get genes() { return cloneGenes(app.genes); },
    bodies: () => (sim.life ? sim.life.list.map((c) => ({ num: c.num, born: c.gen, bud: c.bud, growing: !!c.morph, plan: c.body.traits.plan, line: c.line, x: c.x, y: c.y, N: c.body.N, count: c.count, glow: c.glow })) : []),
    toScreen: (x, y) => {
      const k = (view.pxPerUnit / dpr) * view.zoom, near = (d, size) => d - Math.round(d / size) * size;
      return { x: cssW / 2 + near(x - view.centerX, sim.W) * k, y: cssH / 2 + near(y - view.centerY, sim.H) * k };
    },
    toWorld: (x, y) => toWorld(x, y),
    get zoom() { return view.zoom; },
    get work() { return app.work; },
    fastForward(secs) { for (let i = 0; i < secs * 60; i++) sim.step(1 / 60); },
    lastClip: null,
  };
}

init();
