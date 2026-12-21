# Zelquen — website

The static marketing site for **Zelquen**, the private hold-to-talk dictation app for macOS:
hold a key, speak, let go — the words land at your cursor, transcribed on your Mac.

**Live:** https://sollama123.github.io/zelquen/

Open `index.html`. There is no build step, no bundler, no framework, no dependencies.

```sh
open index.html
```

## Test

The acceptance suite drives the real page in headless Chromium with Playwright — **179 checks**:

```sh
npm install
npx playwright install chromium
npm test
```

It covers page structure and landmarks, metadata (title, description, Open Graph, Twitter, JSON-LD),
brand and copy constraints, the simulated-dictation demo state machine (pointer, keyboard, touch-ready,
Escape, copy-only, reset), scroll reveal, no-JS and reduced-motion behaviour, contrast of the colour
tokens, responsive layout at 360–1440 px, keyboard tab order, and print.

## Layout

```
index.html            the page: sections, copy, metadata, inline SVG sprite
styles.css            tokens (light / dark / .band-dark), components, responsive, print
app.js                demo state machine, scroll reveal, scroll progress, header, copy button
assets/               favicon.svg, og-image.svg, README.md (editing + deploy notes), MEDIA-SLOTS.md
tests/test.js         Playwright acceptance suite (npm test)
```

## Notes

- Static and self-contained: no fonts, libraries, analytics, cookies or network requests. The only
  external link is Homebrew in the build section, opened only when clicked.
- The interactive demo is labelled as a simulation. It never touches the microphone, records audio,
  or writes to the real clipboard.
- The two Before / After media frames are intentionally empty; see `assets/MEDIA-SLOTS.md`.
- `index.html` carries a commented "Download for macOS" CTA. Enable it only when a real signed build
  has a URL.
- `assets/README.md` has the editing, deployment and pre-publication checklist.

MIT © 2026 Zelquen contributors
