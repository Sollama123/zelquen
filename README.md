# Zelquen: website

Static marketing site for **Zelquen**, private hold-to-talk dictation for macOS.
Live: https://sollama123.github.io/zelquen/ (GitHub Pages, served from `main` at `/`).

No build step, no framework, no fonts, no third-party requests.

```sh
npm ci
npx playwright install chromium
npm test        # serves the repo at /zelquen/ and runs the checks in headless Chromium
node scripts/make-assets.js   # re-render assets/og-image.png and apple-touch-icon.png from the SVGs
```

## Layout

```
index.html    page, copy, metadata, JSON-LD
styles.css    tokens (light/dark), layout, reduced motion, print
app.js        the demo (simulated hold-to-talk) and the copy-commands button
404.html      not-found page (absolute /zelquen/ paths)
robots.txt, sitemap.xml
assets/       favicon.svg, og-image.svg/.png, apple-touch-icon.png
scripts/      make-assets.js
tests/test.js acceptance checks (also run by .github/workflows/test.yml)
```

## Notes

- The demo is a simulation: it never touches the microphone, and the words typed into
  "What you would say" are what lands in the demo document.
- There is no download or waitlist. The page says so and points to build-from-source.
  When a signed build exists, add a real download link to the hero and the Get it section.
- Absolute URLs (canonical, og:image, sitemap) assume https://sollama123.github.io/zelquen/.
  Update them if the site moves to a custom domain.

MIT licence.
