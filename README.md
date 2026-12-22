# Zelquen website

> ⏸ **Zelquen is temporarily suspended.**
> Making a lightweight, fully local dictation app — and training and tuning the models for it — is really
> hard, so the project is on hold for now. There is no download, no support and no updates while it is
> suspended; this repository and the site stay up for reference.

The static site for **Zelquen**, private hold-to-talk dictation for macOS: hold a key, speak, let go,
and the words are typed at your cursor, transcribed on your Mac. The app itself is not in this repository.

**Live:** https://sollama123.github.io/zelquen/

No build step, framework or runtime dependency. Open `index.html`.

## Test

```sh
npm ci
npx playwright install chromium
npm test
```

The tests serve the site under `/zelquen/` in headless Chromium and check metadata, links, the 404 page,
the demo (mouse, keyboard, assistive click, cancel), no-JavaScript, reduced motion, focus, contrast and
layout from 320 to 1440 px. CI runs them on every pull request and push to `main`.

## Files

| Path | What |
| --- | --- |
| `index.html`, `styles.css`, `app.js` | the page; colours are tokens at the top of `styles.css` |
| `404.html` | uses absolute `/zelquen/` paths so it works at any depth |
| `assets/` | favicon, touch icon, sharing image (`og-image.svg` is the source of `og-image.png`) |
| `sitemap.xml`, `robots.txt` | crawlers only read `robots.txt` at a domain root, so on a project site submit the sitemap by hand |

If you edit `og-image.svg`, export it again as a 1200×630 `og-image.png`.

## Publishing

GitHub Pages serves the root of `main` (`.nojekyll`, no build). Merging to `main` publishes.

## Rules for the copy

- The demo is labelled as a demo and never touches the microphone.
- State only what the app does. No invented numbers, testimonials or download links.
- Add a download button only when a signed build exists at a real URL.

MIT © 2026 Zelquen contributors
