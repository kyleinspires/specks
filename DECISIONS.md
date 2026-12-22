# Decisions

Small choices made without asking, one line each.

- The site source lives in `app/`. A tiny build step (`node tools/build.mjs`) copies it to `dist/` and fills in the name and address from `app/config.js`. `npm run publish` builds and pushes the result to the `gh-pages` branch, which GitHub Pages serves.
- No bundled fonts: the device's own fonts are used (Georgia-style italic for species names). Zero font downloads.
- The dish wraps around at the edges (no walls), so specks never pile up against a rim.
- Extra life: a faint random jiggle (like heat) so dishes never freeze solid, and a soft speed limit so nothing explodes.
- Every speck pushes away from very close neighbors, whatever its species, so specks never stack on one point.
- Each species has its own reach (65 to 100 percent of the dish's base reach), stored in the genes.
- The dish is always the same area. Phones and computers show the same amount of dish, shaped to the screen.
- About 3,000 specks by default. It drops automatically (never below 1,000) if the frame rate falls under 48.
- Links use the part after `#` to carry genes, so the genes are never even sent to the web server.
- A species name's first word comes from the dish's seed and species count, so mutated children keep their parent's first name.
- The home dish moves one generation every 20 minutes. Each step is a tiny nudge to one number in its attraction grid.
- When opening the site with no link: the home dish if there is one, otherwise the best founder on a first visit and a random founder after that.
- With "reduce motion" turned on in the device settings, the dish runs at 60 percent speed with shorter trails, and starts on the calmest founder.
- Long-press on a saved dish opens a small menu (Open, Make home dish, Delete). Delete has an Undo.
- Clips are 8 seconds, MP4 where the browser can make it, otherwise WebM. Standard clips are 480p, "HD clip export" is 720p (unlocked in version 1).
- "Extra species slots" means more than 6 species. "Creature packs" means the Founder species pack in My Collection.
- Sound is a soft drone that follows the species, plus gentle plucks on touch. Off by default.
- Dish density is 2,500 specks per unit of area (3,000 specks in an area of 1.2). Denser dishes grew bigger, fuller creatures than the first try.
- Top speed is capped so fast "comets" do not streak across the whole screen.
- If frames are slow, the app first draws at slightly lower sharpness, and only then removes specks. This keeps at least 2,500 specks on weaker phones.
- First-visit dish: "Vitrovora undulata" (glowing cells that spin in place). Picked by eye from the 16 founders. It is also the calm pick for reduced motion.
- The Chromium tests use the computer's real graphics card. Without it, Chromium draws in software on the CPU, which is not how a phone works.
- The link preview image is a JPEG and is not saved for offline use, to keep the first visit small.
- Publishing uses a `gh-pages` branch pushed from this computer, not a GitHub Actions workflow, because the GitHub login on this PC is not allowed to add workflow files. A ready workflow is saved in `tools/github-pages-workflow.yml` for later. To rename the app: edit `app/config.js`, then run `npm run publish`.

## Round 2: creatures (Kyle asked for more variety, bigger creatures, and real evolution)

- Dishes now hold creatures: bodies of up to 120 joined specks, grown from their own DNA (32 numbers). The old rules alone can only make blobs and chasers, because nothing holds a shape together.
- Creatures are made of the dish's own specks. They eat loose specks to grow, and fall back into loose specks when they die. Nothing is created or lost.
- Movement is not scripted. Muscles bend the body and the water pushes back. Some bodies swim well and some do not.
- There is no score for evolution. Creatures that eat enough have children with small DNA changes. The rest starve or get eaten.
- To stop one kind taking over, the dish copies nature: sickness spreads faster in a crowded species, big bodies burn less per speck, hunters cost more to run, and spores of lost kinds can wake up.
- New dishes start from a pool of 77 creatures bred offline in fast-forward (`tools/make-pool.mjs`), then crossed and mutated. Purely random bodies often can not swim.
- When a new species takes hold (three alive, at least three generations in), a message says so, and the dish's genes, name, and link change to include it. Saving or sharing keeps the new species.
- Old links and saved dishes run exactly as before, with no creatures. The 16 old founders moved to "Classic dishes" in My Collection.
- Links are longer now (about 300 characters) because they carry the DNA of 4 or 5 creatures.
- The Lab's "Species" control is now called "Speck colors", since species now means creatures. The Lab also lists who is alive.

## Round 3: touch, Mutate, zoom, and a bigger dish

- A tap now bursts out glowing food, and creatures nearby come for it. Pressing on a creature picks it up. Press and hold clears a space and scares creatures off. Moving a mouse over the dish draws them in.
- Mutate changes two or three kinds of creature at once, only accepts changes that are easy to see, and says what changed. On a classic dish it brings creatures in.
- Dishes with creatures are 1.5 times wider and taller than the screen, with 5,400 specks and room for more creatures. Classic dishes keep their old size, so they run exactly as before.
- Zoom goes from the whole dish up to 8 times. The right mouse button moves the view, because the left one stirs.
- Double tap no longer resets the zoom. It got in the way of tapping quickly to feed.
- Code files now live in a folder named after the version. Before this, a browser could keep showing the old version after an update.

## Round 4: the originals return, Mutate grows, and creatures live differently

- New dishes hold three kinds of life: dim food specks, bright wild specks, and creatures. Wild specks follow the first version's rules at full strength, so racers, spinners, cells, and blobs form again. Half of all new dishes descend from one of the 16 originals.
- About one new dish in five is purely wild, with no creatures, exactly like the first version.
- A wild blob that gets too crowded loses its grip and splits. This looks alive, and it stops huge lumps from slowing phones. Pure wild dishes do not have this rule, so old links run as before.
- Mutate never swaps creatures. Every kind on screen changes a little, and each animal eases into its new body over about three seconds. New pieces bud out, and lost pieces drop off. Nobody has young for 12 seconds after, so newcomers do not hide the change.
- On a purely wild dish, Mutate slowly shifts the rules. It no longer brings creatures in.
- Three new body types: "free" (grown from rules, with no set shape), "clump" (packed cells, like an amoeba), and "mite" (tiny and many).
- Eight abilities, each a gene that can evolve: school, glue, flash, trail, sting, litter, whirl, dash. Each kind in a new dish starts with one or two that no other kind there has.
- Creatures also feel each other's colors, using the same attraction grid as the specks.
- Flashing is slow (about once in three seconds) and soft, to stay safe for people sensitive to flicker.
- Links have a third version for these dishes, up to about 550 characters. Both older kinds still open, and a test proves they run exactly as before.
- Nothing was removed. The 16 originals and the 16 round 2 founders are both in My Collection.
