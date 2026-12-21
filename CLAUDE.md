# Specks

Read SPECKS_SPEC.md before doing anything.

Current phase: Round 3 done (touch, Mutate, zoom, bigger dish). Report in REPORT.md. Next: only if Kyle sends more notes (see section 10 of the spec).

Phases:
1. Setup
2. Simulation and rendering
3. Interface (buttons, names, collection, home dish, Lab, sound)
4. Sharing (link, QR, clip), offline, link previews, pages
5. Founder species search and visual tuning
6. Playwright acceptance checks
7. Publish to GitHub Pages
8. Final report

Simulation: `app/js/sim.js` (loose specks), `app/js/creatures.js` (DNA to body), `app/js/life.js` (eating, breeding, muscles, senses), `app/js/pool.js` (bred ancestors). Dishes from old links have no creatures and must keep running exactly as they did.

Layout: site source in `app/`, build with `node tools/build.mjs` into `dist/`, serve with `node tools/serve.mjs 8080`.
