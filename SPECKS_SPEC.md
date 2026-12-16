# SPECKS: BUILD SPEC FOR CLAUDE CODE

You are building a complete, published web toy for Kyle (KYLE INSPIRES LLC). Working title: **Specks**. This file is the whole brief. Kyle is not a programmer and does not want a conversation. Build it end to end.

## 1. Working rules

1. **Do not ask Kyle questions.** When something is unclear, pick the simplest option that fits this spec, write one line in `DECISIONS.md`, and keep going.
2. **First action:** create `CLAUDE.md` that says "Read SPECKS_SPEC.md before doing anything" and names the current phase. Keep it updated. `git init` and commit after every phase.
3. **Zero cost.** Static files only. No server, no database, no accounts, no analytics, no ads, no paid services, no third-party network requests (bundle fonts locally).
4. **Original code.** Write the simulation yourself. Do not copy from GPL projects. Any library must be MIT, BSD, or Apache licensed and listed in `LICENSES.md`.
5. **One name, one place.** Put the app name and site address in a single config file so the name can change later with one edit.
6. **Plain language.** Everything written for Kyle or for users uses short sentences and no jargon. Never use em dashes anywhere.
7. **Stop conditions.** Stop and write the final report when every check in section 8 passes, or the same blocker has beaten three different fixes, or you have worked more than 4 hours (finish the current phase first).

## 2. What it is

A living petri dish in the browser. Thousands of tiny colored specks follow simple attraction and repulsion rules, and lifelike creatures emerge on their own: cells that hold together, hunters that chase, swarms that split and merge. Nothing is scripted. Every dish is unique, has a name, and can be sent to a friend as a link.

**The two-second test (the most important requirement):** a stranger who opens the link on a phone must see something alive and beautiful within two seconds, with zero taps, and feel the urge to touch it.

Plenty of hobby "particle life" demos already exist. They are control panels for programmers. This must feel like a finished toy for everyone: no settings wall, phone first, one thumb, built for sharing.

## 3. The experience

- **Opens straight into a living dish**, full screen. No menu, no tutorial. One short hint fades after a few seconds ("touch the dish").
- **Touch:** drag to stir and pull specks toward your finger. Press and hold to push them away. Pinch to zoom, two fingers to pan.
- **Four big buttons** along the bottom:
  - **New** makes a fresh random dish.
  - **Mutate** makes a small genetic change, so the result is clearly related to its parent.
  - **Save** adds the dish to "My Collection" (stored in the browser).
  - **Share** opens the share options below.
- **Every dish gets a name.** Generate a two-word Latin-style species name from its genes (always the same name for the same genes), plus a one-line field note based on measured behavior (examples: "Fast hunters that travel in rings", "Calm colonies that slowly divide").
- **Share options:**
  - A link that carries the dish's full genes inside the address, so opening it shows the same species.
  - A QR code of that link for sharing in person.
  - An 8-second video clip of the dish with its name and the site address in a corner. Fall back to a still image where video recording is not supported.
  - Use the phone's native share sheet when the browser supports it, otherwise download the file.
- **My Collection:** a grid of saved dishes with small previews. Tap to reopen, long-press to delete.
- **"While you were away":** the user can mark one dish as their home dish. It drifts genetically with real time. On return, show a short message like "Your dish evolved for 3 days. Generation 214." with a quick before and after.
- **The Lab:** a small flask icon opens a drawer for curious users: number of species, number of specks, friction, reach, and the attraction grid. Hidden by default.
- **Sound:** optional soft generative sound, off by default.

## 4. The simulation

- Core model: several species of specks (3 to 8). A matrix says how strongly each species is attracted to or repelled by each other species, within a set reach, with friction. Add anything else that makes it look more alive if performance allows, and record it.
- **Genes:** species count, the matrix, reach values, friction, colors, and a random seed. Encode them compactly into the link. Decoding must give back the same genes exactly.
- **No boring dishes.** When "New" is pressed, quietly test candidates with a short hidden run and reject ones that freeze into a lump or scatter like gas. Score by movement and number of distinct clusters. Also search offline for at least 12 excellent "founder species", save their genes in the code, and show the best one on a first visit.
- **Rendering:** WebGL2 with a soft glow and short trails on a dark background. It should look like bioluminescent life under a microscope.
- **Performance:** at least 45 frames per second with at least 2,500 specks on a mid-range phone. Use a spatial grid. Adjust the speck count automatically to hold the frame rate. Cap pixel density at 2. Pause when the tab is hidden.

## 5. Technology and hosting

- Plain HTML, CSS, and JavaScript modules. No framework needed. Prefer no build step. If you use one, the output must be static files.
- Works on Chrome for Android, Safari on iPhone (current and previous major version), and desktop browsers.
- Installable and offline capable (web app manifest and service worker).
- Link previews: add Open Graph and Twitter card tags and a 1200 x 630 preview image so the link looks good when pasted into texts and social apps.
- An About and Privacy page in plain words: nothing is collected, nothing leaves the browser, saved dishes live only on the user's device. Contact: kyleinspires@proton.me. Credit: KYLE INSPIRES LLC.
- **Future paid features (do not build payments now):** create one small module, `entitlements`, with a function that answers "is this feature unlocked?". In version 1 it always says yes. Route these through it so they can be locked later: extra species slots, the Lab, creature packs, HD clip export.

## 6. Safety and accessibility

- No rapid full-screen flashing. If the device asks for reduced motion, start with a calmer dish.
- Every button has a text label for screen readers. Strong contrast. Large touch targets.

## 7. Publishing

- Create a **new public GitHub repository named `specks`** under the account logged in on this PC, push the site, and turn on GitHub Pages. Expected address: `https://kyleinspires.github.io/specks/`.
- **Never touch the existing `kyleinspires.github.io` repository.** It holds live privacy pages for Kyle's published apps.
- Add a `LICENSE` file that says "Copyright KYLE INSPIRES LLC. All rights reserved."
- Check the live address loads and works. If there are no working GitHub credentials on this PC, do not publish. Instead write exact click-by-click steps in the report.

## 8. Acceptance checks (test with Playwright in Chromium and WebKit, phone-sized screens)

1. The page loads with no console errors, and specks are visibly moving within two seconds.
2. Save screenshots at 1, 5, and 20 seconds into `test-shots\`. Look at them yourself. If it does not look alive and beautiful, keep improving the visuals and the founder species.
3. Frame rate meets the target with 4x CPU slowdown.
4. Genes to link to genes round trip is exact (unit test). Opening a shared link shows the same species name.
5. Mutate produces a related but different dish. New never produces a frozen or empty dish in 50 tries.
6. Save, reopen, and delete work. The home dish message appears after a simulated time gap.
7. Share produces a link, a QR code, and a clip or image.
8. The site loads offline after one visit. First load is under 1 MB.
9. The live published address passes checks 1 and 4.

## 9. Final report (write to `REPORT.md` and print it)

1. **The link** (or the steps to publish if you could not).
2. **What works.**
3. **What I could not verify without a real phone.**
4. **Decisions I made for you** (important ones only).
5. **What Kyle does next,** as numbered single actions. Include: open the link on his phone, try each of the four buttons, and send a dish link to a friend.

## 10. Round 2 (only if Kyle comes back with notes)

Fix what his notes describe, re-run every check in section 8, publish the update, and refresh `REPORT.md`.

## 11. Out of scope for version 1

Payments, accounts, cloud saving, online galleries, multiplayer, native Android or iPhone apps, live wallpaper, ads.
