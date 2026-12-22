// Drives the real site in headless Chromium, served under /zelquen/ like GitHub Pages.
// Run: npm ci && npx playwright install chromium && npm test
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.xml': 'application/xml', '.txt': 'text/plain' };
const LIVE = 'https://macforgehq.github.io/zelquen/';
const first = 'Running ten minutes late, start without me.';

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  let file = url.startsWith('/zelquen/') && path.join(ROOT, url.slice('/zelquen/'.length) || 'index.html');
  const found = file && fs.existsSync(file);
  if (!found) file = path.join(ROOT, '404.html');
  res.writeHead(found ? 200 : 404, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(fs.readFileSync(file));
});

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
let browser, base;

async function open(options = {}, url = '', { dismiss = true } = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.problems = [];
  page.requests = [];
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) page.problems.push(m.text()); });
  page.on('pageerror', e => page.problems.push(String(e)));
  page.on('request', r => page.requests.push(r.url()));
  await page.goto(base + url);
  if (dismiss) await page.evaluate(() => { const closure = document.getElementById('closure'); if (closure) closure.hidden = true; });
  return page;
}
const state = page => page.locator('.demo').getAttribute('data-state');
const text = page => page.locator('#doc').textContent();
const done = page => page.waitForSelector('.demo[data-state="done"]');
const hold = async page => { await page.locator('#key').hover(); await page.mouse.down(); };

test('the suspension notice is written over the page and can be dismissed', async () => {
  const page = await open({ viewport: { width: 1280, height: 900 } }, '', { dismiss: false });
  const closure = page.locator('#closure');
  assert.equal(await closure.isVisible(), true);
  assert.match(await closure.textContent(), /temporarily suspended/i);
  assert.match(await closure.textContent(), /training and tuning the models/i);
  await page.locator('#closure-hide').click();
  assert.equal(await closure.isVisible(), false);
  await page.locator('#key').hover();
  assert.equal(await state(page), 'idle');
});

test('loads cleanly, with no third-party requests and nothing animating', async () => {
  const page = await open();
  await page.waitForLoadState('networkidle');
  assert.deepEqual(page.problems, []);
  assert.deepEqual(page.requests.filter(u => !u.startsWith(base.slice(0, -'zelquen/'.length))), []);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
});

test('metadata is complete and points at files that exist', async () => {
  const page = await open();
  const meta = await page.evaluate(() => ({
    title: document.title,
    description: document.querySelector('meta[name=description]').content,
    canonical: document.querySelector('link[rel=canonical]').href,
    og: document.querySelector('meta[property="og:image"]').content,
    tw: document.querySelector('meta[name="twitter:image"]').content,
    ld: JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent),
    h1: document.querySelectorAll('h1').length,
  }));
  assert.match(meta.title, /Zelquen.*dictation.*macOS/);
  assert.ok(meta.description.length >= 70 && meta.description.length <= 160, String(meta.description.length));
  assert.equal(meta.canonical, LIVE);
  assert.equal(meta.og, meta.tw);
  assert.ok(fs.existsSync(path.join(ROOT, meta.og.replace(LIVE, ''))));
  assert.equal(meta.ld.url, LIVE);
  assert.ok(!meta.ld.aggregateRating && !meta.ld.review);
  assert.equal(meta.h1, 1);
  const png = fs.readFileSync(path.join(ROOT, 'assets/og-image.png'));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').includes(`<loc>${LIVE}</loc>`));
  assert.ok(fs.readFileSync(path.join(ROOT, 'robots.txt'), 'utf8').includes(`${LIVE}sitemap.xml`));
});

test('every local link and asset resolves; no download is offered', async () => {
  for (const url of ['', 'missing/deep/page']) {
    const page = await open({}, url);
    const refs = await page.evaluate(() => [...document.querySelectorAll('[href],[src]')].map(e => e.getAttribute('href') || e.getAttribute('src')));
    for (const ref of refs) {
      if (ref.startsWith('#')) assert.equal(await page.locator(ref).count(), 1, ref);
      else if (!ref.startsWith('http')) {
        const response = await page.request.get(new URL(ref, page.url()).href);
        assert.ok(response.ok(), ref);
      }
    }
    assert.deepEqual(refs.filter(r => r.startsWith('http') && !r.startsWith(LIVE)), url ? [] : ['https://brew.sh']);
    assert.deepEqual(refs.filter(r => /\.(dmg|zip|pkg)$/.test(r)), []);
  }
});

test('unknown paths get the styled 404 page', async () => {
  const page = await open({}, 'nope');
  assert.equal(await page.locator('h1').textContent(), 'Page not found');
  await page.getByRole('link', { name: /home page/ }).click();
  assert.equal(page.url(), base);
});

test('mouse: hold records, release types the sentence, three fill the sheet', async () => {
  const page = await open();
  await hold(page);
  assert.equal(await state(page), 'recording');
  assert.equal(await page.locator('#key').getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('#status').textContent(), /pretend/);
  await page.mouse.up();
  assert.equal(await state(page), 'transcribing');
  await done(page);
  assert.equal(await text(page), first);
  const height = () => page.locator('.demo').evaluate(e => e.offsetHeight);
  const before = await height();
  for (let i = 0; i < 2; i++) { await hold(page); await page.mouse.up(); await done(page); }
  assert.match(await text(page), /^Running.*Note to self.*Ship it\.$/);
  assert.equal(await height(), before);
  await hold(page); await page.mouse.up(); await done(page);
  assert.equal(await text(page), first);
});

test('release outside the key still finishes', async () => {
  const page = await open();
  await hold(page);
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await done(page);
  assert.equal(await text(page), first);
});

test('keyboard: Space and Enter hold-to-talk, Escape cancels both phases', async () => {
  const page = await open();
  await page.locator('#key').focus();
  for (const k of ['Space', 'Enter']) {
    await page.keyboard.down(k);
    assert.equal(await state(page), 'recording');
    await page.keyboard.up(k);
    await done(page);
  }
  const typed = await text(page);
  await page.keyboard.down('Space');
  await page.keyboard.press('Escape');
  await page.keyboard.up('Space');
  await page.keyboard.down('Space');
  await page.keyboard.up('Space');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(900);
  assert.equal(await state(page), 'idle');
  assert.equal(await text(page), typed);
});

test('assistive click starts, second click stops', async () => {
  const page = await open();
  const click = () => page.locator('#key').evaluate(e => e.click());
  await click();
  assert.equal(await state(page), 'recording');
  await click();
  await done(page);
});

test('leaving the key or window cancels', async () => {
  const page = await open();
  await page.locator('#key').focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('Tab');
  assert.equal(await state(page), 'idle');
  await page.keyboard.up('Space');
});

test('copy button copies the shown commands', async () => {
  const page = await open();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#copy').click();
  await page.getByText('Commands copied.').waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await page.locator('#commands').textContent());
});

test('without JavaScript the demo and copy button are hidden, content stays', async () => {
  const page = await open({ javaScriptEnabled: false });
  assert.equal(await page.locator('.demo').isVisible(), false);
  assert.equal(await page.locator('#copy').isVisible(), false);
  assert.ok(await page.locator('#faq').isVisible());
});

test('reduced motion stops the waveform', async () => {
  const page = await open({ reducedMotion: 'reduce' });
  await hold(page);
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0);
});

test('keyboard order starts at the skip link and every stop has a visible focus ring', async () => {
  const page = await open({ viewport: { width: 1280, height: 900 } });
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'skip');
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
  }
});

test('text colours meet 4.5:1 in light and dark', async () => {
  for (const colorScheme of ['light', 'dark']) {
    const page = await open({ colorScheme });
    const c = await page.evaluate(() => Object.fromEntries(['paper', 'sheet', 'ink', 'ink-2', 'accent', 'on-accent']
      .map(n => [n, getComputedStyle(document.documentElement).getPropertyValue('--' + n).trim()])));
    const lum = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    for (const bg of ['paper', 'sheet']) for (const fg of ['ink', 'ink-2', 'accent']) {
      assert.ok(ratio(c[fg], c[bg]) >= 4.5, `${colorScheme} ${fg} on ${bg}`);
    }
    assert.ok(ratio(c['on-accent'], c.accent) >= 4.5, `${colorScheme} on-accent`);
  }
});

test('no sideways scroll from 320px to 1440px', async () => {
  const page = await open();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
  }
});

// Constraints carried over from the original brief.
test('copy never names the old brand or the transcription engine', async () => {
  for (const file of ['index.html', 'app.js', '404.html', 'assets/og-image.svg']) {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, file), 'utf8'), /whisper|sayline/i, file);
  }
});

(async () => {
  await new Promise(resolve => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}/zelquen/`;
  browser = await chromium.launch();
  let failed = 0;
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log('PASS', name);
    } catch (error) {
      failed++;
      console.log('FAIL', name, '\n', error.message);
    }
    for (const context of browser.contexts()) await context.close();
  }
  console.log(`${tests.length - failed}/${tests.length} passed`);
  await browser.close();
  server.close();
  process.exitCode = failed ? 1 : 0;
})();
