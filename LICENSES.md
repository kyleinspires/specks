# Third-party code

Shipped with the site:

| Library | Version | License | Used for |
|---|---|---|---|
| qrcode-generator by Kazuhiko Arase | 2.0.4 | MIT | Drawing the QR code in the Share sheet (`app/lib/qrcode.mjs`) |

Used only for testing on Kyle's computer (not shipped):

| Library | License | Used for |
|---|---|---|
| Playwright (`@playwright/test`) | Apache 2.0 | Automated checks in Chromium and WebKit |

No fonts are bundled. The site uses the fonts already on each device, so it makes no font requests at all.

Everything else (the simulation, rendering, names, sound, sharing) was written from scratch for this project.
