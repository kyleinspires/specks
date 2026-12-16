# Specks: final report

## 1. The link

**https://kyleinspires.github.io/specks/**

It is live. The code is in a new public repository: https://github.com/kyleinspires/specks
I did not touch the `kyleinspires.github.io` repository.

## 2. What works

Every check in section 8 passed, in Chromium (Android phone size) and WebKit (iPhone size).

1. **Loads clean and alive fast.** No console errors. Specks are moving about 0.2 to 0.4 seconds after the page starts loading, on the live site too.
2. **Screenshots** at 1, 5, and 20 seconds are in `test-shots\` (for example `chromium-20s.png`, `webkit-1s.png`). I looked at them. The first-visit dish, *Vitrovora undulata*, shows glowing cells that spin in place, and it stays lively at 20 seconds.
3. **Speed.** With the computer's CPU slowed down 4 times: 60 frames per second with 3,000 specks.
4. **Links.** Genes to link to genes is exact (tested on 1,000 random dishes plus extreme values). Opening a shared link shows the same species name. Broken links still open a living dish.
5. **Mutate and New.** Mutate keeps the colors and the first word of the name, changes at most 3 numbers in the attraction grid, and gives a new name. New gave 50 living, all different dishes out of 50 tries, in both browsers.
6. **My Collection and home dish.** Save, reopen, and long-press to delete all work (Delete has Undo). After a pretend 3-day gap, the welcome back message says "Your dish evolved for 3 days. Generation 216." with before and after pictures.
7. **Share.** Gives a link, a QR code, and an 8 second MP4 clip with the name and site address in the corner (Chromium). Where video recording is missing, it makes a still picture instead (this happened in the Windows test version of WebKit).
8. **Offline and size.** Works offline after one visit. The first visit downloads about 140 KB, well under 1 MB.
9. **Live site** passes checks 1 and 4 in both browsers.

Also built: 16 founder species found by an offline search, soft sound (off by default), The Lab drawer, installable app with icons, link previews (title, text, and a 1200 x 630 picture), an About and Privacy page, buttons with screen reader labels and large touch targets, a calmer start when the phone asks for reduced motion, and an `entitlements` module where future paid features can be locked.

## 3. What I could not verify without a real phone

- How it feels to touch: stirring, press-and-hold to push, pinch to zoom, two-finger pan. Tests used a mouse.
- Real phone speed. The tests slowed the CPU, but used this PC's graphics card. If a phone's graphics chip is slow, the app first lowers sharpness, then removes specks. On a software-only test it kept 3,000 specks at about 53 frames per second this way.
- Video clips on iPhone Safari. The Windows test browser cannot record video, so only the picture fallback was tested there.
- The phone's share sheet (sending a clip or link to Messages and other apps). Desktop tests used the download fallback.
- Sound on a real phone speaker.
- "Add to Home Screen" and how the icon looks there.
- How the link preview looks when pasted into Messages, WhatsApp, and other apps (the tags and picture are in place).

## 4. Decisions I made for you

The full list is in `DECISIONS.md`. The important ones:

- **Publishing works from this PC, not automatically from GitHub.** Your GitHub login here is not allowed to add automation files. So the site is published with one command: `npm run publish`. To rename the app, edit `app/config.js` and run that command.
- **Everything is free in version 1.** The `entitlements` module answers "yes" for extra species, the Lab, the Founder pack, and 720p clips.
- **First-visit dish:** *Vitrovora undulata*, picked by eye from the 16 founders.
- **The home dish moves one generation every 20 minutes** (about 72 a day), with tiny changes each time.
- **No bundled fonts.** It uses fonts already on the phone, so it never downloads any.
- **Links keep the genes after the `#` sign,** so they are never even sent to the web server.

## 5. What Kyle does next

1. Open https://kyleinspires.github.io/specks/ on your phone.
2. Drag your finger on the dish. Then press and hold. Then pinch.
3. Tap **New** a few times.
4. Tap **Mutate** a few times.
5. Tap **Save**, then tap "Make it my home dish" in the message that appears.
6. Tap **Share**, then "Make an 8 second clip", then "Send clip".
7. In the Share sheet, tap "Send link" (or "Copy link") and send a dish to a friend.
8. Come back tomorrow and see how your home dish changed.
9. Write down anything that felt wrong or confusing, and send me your notes.
